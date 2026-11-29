import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameIndex } from '../src/games.js';
import { buildCandidateReport, renderCandidateReport, REQUIRED_FIELDS } from '../src/report.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const articlesDir = path.join(here, 'fixtures', 'articles');
const source = { id: '3dmgame', name: '3DM MOD站' };

const listEntries = [
  { sourceId: '261926', title: '巫师3 任务倍率', gameName: '巫师3：狂猎', gameEname: 'The Witcher 3: Wild Hunt', url: 'https://mod.3dmgame.com/mod/261926' },
  { sourceId: '260001', title: '无人深空 地形改造器', gameName: '无人深空', gameEname: "No Man's Sky", url: 'https://mod.3dmgame.com/mod/260001' },
  { sourceId: '261224', title: 'BOSS挑战模式', gameName: '影之刃零', gameEname: 'Phantom Blade Zero', url: 'https://mod.3dmgame.com/mod/261224' },
];

const details = new Map([
  ['261926', { detail: { title: '巫师3 任务倍率', modAuthor: 'A100N', url: 'https://mod.3dmgame.com/mod/261926', downloadEntries: [{ url: 'https://dmod.3dmgame.com/x.zip', kind: 'direct' }] } }],
  ['260001', { detail: { title: '无人深空 地形改造器', modAuthor: 'skybuilder', url: 'https://mod.3dmgame.com/mod/260001', downloadEntries: [] } }],
]);

test('必填字段清单与模板一致', () => {
  assert.deepEqual(REQUIRED_FIELDS, ['title', 'game', 'modAuthor', 'sourceName', 'sourceUrl', 'downloadLinks']);
});

test('候选报告统计扫描数、关联率、候选数与字段完整度', async () => {
  const index = await loadGameIndex(articlesDir);
  const report = buildCandidateReport({ source, listEntries, details, gameIndex: index, aliases: {} });
  assert.equal(report.scanned, 3);
  assert.equal(report.associated, 2);
  assert.equal(report.unmatched.length, 1);
  assert.equal(report.unmatched[0].gameName, '影之刃零');
  assert.equal(report.candidateCount, 2);
  assert.equal(report.fieldCompleteness.complete, 1);
  assert.equal(report.fieldCompleteness.total, 2);
  assert.ok(report.fieldCompleteness.missing.includes('downloadLinks'));
  const witcher = report.candidates.find((candidate) => candidate.sourceId === '261926');
  assert.equal(witcher.game, 'game-witcher-3-wild-hunt-remastered');
  assert.equal(witcher.matchedBy, 'base-name');
  assert.equal(witcher.complete, true);
});

test('关联率为 0 时报告不产生候选', async () => {
  const index = await loadGameIndex(articlesDir);
  const report = buildCandidateReport({
    source,
    listEntries: [{ sourceId: '1', title: '辐射4 mod', gameName: '辐射4', gameEname: 'Fallout 4' }],
    details,
    gameIndex: index,
    aliases: {},
  });
  assert.equal(report.associationRate, 0);
  assert.equal(report.candidateCount, 0);
});

test('渲染文本包含候选数、关联率与完整度', async () => {
  const index = await loadGameIndex(articlesDir);
  const report = buildCandidateReport({ source, listEntries, details, gameIndex: index, aliases: {} });
  const text = renderCandidateReport(report);
  assert.match(text, /扫描 3/);
  assert.match(text, /关联 2/);
  assert.match(text, /候选 2/);
  assert.match(text, /完整度 1\/2/);
});
