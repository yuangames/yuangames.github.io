import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { run } from '../src/index.js';
import { emptyState } from '../src/state.js';
import {
  normalizeModName,
  normalizeAuthor,
  modMatchKey,
  findMergeTarget,
  createRecordMeta,
  mergeSources,
  mergeDownloadLinks,
  mergeExistingMod,
  compareVersions,
  recordMerge,
  revertMerge,
  buildMergeReview,
} from '../src/merge.js';

const gameIndex = [
  { slug: 'game-the-witcher-3-wild-hunt-remastered', title: '巫师3：狂猎 — 重制版', subtitle: 'The Witcher 3: Wild Hunt - Remastered' },
];

const png = (color) =>
  sharp({ create: { width: 1280, height: 720, channels: 3, background: color } }).png().toBuffer();

test('归一化忽略装饰括号、游戏名前缀与标点', () => {
  const titles = ['巫师3：狂猎', 'The Witcher 3: Wild Hunt'];
  const a = normalizeModName('【转载】巫师3：狂猎 任务经验与金币奖励倍率', { gameTitles: titles });
  const b = normalizeModName('《巫师3：狂猎》任务经验与金币奖励倍率', { gameTitles: titles });
  assert.equal(a, b);
  assert.equal(a, '任务经验与金币奖励倍率');
  assert.equal(normalizeAuthor('A100N'), normalizeAuthor(' a100n '));
  assert.equal(normalizeAuthor('By: 游民星空'), '游民星空');
});

test('名称或作者缺失时不产生匹配键', () => {
  assert.equal(modMatchKey({ game: 'g', title: '', author: 'A100N' }), null);
  assert.equal(modMatchKey({ game: 'g', title: '任务奖励倍率', author: '' }), null);
  assert.equal(modMatchKey({ game: 'g', title: '任务奖励倍率', author: 'A100N' }), 'g|任务奖励倍率|a100n');
});

test('同 URL 下载入口只留一条，旧版本让位给最新版本', () => {
  const existing = [
    { type: 'page', label: '旧版', url: 'https://dmod.3dmgame.com/old.zip', version: '1.5' },
    { type: 'netdisk', label: '网盘', url: 'https://pan.xunlei.com/s/abc', version: '1.6' },
  ];
  const incoming = [
    { type: 'page', label: '旧版', url: 'https://dmod.3dmgame.com/old.zip/', version: '1.7' },
    { type: 'page', label: '游侠下载页', url: 'https://patch.ali213.net/showpatch/31789.html', version: '' },
  ];
  const { links, appended, superseded } = mergeDownloadLinks(existing, incoming);
  assert.equal(links.length, 3);
  const old = links.find((link) => link.url.includes('old.zip'));
  assert.equal(old.version, '1.7');
  assert.equal(appended.length, 1);
  assert.equal(appended[0].url, 'https://patch.ali213.net/showpatch/31789.html');
  assert.equal(superseded.length, 1);
  assert.equal(superseded[0].dropped.version, '1.5');
  assert.equal(compareVersions('1.10', '1.9'), 1);
});

test('来源按 URL 去重，新来源追加在后', () => {
  const existing = [{ name: '3DM MOD站', url: 'https://mod.3dmgame.com/mod/261926' }];
  const incoming = { name: '游侠网', url: 'https://patch.ali213.net/showpatch/31789.html' };
  const { sources, appended, duplicate } = mergeSources(existing, incoming);
  assert.equal(sources.length, 2);
  assert.equal(appended.length, 1);
  assert.equal(duplicate, null);
  const again = mergeSources(sources, incoming);
  assert.equal(again.sources.length, 2);
  assert.equal(again.duplicate.name, '游侠网');
});

