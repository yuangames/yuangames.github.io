import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FEEDBACK_TYPE_BY_DESK,
  buildGameNavIndex,
  gameDisplayLabel,
  getGameNav,
  identityOf,
  normalizeGameName,
} from '../src/lib/game-nav-core.ts';

const at = (date) => Date.parse(`${date}T00:00:00Z`);

const entries = [
  {
    id: 'game-phantom-blade-zero',
    desk: 'games',
    title: '影之刃零',
    subtitle: 'Phantom Blade Zero',
    steamAppid: 4115450,
    date: at('2026-12-07'),
    href: '/games/game-phantom-blade-zero/',
  },
  {
    id: 'mod-a',
    desk: 'mods',
    title: '呆猫',
    game: 'game-phantom-blade-zero',
    steamAppid: 4115450,
    date: at('2026-12-10'),
    href: '/mods/mod-a/',
  },
  {
    id: 'mod-b',
    desk: 'mods',
    title: '奶娃',
    game: 'game-phantom-blade-zero',
    date: at('2026-12-09'),
    href: '/mods/mod-b/',
  },
  {
    id: 'game-baldurs-gate-3',
    desk: 'games',
    title: '博德之门 3',
    subtitle: "Baldur's Gate 3",
    steamAppid: 1086940,
    date: at('2026-12-07'),
    href: '/games/game-baldurs-gate-3/',
  },
  {
    id: 'baldurs-gate-3-2',
    desk: 'guides',
    title: '博德之门 3全流程攻略（第 2 页）',
    game: 'game-baldurs-gate-3',
    steamAppid: 1086940,
    series: 'baldurs-gate-3',
    page: 2,
    date: at('2026-11-29'),
    href: '/guides/baldurs-gate-3/',
  },
  {
    id: 'baldurs-gate-3',
    desk: 'guides',
    title: '博德之门3 全流程攻略',
    game: 'game-baldurs-gate-3',
    steamAppid: 1086940,
    series: 'baldurs-gate-3',
    page: 1,
    date: at('2026-11-29'),
    href: '/guides/baldurs-gate-3/',
  },
  {
    id: 'cyberpunk-2077',
    desk: 'guides',
    title: '赛博朋克2077 图文攻略',
    subtitle: '赛博朋克 2077',
    steamAppid: 1091500,
    series: 'cyberpunk-2077',
    page: 1,
    date: at('2026-11-29'),
    href: '/guides/cyberpunk-2077/',
  },
  {
    id: 'game-7-days-to-die',
    desk: 'games',
    title: '七日杀',
    subtitle: '7 Days to Die',
    steamAppid: 251570,
    date: at('2026-12-07'),
    href: '/games/game-7-days-to-die/',
  },
  {
    id: 'trainer-7-days',
    desk: 'trainers',
    title: '7 Days to Die 修改器',
    game: 'game-7-days-to-die',
    steamAppid: 251570,
    date: at('2026-12-01'),
    href: '/trainers/trainer-7-days/',
  },
  {
    id: 'trainer-avowed',
    desk: 'trainers',
    title: 'Avowed 修改器',
    game: 'Avowed',
    date: at('2026-12-02'),
    href: '/trainers/trainer-avowed/',
  },
];

const index = buildGameNavIndex(entries);

const byId = (id) => entries.find((entry) => entry.id === id);
const groupOf = (nav, desk) => nav.groups.find((group) => group.desk === desk);

