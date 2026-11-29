import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { run } from '../src/index.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'playerpower', name), 'utf8');
const jsonFixture = async (name) => JSON.parse(await fixture(name));

const gameIndex = [
  { slug: 'game-no-mans-sky', title: "No Man's Sky 无人深空" },
];

const png = (color) =>
  sharp({ create: { width: 1280, height: 720, channels: 3, background: color } }).png().toBuffer();

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-playerpower-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dirs = {
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
  };
  const listPayload = await jsonFixture('list.json');
  const detailPayload = await jsonFixture('detail.json');
  const deps = {
    source: { id: 'playerpower', name: '玩家动力', adapter: 'playerpower' },
    gameIndex,
    aliases: { 无人深空: 'game-no-mans-sky' },
    window: 1,
    perGameWindow: 1,
    limit: 10,
    fetchJson: async (url) => {
      if (url.includes('/search/suggestions/games')) return jsonFixture('suggestions.json');
      if (url.includes('/mods?current=')) return listPayload;
      if (url.includes('/games/636/mods')) return jsonFixture('game-mods.json');
      const detail = /\/mods\/(\d+)$/.exec(url);
      if (detail) {
        if (detail[1] === '180053') return detailPayload;
        const item = listPayload.result.data.find((entry) => String(entry.id) === detail[1]);
        return {
          code: 200,
          message: 'ok',
          result: {
            id: Number(detail[1]),
            name: item?.name ?? '未匹配候选',
            cover: item?.cover ?? '',
            postTime: item?.updatedTime ?? 0,
            updatedTime: item?.updatedTime ?? 0,
            content: '<p>列表简介</p>',
            mainVersion: { name: '1.0', size: item?.size ?? 1024 },
            game: { id: item?.game?.id ?? 0, name: item?.game?.name ?? '未收录游戏' },
            author: { nickname: item?.author?.nickname ?? '测试作者' },
          },
        };
      }
      throw new Error(`未预期的请求：${url}`);
    },
    fetchText: async () => '',
    download: async (url) => png(url.includes('mod/') ? '#336699' : '#993366'),
    sleep: async () => {},
    stdout: () => {},
    today: '2026-11-29',
    ...dirs,
  };
  return { dirs, deps };
}

test('玩家动力候选端到端发布：文章、图片、state 同批落盘', async (t) => {
  const { dirs, deps } = await setup(t);
  const { result, report } = await run(deps);
  assert.equal(result.added, 1);
  assert.equal(result.failed, 0);
  assert.equal(report.associated, 1);
  const articles = (await fs.readdir(dirs.articlesDir)).filter((name) => name.endsWith('.md'));
  assert.equal(articles.length, 1);
  assert.match(articles[0], /^mod-no-mans-sky-180053\.md$/);
  const markdown = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  assert.match(markdown, /desk: 'mods'/);
  assert.match(markdown, /game: "game-no-mans-sky"/);
  assert.match(markdown, /sourceName: "玩家动力"/);
  assert.match(markdown, /modAuthor: "陶沐谦"/);
  assert.match(markdown, /"type":"page"/);
  assert.match(markdown, /https:\/\/www\.wanjiadongli\.com\/mods\/180053/);
  assert.match(markdown, /reshader/);
  const assets = await fs.readdir(path.join(dirs.assetsDir, articles[0].slice(0, -3)));
  assert.ok(assets.includes('cover.webp'));
  assert.equal(assets.filter((name) => name.startsWith('shot-')).length, 4);
  const state = JSON.parse(await fs.readFile(dirs.stateFile, 'utf8'));
  const record = state.mods['game-no-mans-sky|180053'];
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
