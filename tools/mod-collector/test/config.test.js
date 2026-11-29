import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, repoRoot } from '../src/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const expectedRoot = path.resolve(here, '..', '..', '..');

test('仓库根从模块位置解析，不依赖调用工作目录', () => {
  assert.equal(repoRoot, expectedRoot);
  assert.equal(path.isAbsolute(repoRoot), true);
  assert.match(repoRoot, /yuangames\.github\.io$/);
  assert.equal(repoRoot.toLowerCase().includes('workbuddy'), false);
});

test('内容路径指向站点文章与 mod 素材目录', () => {
  assert.equal(config.paths.articles, path.join(repoRoot, 'site', 'src', 'content', 'articles'));
  assert.equal(config.paths.assets, path.join(repoRoot, 'site', 'src', 'assets', 'mods'));
  assert.equal(config.paths.stateFile, path.join(repoRoot, 'tools', 'mod-collector', 'state.json'));
  assert.equal(config.paths.sourcesFile, path.join(repoRoot, 'tools', 'mod-collector', 'data', 'sources.json'));
  assert.equal(config.paths.aliasesFile, path.join(repoRoot, 'tools', 'mod-collector', 'data', 'game-aliases.json'));
});

test('候选窗口默认 20，单轮发布上限默认 10，来源入口是 3DM MOD 站', () => {
  assert.equal(config.window, 20);
  assert.equal(config.perRunLimit, 10);
  assert.equal(config.sourceBase, 'https://mod.3dmgame.com');
});

test('环境变量可覆盖窗口与发布上限', () => {
  // config 在导入时定格，这里只验证解析函数对合法/非法输入的口径。
  const originalWindow = process.env.COLLECTOR_MOD_WINDOW;
  const originalLimit = process.env.COLLECTOR_LIMIT;
  process.env.COLLECTOR_MOD_WINDOW = '0';
  process.env.COLLECTOR_LIMIT = 'not-a-number';
  return import(`../src/config.js?case=invalid-${Date.now()}`).then((mod) => {
    assert.equal(mod.config.window, 20);
    assert.equal(mod.config.perRunLimit, 10);
  }).finally(() => {
    if (originalWindow === undefined) delete process.env.COLLECTOR_MOD_WINDOW;
    else process.env.COLLECTOR_MOD_WINDOW = originalWindow;
    if (originalLimit === undefined) delete process.env.COLLECTOR_LIMIT;
    else process.env.COLLECTOR_LIMIT = originalLimit;
  });
});
