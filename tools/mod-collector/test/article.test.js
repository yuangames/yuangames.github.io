import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { renderModArticle, writeArticle, slugify } from '../src/article.js';

const mod = (overrides = {}) => ({
  title: '任务经验与金币奖励倍率',
  deck: '调整《巫师3：狂猎》的任务经验与金币奖励倍率。',
  game: 'game-witcher-3-wild-hunt-remastered',
  gameTitle: '巫师3：狂猎 — 重制版',
  modAuthor: 'A100N',
  sourceName: '3DM MOD站',
  sourceUrl: 'https://mod.3dmgame.com/mod/261926',
  modVersion: '1.6',
  sourceUpdatedAt: '2026-11-29',
  downloadLinks: [
    { type: 'netdisk', label: '迅雷网盘', url: 'https://pan.xunlei.com/s/abc', code: '83y6', size: '0.03MB', version: '1.6' },
    { type: 'page', label: '本地下载', url: 'https://dmod.3dmgame.com/a.zip' },
  ],
  descriptionParagraphs: ['调整任务奖励数值。', '支持游戏内设置。'],
  descriptionSourceUrl: 'https://mod.3dmgame.com/mod/261926',
  coverAlt: '巫师3：狂猎 — 重制版模组《任务经验与金币奖励倍率》封面图',
  screenshots: ['shot-1.webp'],
  screenshotAlts: ['巫师3：狂猎 — 重制版模组截图 1'],
  ...overrides,
});

test('slugify 生成小写 kebab-case 并带回退', () => {
  assert.equal(slugify('巫师：狂猎'), '');
  assert.equal(slugify('Factorio Rewards', 'fallback'), 'factorio-rewards');
});

test('frontmatter 含必填字段、mods 栏目与 yuangames-mods byline', () => {
  const markdown = renderModArticle({ mod: mod(), slug: 'mod-witcher-3-261926', date: '2026-11-29' });
  assert.match(markdown, /^---\n/);
  assert.match(markdown, /title: "任务经验与金币奖励倍率"/);
  assert.match(markdown, /deck: "调整《巫师3：狂猎》的任务经验与金币奖励倍率。"/);
  assert.match(markdown, /desk: 'mods'/);
  assert.match(markdown, /byline: \['yuangames-mods'\]/);
  assert.match(markdown, /hero: '\.\.\/\.\.\/assets\/mods\/mod-witcher-3-261926\/cover\.webp'/);
  assert.match(markdown, /game: "game-witcher-3-wild-hunt-remastered"/);
  assert.match(markdown, /modAuthor: "A100N"/);
  assert.match(markdown, /sourceName: "3DM MOD站"/);
  assert.match(markdown, /sourceUrl: "https:\/\/mod\.3dmgame\.com\/mod\/261926"/);
  assert.match(markdown, /descriptionSourceUrl: "https:\/\/mod\.3dmgame\.com\/mod\/261926"/);
  assert.match(markdown, /downloadLinks: /);
  assert.match(markdown, /"type":"netdisk"/);
  assert.match(markdown, /images: /);
  assert.match(markdown, /screenshotAlts/);
});

test('可选字段缺失时不写进 frontmatter', () => {
  const markdown = renderModArticle({
    mod: mod({ modVersion: '', sourceUpdatedAt: '', screenshots: [], screenshotAlts: [] }),
    slug: 'mod-witcher-3-261926',
    date: '2026-11-29',
  });
  assert.ok(!markdown.includes('modVersion:'));
  assert.ok(!markdown.includes('sourceUpdatedAt:'));
  assert.match(markdown, /images: \{"screenshots":\[\],"screenshotAlts":\[\]\}/);
});

test('writeArticle 原子写入并可读回', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-article-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = await writeArticle('mod-x', '---\ntitle: "x"\n---\n', { articlesDir: dir });
  assert.equal(path.basename(file), 'mod-x.md');
  assert.equal(await fs.readFile(file, 'utf8'), '---\ntitle: "x"\n---\n');
});

test('writeArticle 失败时清理临时文件', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-article-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const failing = async () => { throw new Error('disk full'); };
  await assert.rejects(writeArticle('mod-x', 'body', { articlesDir: dir, writeFile: failing }), /disk full/);
  assert.deepEqual(await fs.readdir(dir), []);
});
