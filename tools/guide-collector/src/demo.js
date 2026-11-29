// dry-run 的离线演示：内置 fixture HTML + 假下载器，完整演算
// 抓取 → 清洗 → 配图 → LLM 回退 → 组装 → 质量门 →（临时目录）落盘，
// 全程不触网、不写仓库文件。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

import { fetchSeries } from './source.js';
import { processSeries } from './pipeline.js';
import { writePages } from './article.js';

const demoFixture = fileURLToPath(new URL('../data/demo/long-guide.html', import.meta.url));
const DEMO_URL = 'https://www.gamersky.com/handbook/202611/9990001.shtml';

const STEAM_BASE = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620';
export const DEMO_ASSETS = {
  capsule: `${STEAM_BASE}/capsule_616x353.jpg`,
  header: `${STEAM_BASE}/header.jpg`,
  screenshots: Array.from({ length: 8 }, (_, index) => `${STEAM_BASE}/ss_demo_${index + 1}.jpg`),
};

/** 假下载器：给每个 URL 生成一张确定性的 PNG，验证「只走 Steam CDN」的白名单与压缩链路。 */
export function makeFakeDownloader() {
  let serial = 0;
  return async () => {
    serial += 1;
    const buffer = await sharp({
      create: {
        width: 1920,
        height: 1080,
        channels: 3,
        background: { r: (serial * 41) % 256, g: (serial * 83) % 256, b: (serial * 127) % 256 },
      },
    })
      .png()
      .toBuffer();
    return buffer;
  };
}

export async function runDemoPipeline({ verbose = true } = {}) {
  const log = verbose ? console.log : () => {};
  const html = await fs.readFile(demoFixture, 'utf8');

  const fetched = await fetchSeries(
    {
      title: '艾尔登法环',
      series: 'elden-ring',
      steamAppid: 1245620,
      gameSlug: '',
      channel: 'gamersky',
      sourceUrl: DEMO_URL,
      priority: 98,
      status: 'pending',
    },
    {
      channel: 'gamersky',
      entryUrl: DEMO_URL,
      intervalMs: 0,
      sleep: async () => {},
      http: async () => html,
    },
  );
  log(`[demo] 抓取完成：${fetched.pages} 页，splitMode=${fetched.splitMode}，hash=${fetched.contentHash.slice(0, 12)}…`);

  const assetsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-assets-'));
  const tmpArticles = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-articles-'));
  try {
    const result = await processSeries({
      pick: { title: '艾尔登法环', series: 'elden-ring', steamAppid: 1245620, gameSlug: '' },
      fetched: { ...fetched, channelLabel: '游民星空' },
      meta: {},
      assets: DEMO_ASSETS,
      deps: { download: makeFakeDownloader(), assetsDir, clean: {} },
    });

    log(`[demo] 清洗结果：`);
    for (const block of result.cleaned ?? []) {
      log(`  p${block.page}｜${block.title}｜${block.textLength} 字｜h2×${block.headingCount}`);
    }
    for (const image of result.images ?? []) {
      log(`[demo] 配图 ${image.role} → p${image.page}｜${path.basename(image.file)}｜${image.bytes} 字节`);
    }

    const gate = result.metrics ?? {};
    log(
      `[demo] 质量门：totalChars=${gate.totalChars} minPageChars=${gate.minPageChars} h2=${gate.totalH2} images=${gate.imageCount} page1HasCover=${gate.page1HasCover}`,
    );
    log(`[demo] 门禁结论：${result.ok ? '通过' : `跳过（${result.reasons?.join('；') ?? '未知原因'}）`}`);

    if (result.ok) {
      const files = await writePages(result.pages, { dir: tmpArticles });
      log(`[demo] 组装稿件 ${result.pages.length} 页：`);
      for (const page of result.pages) {
        log(`  - ${page.file}（page=${page.frontmatter.page}，sourceLine=${page.frontmatter.sourceLine}）`);
      }
      log(`[demo] 临时目录试写成功：${files.map((file) => path.basename(file)).join(', ')}`);
      for (const page of result.pages) {
        const body = page.output ?? '';
        if (!body.startsWith('---') || !body.includes('desk: "guides"')) {
          throw new Error(`${page.file} frontmatter 不完整`);
        }
      }
    }
    log('[demo] 仓库文件未写入（图与稿件都在系统临时目录，演示结束即清理）');
    return result;
  } finally {
    await fs.rm(assetsDir, { recursive: true, force: true }).catch(() => {});
    await fs.rm(tmpArticles, { recursive: true, force: true }).catch(() => {});
  }
}