test('findMergeTarget 要求同游戏且名称作者都匹配，缺项与已回退记录不参与', async () => {
  const state = emptyState();
  state.mods['game-g|1'] = {
    slug: 'mod-g-1', title: '任务奖励倍率', modAuthor: 'A100N',
    sources: [{ name: '3DM MOD站', url: 'https://3dm/1' }],
    downloadLinks: [], hash: 'x', publishedAt: '2026-11-29', retries: 0, abandonedReason: null,
  };
  const recordMeta = await createRecordMeta(state, path.join(os.tmpdir(), 'does-not-exist'));
  const base = { game: 'game-g', sourceId: '2', gameTitles: [] };
  assert.equal(findMergeTarget(state, recordMeta, { ...base, title: '任务奖励倍率', author: 'a100n' }).key, 'game-g|1');
  assert.equal(findMergeTarget(state, recordMeta, { ...base, title: '任务奖励倍率', author: '' }), null);
  assert.equal(findMergeTarget(state, recordMeta, { ...base, title: '另一个模组', author: 'a100n' }), null);
  assert.equal(findMergeTarget(state, recordMeta, { ...base, game: 'game-h', title: '任务奖励倍率', author: 'a100n' }), null);
  state.mods['game-g|1'].mergeDisabled = true;
  assert.equal(findMergeTarget(state, recordMeta, { ...base, title: '任务奖励倍率', author: 'a100n' }), null);
});

test('mergeExistingMod 缺封面/简介时保留旧内容，URL 保持主来源', () => {
  const recordMeta = new Map([['game-g|1', {
    title: '任务奖励倍率', modAuthor: 'A100N', deck: '旧导语', modVersion: '1.5',
    sourceUpdatedAt: '2026-11-28', sourceUrl: 'https://3dm/1', descriptionSourceUrl: 'https://3dm/1',
    downloadLinks: [{ type: 'page', label: '旧版', url: 'https://3dm/old.zip', version: '1.5' }],
    descriptionParagraphs: ['旧简介'], screenshots: [], sources: [{ name: '3DM MOD站', url: 'https://3dm/1' }],
    cover: 'https://3dm/cover.png',
  }]]);
  const incoming = {
    title: '任务奖励倍率', modAuthor: 'A100N', deck: '', modVersion: '', sourceUpdatedAt: '',
    sourceUrl: 'https://ali/2', descriptionSourceUrl: 'https://ali/2', downloadLinks: [],
    descriptionParagraphs: [], screenshots: [], cover: '', sources: [],
  };
  const { mod, sources } = mergeExistingMod('game-g|1', recordMeta, incoming, { sourceName: '游侠网', sourceUrl: 'https://ali/2' });
  assert.equal(mod.cover, 'https://3dm/cover.png');
  assert.equal(mod.descriptionParagraphs[0], '旧简介');
  assert.equal(mod.modVersion, '1.5');
  assert.equal(mod.sourceUrl, 'https://3dm/1');
  assert.equal(mod.sourceName, '3DM MOD站');
  assert.equal(sources.sources.length, 2);
});

test('revertMerge 只保留主来源、标记不可自动再合并，并保留合并档案', () => {
  const state = emptyState();
  state.mods['game-g|1'] = {
    slug: 'mod-g-1', title: '任务奖励倍率', modAuthor: 'A100N', mergeId: 'm-abc',
    sources: [
      { name: '3DM MOD站', url: 'https://3dm/1' },
      { name: '游侠网', url: 'https://ali/2' },
    ],
    downloadLinks: [], hash: 'x', publishedAt: '2026-11-29', retries: 0, abandonedReason: null,
  };
  state.merges['m-abc'] = {
    id: 'm-abc', primaryKey: 'game-g|1', primarySlug: 'mod-g-1',
    members: [
      { key: 'game-g|1', name: '3DM MOD站', url: 'https://3dm/1' },
      { key: 'game-g|2', name: '游侠网', url: 'https://ali/2' },
    ],
    sources: [
      { name: '3DM MOD站', url: 'https://3dm/1' },
      { name: '游侠网', url: 'https://ali/2' },
    ],
    disabled: false,
  };
  assert.equal(revertMerge(state, 'm-abc', '2026-12-01'), true);
  assert.equal(state.mods['game-g|1'].sources.length, 1);
  assert.equal(state.mods['game-g|1'].sources[0].name, '3DM MOD站');
  assert.equal(state.mods['game-g|1'].mergeDisabled, true);
  assert.equal(state.mods['game-g|1'].hash, null);
  assert.equal(state.merges['m-abc'].disabled, true);
  assert.equal(state.merges['m-abc'].members.length, 2);
  assert.equal(revertMerge(state, 'm-abc'), false);
});

