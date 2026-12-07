// 质量门测试：每条阈值都能独立触发拒绝，--force 能整体绕过。
import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluateGates, measurePages } from '../src/gates.js';
import { config } from '../src/config.js';

const CHARS = (n) => '测'.repeat(n);

const baseFm = (page) => ({
  title: 'T',
  deck: 'D',
  desk: 'guides',
  byline: ['yuangames-games'],
  date: '2026-11-28',
  hero: '../../assets/guides/x/cover.webp',
  heroAlt: 'alt',
  heroCredit: '实机画面 · 本站整理',
  heroFocus: 'center',
  format: 'report',
  featured: false,
  series: 'x-series',
  page,
  sourceLine: '资料来源：游民星空',
});

function makePage(page, { chars = 600, h2 = 1, markdown, fm } = {}) {
  const headings = Array.from({ length: h2 }, (_, i) => `## 第 ${page}-${i + 1} 节`).join('\n\n');
  return {
    page,
    slug: page === 1 ? 'x-series' : `x-series-${page}`,
    markdown: markdown ?? `${headings}\n\n${CHARS(chars)}`,
    frontmatter: fm ?? baseFm(page),
  };
}

const shotImages = (count) =>
  Array.from({ length: count }, (_, index) => ({ role: `shot-${index + 1}`, page: (index % 7) + 1 }));

const coverImage = { role: 'cover', page: 1 };

function passingPages() {
  return Array.from({ length: 7 }, (_, index) => makePage(index + 1));
}

function passingImages() {
  return [coverImage, ...shotImages(8)];
}

test('全部门禁通过时放行', () => {
  const gate = evaluateGates({ pages: passingPages(), images: passingImages() });
  assert.equal(gate.ok, true);
  assert.deepEqual(gate.reasons, []);
  assert.equal(gate.metrics.page1HasCover, true);
  assert.ok(gate.metrics.totalChars >= 3000);
  assert.ok(gate.metrics.minPageChars >= 400);
  assert.ok(gate.metrics.totalH2 >= 5);
  assert.ok(gate.metrics.imageCount >= 8);
});

test('默认阈值放宽：极短正文与零 h2 也能放行', () => {
  const gate = evaluateGates({ pages: [makePage(1, { chars: 20, h2: 0 })], images: [coverImage] });
  assert.equal(gate.ok, true, gate.reasons.join('；'));
});

test('阈值仍可通过配置抬升：单页字数低于自定下限时拒绝', (t) => {
  const saved = config.quality.minPageChars;
  config.quality.minPageChars = 500;
  t.after(() => { config.quality.minPageChars = saved; });
  const pages = [...passingPages().slice(0, 6), makePage(7, { chars: 300 })];
  const gate = evaluateGates({ pages, images: passingImages() });
  assert.equal(gate.ok, false);
  assert.ok(gate.reasons.some((r) => r.includes('低于 500')), gate.reasons.join('；'));
});

test('过短页已在切分阶段并入相邻页时，门禁按合并结果放行', () => {
  // 两个短页（各 300 字）合并成第 1 页（600 字），其余保持达标。
  const merged = Array.from({ length: 6 }, (_, i) => makePage(i + 1));
  const gate = evaluateGates({ pages: merged, images: [coverImage, ...shotImages(8)] });
  assert.equal(gate.ok, true, gate.reasons.join('；'));
});

test('阈值仍可通过配置抬升：h2 分节不足时拒绝', (t) => {
  const saved = config.quality.minHeadings;
  config.quality.minHeadings = 5;
  t.after(() => { config.quality.minHeadings = saved; });
  const pages = Array.from({ length: 6 }, (_, i) => makePage(i + 1, { chars: 700, h2: 0 }));
  const gate = evaluateGates({ pages, images: passingImages() });
  assert.equal(gate.ok, false);
  assert.ok(gate.reasons.some((r) => r.includes('h2 分节')), gate.reasons.join('；'));
});

test('默认只要求至少一张图：仅封面可放行，完全没有图才拒绝', () => {
  const pass = evaluateGates({ pages: passingPages(), images: [coverImage] });
  assert.equal(pass.ok, true, pass.reasons.join('；'));
  const fail = evaluateGates({ pages: passingPages(), images: [] });
  assert.equal(fail.ok, false);
  assert.ok(fail.reasons.some((r) => r.includes('少于 1')), fail.reasons.join('；'));
});

test('第 1 页缺少封面 → 拒绝', () => {
  const images = [{ role: 'cover', page: 2 }, ...shotImages(8)];
  const gate = evaluateGates({ pages: passingPages(), images });
  assert.equal(gate.ok, false);
  assert.ok(gate.reasons.some((r) => r.includes('第 1 页缺少封面')), gate.reasons.join('；'));
  assert.equal(gate.metrics.page1HasCover, false);
});

test('残留站名 / 外链 / 水印 → 拒绝；文末来源行是合法白名单', () => {
  const station = makePage(1, { markdown: `## 第一节\n\n${CHARS(600)}\n\n来源：游民星空报道` });
  const link = makePage(2, { markdown: `## 第二节\n\n${CHARS(600)}\n\n详见 https://example.com/gl` });
  const watermark = makePage(3, { markdown: `## 第三节\n\n${CHARS(600)}\n\n责任编辑：张三` });
  const pages = [station, link, watermark, ...passingPages().slice(3)];
  const gate = evaluateGates({ pages, images: passingImages() });
  assert.equal(gate.ok, false);
  for (const fragment of ['站名', '水印/外链', '责任编辑']) {
    assert.ok(gate.metrics.residualHits.join('、').includes(fragment), gate.metrics.residualHits.join('、'));
  }
  // 正常来源行不应误报。
  assert.ok(!evaluateGates({ pages: passingPages(), images: passingImages() }).reasons.length);
});

test('frontmatter 未通过 schema → 拒绝', () => {
  const bad = makePage(1, { fm: { ...baseFm(1), desk: 'news' } });
  const gate = evaluateGates({ pages: [bad, ...passingPages().slice(1)], images: passingImages() });
  assert.equal(gate.ok, false);
  assert.ok(gate.reasons.some((r) => r.includes('schema')), gate.reasons.join('；'));
});

test('--force 绕过全部门槛并标记 forced', () => {
  const gate = evaluateGates({
    pages: [makePage(1, { chars: 50, h2: 0 })],
    images: [],
    forced: true,
  });
  assert.equal(gate.ok, true);
  assert.equal(gate.forced, true);
  assert.deepEqual(gate.reasons, []);
  // 指标仍如实统计，不因 force 伪造。
  assert.equal(gate.metrics.imageCount, 0);
  assert.ok(gate.metrics.totalChars < 3000);
});

test('measurePages 排除图片行与来源行', () => {
  const pages = [
    makePage(1, { markdown: `## 甲\n\n${CHARS(300)}\n\n![实机画面](../../assets/guides/x/shot-1.webp)\n\n资料来源：游民星空` }),
  ];
  const measured = measurePages(pages);
  // 300 字正文 + 1 个 h2 标题文字「甲」；图片行与来源行都被排除。
  assert.equal(measured.totalChars, 301);
  assert.equal(measured.totalH2, 1);
});
