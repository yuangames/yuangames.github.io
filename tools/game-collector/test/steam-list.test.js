// 离线单元测试：Steam 列表与 appdetails 只解析内联 fixture，绝不访问真实网络。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { searchResultsUrl, parseSearchPage, parseAppDetails, collectNewReleases } from '../src/steam-list.js';
import { saveGameList } from '../src/game-list.js';

/** 一段与线上结构同形的搜索结果行：appid 在 a[data-ds-appid]，名字与发售日各占一个节点。 */
const row = ({ appid, name, released }) => `
<a class="search_result_row ds_collapse_flag" data-ds-appid="${appid}" data-ds-itemkey="App_${appid}" href="https://store.steampowered.com/app/${appid}/?snr=1_7_7_230_150_1">
  <div class="col search_capsule"><img src="https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg"></div>
  <div class="responsive_search_name_combined">
    <div class="col search_name ellipsis">
      <span class="title">${name}</span>
      <div class="col search_released responsive_secondrow">${released}</div>
    </div>
  </div>
</a>`;

const searchPayload = (rows, total = rows.length) => ({
  success: 1,
  total_count: total,
  results_html: rows.join('\n'),
});

test('列表地址带 Released_DESC、游戏分类与中文区参数', () => {
  const url = new URL(searchResultsUrl({ start: 200, count: 100 }));
  assert.equal(url.origin, 'https://store.steampowered.com');
  assert.equal(url.pathname, '/search/results/');
  assert.equal(url.searchParams.has('query'), true);
  assert.equal(url.searchParams.get('start'), '200');
  assert.equal(url.searchParams.get('count'), '100');
  assert.equal(url.searchParams.get('sort_by'), 'Released_DESC');
  assert.equal(url.searchParams.get('category1'), '998');
  assert.equal(url.searchParams.get('infinite'), '1');
  assert.equal(url.searchParams.get('l'), 'schinese');
  assert.equal(url.searchParams.get('cc'), 'CN');
});

test('列表解析出 appid、中文名与发售日文本', () => {
  const page = parseSearchPage(
    JSON.stringify(
      searchPayload([
        row({ appid: '1091500', name: '赛博朋克 2077', released: '2020 年 12 月 9 日' }),
        row({ appid: '292030', name: '巫师 3：狂猎', released: '2015 年 5 月 18 日' }),
      ]),
    ),
  );
  assert.deepEqual(page.items, [
    { appid: '1091500', name: '赛博朋克 2077', releaseText: '2020 年 12 月 9 日' },
    { appid: '292030', name: '巫师 3：狂猎', releaseText: '2015 年 5 月 18 日' },
  ]);
  assert.equal(page.totalCount, 2);
});

test('列表解析为空时显式抛错，不静默返回空数组', () => {
  assert.throws(
    () => parseSearchPage({ success: 1, total_count: 0, results_html: '<div id="search_resultsRows"></div>' }),
    /解析为空/,
  );
});

const detailsPayload = (appid, data) => ({ [appid]: { success: true, data } });

const steamData = (overrides = {}) => ({
  type: 'game',
  name: 'Cyberpunk 2077',
  steam_appid: 1091500,
  release_date: { coming_soon: false, date: '2020 年 12 月 9 日' },
  platforms: { windows: true, mac: true, linux: false },
  genres: [{ id: '3', description: '角色扮演' }, { id: '25', description: '冒险' }],
  categories: [{ id: 2, description: '单人' }, { id: 62, description: '云存档' }],
  ...overrides,
});

test('appdetails 取名字、发售状态、平台、类型与分类', () => {
  const parsed = parseAppDetails(
    JSON.stringify(detailsPayload('1091500', steamData())),
    '1091500',
  );
  assert.deepEqual(parsed, {
    appid: '1091500',
    name: 'Cyberpunk 2077',
    type: 'game',
    releaseDate: { date: '2020 年 12 月 9 日', comingSoon: false },
    platforms: { windows: true, mac: true, linux: false },
    genres: ['角色扮演', '冒险'],
    categories: [{ id: 2, description: '单人' }, { id: 62, description: '云存档' }],
  });
});

test('appdetails 成功标记为 false 或缺 data 时返回 null', () => {
  assert.equal(parseAppDetails({ '1091500': { success: false } }, '1091500'), null);
  assert.equal(parseAppDetails({ '1091500': { success: true } }, '1091500'), null);
  assert.equal(parseAppDetails({}, '1091500'), null);
});

