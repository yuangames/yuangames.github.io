import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { run } from '../src/index.js';

const here = import.meta.dirname;
const fixture = async (name) => JSON.parse(await fs.readFile(path.join(here, 'fixtures', '3dmgame', name), 'utf8'));

const gameIndex = [
  { slug: 'game-witcher-3-wild-hunt-remastered', title: '巫师3：狂猎 — 重制版', subtitle: 'The Witcher 3: Wild Hunt - Remastered' },
];

const png = (color) =>
  sharp({ create: { width: 1280, height: 720, channels: 3, background: color } }).png().toBuffer();

const gameListPayload = {
  data: { count: 1, data: [{ id: 4, game_name: '巫师3：狂猎', game_ename: 'The Witcher 3: Wild Hunt', game_path: 'TheWitcher3' }] },
};

const modListPayload = (mods) => ({ data: { count: mods.length, mods } });

const listMod = {
  id: 261926,
  mods_title: '【转载】巫师3：狂猎 任务经验与金币奖励倍率',
  game_name: '巫师3：狂猎',
  game_path: 'TheWitcher3',
  user_nickName: 'A100N',
  mods_image_url: '/static/upload/logo/croppedImg_w3.png',
};

async function setup(t, { detail, detailError } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-run-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dirs = {
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
  };
  let detailPayload = detail ?? await fixture('detail.json');
  const calls = { list: 0, games: 0, details: 0, images: 0 };
  const fetchJson = async (url, options = {}) => {
    if (url.endsWith('/api/game/getList')) {
      calls.games += 1;
      return gameListPayload;
    }
    if (url.includes('/api/search/getModlist')) {
      calls.list += 1;
      return modListPayload(options.body?.gameId ? [listMod] : []);
    }
    if (url.includes('/api/mods/')) {
      calls.details += 1;
      if (detailError) throw new Error(detailError);
      return detailPayload;
    }
    throw new Error(`未预期的请求：${url}`);
  };
  const download = async (url) => {
    calls.images += 1;
    if (url.includes('missing')) throw new Error('image 404');
    return png(url.includes('cover') || url.includes('logo') ? '#336699' : '#993366');
  };
  const logs = [];
  const deps = {
    source: { id: '3dmgame', name: '3DM MOD站' },
    gameIndex,
    aliases: {},
    window: 20,
    perGameWindow: 5,
    limit: 10,
    fetchJson,
    download,
    sleep: async () => {},
    stdout: (line) => logs.push(line),
    today: '2026-11-29',
    ...dirs,
  };
  return { dirs, deps, calls, logs, setDetail: (next) => { detailPayload = next; } };
}

const publishedArticles = async (dirs) =>
  (await fs.readdir(dirs.articlesDir).catch(() => [])).filter((name) => name.endsWith('.md'));

test('正式运行发布一条合格 mod：文章、图片、state 同批落盘', async (t) => {
  const { dirs, deps, calls } = await setup(t);
  const { result } = await run(deps);
  assert.equal(result.added, 1);
  assert.equal(result.failed, 0);
  assert.equal(calls.details, 1);
  assert.ok(calls.images >= 3);
  const articles = await publishedArticles(dirs);
  assert.equal(articles.length, 1);
  assert.match(articles[0], /^mod-.*261926\.md$/);
  const markdown = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  assert.match(markdown, /desk: 'mods'/);
  assert.match(markdown, /byline: \['yuangames-mods'\]/);
  assert.match(markdown, /game: "game-witcher-3-wild-hunt-remastered"/);
  const assets = await fs.readdir(path.join(dirs.assetsDir, articles[0].slice(0, -3)));
  assert.ok(assets.includes('cover.webp'));
  const state = JSON.parse(await fs.readFile(dirs.stateFile, 'utf8'));
  const record = Object.values(state.mods)[0];
  assert.equal(record.slug, articles[0].slice(0, -3));
  assert.equal(record.publishedAt, '2026-11-29');
  assert.equal(record.abandonedReason, null);
});

