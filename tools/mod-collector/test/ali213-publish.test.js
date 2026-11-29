import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { run } from '../src/index.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'ali213', name), 'utf8');

const gameIndex = [
  { slug: 'game-sekiro-shadows-die-twice', title: '只狼：影逝二度', subtitle: 'Sekiro: Shadows Die Twice' },
];

const png = (color) =>
  sharp({ create: { width: 1280, height: 720, channels: 3, background: color } }).png().toBuffer();

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-ali213-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dirs = {
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
  };
  const listHtml = await fixture('list.html');
  const detailHtml = await fixture('detail.html');
  const deps = {
    source: { id: 'ali213', name: '游侠网', adapter: 'ali213' },
    gameIndex,
    aliases: {},
    window: 5,
    limit: 10,
    fetchText: async (url) => {
      if (url.includes('class16_1.html')) return listHtml;
      if (url.includes('/showpatch/')) return detailHtml;
      return '';
    },
    download: async (url) => png(url.includes('cover') || url.includes('logo') ? '#336699' : '#993366'),
    sleep: async () => {},
    stdout: () => {},
    today: '2026-11-29',
    ...dirs,
  };
  return { dirs, deps };
}

test('游侠候选端到端发布：文章、图片、state 同批落盘', async (t) => {
  const { dirs, deps } = await setup(t);
  const { result } = await run(deps);
  assert.equal(result.added, 1);
  assert.equal(result.failed, 0);
  const articles = (await fs.readdir(dirs.articlesDir)).filter((name) => name.endsWith('.md'));
  assert.equal(articles.length, 1);
  assert.match(articles[0], /^mod-.*31789\.md$/);
  const markdown = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  assert.match(markdown, /desk: 'mods'/);
  assert.match(markdown, /game: "game-sekiro-shadows-die-twice"/);
  assert.match(markdown, /sourceName: "游侠网"/);
  assert.match(markdown, /modAuthor: "zipzip133"/);
  assert.match(markdown, /"type":"page"/);
  const assets = await fs.readdir(path.join(dirs.assetsDir, articles[0].slice(0, -3)));
  assert.ok(assets.includes('cover.webp'));
  const state = JSON.parse(await fs.readFile(dirs.stateFile, 'utf8'));
  const record = state.mods['game-sekiro-shadows-die-twice|31789'];
  assert.equal(record.slug, articles[0].slice(0, -3));
  assert.equal(record.publishedAt, '2026-11-29');
});

test('重复运行不重复发布，内容未变记为 unchanged', async (t) => {
  const { dirs, deps } = await setup(t);
  const first = await run(deps);
  assert.equal(first.result.added, 1);
  const articles = (await fs.readdir(dirs.articlesDir)).filter((name) => name.endsWith('.md'));
  const before = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  const second = await run(deps);
  assert.equal(second.result.added, 0);
  assert.equal(second.result.unchanged, 1);
  assert.equal((await fs.readdir(dirs.articlesDir)).length, 1);
  assert.equal(await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8'), before);
});
