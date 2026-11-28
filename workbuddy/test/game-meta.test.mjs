import test from 'node:test';
import assert from 'node:assert/strict';
import { gameClassification, gameRatingRows, gameSpecRows, gameLanguageRows, gameDescriptionAttribution } from '../src/lib/game-meta.ts';
import zhCN from '../src/i18n/zh-CN.ts';

test('基础资料页区分正式 3A 与 3A 候选', () => {
  assert.equal(gameClassification({ platforms: ['PC'], isConfirmed3A: true }), 'PC · 3A');
  assert.equal(gameClassification({ platforms: ['PC'], isConfirmed3A: false }), 'PC · 3A 候选');
});

test('评分行展示 Metacritic 与 Steam 数量，缺失 Metacritic 显示暂无', () => {
  const labels = { metacritic: 'Metacritic 专业评分', steamRating: 'Steam 玩家好评率', steamReviewCount: 'Steam 评价数量', reviews: (count) => `${count.toLocaleString('zh-CN')} 条评价`, unavailable: '暂无' };
  assert.deepEqual(gameRatingRows({ criticRating: null, steamRating: 96.8, steamReviewCount: 12345 }, labels), [
    { label: labels.metacritic, value: '暂无' },
    { label: labels.steamRating, value: '96.8%' },
    { label: labels.steamReviewCount, value: '12,345 条评价' },
  ]);
  assert.deepEqual(gameRatingRows({ criticRating: 90 }, labels), [{ label: labels.metacritic, value: '90 / 100' }]);
  assert.deepEqual(gameRatingRows({}, labels), []);
});

test('新配置按统一字段顺序展示，旧数组文章保持原行', () => {
  const labels = { os: '操作系统', processor: '处理器', memory: '内存', graphics: '显卡', storage: '存储空间', directx: 'DirectX', notes: '附注事项' };
  assert.deepEqual(gameSpecRows({ os: 'Windows 11', processor: 'i5', memory: '', graphics: 'RTX', directx: '12', notes: '', source: 'steam' }, labels), [
    { label: '操作系统', value: 'Windows 11' }, { label: '处理器', value: 'i5' },
    { label: '显卡', value: 'RTX' }, { label: 'DirectX', value: '12' },
  ]);
  assert.deepEqual(gameSpecRows(['OS: Windows 10', 'Processor: i5'], labels), [
    { value: 'OS: Windows 10' }, { value: 'Processor: i5' },
  ]);
});

test('语言分类分别展示，来源站兜底只标注对应类别', () => {
  const labels = { interface: '界面语言', audio: '配音语言', subtitles: '字幕语言' };
  assert.deepEqual(gameLanguageRows({
    interface: ['简体中文'], interfaceSource: 'steam',
    audio: ['俄语'], audioSource: 'byrutgame', subtitles: ['英语'], subtitlesSource: 'steam',
  }, labels), [
    { label: '界面语言', value: '简体中文', fallback: false },
    { label: '配音语言', value: '俄语', fallback: true },
    { label: '字幕语言', value: '英语', fallback: false },
  ]);
});

test('官方空配音数组显示无配音，旧文章缺少语言字段不新增行', () => {
  const labels = { interface: '界面语言', audio: '配音语言', subtitles: '字幕语言', noAudio: '无配音' };
  assert.deepEqual(gameLanguageRows({
    interface: ['简体中文'], interfaceSource: 'steam',
    audio: [], audioSource: 'steam', subtitles: ['英语'], subtitlesSource: 'steam',
  }, labels), [
    { label: '界面语言', value: '简体中文', fallback: false },
    { label: '配音语言', value: '无配音', fallback: false },
    { label: '字幕语言', value: '英语', fallback: false },
  ]);
  assert.deepEqual(gameLanguageRows({ interface: ['英语'] }, labels), [
    { label: '界面语言', value: '英语', fallback: false },
  ]);
});

test('中文简介必须同时有段落和来源 URL 才显示自动翻译标注', () => {
  assert.deepEqual(
    gameDescriptionAttribution({
      descriptionParagraphs: ['第一段。', '第二段。'],
      descriptionSourceUrl: 'https://byrutgame.org/1-game.html',
      sourceUrl: 'https://example.com/other',
    }),
    { sourceUrl: 'https://byrutgame.org/1-game.html' },
  );
  assert.deepEqual(
    gameDescriptionAttribution({
      descriptionParagraphs: ['第一段。'],
      sourceUrl: 'https://byrutgame.org/1-game.html',
    }),
    { sourceUrl: 'https://byrutgame.org/1-game.html' },
  );
  assert.equal(
    gameDescriptionAttribution({ sourceUrl: 'https://byrutgame.org/1-game.html' }),
    null,
  );
  assert.equal(gameDescriptionAttribution({ descriptionParagraphs: [] }), null);
  assert.equal(
    gameDescriptionAttribution({
      descriptionParagraphs: ['第一段。'],
      sourceUrl: 'https://store.steampowered.com/app/1/',
    }),
    null,
  );
});

test('中文简介透明标注使用规格要求的原文', () => {
  assert.equal(zhCN.descriptionTranslationNotice, '简介译自 byrutgame，中文为自动翻译');
});

test('旧文章缺少确认字段时沿用标签，且不补出空分类', () => {
  assert.equal(gameClassification({ platforms: ['PC'], tags: ['3A'] }), 'PC · 3A');
  assert.equal(gameClassification({ platforms: ['PC'], tags: ['3A 候选'] }), 'PC · 3A 候选');
  assert.equal(gameClassification({ platforms: ['PC'], tags: ['角色扮演'] }), undefined);
  assert.equal(gameClassification({ platforms: ['Windows'], isConfirmed3A: true }), undefined);
});
