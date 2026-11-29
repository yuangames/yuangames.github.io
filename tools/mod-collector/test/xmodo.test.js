import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isModListPage,
  parseModList,
  collectCandidates,
  XmodoUnavailableError,
} from '../src/channels/xmodo.js';

const here = import.meta.dirname;
const currentHome = () => fs.readFile(path.join(here, 'fixtures', 'xmodo', 'current-home.html'), 'utf8');

test('当前域名响应被识别为非 MOD 列表页（无候选、不伪造数据）', async () => {
  const html = await currentHome();
  assert.equal(isModListPage(html), false);
  assert.deepEqual(parseModList(html), []);
});

test('collectCandidates 探测到站点迁移时抛 XmodoUnavailableError', async () => {
  await assert.rejects(
    collectCandidates({ window: 1, gameIds: ['1151'], fetchText: currentHome, sleep: async () => {} }),
    (error) => error instanceof XmodoUnavailableError && /不含 MOD 条目/.test(error.message),
  );
});

test('窗口无效时先抛参数错误，不做网络请求', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, gameIds: ['1151'], fetchText: async () => { throw new Error('不该请求'); } }),
    /候选窗口无效/,
  );
});
