import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAdapter, registeredAdapterIds } from '../src/channels/index.js';

test('注册表按 source id 暴露全部适配器', () => {
  assert.deepEqual(
    registeredAdapterIds(),
    ['3dmgame', 'ali213', 'gamersky', 'xmodo', 'playerpower', 'caimogu', 'mountblade', 'afdian'],
  );
  for (const id of registeredAdapterIds()) {
    assert.equal(resolveAdapter(id).adapterId, id);
  }
});

test('未注册的适配器抛错，避免静默回退', () => {
  assert.throws(() => resolveAdapter('missing'), /未注册/);
});
