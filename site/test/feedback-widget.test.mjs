import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FEEDBACK_ISSUE_REPO,
  FEEDBACK_MARKER,
  FEEDBACK_TYPE_OPTIONS,
  buildFeedbackUrl,
  buildIssueBody,
  buildIssueTitle,
  matchGames,
  normalizeForMatch,
} from '../src/lib/feedback-widget.ts';
import zhCN from '../src/i18n/zh-CN.ts';
import en from '../src/i18n/en.ts';
import ko from '../src/i18n/ko.ts';

// 独立来源：与 .github/ISSUE_TEMPLATE/feedback.md 的正文逐字一致（工单 01 的口径）。
const templateBody = [
  FEEDBACK_MARKER,
  '### 游戏            Factorio（异星工厂）',
  '### 游戏 appid      526870',
  '### 游戏页面        game-factorio',
  '### 游戏英文名      Factorio',
  '### 反馈类型        游戏资料',
  '### 建议中文名      ',
  '### 建议英文名      ',
  '### 反馈内容        希望更新页面',
].join('\n');

const entry = {
  game: 'Factorio（异星工厂）',
  appid: '526870',
  slug: 'game-factorio',
  nameEn: 'Factorio',
  type: '游戏资料',
  suggestedNameCn: '',
  suggestedNameEn: '',
  content: '希望更新页面',
};

test('反馈标记与仓库与六种类型为固定契约', () => {
  assert.equal(FEEDBACK_MARKER, '<!-- feedback-form:v1 -->');
  assert.equal(FEEDBACK_ISSUE_REPO, 'yuangames/yuangames.github.io');
  assert.deepEqual(
    FEEDBACK_TYPE_OPTIONS.map((option) => option.value),
    ['游戏资料', '模组', '修改器', '攻略', '站点问题', '其他'],
  );
  assert.deepEqual(
    FEEDBACK_TYPE_OPTIONS.map((option) => option.labelKey),
    [
      'feedbackTypeGame',
      'feedbackTypeMod',
      'feedbackTypeTrainer',
      'feedbackTypeGuide',
      'feedbackTypeSite',
      'feedbackTypeOther',
    ],
  );
});

test('buildIssueTitle 渲染 [反馈] 类型 · 游戏', () => {
  assert.equal(buildIssueTitle(entry), '[反馈] 游戏资料 · Factorio（异星工厂）');
  assert.equal(
    buildIssueTitle({ ...entry, type: '站点问题', game: '某页面' }),
    '[反馈] 站点问题 · 某页面',
  );
});

test('buildIssueBody 与 issue 模板正文逐字段对齐', () => {
  assert.equal(buildIssueBody(entry), templateBody);
});

test('buildIssueBody 自由输入时 appid / 页面 / 英文名留空', () => {
  const body = buildIssueBody({
    game: '某游戏',
    appid: '',
    slug: '',
    nameEn: '',
    type: '其他',
    suggestedNameCn: '',
    suggestedNameEn: '',
    content: '页面打不开',
  });
  const expected = [
    FEEDBACK_MARKER,
    '### 游戏            某游戏',
    '### 游戏 appid      ',
    '### 游戏页面        ',
    '### 游戏英文名      ',
    '### 反馈类型        其他',
    '### 建议中文名      ',
    '### 建议英文名      ',
    '### 反馈内容        页面打不开',
  ].join('\n');
  assert.equal(body, expected);
});

test('buildFeedbackUrl 指向正确的仓库并编码标题/正文/标签', () => {
  const url = buildFeedbackUrl(entry);
  assert.ok(url.startsWith(`https://github.com/${FEEDBACK_ISSUE_REPO}/issues/new?`));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('labels'), 'feedback');
  assert.equal(parsed.searchParams.get('title'), '[反馈] 游戏资料 · Factorio（异星工厂）');
  assert.equal(parsed.searchParams.get('body'), templateBody);
});

test('归一化忽略大小写、空白与标点', () => {
  assert.equal(normalizeForMatch('  Factorio!! '), 'factorio');
  assert.equal(normalizeForMatch('赛博朋克 2077'), '赛博朋克2077');
  assert.equal(normalizeForMatch('The Witcher 3: Wild Hunt'), 'thewitcher3wildhunt');
});

const games = [
  { appid: '526870', slug: 'game-factorio', nameCn: '异星工厂', nameEn: 'Factorio' },
  { appid: '1091500', slug: 'game-cyberpunk-2077', nameCn: '赛博朋克 2077', nameEn: 'Cyberpunk 2077' },
  { appid: '292030', slug: '', nameCn: '巫师 3：狂猎', nameEn: 'The Witcher 3: Wild Hunt' },
];

test('按中文名 / 英文名 / appid 匹配，忽略大小写与标点', () => {
  assert.deepEqual(matchGames(games, 'factorio').map((game) => game.appid), ['526870']);
  assert.deepEqual(matchGames(games, 'FACTORIO!!').map((game) => game.appid), ['526870']);
  assert.deepEqual(matchGames(games, '异星工厂').map((game) => game.appid), ['526870']);
  assert.deepEqual(matchGames(games, '赛博朋克2077').map((game) => game.appid), ['1091500']);
  assert.deepEqual(matchGames(games, '2077').map((game) => game.appid), ['1091500']);
  assert.deepEqual(matchGames(games, '526').map((game) => game.appid), ['526870']);
  assert.deepEqual(matchGames(games, '荒野').map((game) => game.appid), []);
});

test('空查询不返回选项，结果最多 50 条', () => {
  assert.deepEqual(matchGames(games, ''), []);
  assert.deepEqual(matchGames(games, '   '), []);
  const many = Array.from({ length: 80 }, (_, index) => ({
    appid: String(1000 + index),
    slug: '',
    nameCn: `游戏 ${index}`,
    nameEn: `Game ${index}`,
  }));
  assert.equal(matchGames(many, 'game').length, 50);
});

test('三种语言的反馈键齐全且一致', () => {
  const required = [
    'feedbackOpen',
    'feedbackLabel',
    'feedbackTitle',
    'feedbackPublicNotice',
    'feedbackGame',
    'feedbackGamePlaceholder',
    'feedbackLoading',
    'feedbackLoadFailed',
    'feedbackNoMatches',
    'feedbackHasPage',
    'feedbackNoPage',
    'feedbackType',
    'feedbackTypePlaceholder',
    'feedbackTypeGame',
    'feedbackTypeMod',
    'feedbackTypeTrainer',
    'feedbackTypeGuide',
    'feedbackTypeSite',
    'feedbackTypeOther',
    'feedbackSuggestedNameCn',
    'feedbackSuggestedNameEn',
    'feedbackContent',
    'feedbackContentPlaceholder',
    'feedbackSubmit',
    'feedbackClose',
    'feedbackEsc',
  ];
  for (const key of required) {
    assert.ok(key in zhCN, `zh-CN 缺少 ${key}`);
    assert.ok(key in en, `en 缺少 ${key}`);
    assert.ok(key in ko, `ko 缺少 ${key}`);
  }
});
