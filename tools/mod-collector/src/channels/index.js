// 源适配器注册表：按 source id 解析适配器，index.js 不再直接绑定某一源。
// 新增源时在这里登记，并在 data/sources.json 增加对应条目。
import * as threemg from './3dmgame.js';
import * as ali213 from './ali213.js';
import * as gamersky from './gamersky.js';
import * as xmodo from './xmodo.js';
import * as playerpower from './playerpower.js';
import * as caimogu from './caimogu.js';
import * as mountblade from './mountblade.js';
import * as afdian from './afdian.js';

const registry = new Map([
  ['3dmgame', threemg],
  ['ali213', ali213],
  ['gamersky', gamersky],
  ['xmodo', xmodo],
  ['playerpower', playerpower],
  ['caimogu', caimogu],
  ['mountblade', mountblade],
  ['afdian', afdian],
]);

export function registeredAdapterIds() {
  return [...registry.keys()];
}

export function resolveAdapter(id) {
  const adapter = registry.get(id);
  if (!adapter) throw new Error(`未注册的采集适配器：${id}`);
  return adapter;
}