test('buildMergeReview 列出来源、匹配依据与被替换的旧版本', () => {
  const review = buildMergeReview([{
    mergeId: 'm-abc', status: 'merged', game: 'game-g', title: '任务奖励倍率', modAuthor: 'A100N',
    normalizedTitle: '任务奖励倍率', normalizedAuthor: 'a100n',
    primaryKey: 'game-g|1', primarySlug: 'mod-g-1', primarySource: { name: '3DM MOD站', url: 'https://3dm/1' },
    secondarySource: { name: '游侠网', url: 'https://ali/2' },
    sources: [{ name: '3DM MOD站', url: 'https://3dm/1' }, { name: '游侠网', url: 'https://ali/2' }],
    appendedSources: [{ name: '游侠网', url: 'https://ali/2' }], duplicateSources: [],
    keptLinks: 2, appendedLinks: [{ url: 'https://ali/2' }], supersededLinks: [{ dropped: { version: '1.5' }, kept: { version: '1.7' } }],
    mergedAt: '2026-12-01',
  }], { generatedAt: '2026-12-01' });
  assert.equal(review.groups.length, 1);
  assert.equal(review.groups[0].matchedBy, 'game + normalized-title + normalized-author');
  assert.equal(review.groups[0].downloadLinks.superseded[0].dropped.version, '1.5');
});

// ---- 集成：跨源合并为一条 ----

const primaryKey = 'game-the-witcher-3-wild-hunt-remastered|261926';

const seedState = () => {
  const state = emptyState();
  state.mods[primaryKey] = {
    slug: 'mod-the-witcher-3-wild-hunt-remastered-261926',
    title: '【转载】巫师3：狂猎 任务经验与金币奖励倍率',
    modAuthor: 'A100N',
    sources: [{ name: '3DM MOD站', url: 'https://mod.3dmgame.com/mod/261926' }],
    downloadLinks: [
      { type: 'page', label: '旧版', url: 'https://dmod.3dmgame.com/old.zip', version: '1.5' },
      { type: 'netdisk', label: '网盘', url: 'https://pan.xunlei.com/s/abc', version: '1.6' },
    ],
    hash: 'stale-hash',
    publishedAt: '2026-11-29',
    retries: 0,
    abandonedReason: null,
  };
  return state;
};

const entry = {
  sourceId: '31789',
  title: '《巫师3：狂猎》任务经验与金币奖励倍率',
  url: 'https://patch.ali213.net/showpatch/31789.html',
  gameName: '巫师3：狂猎',
  gameEname: 'The Witcher 3: Wild Hunt',
};

const detail = {
  ...entry,
  modAuthor: 'A100N',
  cover: 'https://patch.ali213.net/cover.png',
  screenshots: [],
  downloadEntries: [
    { label: '旧版', format: 'zip', url: 'https://dmod.3dmgame.com/old.zip', size: '1MB', version: '1.7', host: 'dmod.3dmgame.com', kind: 'direct', name: 'x', desc: '', latest: true },
    { label: '游侠下载页', format: '本地下载', url: 'https://patch.ali213.net/showpatch/31789.html', size: '', version: '', host: 'patch.ali213.net', kind: 'direct', name: '', desc: '', latest: true },
  ],
  originalUrl: '',
  content: '本模组修改所有任务的奖励数值，按比例提高任务经验与金币。',
  directions: '',
  description: '',
  descriptionParagraphs: ['本模组修改所有任务的奖励数值，按比例提高任务经验与金币。'],
  descriptionSourceUrl: 'https://patch.ali213.net/showpatch/31789.html',
  publishedAt: '',
  updatedAt: '2026-11-28',
};