/**
 * fetchJson 桩：按 URL 分发搜索结果页与中英文 appdetails，绝不触网。
 * cn/en 里没有的 appid 按 success:false 返回，模拟接口缺数据。
 */
function steamStub({ rows, cn = {}, en = {}, fail = [] }) {
  const calls = [];
  const fetchJson = async (url) => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === '/search/results/') {
      const start = Number(parsed.searchParams.get('start'));
      const count = Number(parsed.searchParams.get('count'));
      return searchPayload(rows.slice(start, start + count), rows.length);
    }
    const appid = parsed.searchParams.get('appids');
    if (fail.includes(appid)) throw new Error(`boom ${appid}`);
    const data = (parsed.searchParams.get('l') === 'english' ? en : cn)[appid];
    return data ? detailsPayload(appid, data) : { [appid]: { success: false } };
  };
  return { calls, fetchJson };
}

const sleeper = () => {
  const waits = [];
  return { waits, sleep: async (ms) => { waits.push(ms); } };
};

test('新条目补齐中英文名与映射字段', async () => {
  const { calls, fetchJson } = steamStub({
    rows: [row({ appid: '1091500', name: '赛博朋克 2077', released: '2020 年 12 月 9 日' })],
    cn: { '1091500': steamData({ name: '赛博朋克 2077' }) },
    en: { '1091500': steamData({ name: 'Cyberpunk 2077' }) },
  });
  const { sleep } = sleeper();
  const result = await collectNewReleases({
    pages: 1, knownAppids: [], fetchJson, sleep, now: () => '2026-11-30',
  });
  assert.deepEqual(result.excluded, []);
  assert.deepEqual(result.entries, [{
    appid: '1091500',
    nameEn: 'Cyberpunk 2077',
    nameCn: '赛博朋克 2077',
    nameCnSource: 'steam',
    releaseDate: '2020-12-09',
    platforms: ['Windows', 'macOS'],
    genres: ['角色扮演', '冒险'],
    categories: [{ id: 2, description: '单人' }, { id: 62, description: '云存档' }],
    singlePlayer: true,
    gamerskyUrl: '',
    delisted: false,
    updatedAt: '2026-11-30',
  }]);
  assert.equal(calls.length, 3);
  assert.equal(new URL(calls[1]).searchParams.get('l'), 'schinese');
  assert.equal(new URL(calls[2]).searchParams.get('l'), 'english');
});

test('采集结果可直接写入游戏基础映射', async () => {
  const { fetchJson } = steamStub({
    rows: [row({ appid: '1091500', name: '赛博朋克 2077', released: '2020 年 12 月 9 日' })],
    cn: { '1091500': steamData({ name: '赛博朋克 2077' }) },
    en: { '1091500': steamData({ name: 'Cyberpunk 2077' }) },
  });
  const { entries } = await collectNewReleases({
    pages: 1, fetchJson, sleep: async () => {}, now: () => '2026-11-30',
  });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'steam-list-'));
  const file = path.join(dir, 'game-list.json');
  await saveGameList({ updatedAt: '2026-11-30', games: entries }, file);
  const saved = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(saved.games[0].appid, '1091500');
  assert.equal(saved.games[0].nameCn, '赛博朋克 2077');
});

const collectWith = (stub, options = {}) =>
  collectNewReleases({
    pages: 1,
    fetchJson: stub.fetchJson,
    sleep: async () => {},
    now: () => '2026-11-30',
    ...options,
  });

const oneRow = (appid, name, released) => [row({ appid, name, released })];

test('中文名与英文名相同时回落英文且不标 nameCnSource', async () => {
  const stub = steamStub({
    rows: oneRow('413150', 'Stardew Valley', '2016 年 2 月 26 日'),
    cn: { '413150': steamData({ steam_appid: 413150, name: 'Stardew Valley' }) },
    en: { '413150': steamData({ steam_appid: 413150, name: 'Stardew Valley' }) },
  });
  const { entries } = await collectWith(stub);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].nameCn, 'Stardew Valley');
  assert.equal('nameCnSource' in entries[0], false);
});

test('categories 不含单人时 singlePlayer 为 false', async () => {
  const stub = steamStub({
    rows: oneRow('400', 'Co-op Only', '2024 年 1 月 1 日'),
    cn: { '400': steamData({ steam_appid: 400, name: '联机游戏', categories: [{ id: 1, description: '多人' }] }) },
    en: { '400': steamData({ steam_appid: 400, name: 'Co-op Only', categories: [{ id: 1, description: 'Multi-player' }] }) },
  });
  const { entries } = await collectWith(stub);
  assert.equal(entries[0].singlePlayer, false);
});

