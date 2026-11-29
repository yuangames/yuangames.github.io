// 采集任务的单一配置入口。路径全部相对仓库根解析，脚本从任何工作目录调用都指向同一处。
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..', '..');

const int = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  // 3DM MOD 站。列表与详情走站点自身的 JSON 接口，见 src/channels/3dmgame.js。
  sourceBase: process.env.COLLECTOR_SOURCE_BASE ?? 'https://mod.3dmgame.com',
  assetsBase: process.env.COLLECTOR_ASSETS_BASE ?? 'https://assets-mod.3dmgame.com',
  // 候选窗口：每轮从来源列表页取前 N 条 mod 扫描。
  window: int(process.env.COLLECTOR_MOD_WINDOW, 20),
  // 单轮最多发布或更新几条；工单 02 只到候选管线，此限额留给工单 03。
  perRunLimit: int(process.env.COLLECTOR_LIMIT, 10),

  fetch: {
    timeoutMs: int(process.env.COLLECTOR_FETCH_TIMEOUT_MS, 30_000),
    retries: int(process.env.COLLECTOR_FETCH_RETRIES, 2),
    intervalMs: int(process.env.COLLECTOR_FETCH_INTERVAL_MS, 800),
    maxPageSize: 100,
  },

  paths: {
    articles: path.join(repoRoot, 'site', 'src', 'content', 'articles'),
    assets: path.join(repoRoot, 'site', 'src', 'assets', 'mods'),
    stateFile: path.join(repoRoot, 'tools', 'mod-collector', 'state.json'),
    sourcesFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'sources.json'),
    aliasesFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'game-aliases.json'),
  },
};
