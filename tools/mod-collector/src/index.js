// MOD 采集主入口。工单 02 只到候选管线：抓 3DM MOD 站列表与详情，输出候选报告，
// 不写文章、不写 state、不下图片。发布、白名单过滤与图片入库留给工单 03。
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { fetchJson } from './http.js';
import { collectCandidates, fetchModDetail } from './channels/3dmgame.js';
import { loadGameIndex, loadAliases } from './games.js';
import { buildCandidateReport, renderCandidateReport } from './report.js';
import { readSources, selectSource } from './sources.js';

const HELP_TEXT = `用法：node src/index.js [--dry-run] [--source <id>] [--window <n>] [--json]

  --dry-run   只输出候选报告（本工单默认行为，绝不落盘）
  --source    指定来源 id（默认取源注册表里第一个启用的源）
  --window    候选窗口大小，默认取配置（20）
  --json      以 JSON 输出候选报告`;

const parseArgs = (argv) => {
  const args = { dryRun: true, source: '', window: 0, json: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--source') args.source = argv[++index] ?? '';
    else if (arg === '--window') {
      const value = Number.parseInt(argv[++index] ?? '', 10);
      if (!Number.isFinite(value) || value <= 0) throw new Error(`候选窗口无效：${argv[index]}`);
      args.window = value;
    } else throw new Error(`未知参数：${arg}`);
  }
  return args;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 候选管线：列表窗口 -> 关联已收录游戏 -> 抓详情 -> 报告。任何一条详情失败只记录，不拖垮整轮。 */
export async function run({
  source,
  window: windowSize = config.window,
  fetchJson: fetcher = fetchJson,
  sleep: wait = sleep,
  stdout = console.log,
  json = false,
  gameIndex,
  aliases,
} = {}) {
  const index = gameIndex ?? await loadGameIndex(config.paths.articles);
  const aliasTable = aliases ?? await loadAliases(config.paths.aliasesFile);
  const listEntries = await collectCandidates({ window: windowSize, fetchJson: fetcher });
  stdout(`[source] ${source.name}：列表 ${listEntries.length} 条（窗口 ${windowSize}），开始抓详情`);

  const details = new Map();
  for (const entry of listEntries) {
    try {
      const detail = await fetchModDetail(entry.sourceId, { fetchJson: fetcher });
      details.set(entry.sourceId, { detail });
    } catch (error) {
      details.set(entry.sourceId, { error: error.message });
    }
    await wait(config.fetch.intervalMs);
  }

  const report = buildCandidateReport({ source, listEntries, details, gameIndex: index, aliases: aliasTable });
  stdout(json ? JSON.stringify(report, null, 2) : renderCandidateReport(report));
  return report;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[cli] ${error.message}`);
    console.error(HELP_TEXT);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(HELP_TEXT);
    return;
  }

  const sources = await readSources();
  const source = selectSource(sources, args.source);
  if (!source) {
    console.error(`[source] 未找到来源：${args.source || '(默认)'}`);
    process.exitCode = 1;
    return;
  }

  const windowSize = args.window || source.window || config.window;
  await run({ source, window: windowSize, json: args.json });
  console.log('[run] 工单 02 仅候选管线：未写文章、未写 state、未下载图片');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