test('非 Windows 条目排除并记录原因', async () => {
  const stub = steamStub({
    rows: oneRow('500', 'Mac Only', '2024 年 1 月 1 日'),
    cn: { '500': steamData({ steam_appid: 500, name: 'Mac Only', platforms: { windows: false, mac: true, linux: false } }) },
    en: { '500': steamData({ steam_appid: 500, name: 'Mac Only', platforms: { windows: false, mac: true, linux: false } }) },
  });
  const { entries, excluded } = await collectWith(stub);
  assert.deepEqual(entries, []);
  assert.deepEqual(excluded, [{ appid: '500', name: 'Mac Only', reason: 'not-windows' }]);
});

test('coming_soon 条目排除并记录原因', async () => {
  const stub = steamStub({
    rows: oneRow('600', 'Future Game', '即将推出'),
    cn: { '600': steamData({ steam_appid: 600, name: '未来游戏', release_date: { coming_soon: true, date: '即将推出' } }) },
    en: { '600': steamData({ steam_appid: 600, name: 'Future Game', release_date: { coming_soon: true, date: 'To be announced' } }) },
  });
  const { entries, excluded } = await collectWith(stub);
  assert.deepEqual(entries, []);
  assert.deepEqual(excluded, [{ appid: '600', name: 'Future Game', reason: 'coming-soon' }]);
});

test('发售日缺失或无法解析的条目排除并记录原因', async () => {
  const stub = steamStub({
    rows: [
      ...oneRow('700', 'No Date', ''),
      ...oneRow('701', 'Bad Date', '未知日期'),
    ],
    cn: {
      700: steamData({ steam_appid: 700, name: '无日期', release_date: { coming_soon: false, date: '' } }),
      701: steamData({ steam_appid: 701, name: '怪日期', release_date: { coming_soon: false, date: '未知日期' } }),
    },
    en: {
      700: steamData({ steam_appid: 700, name: 'No Date', release_date: { coming_soon: false, date: '' } }),
      701: steamData({ steam_appid: 701, name: 'Bad Date', release_date: { coming_soon: false, date: 'Unknown' } }),
    },
  });
  const { entries, excluded } = await collectWith(stub);
  assert.deepEqual(entries, []);
  assert.deepEqual(excluded.map((item) => [item.appid, item.reason]), [
    ['700', 'missing-release-date'],
    ['701', 'unparseable-release-date'],
  ]);
  assert.equal(excluded[1].detail, '未知日期');
});

test('appdetails 失败或无 data 时排除该条，不阻断整轮', async () => {
  const stub = steamStub({
    rows: [
      ...oneRow('800', 'Good Game', '2024 年 1 月 1 日'),
      ...oneRow('801', 'Broken Game', '2024 年 1 月 2 日'),
      ...oneRow('802', 'Missing Game', '2024 年 1 月 3 日'),
    ],
    cn: {
      800: steamData({ steam_appid: 800, name: '好游戏' }),
      801: steamData({ steam_appid: 801, name: '坏游戏' }),
    },
    en: {
      800: steamData({ steam_appid: 800, name: 'Good Game' }),
      801: steamData({ steam_appid: 801, name: 'Broken Game' }),
    },
    fail: ['801'],
  });
  const { entries, excluded } = await collectWith(stub);
  assert.deepEqual(entries.map((entry) => entry.appid), ['800']);
  assert.deepEqual(excluded.map((item) => [item.appid, item.reason]), [
    ['801', 'details-failed'],
    ['802', 'no-data'],
  ]);
  assert.match(excluded[0].detail, /schinese: boom 801/);
});

test('非游戏类型条目排除', async () => {
  const stub = steamStub({
    rows: oneRow('900', 'Some DLC', '2024 年 1 月 1 日'),
    cn: { '900': steamData({ steam_appid: 900, name: '某资料片', type: 'dlc' }) },
    en: { '900': steamData({ steam_appid: 900, name: 'Some DLC', type: 'dlc' }) },
  });
  const { entries, excluded } = await collectWith(stub);
  assert.deepEqual(entries, []);
  assert.deepEqual(excluded, [{ appid: '900', name: 'Some DLC', reason: 'not-a-game', detail: 'dlc' }]);
});

