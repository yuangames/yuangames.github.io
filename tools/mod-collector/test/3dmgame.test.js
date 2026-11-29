import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModList, parseModDetail, collectCandidates } from '../src/channels/3dmgame.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = async (name) => JSON.parse(await fs.readFile(path.join(here, 'fixtures', '3dmgame', name), 'utf8'));

test('解析列表页：保留 sourceId、详情 URL、游戏名与原始入口字段', async () => {
  const entries = parseModList(await fixture('list.json'));
  assert.equal(entries.length, 3);
  const [first] = entries;
  assert.equal(first.sourceId, '261926');
  assert.equal(first.url, 'https://mod.3dmgame.com/mod/261926');
  assert.equal(first.title, '【转载】巫师3：狂猎 任务经验与金币奖励倍率');
  assert.equal(first.gameName, '巫师3：狂猎');
  assert.equal(first.gamePath, 'TheWitcher3');
  assert.equal(first.modAuthor, 'A100N');
  assert.equal(first.cover, 'https://mod.3dmgame.com/static/upload/logo/croppedImg_w3.png');
});

test('解析详情页：提取字段、截图与原始下载入口', async () => {
  const detail = parseModDetail(await fixture('detail.json'), 'https://mod.3dmgame.com/mod/261926');
  assert.equal(detail.sourceId, '261926');
  assert.equal(detail.title, '【转载】巫师3：狂猎 任务经验与金币奖励倍率');
  assert.equal(detail.gameName, '巫师3：狂猎');
  assert.equal(detail.modAuthor, 'A100N');
  assert.equal(detail.modVersion, '1.6');
  assert.equal(detail.updatedAt, '2026-11-29T05:09:25.254Z');
  assert.equal(detail.cover, 'https://mod.3dmgame.com/static/upload/logo/croppedImg_w3.png');
  assert.deepEqual(detail.screenshots, [
    'https://assets-mod.3dmgame.com/static/upload/mod/202611/MODw3shot1.webp',
    'https://assets-mod.3dmgame.com/static/upload/mod/202611/MODw3shot2.webp',
  ]);
  assert.equal(detail.downloadEntries.length, 2);
  assert.equal(detail.downloadEntries[0].url, 'https://dmod.3dmgame.com/static/upload/resource2/202611/w3-reward.zip');
  assert.equal(detail.downloadEntries[0].format, '本地下载');
  assert.equal(detail.downloadEntries[0].kind, 'direct');
  assert.equal(detail.downloadEntries[1].host, 'pan.xunlei.com');
  assert.equal(detail.downloadEntries[1].kind, 'netdisk');
  assert.ok(detail.descriptionParagraphs.length >= 1);
  assert.equal(detail.descriptionSourceUrl, 'https://mod.3dmgame.com/mod/261926');
});

test('候选窗口按列表顺序截断，并把列表请求发到站点 JSON 接口', async () => {
  const payload = await fixture('list.json');
  const calls = [];
  const fetchJson = async (url, options) => {
    calls.push({ url, options });
    return payload;
  };
  const entries = await collectCandidates({ window: 2, fetchJson, sleep: async () => {} });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].sourceId, '261926');
  assert.equal(entries[1].sourceId, '261224');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/search\/getModlist$/);
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.body.gameType, 0);
});
