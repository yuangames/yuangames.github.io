// 组装与落盘测试：frontmatter 字段齐备、页码连续、slug 合法、来源行纯文本、写盘回滚。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  assembleSeries,
  validateFrontmatter,
  writePages,
  pageSlug,
  renderPageMarkdown,
  relativeFromArticles,
} from '../src/article.js';
import { GuideWriteError } from '../src/errors.js';
import { config } from '../src/config.js';

const series = 'elden-ring';
const coverFile = path.join(config.paths.assets, series, 'cover.webp');
const shotFile = (n) => path.join(config.paths.assets, series, `shot-${n}.webp`);

const cleaned = [
  { page: 1, title: '序章', markdown: '开篇介绍。\n\n## 序章 开局\n\n第一段。', textLength: 500, headingCount: 1 },
  { page: 2, title: '第一章', markdown: '## 第一章 城寨\n\n第二段。', textLength: 600, headingCount: 1 },
  { page: 3, title: '', markdown: '## 第二章 湖区\n\n第三段。', textLength: 700, headingCount: 1 },
];

const images = [
  { role: 'cover', file: coverFile, page: 1 },
  { role: 'shot-1', file: shotFile(1), page: 1 },
  { role: 'shot-2', file: shotFile(2), page: 2 },
  { role: 'shot-3', file: shotFile(3), page: 3 },
];

const meta = {
  nameEn: 'Elden Ring',
  developer: 'FromSoftware',
  publisher: 'Bandai Namco',
  releaseDate: '2022-02-25',
  genres: ['动作', '角色扮演'],
  platforms: ['Windows'],
};

function build(overrides = {}) {
  return assembleSeries({
    pick: { title: '艾尔登法环', series, steamAppid: 1245620, gameSlug: '' },
    channelLabel: '游民星空',
    cleaned,
    images,
    meta,
    content: {},
    ...overrides,
  });
}

test('pageSlug 与 01 路由一致：第 1 页 <series>，续页 <series>-<n>', () => {
  assert.equal(pageSlug(series, 1), 'elden-ring');
  assert.equal(pageSlug(series, 2), 'elden-ring-2');
  assert.equal(pageSlug(series, 7), 'elden-ring-7');
});

