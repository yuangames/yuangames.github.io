// 质量门：全系列硬指标，任一门禁不过就整系列跳过（调用方不得落盘半成品）。
// --force 命中时绕过全部门槛，只标记 forced，不伪造指标。
import { config } from './config.js';
import { findResidualNoise } from './filters.js';
import { countChars, countH2 } from './clean.js';
import { validateFrontmatter } from './article.js';

/**
 * 剥掉可能的「资料来源」行再量字数。来源行现在只由 frontmatter 的 sourceLine 渲染，
 * 正文不再手写；这里保留兼容，是为了不把历史遗留或外部喂进来的残留行误计入正文字数。
 */
const bodyWithoutSourceLine = (page) =>
  String(page.markdown ?? '')
    .split('\n')
    .filter((line) => !/^资料来源[：:]/.test(line.trim()))
    .join('\n');

/** 从最终 Markdown 正文重算字数与 h2（图片行不计入字数）。 */
export function measurePages(pages) {
  const measured = pages.map((page) => ({
    page: page.page,
    chars: countChars(bodyWithoutSourceLine(page)),
    h2: countH2(String(page.markdown ?? '').replace(/!\[[^\]]*\]\([^)]*\)\n?/g, '')),
  }));
  return {
    measured,
    totalChars: measured.reduce((sum, item) => sum + item.chars, 0),
    minPageChars: measured.length ? Math.min(...measured.map((item) => item.chars)) : 0,
    totalH2: measured.reduce((sum, item) => sum + item.h2, 0),
  };
}

/**
 * @param {object} params
 * @param {Array} params.pages 组装好的页面（含 frontmatter / markdown）
 * @param {Array} params.images 本系列全部图（含封面；封面须标 page=1）
 * @param {boolean} [params.forced] --force 命中
 */
export function evaluateGates({ pages = [], images = [], forced = false }) {
  const q = config.quality;
  const metrics = {
    totalChars: 0,
    minPageChars: 0,
    totalH2: 0,
    imageCount: images.length,
    page1HasCover: false,
    residualHits: [],
    frontmatterIssues: [],
    ...measurePages(pages),
  };

  if (forced) {
    return { ok: true, forced: true, reasons: [], metrics };
  }

  const reasons = [];
  if (!pages.length) reasons.push('没有任何可发布页面');
  if (metrics.totalChars < q.totalChars) {
    reasons.push(`全系列正文合计 ${metrics.totalChars} 字，低于 ${q.totalChars} 字`);
  }
  if (pages.length && metrics.minPageChars < q.minPageChars) {
    reasons.push(`最短的单页只有 ${metrics.minPageChars} 字，低于 ${q.minPageChars} 字`);
  }
  if (metrics.totalH2 < q.minHeadings) {
    reasons.push(`全系列 h2 分节 ${metrics.totalH2} 个，少于 ${q.minHeadings} 个`);
  }
  if (images.length < q.minImages) {
    reasons.push(`全系列配图 ${images.length} 张，少于 ${q.minImages} 张`);
  }
  metrics.page1HasCover = images.some((image) => image.role === 'cover' && image.page === 1);
  if (images.length > 0 && !metrics.page1HasCover) {
    reasons.push('第 1 页缺少封面');
  }

  // 残留站名/外链/水印：逐页扫。来源行只走 frontmatter.sourceLine 渲染，正文里本就不该有；
  // bodyWithoutSourceLine 只是兼容旧稿，命中残留即按噪声报出，不另开白名单。
  const hits = new Set();
  for (const page of pages) {
    for (const hit of findResidualNoise(bodyWithoutSourceLine(page))) hits.add(hit);
  }
  metrics.residualHits = [...hits];
  if (metrics.residualHits.length) {
    reasons.push(`正文仍有残留噪声：${metrics.residualHits.join('、')}`);
  }

  const fmIssues = [];
  for (const page of pages) {
    for (const issue of validateFrontmatter(page.frontmatter)) {
      fmIssues.push(`第 ${page.page} 页 ${issue}`);
    }
  }
  metrics.frontmatterIssues = fmIssues;
  if (fmIssues.length) reasons.push(`frontmatter 未通过 schema：${fmIssues.join('；')}`);

  return { ok: reasons.length === 0, forced: false, reasons, metrics };
}
