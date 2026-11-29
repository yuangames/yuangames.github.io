import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameIndex, matchGame, normalizeName } from '../src/games.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const articlesDir = path.join(here, 'fixtures', 'articles');
const aliases = {
  恐怖黎明: 'game-grim-dawn',
  边缘世界环世界: 'game-rimworld',
};

test('名称归一化去空白、标点与书名号并转小写', () => {
  assert.equal(normalizeName(' 巫师3：狂猎 '), normalizeName('巫师3:狂猎'));
  assert.equal(normalizeName('《传说之下》'), '传说之下');
  assert.equal(normalizeName('No Man\'s Sky'), 'nomanssky');
});

test('从 game-*.md 读取标题与副标题索引', async () => {
  const index = await loadGameIndex(articlesDir);
  const slugs = index.map((game) => game.slug).sort();
  assert.ok(slugs.includes('game-witcher-3-wild-hunt-remastered'));
  assert.ok(slugs.includes('game-no-mans-sky'));
  const witcher = index.find((game) => game.slug === 'game-witcher-3-wild-hunt-remastered');
  assert.equal(witcher.title, '巫师3：狂猎 — 重制版');
  assert.equal(witcher.subtitle, 'The Witcher 3: Wild Hunt - Remastered');
});

test('中文标题精确匹配已收录游戏', async () => {
  const index = await loadGameIndex(articlesDir);
  const match = matchGame({ gameName: '无人深空', gameEname: 'No Man\'s Sky' }, index, aliases);
  assert.equal(match.slug, 'game-no-mans-sky');
  assert.equal(match.matchedBy, 'exact');
});

test('英文副标题精确匹配已收录游戏', async () => {
  const index = await loadGameIndex(articlesDir);
  const match = matchGame({ gameName: '邪恶黎明', gameEname: 'Grim Dawn' }, index, aliases);
  assert.equal(match.slug, 'game-grim-dawn');
  assert.equal(match.matchedBy, 'exact');
});

test('别名兜底匹配来源站命名差异', async () => {
  const index = await loadGameIndex(articlesDir);
  const match = matchGame({ gameName: '恐怖黎明', gameEname: '' }, index, aliases);
  assert.equal(match.slug, 'game-grim-dawn');
  assert.equal(match.matchedBy, 'alias');
});

test('重制版后缀按基础名匹配并标注 matchedBy', async () => {
  const index = await loadGameIndex(articlesDir);
  const match = matchGame({ gameName: '巫师3：狂猎', gameEname: 'The Witcher 3: Wild Hunt' }, index, aliases);
  assert.equal(match.slug, 'game-witcher-3-wild-hunt-remastered');
  assert.equal(match.matchedBy, 'base-name');
});

test('系列续作不被基础名误匹配', async () => {
  const index = await loadGameIndex(articlesDir);
  const match = matchGame({ gameName: '永恒之柱', gameEname: 'Pillars of Eternity' }, index, aliases);
  assert.equal(match, null);
});

test('同名重复条目标记 ambiguous 并返回首个 slug', async () => {
  const index = await loadGameIndex(articlesDir);
  const match = matchGame({ gameName: '缺氧', gameEname: 'Oxygen Not Included' }, index, aliases);
  assert.equal(match.ambiguous, true);
  assert.ok(match.slug.startsWith('game-oxygen-not-included'));
});

test('无法关联的游戏返回 null', async () => {
  const index = await loadGameIndex(articlesDir);
  assert.equal(matchGame({ gameName: '辐射4', gameEname: 'Fallout 4' }, index, aliases), null);
});