test('frontmatter 字段齐备：desk/byline/format/series/page/sourceLine/heroCredit', () => {
  const { pages } = build();
  assert.deepEqual(
    pages.map((page) => page.slug),
    ['elden-ring', 'elden-ring-2', 'elden-ring-3'],
  );
  for (const page of pages) {
    const fm = page.frontmatter;
    assert.equal(fm.desk, 'guides');
    assert.deepEqual(fm.byline, ['yuangames-games']);
    assert.equal(fm.format, 'report');
    assert.equal(fm.series, series);
    assert.ok(Number.isInteger(fm.page) && fm.page > 0);
    assert.equal(fm.sourceLine, '资料来源：游民星空');
    assert.equal(fm.heroCredit, '实机画面 · 本站整理');
    assert.ok(!/https?:\/\//.test(fm.heroCredit));
    assert.deepEqual(validateFrontmatter(fm), []);
    // 文件名与页码一一对应、连续。
    assert.equal(page.file, `${fm.series}${fm.page === 1 ? '' : `-${fm.page}`}.md`);
  }
});

test('回填 GameMeta 并自动生成 Steam 商店链接', () => {
  const { pages } = build();
  const fm = pages[0].frontmatter;
  assert.equal(fm.subtitle, 'Elden Ring');
  assert.equal(fm.developer, 'FromSoftware');
  assert.equal(fm.publisher, 'Bandai Namco');
  assert.equal(fm.releaseDate, '2022-02-25');
  assert.deepEqual(fm.genres, ['动作', '角色扮演']);
  assert.deepEqual(fm.platforms, ['Windows']);
  assert.deepEqual(fm.storeLinks, [
    { label: 'Steam 商店页', href: 'https://store.steampowered.com/app/1245620/?l=schinese' },
  ]);
  assert.ok(!/gamersky|3dmgame/i.test(JSON.stringify(fm)));
});

test('hero 为相对图片路径；来源行只走 frontmatter，正文不手写', () => {
  const { pages } = build();
  for (const page of pages) {
    assert.equal(page.frontmatter.hero, '../../assets/guides/elden-ring/cover.webp');
    assert.equal(page.frontmatter.sourceLine, '资料来源：游民星空');
    // 正文里不应再出现「资料来源」，渲染由 ArticleView.astro 依据 sourceLine 完成。
    assert.equal((page.markdown.match(/资料来源/g) ?? []).length, 0);
    assert.ok(!/\[.*\]\(http/.test(page.markdown));
    assert.ok(page.output.startsWith('---'));
    assert.match(page.output, /desk: "guides"/);
  }
});

test('每页携带 sourceUrl 与 splitMode，供 state.pages[] 溯源', () => {
  const cleanedWithSource = cleaned.map((block, index) => ({
    ...block,
    sourceUrl: `https://gamersky.com/a_${index + 1}.shtml`,
  }));
  const { pages } = assembleSeries({
    pick: { title: '艾尔登法环', series, steamAppid: 1245620, gameSlug: '' },
    channelLabel: '游民星空',
    cleaned: cleanedWithSource,
    images,
    meta,
    content: {},
    splitMode: 'source-page',
  });
  assert.deepEqual(pages.map((page) => page.splitMode), ['source-page', 'source-page', 'source-page']);
  assert.deepEqual(
    pages.map((page) => page.sourceUrl),
    cleanedWithSource.map((block) => block.sourceUrl),
  );
});

test('--force 且官方素材不可用：占位封面的 heroAlt 如实说明', () => {
  const placeholderCover = { role: 'cover', placeholder: true, file: path.join(config.paths.assets, series, 'placeholder.webp') };
  const { pages } = assembleSeries({
    pick: { title: '艾尔登法环', series, steamAppid: 1245620, gameSlug: '' },
    channelLabel: '游民星空',
    cleaned,
    images: [placeholderCover],
    meta,
    content: {},
  });
  assert.match(pages[0].frontmatter.heroAlt, /本系列暂无官方素材/);
  assert.match(pages[0].markdown, /本系列暂无官方素材/);
});

test('正文插图引用本地图，且配图不重复占位', () => {
  const { pages } = build();
  const body = pages.map((page) => page.markdown).join('\n');
  assert.ok(body.includes('](../../assets/guides/elden-ring/shot-1.webp)'));
  assert.ok(body.includes('](../../assets/guides/elden-ring/shot-3.webp)'));
  assert.ok(!body.includes('cover.webp)'), '封面只作 hero，不在正文重复出现');
});

test('分节标题规范化只在数量一致时逐条替换', () => {
  const replaced = build({ content: { headingsByPage: { 1: ['开局路线'], 2: ['城寨攻防'], 3: ['湖区探索'] } } });
  assert.match(replaced.pages[0].markdown, /^## 开局路线$/m);
  assert.doesNotMatch(replaced.pages[0].markdown, /序章 开局/);

  // 数量对不上：整体丢弃，保留原题。
  const kept = build({ content: { headingsByPage: { 1: ['多给一条', '再多一条'] } } });
  assert.match(kept.pages[0].markdown, /^## 序章 开局$/m);
});

test('LLM 元数据落到 deck/tags/heroAlt', () => {
  const { pages } = build({
    content: { deck: '自定义导语', tags: ['魂系', '开放世界'], heroAlt: '封面替代文本' },
  });
  assert.equal(pages[0].frontmatter.deck, '自定义导语');
  assert.ok(pages[0].frontmatter.tags.includes('魂系'));
  assert.equal(pages[0].frontmatter.heroAlt, '封面替代文本');
});

test('validateFrontmatter 逐字段拒绝非法值', () => {
  const good = build().pages[0].frontmatter;
  assert.deepEqual(validateFrontmatter(good), []);
  assert.ok(validateFrontmatter({ ...good, desk: 'news' }).some((i) => i.includes('desk')));
  assert.ok(validateFrontmatter({ ...good, byline: [] }).length > 0);
  assert.ok(validateFrontmatter({ ...good, page: 0 }).some((i) => i.includes('page')));
  assert.ok(validateFrontmatter({ ...good, format: 'longread' }).length > 0);
  assert.ok(validateFrontmatter({ ...good, sourceLine: '资料来源：https://x.com' }).some((i) => i.includes('sourceLine')));
  assert.ok(validateFrontmatter({ ...good, series: 'Bad Slug' }).length > 0);
  assert.ok(validateFrontmatter({ ...good, series: 'guide-elden-ring' }).some((i) => i.includes('series')));
  assert.ok(validateFrontmatter({ ...good, hero: 'https://cdn/x.webp' }).some((i) => i.includes('hero')));
});

test('relativeFromArticles 使用正斜杠', () => {
  assert.equal(relativeFromArticles(coverFile), '../../assets/guides/elden-ring/cover.webp');
});

test('renderPageMarkdown 输出可解析的 YAML 头', () => {
  const text = renderPageMarkdown({ frontmatter: build().pages[0].frontmatter, markdown: '正文' });
  const end = text.indexOf('\n---', 3);
  assert.ok(text.startsWith('---'));
  assert.ok(end > 0);
  assert.match(text.slice(end), /\n\n正文\n$/);
});

test('writePages 顺序写盘；中途失败回滚已写页面', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-articles-'));
  try {
    const pages = build().pages.map((page) => ({ ...page }));
    // 让第 2 页的写入必然失败（同名目录占据文件路径）。
    await fs.mkdir(path.join(dir, 'elden-ring-2.md'));
    await assert.rejects(writePages(pages, { dir }), GuideWriteError);
    const leftovers = await fs.readdir(dir);
    assert.ok(!leftovers.includes('elden-ring.md'), '第 1 页应被回滚删除');
    assert.ok(leftovers.includes('elden-ring-2.md'), '失败点本身保留（是既有目录）');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('writePages 成功时全部落盘', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-articles-'));
  try {
    const files = await writePages(build().pages, { dir });
    assert.equal(files.length, 3);
    for (const file of files) {
      const text = await fs.readFile(file, 'utf8');
      assert.match(text, /^---/);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