async function setup(t, { state = seedState(), detail: detailOverride = detail } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-merge-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dirs = {
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
    mergeReviewFile: path.join(root, 'merge-review.json'),
  };
  // 预置既有 3DM 条目的文章，模拟真实 state（state 记录指向已发布文章）。
  await fs.mkdir(dirs.articlesDir, { recursive: true });
  await fs.writeFile(
    path.join(dirs.articlesDir, 'mod-the-witcher-3-wild-hunt-remastered-261926.md'),
    '---\ntitle: "【转载】巫师3：狂猎 任务经验与金币奖励倍率"\nmodAuthor: "A100N"\nsourceUrl: "https://mod.3dmgame.com/mod/261926"\n---\n',
    'utf8',
  );
  const adapter = {
    collectCandidates: async () => [entry],
    fetchModDetail: async () => detailOverride,
  };
  const deps = {
    source: { id: 'ali213', name: '游侠网' },
    adapter,
    gameIndex,
    aliases: {},
    window: 5,
    limit: 10,
    fetchJson: async () => { throw new Error('unused'); },
    fetchText: async () => '',
    download: async (url) => png(url.includes('cover') ? '#336699' : '#993366'),
    sleep: async () => {},
    stdout: () => {},
    today: '2026-12-01',
    state,
    ...dirs,
  };
  return { dirs, deps };
}

const publishedArticles = async (dirs) =>
  (await fs.readdir(dirs.articlesDir).catch(() => [])).filter((name) => name.endsWith('.md'));

test('同一 mod 跨源出现时合并为一条：追加来源与下载入口，URL 与首次发布日期不变', async (t) => {
  const { dirs, deps } = await setup(t);
  const { result, state } = await run(deps);
  assert.equal(result.added, 0);
  assert.equal(result.updated, 1);
  const articles = await publishedArticles(dirs);
  assert.equal(articles.length, 1);
  assert.equal(articles[0], 'mod-the-witcher-3-wild-hunt-remastered-261926.md');
  const markdown = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  assert.match(markdown, /sourceUrl: "https:\/\/mod\.3dmgame\.com\/mod\/261926"/);
  assert.match(markdown, /date: '2026-11-29'/);
  assert.match(markdown, /"name":"游侠网"/);
  const record = state.mods[primaryKey];
  assert.equal(record.sources.length, 2);
  assert.match(record.mergeId, /^m-[0-9a-f]{12}$/);
  assert.ok(state.merges[record.mergeId]);
  assert.equal(state.merges[record.mergeId].members.length, 2);
  const oldLink = record.downloadLinks.find((link) => link.url.includes('old.zip'));
  assert.equal(oldLink.version, '1.7');
  const review = JSON.parse(await fs.readFile(dirs.mergeReviewFile, 'utf8'));
  assert.equal(review.groups.length, 1);
  assert.equal(review.groups[0].status, 'merged');
  assert.equal(review.groups[0].appendedSources.length, 1);
  assert.equal(review.groups[0].downloadLinks.superseded.length, 1);
});

test('合并后重复运行记为 unchanged，不重复发布、不重复追加来源', async (t) => {
  const { dirs, deps } = await setup(t);
  const first = await run(deps);
  const articles = await publishedArticles(dirs);
  const before = await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8');
  const second = await run({ ...deps, state: first.state });
  assert.equal(second.result.added, 0);
  assert.equal(second.result.updated, 0);
  assert.equal(second.result.unchanged, 1);
  assert.equal((await publishedArticles(dirs)).length, 1);
  assert.equal(await fs.readFile(path.join(dirs.articlesDir, articles[0]), 'utf8'), before);
  assert.equal(second.state.mods[primaryKey].sources.length, 2);
});

test('新来源 key 已进放弃清单时不再并入主条目', async (t) => {
  const state = seedState();
  state.abandoned['game-the-witcher-3-wild-hunt-remastered|31789'] = {
    count: 3, reason: '质量门未过：cover-missing', abandonedAt: '2026-11-30',
  };
  const { dirs, deps } = await setup(t, { state });
  const { result } = await run(deps);
  assert.equal(result.skipped, 1);
  assert.equal(result.updated, 0);
  assert.equal((await publishedArticles(dirs)).length, 1);
  assert.equal(deps.state.mods[primaryKey].sources.length, 1);
});

test('作者不同的同一 mod 不合并，保持各自条目', async (t) => {
  const { dirs, deps } = await setup(t, { detail: { ...detail, modAuthor: 'OtherAuthor' } });
  const { result } = await run(deps);
  assert.equal(result.added, 1);
  assert.equal(result.updated, 0);
  assert.equal((await publishedArticles(dirs)).length, 2);
  assert.deepEqual(Object.keys(deps.state.merges), []);
});