test('游戏详情页按 appid 聚合四栏目，且固定四项', () => {
  const nav = getGameNav(index, byId('game-phantom-blade-zero'));
  assert.ok(nav);
  assert.equal(nav.identity, 'appid:4115450');
  assert.equal(nav.gameName, '影之刃零');
  assert.deepEqual(
    nav.groups.map((group) => group.desk),
    ['games', 'guides', 'mods', 'trainers'],
  );
  assert.equal(groupOf(nav, 'games').active, true);
  assert.equal(groupOf(nav, 'games').count, 1);
  assert.equal(groupOf(nav, 'mods').count, 2);
  assert.deepEqual(groupOf(nav, 'mods').items.map((item) => item.title), ['呆猫', '奶娃']);
  assert.equal(groupOf(nav, 'guides').count, 0);
  assert.equal(groupOf(nav, 'trainers').count, 0);
  assert.deepEqual(nav.feedback, {
    game: 'Phantom Blade Zero（影之刃零）',
    appid: '4115450',
    slug: 'game-phantom-blade-zero',
    nameEn: 'Phantom Blade Zero',
  });
});

test('MOD 缺 steamAppid 时经 game 条目反查 appid，仍归到同一游戏', () => {
  const nav = getGameNav(index, byId('mod-b'));
  assert.ok(nav);
  assert.equal(nav.identity, 'appid:4115450');
  assert.equal(groupOf(nav, 'mods').active, true);
  assert.equal(groupOf(nav, 'mods').count, 2);
  assert.equal(groupOf(nav, 'games').count, 1);
});

test('攻略系列多页折叠为系列首页一项，续页同样显示当前分类高亮', () => {
  const nav = getGameNav(index, byId('baldurs-gate-3-2'));
  assert.ok(nav);
  const guides = groupOf(nav, 'guides');
  assert.equal(guides.active, true);
  assert.equal(guides.count, 1);
  assert.deepEqual(guides.items, [
    { title: '博德之门3 全流程攻略', href: '/guides/baldurs-gate-3/' },
  ]);
  assert.equal(groupOf(nav, 'games').items[0].href, '/games/game-baldurs-gate-3/');
});

test('没有游戏条目的攻略仍可聚合，游戏详情为空且反馈带 appid', () => {
  const nav = getGameNav(index, byId('cyberpunk-2077'));
  assert.ok(nav);
  assert.equal(nav.identity, 'appid:1091500');
  assert.equal(nav.gameName, '赛博朋克 2077');
  assert.equal(groupOf(nav, 'games').count, 0);
  assert.equal(groupOf(nav, 'guides').count, 1);
  assert.deepEqual(nav.feedback, {
    game: '赛博朋克 2077',
    appid: '1091500',
    slug: '',
    nameEn: '',
  });
});

test('解析不出 appid 的修改器用归一化展示名兜底', () => {
  const nav = getGameNav(index, byId('trainer-avowed'));
  assert.ok(nav);
  assert.equal(nav.identity, 'name:avowed');
  assert.equal(nav.gameName, 'Avowed');
  assert.equal(groupOf(nav, 'trainers').active, true);
  assert.equal(groupOf(nav, 'games').count, 0);
  assert.equal(groupOf(nav, 'mods').count, 0);
  assert.equal(groupOf(nav, 'guides').count, 0);
  assert.deepEqual(nav.feedback, {
    game: 'Avowed',
    appid: '',
    slug: '',
    nameEn: '',
  });
});

test('非四栏目没有身份与大纲', () => {
  const news = { ...byId('game-phantom-blade-zero'), id: 'news-1', desk: 'news' };
  assert.equal(identityOf(news, index.gameBySlug), '');
  assert.equal(getGameNav(index, news), null);
});

test('展示名去重与反馈类型映射保持固定契约', () => {
  assert.equal(gameDisplayLabel('Phantom Blade Zero', '影之刃零'), 'Phantom Blade Zero（影之刃零）');
  assert.equal(gameDisplayLabel('Grim Dawn', 'Grim Dawn'), 'Grim Dawn');
  assert.equal(gameDisplayLabel('', '影之刃零'), '影之刃零');
  assert.equal(normalizeGameName('7 Days to Die'), '7daystodie');
  assert.deepEqual(FEEDBACK_TYPE_BY_DESK, {
    games: '游戏资料',
    guides: '攻略',
    mods: '模组',
    trainers: '修改器',
  });
});