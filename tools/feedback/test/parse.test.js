import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  MARKER,
  RESULT_MARKER,
  hasMarker,
  parseFeedbackBody,
  TYPE_TO_WORKFLOW,
  TYPE_TO_EVENT,
  buildIssueTitle,
  buildIssueBody,
} from '../src/parse.js';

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

const templateBody = [
  MARKER,
  '### 游戏            Factorio（异星工厂）',
  '### 游戏 appid      526870',
  '### 游戏页面        game-factorio',
  '### 游戏英文名      Factorio',
  '### 反馈类型        游戏资料',
  '### 建议中文名      ',
  '### 建议英文名      ',
  '### 反馈内容        希望更新页面',
].join('\n');

test('MARKER / RESULT_MARKER 为固定前缀', () => {
  assert.equal(MARKER, '<!-- feedback-form:v1 -->');
  assert.equal(RESULT_MARKER, '<!-- feedback-result:v1 -->');
});

test('hasMarker 命中与未命中', () => {
  assert.equal(hasMarker(templateBody), true);
  assert.equal(hasMarker('普通 issue 正文'), false);
});

test('无 marker 时 parseFeedbackBody 返回 null', () => {
  assert.equal(parseFeedbackBody('没有标记的正文'), null);
});

test('解析模板字段并 trim 值', () => {
  const body = [
    MARKER,
    '### 游戏            Factorio（异星工厂）  ',
    '### 游戏 appid      526870',
    '### 游戏页面        game-factorio',
    '### 游戏英文名      Factorio',
    '### 反馈类型        游戏资料',
    '### 建议中文名      异星工厂',
    '### 建议英文名      Factorio',
    '### 反馈内容        希望更新页面',
  ].join('\n');
  assert.deepEqual(parseFeedbackBody(body), {
    game: 'Factorio（异星工厂）',
    appid: '526870',
    slug: 'game-factorio',
    nameEn: 'Factorio',
    type: '游戏资料',
    suggestedNameCn: '异星工厂',
    suggestedNameEn: 'Factorio',
    content: '希望更新页面',
  });
});

test('游戏 appid / 游戏页面 允许留空', () => {
  const body = [
    MARKER,
    '### 游戏            某游戏',
    '### 游戏 appid',
    '### 游戏页面',
    '### 游戏英文名      Some Game',
    '### 反馈类型        站点问题',
    '### 建议中文名',
    '### 建议英文名',
    '### 反馈内容        页面打不开',
  ].join('\n');
  const parsed = parseFeedbackBody(body);
  assert.equal(parsed.appid, '');
  assert.equal(parsed.slug, '');
});

test('非法反馈类型抛出带字段名的错误', () => {
  const body = templateBody.replace('### 反馈类型        游戏资料', '### 反馈类型        随便写');
  assert.throws(() => parseFeedbackBody(body), /反馈类型/);
});

test('TYPE_TO_WORKFLOW 覆盖 6 种类型', () => {
  assert.deepEqual(TYPE_TO_WORKFLOW, {
    游戏资料: 'collect',
    模组: 'collect-mods',
    修改器: 'collect-modifiers',
    攻略: 'collect-guides',
    站点问题: null,
    其他: null,
  });
});

test('TYPE_TO_EVENT 与 TYPE_TO_WORKFLOW 一一对应', () => {
  assert.deepEqual(TYPE_TO_EVENT, {
    游戏资料: 'feedback-collect',
    模组: 'feedback-mods',
    修改器: 'feedback-modifiers',
    攻略: 'feedback-guides',
    站点问题: null,
    其他: null,
  });
  for (const [type, workflow] of Object.entries(TYPE_TO_WORKFLOW)) {
    assert.equal(TYPE_TO_EVENT[type] != null, workflow != null, type);
  }
});

test('buildIssueTitle 渲染标题', () => {
  assert.equal(buildIssueTitle(entry), '[反馈] 游戏资料 · Factorio（异星工厂）');
});

test('buildIssueBody 与模板逐字段对齐', () => {
  assert.equal(buildIssueBody(entry), templateBody);
});

test('buildIssueBody 输出可与解析模块往返', () => {
  assert.deepEqual(parseFeedbackBody(buildIssueBody(entry)), entry);
});

test('buildIssueBody 与 issue 模板正文保持同一口径', () => {
  const templatePath = fileURLToPath(
    new URL('../../../.github/ISSUE_TEMPLATE/feedback.md', import.meta.url),
  );
  // Windows 检出（core.autocrlf=true）会把模板转成 CRLF，比较前统一成 LF。
  const raw = readFileSync(templatePath, 'utf8').replace(/\r\n/g, '\n');
  const body = raw
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/^\n+/, '')
    .replace(/\n$/, '');
  assert.equal(buildIssueBody(parseFeedbackBody(body)), body);
});
