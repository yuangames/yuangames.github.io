// 系列级流水线：清洗 → 配图 → LLM 元数据 → 组装 → 质量门。
// 全部门禁通过前不返回可落盘结果；调用方拿到 ok:true 才写文件、更新 state。
import fs from 'node:fs/promises';
import { cleanHtmlToMarkdown, extractH2Titles } from './clean.js';
import { fetchGuideImages, writePlaceholderImage } from './images.js';
import { generateMeta } from './llm.js';
import { assembleSeries } from './article.js';
import { evaluateGates } from './gates.js';
import { getChannel } from './channels/index.js';

const skip = (reasons) => ({ ok: false, reasons: Array.isArray(reasons) ? reasons : [reasons] });

/**
 * 回滚本次新增的图片：只删「下载前不存在」的文件（created 由 images.js 精确记录），
 * 因此上一轮的既有资产与 dry-run/demo 的临时目录都不会被误删。
 */
async function cleanupImages(created) {
  await Promise.allSettled((created ?? []).map((file) => fs.rm(file, { force: true })));
}

/**
 * @param {object} params
 * @param {object} params.pick picks.json 条目
 * @param {object} params.fetched 03 的 fetchSeries 产物 { sourceUrl, contentHash, pages, splitMode, channel, blocks }
 * @param {object} [params.meta] GameMeta 回填
 * @param {{capsule?:string,header?:string,screenshots?:string[]}} [params.assets] Steam 官方素材
 * @param {object} [params.deps] 可注入依赖 { download, chat, assetsDir, clean, forced }
 */
export async function processSeries({ pick, fetched, meta = {}, assets = {}, deps = {} }) {
  const forced = Boolean(deps.forced);
  if (!pick?.series || !Array.isArray(fetched?.blocks) || fetched.blocks.length === 0) {
    return skip('缺少抓取结果，无法进入清洗');
  }
  // 恐怖类型不进站：GameMeta 的 genres 命中即跳过。
  if (Array.isArray(meta.genres) && meta.genres.some((genre) => /恐怖|horror/i.test(String(genre ?? '')))) {
    return skip('恐怖类型，按规则跳过');
  }

  // 1) 清洗：保留原文措辞，去站名/外链/水印/源站图。
  const headingSelectors = getChannel(fetched.channel)?.headingSelectors ?? [];
  const cleaned = fetched.blocks.map((block) => {
    const out = cleanHtmlToMarkdown(block.html ?? '', {
      ...(deps.clean ?? {}),
      title: block.title,
      headingSelectors,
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

  // 2) 配图：只取 Steam 官方素材，压缩入库。--force 命中且官方素材整体不可用时，
  //    以中性占位封面降级通过（正文照常发布），保证手动应急发布不被配图卡死。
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
    await cleanupImages(error?.created ?? []);
    // 官方素材失败不再拒发：统一降级为占位封面，正文照常发布。
    console.warn(`[pipe] ${pick.series} 配图失败，改用占位素材：${error.message}`);
    const created = [];
    let placeholder;
    try {
      placeholder = await writePlaceholderImage({
        series: pick.series,
        dir: deps.assetsDir,
        created,
      });
    } catch (writeError) {
      // 连占位图都写不出来：无法组装（assembleSeries 必须有封面），如实失败。
      await cleanupImages(created);
      return skip(`配图失败且占位素材也无法写入：${writeError.message}`);
    }
    imageResult = { images: [{ ...placeholder, role: 'cover' }], failures: [error.message], created };
  }
  const images = imageResult.images;
  // 封面固定第 1 页（占位素材没有 role，靠 placeholder 标记识别）；截图按页轮转铺开。
  let shotCursor = 0;
  for (const image of images) {
    if (image.role === 'cover' || image.placeholder) image.page = 1;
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
  // 占位封面不是官方素材：LLM 给的是「Steam 官方封面」文案，这里必须让位于事实说明。
  if (images.some((image) => image.placeholder)) {
    content.heroAlt = `${pick.title ?? pick.series}（本系列暂无官方素材）`;
  }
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
    splitMode: fetched.splitMode,
  });

  // 5) 质量门。forced 由调用方显式传入，绕过全部硬指标（但仍如实统计）。
  const gate = evaluateGates({ pages: assembled.pages, images, forced });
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
  if (!result.ok) {
    await cleanupImages(imageResult.created ?? []);
    return { ...result, ok: false, reasons: gate.reasons };
  }
  return result;
}
