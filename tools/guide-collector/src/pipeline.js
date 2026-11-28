// 系列级流水线：清洗 → 配图 → LLM 元数据 → 组装 → 质量门。
// 全部门禁通过前不返回可落盘结果；调用方拿到 ok:true 才写文件、更新 state。
import { cleanHtmlToMarkdown, extractH2Titles } from './clean.js';
import { fetchGuideImages } from './images.js';
import { generateMeta } from './llm.js';
import { assembleSeries } from './article.js';
import { evaluateGates } from './gates.js';

const skip = (reasons) => ({ ok: false, reasons: Array.isArray(reasons) ? reasons : [reasons] });

/**
 * @param {object} params
 * @param {object} params.pick picks.json 条目
 * @param {object} params.fetched 03 的 fetchSeries 产物 { sourceUrl, contentHash, pages, splitMode, channel, blocks }
 * @param {object} [params.meta] GameMeta 回填
 * @param {{capsule?:string,header?:string,screenshots?:string[]}} [params.assets] Steam 官方素材
 * @param {object} [params.deps] 可注入依赖 { download, chat, assetsDir, clean }
 */
export async function processSeries({ pick, fetched, meta = {}, assets = {}, deps = {} }) {
  if (!pick?.series || !Array.isArray(fetched?.blocks) || fetched.blocks.length === 0) {
    return skip('缺少抓取结果，无法进入清洗');
  }

  // 1) 清洗：保留原文措辞，去站名/外链/水印/源站图。
  const cleaned = fetched.blocks.map((block) => {
    const out = cleanHtmlToMarkdown(block.html ?? '', {
      ...(deps.clean ?? {}),
      title: block.title,
    });
    return {
      page: block.page,
      sourceUrl: block.sourceUrl,
      title: out.title || block.title || '',
      markdown: out.markdown,
      textLength: out.textLength,
      headingCount: out.headingCount,
    };
  });
  if (cleaned.every((block) => !block.textLength)) {
    return skip('清洗后正文为空');
  }

  // 2) 配图：只取 Steam 官方素材，压缩入库。封面失败即整系列失败。
  let imageResult;
  try {
    imageResult = await fetchGuideImages({
      appid: pick.steamAppid,
      assets,
      series: pick.series,
      download: deps.download,
      dir: deps.assetsDir,
    });
  } catch (error) {
    return skip(`配图失败：${error.message}`);
  }
  const images = imageResult.images;
  // 封面固定第 1 页；截图按页轮转铺开。
  let shotCursor = 0;
  for (const image of images) {
    if (image.role === 'cover') image.page = 1;
    else {
      image.page = (shotCursor % cleaned.length) + 1;
      shotCursor += 1;
    }
  }

  // 3) LLM 元数据：deck/tags/heroAlt 与分节标题规范化；不可用回退模板。
  const allHeadings = cleaned.flatMap((block) => extractH2Titles(block.markdown));
  const content = await generateMeta(
    { title: pick.title ?? pick.series, meta, headings: allHeadings },
    deps.chat ? { chat: deps.chat } : {},
  );
  let cursor = 0;
  const headingsByPage = {};
  for (const block of cleaned) {
    headingsByPage[block.page] = content.headings.slice(cursor, cursor + block.headingCount);
    cursor += block.headingCount;
  }

  // 4) 组装 frontmatter 齐备的多页稿件。
  const assembled = assembleSeries({
    pick,
    channelLabel: fetched.channelLabel ?? meta.channelLabel ?? '网络',
    cleaned,
    images,
    meta,
    content: { deck: content.deck, tags: content.tags, heroAlt: content.heroAlt, headingsByPage },
  });

  // 5) 质量门。--force 由调用方传入 forced，绕过全部硬指标。
  const gate = evaluateGates({ pages: assembled.pages, images, forced: Boolean(deps.forced) });
  const result = {
    ...gate,
    pick,
    fetched,
    cleaned,
    images,
    pages: assembled.pages,
    title: assembled.title,
    deck: assembled.deck,
    state: { pages: assembled.pages.length, images: images.length },
  };
  return result.ok ? result : { ...result, ok: false, reasons: gate.reasons };
}
