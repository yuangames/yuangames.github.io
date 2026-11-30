import test from 'node:test';
import assert from 'node:assert/strict';

import { compareOutcome, applyPendingName, parseNameMap } from '../src/result.js';

const mapping = (overrides = {}) => ({
  appid: '526870',
  nameEn: 'Factorio',
  nameCn: '异星工厂',
  genres: ['模拟', '策略'],
  updatedAt: '2026-11-30',
  ...overrides,
});

test('页面变化判定为 page-updated', () => {
  const outcome = compareOutcome({
    before: { pageFile: 'old', mappingEntry: mapping() },
    after: { pageFile: 'new', mappingEntry: mapping() },
  });
  assert.equal(outcome, 'page-updated');
});

test('页面变化优先于映射变化', () => {
  const outcome = compareOutcome({
    before: { pageFile: 'old', mappingEntry: mapping() },
    after: { pageFile: 'new', mappingEntry: mapping({ nameCn: '异星工厂2' }) },
  });
  assert.equal(outcome, 'page-updated');
});

test('仅映射变化判定为 mapping-updated', () => {
  const outcome = compareOutcome({
    before: { pageFile: 'same', mappingEntry: mapping() },
    after: { pageFile: 'same', mappingEntry: mapping({ nameCn: '异星工厂2' }) },
  });
  assert.equal(outcome, 'mapping-updated');
});

test('完全一致判定为 none', () => {
  const outcome = compareOutcome({
    before: { pageFile: 'same', mappingEntry: mapping() },
    after: { pageFile: 'same', mappingEntry: mapping() },
  });
  assert.equal(outcome, 'none');
});

test('映射比较忽略 updatedAt', () => {
  const outcome = compareOutcome({
    before: { pageFile: 'same', mappingEntry: mapping({ updatedAt: '2026-11-30' }) },
    after: { pageFile: 'same', mappingEntry: mapping({ updatedAt: '2026-12-01' }) },
  });
  assert.equal(outcome, 'none');
});

test('映射深比较能发现嵌套字段变化', () => {
  const outcome = compareOutcome({
    before: { pageFile: null, mappingEntry: mapping() },
    after: { pageFile: null, mappingEntry: mapping({ genres: ['模拟'] }) },
  });
  assert.equal(outcome, 'mapping-updated');
});

test('页面从有到无也算页面变化', () => {
  const outcome = compareOutcome({
    before: { pageFile: 'same', mappingEntry: null },
    after: { pageFile: null, mappingEntry: null },
  });
  assert.equal(outcome, 'page-updated');
});

test('两侧页面均为空时只比较映射', () => {
  const outcome = compareOutcome({
    before: { pageFile: null, mappingEntry: mapping() },
    after: { pageFile: null, mappingEntry: mapping({ nameEn: 'Factorio 2' }) },
  });
  assert.equal(outcome, 'mapping-updated');
});

test('parseNameMap 从原始文本恢复 confirmed 与 pending', () => {
  const map = parseNameMap(
    JSON.stringify({ confirmed: { factorio: '异星工厂' }, pending: { witcher: '巫师' } }),
  );
  assert.deepEqual(map, {
    confirmed: { factorio: '异星工厂' },
    pending: { witcher: '巫师' },
  });
});

test('parseNameMap 兼容旧版 names 分区', () => {
  const map = parseNameMap(JSON.stringify({ names: { factorio: '异星工厂' } }));
  assert.deepEqual(map, { confirmed: { factorio: '异星工厂' }, pending: {} });
});

test('parseNameMap 文件缺失或内容非法时返回 null，由调用方回退', () => {
  assert.equal(parseNameMap(null), null);
  assert.equal(parseNameMap(undefined), null);
  assert.equal(parseNameMap('{ 不是 JSON'), null);
});

test('applyPendingName 写入 pending[nameKey(nameEn)]', () => {
  const nameMap = { confirmed: {}, pending: {} };
  const changed = applyPendingName(nameMap, {
    nameEn: 'Factorio',
    suggestedNameCn: '异星工厂',
  });
  assert.equal(changed, true);
  assert.deepEqual(nameMap.pending, { factorio: '异星工厂' });
});

test('applyPendingName 已存在同值时返回 false 且不改动', () => {
  const nameMap = { confirmed: {}, pending: { factorio: '异星工厂' } };
  const changed = applyPendingName(nameMap, {
    nameEn: 'Factorio',
    suggestedNameCn: '异星工厂',
  });
  assert.equal(changed, false);
  assert.deepEqual(nameMap.pending, { factorio: '异星工厂' });
});

test('applyPendingName 不影响 confirmed', () => {
  const nameMap = { confirmed: { factorio: '异星工厂' }, pending: {} };
  applyPendingName(nameMap, { nameEn: 'Factorio', suggestedNameCn: '异星工厂2' });
  assert.deepEqual(nameMap.confirmed, { factorio: '异星工厂' });
  assert.deepEqual(nameMap.pending, { factorio: '异星工厂2' });
});

test('applyPendingName 缺 suggestedNameCn 或 nameEn 时不写入', () => {
  const nameMap = { confirmed: {}, pending: {} };
  assert.equal(
    applyPendingName(nameMap, { nameEn: 'Factorio', suggestedNameCn: '' }),
    false,
  );
  assert.equal(
    applyPendingName(nameMap, { nameEn: '', suggestedNameCn: '异星工厂' }),
    false,
  );
  assert.equal(
    applyPendingName(nameMap, { nameEn: 'Factorio', suggestedNameCn: '   ' }),
    false,
  );
  assert.deepEqual(nameMap.pending, {});
});

test('applyPendingName 自动创建 pending 分区', () => {
  const nameMap = {};
  const changed = applyPendingName(nameMap, {
    nameEn: 'Factorio',
    suggestedNameCn: '异星工厂',
  });
  assert.equal(changed, true);
  assert.deepEqual(nameMap.pending, { factorio: '异星工厂' });
});
