import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAdapter, registeredAdapterIds } from '../src/channels/index.js';

test('注册表按 source id 暴露 3DM 与游侠适配器', () => {
  assert.deepEqual(registeredAdapterIds(), ['3dmgame', 'ali213']);
  assert.equal(resolveAdapter('3dmgame').adapterId, '3dmgame');
  assert.equal(resolveAdapter('ali213').adapterId, 'ali213');
});

test('未注册的适配器抛错，避免静默回退', () => {
  assert.throws(() => resolveAdapter('missing'), /未注册/);
});