test('已知 appid 不再重复请求 appdetails', async () => {
  const stub = steamStub({
    rows: oneRow('1091500', '赛博朋克 2077', '2020 年 12 月 9 日'),
    cn: { '1091500': steamData({ name: '赛博朋克 2077' }) },
    en: { '1091500': steamData() },
  });
  const { entries } = await collectWith(stub, { knownAppids: new Set(['1091500']) });
  assert.deepEqual(entries, []);
  assert.equal(stub.calls.length, 1);
});

test('按下标翻页抓取前 N 页', async () => {
  const stub = steamStub({
    rows: [
      ...oneRow('1001', '第一页', '2024 年 1 月 1 日'),
      ...oneRow('1002', '第二页', '2024 年 1 月 2 日'),
    ],
    cn: {
      1001: steamData({ steam_appid: 1001, name: '第一页' }),
      1002: steamData({ steam_appid: 1002, name: '第二页' }),
    },
    en: {
      1001: steamData({ steam_appid: 1001, name: 'Page One' }),
      1002: steamData({ steam_appid: 1002, name: 'Page Two' }),
    },
  });
  const { entries } = await collectWith(stub, { pages: 2, pageSize: 1 });
  assert.deepEqual(entries.map((entry) => entry.appid), ['1001', '1002']);
  const starts = stub.calls
    .filter((url) => new URL(url).pathname === '/search/results/')
    .map((url) => new URL(url).searchParams.get('start'));
  assert.deepEqual(starts, ['0', '1']);
});

test('不限页扫描：整页 appid 都已收录时停止', async () => {
  const starts = [];
  const fetchJson = async (url) => {
    const search = new URL(url);
    if (search.pathname !== '/search/results/') {
      const appid = search.searchParams.get('appids');
      return detailsPayload(appid, steamData({ steam_appid: Number(appid), name: `Game ${appid}` }));
    }
    const start = Number(search.searchParams.get('start'));
    starts.push(start);
    if (start === 0) return searchPayload([row({ appid: '9', name: 'New', released: '2024 年 1 月 1 日' })], 300);
    if (start === 1) return searchPayload([row({ appid: '1', name: 'Known', released: '2024 年 1 月 2 日' })], 300);
    return searchPayload([row({ appid: '10', name: 'Later', released: '2024 年 1 月 3 日' })], 300);
  };
  const result = await collectNewReleases({
    pages: 0,
    knownAppids: ['1'],
    fetchJson,
    sleep: async () => {},
    pageSize: 1,
    now: () => '2026-11-30',
  });
  assert.deepEqual(starts, [0, 1]);
  assert.deepEqual(result.entries.map((entry) => entry.appid), ['9']);
});

test('请求之间按间隔限速，首个请求不等待', async () => {
  const stub = steamStub({
    rows: oneRow('1091500', '赛博朋克 2077', '2020 年 12 月 9 日'),
    cn: { '1091500': steamData({ name: '赛博朋克 2077' }) },
    en: { '1091500': steamData() },
  });
  const { waits, sleep } = sleeper();
  await collectWith(stub, { sleep, intervalMs: 1000 });
  assert.equal(stub.calls.length, 3);
  assert.deepEqual(waits, [1000, 1000]);
});

test('单条 appdetails 失败按指数退避重试，最多 3 次后放弃该条', async () => {
  const stub = steamStub({
    rows: oneRow('801', 'Broken Game', '2024 年 1 月 2 日'),
    cn: { '801': steamData({ steam_appid: 801, name: '坏游戏' }) },
    fail: ['801'],
  });
  const { waits, sleep } = sleeper();
  const { entries, excluded } = await collectWith(stub, { sleep, intervalMs: 1000 });
  assert.deepEqual(entries, []);
  assert.equal(excluded[0].reason, 'details-failed');
  assert.equal(stub.calls.length, 5);
  assert.deepEqual(waits, [1000, 1000, 2000, 4000]);
});

test('列表接口持续失败时重试有上限并整轮失败', async () => {
  const calls = [];
  const fetchJson = async (url) => {
    calls.push(url);
    throw new Error('network down');
  };
  const { waits, sleep } = sleeper();
  await assert.rejects(
    () => collectNewReleases({ pages: 1, fetchJson, sleep, now: () => '2026-11-30', intervalMs: 1000 }),
    /network down/,
  );
  assert.equal(calls.length, 4);
  assert.deepEqual(waits, [1000, 2000, 4000]);
});