test('重复运行不重复发布，已发布且内容未变时记为 unchanged', async (t) => {
  const { dirs, deps } = await setup(t);
  const first = await run(deps);
  assert.equal(first.result.added, 1);
  const articles = await publishedArticles(dirs);
  const before = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  const second = await run(deps);
  assert.equal(second.result.added, 0);
  assert.equal(second.result.unchanged, 1);
  assert.equal((await publishedArticles(dirs)).length, 1);
  assert.equal(await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8'), before);
});

test('封面与截图都缺失的 mod 被跳过，不落盘半成品', async (t) => {
  const detail = await fixture('detail.json');
  detail.data.mods_image_url = '';
  detail.data.mods_images_url = [];
  const { dirs, deps } = await setup(t, { detail });
  const { result } = await run(deps);
  assert.equal(result.added, 0);
  assert.equal(result.failed, 1);
  assert.deepEqual(await publishedArticles(dirs), []);
  await assert.rejects(fs.access(path.join(dirs.assetsDir, 'mod-x')), /ENOENT/);
});

test('封面缺失但有截图时，用最清晰截图当头图发布', async (t) => {
  const detail = await fixture('detail.json');
  detail.data.mods_image_url = '';
  const { dirs, deps } = await setup(t, { detail });
  const { result } = await run(deps);
  assert.equal(result.added, 1);
  const articles = await publishedArticles(dirs);
  assert.equal(articles.length, 1);
  const markdown = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  assert.match(markdown, /hero: '\.\.\/\.\.\/assets\/[^']+\/cover\.webp'/);
});

test('只有磁力入口的 mod 不收录，并记录重试', async (t) => {
  const detail = await fixture('detail.json');
  detail.data.mods_original_url = '';
  detail.data.mods_resource = [{
    mods_resource_name: '磁力链接',
    mods_resource_url: 'magnet:?xt=urn:btih:abc',
    mods_resource_version: '',
    mods_resource_size: '',
    mods_resource_formart: '磁力',
    mods_resource_latest_version: true,
  }];
  const { dirs, deps } = await setup(t, { detail });
  const { result } = await run(deps);
  assert.equal(result.added, 0);
  assert.equal(result.failed, 1);
  assert.deepEqual(await publishedArticles(dirs), []);
  const state = JSON.parse(await fs.readFile(dirs.stateFile, 'utf8'));
  const key = 'game-witcher-3-wild-hunt-remastered|261926';
  assert.equal(state.retry[key].count, 1);
});

test('缺少作者的 mod 被跳过，保留旧内容并重试', async (t) => {
  const { dirs, deps, setDetail } = await setup(t);
  const first = await run(deps);
  assert.equal(first.result.added, 1);
  const articles = await publishedArticles(dirs);
  const before = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');

  const detail = await fixture('detail.json');
  detail.data.mods_author = '';
  setDetail(detail);
  const retry = await run(deps);
  assert.equal(retry.result.added, 0);
  assert.equal(retry.result.failed, 1);
  assert.equal((await publishedArticles(dirs)).length, 1);
  assert.equal(await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8'), before);
  const state = JSON.parse(await fs.readFile(dirs.stateFile, 'utf8'));
  const key = 'game-witcher-3-wild-hunt-remastered|261926';
  assert.equal(state.mods[key].retries, 1);
});

test('详情抓取失败计入重试，连续三次转放弃', async (t) => {
  const { dirs, deps } = await setup(t, { detailError: '详情 500' });
  const key = 'game-witcher-3-wild-hunt-remastered|261926';
  for (let round = 0; round < 3; round += 1) {
    const { result } = await run(deps);
    assert.equal(result.added, 0);
  }
  const state = JSON.parse(await fs.readFile(dirs.stateFile, 'utf8'));
  assert.equal(state.retry[key], undefined);
  assert.equal(state.abandoned[key].count, 3);
  assert.match(state.abandoned[key].reason, /详情/);
});

test('详情抓取失败且无法关联游戏时用 unknown 键记录', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-detail-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const adapter = {
    collectCandidates: async () => [{ sourceId: 'x1', title: '未关联 mod', url: 'https://source/mod/x1', gameName: '未收录游戏', gameEname: '' }],
    fetchModDetail: async () => { throw new Error('详情 500'); },
  };
  const { state } = await run({
    source: { id: 'custom', name: '自定义源' },
    adapter,
    gameIndex: [],
    aliases: {},
    window: 1,
    fetchJson: async () => { throw new Error('unused'); },
    fetchText: async () => '',
    download: async () => png('#336699'),
    sleep: async () => {},
    stdout: () => {},
    today: '2026-11-29',
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
  });
  assert.equal(state.retry['unknown|x1'].count, 1);
  assert.match(state.retry['unknown|x1'].reason, /详情/);
});

test('dry-run 只出报告，不写文章、图片与 state', async (t) => {
  const { dirs, deps } = await setup(t);
  const { result } = await run({ ...deps, dryRun: true });
  assert.equal(result.added, 0);
  assert.deepEqual(await fs.readdir(dirs.articlesDir).catch(() => []), []);
  await assert.rejects(fs.access(dirs.stateFile), /ENOENT/);
});
