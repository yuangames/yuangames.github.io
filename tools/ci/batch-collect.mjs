#!/usr/bin/env node
// 一次性批量补库：串行调用各采集器入口，本地运行，不提交、不推送。
// 只复用现有 src/index.js，不重写采集逻辑；单类失败不中断，末尾汇总退出码。
//
// 翻译：默认启动本地 Python 服务（tools/ci/translate_service.py，translators 库多引擎，
// 失败回退 MyMemory / LibreTranslate），并把 COLLECTOR_TRANSLATOR_URL 指向它。
// 若已自行设置 COLLECTOR_TRANSLATOR_URL，则不启动本地服务。
//
// 用法：
//   node tools/ci/batch-collect.mjs                       # 游戏 200 / MOD 100 / 修改器 100
//   node tools/ci/batch-collect.mjs --games 20 --mods 20 --trainers 20
//   node tools/ci/batch-collect.mjs --only games --games 50
//   node tools/ci/batch-collect.mjs --dry-run             # 只演算，不落盘
//
// 前置：各采集器目录已安装依赖（pnpm install）；游戏翻译需 Python 3 与 translators 库
//       （python -m pip install translators）。缺库时自动退化为仅用公共 URL。
// 提示：游戏全量扫描会翻完来源站列表页，约 15-30 分钟；免费翻译额度有限，可分天跑；
//       批量会上调图片仓库预算，注意仓库体积增长。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const translateService = path.join(repoRoot, 'tools', 'ci', 'translate_service.py');
const READY_TIMEOUT_MS = 20_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const HELP_TEXT = `用法：node tools/ci/batch-collect.mjs [选项]
  --games <n>      游戏批量发布上限（默认 200；0 跳过）
  --mods <n>       MOD 批量发布上限（默认 100；0 跳过）
  --trainers <n>   修改器批量发布上限（默认 100；0 跳过）
  --guides <n>     攻略批量发布上限（默认 0=跳过；picks.json 需已配来源 URL）
  --only <kind>    只跑指定类别：games | mods | trainers | guides
  --port <n>       本地翻译服务端口（默认 8765）
  --no-translate-service  不启动本地翻译服务（游戏将跳过简介翻译）
  --dry-run        只演算，不落盘（透传给各采集器）
  --help, -h       显示本帮助

翻译：
  默认启动 tools/ci/translate_service.py（translators 库多引擎，失败回退 MyMemory/LibreTranslate），
  并自动把 COLLECTOR_TRANSLATOR_URL 指向本地服务。已自行设置该环境变量时不再启动本地服务。

示例：
  node tools/ci/batch-collect.mjs                       # 默认批量
  node tools/ci/batch-collect.mjs --games 20 --mods 20 --trainers 20
  node tools/ci/batch-collect.mjs --only games --games 50 --dry-run`;

const OPTION_KEYS = { '--games': 'games', '--mods': 'mods', '--trainers': 'trainers', '--guides': 'guides' };
const KINDS = ['games', 'mods', 'trainers', 'guides'];

const parseArgs = (argv) => {
  const args = {
    games: 200, mods: 100, trainers: 100, guides: 0,
    only: '', port: 8765, noTranslateService: false, dryRun: false, help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--no-translate-service') args.noTranslateService = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--only') {
      const value = argv[++index] ?? '';
      if (!KINDS.includes(value)) throw new Error(`--only 只能是 ${KINDS.join(' | ')}`);
      args.only = value;
    } else if (arg === '--port') {
      const value = Number.parseInt(argv[++index] ?? '', 10);
      if (!Number.isFinite(value) || value <= 0) throw new Error('数值无效：--port');
      args.port = value;
    } else if (OPTION_KEYS[arg]) {
      const value = Number.parseInt(argv[++index] ?? '', 10);
      if (!Number.isFinite(value) || value < 0) throw new Error(`数值无效：${arg}`);
      args[OPTION_KEYS[arg]] = value;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return args;
};

const hasDependencies = async (dir) => {
  try {
    await fs.access(path.join(dir, 'node_modules'));
    return true;
  } catch {
    return false;
  }
};

const runCollector = (cwd, args, env) => new Promise((resolve) => {
  const childEnv = { ...process.env, ...env };
  // Node/OpenSSL 在部分 Windows 环境下无法验证 Steam 的证书链（UNABLE_TO_VERIFY_LEAF_SIGNATURE），
  // 统一改用系统 CA；对 Linux/CI 无副作用。
  childEnv.NODE_OPTIONS = [childEnv.NODE_OPTIONS, '--use-system-ca'].filter(Boolean).join(' ');
  const child = spawn(process.execPath, ['src/index.js', ...args], {
    cwd,
    env: childEnv,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(`[batch] 启动失败：${error.message}`);
    resolve(1);
  });
  child.on('close', (code) => resolve(code ?? 1));
});

/** 依次尝试常见 Python 命令，返回第一个可用的。 */
const findPython = async () => {
  const candidates = [process.env.COLLECTOR_PYTHON, 'python', 'python3', 'py'].filter(Boolean);
  for (const command of candidates) {
    const ok = await new Promise((resolve) => {
      const child = spawn(command, ['--version'], { stdio: 'ignore' });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
    });
    if (ok) return command;
  }
  return null;
};

const hasTranslators = (python) => new Promise((resolve) => {
  const child = spawn(python, ['-c', 'import translators'], { stdio: 'ignore' });
  child.on('error', () => resolve(false));
  child.on('close', (code) => resolve(code === 0));
});

const startTranslateService = ({ python, port, noLibrary }) => new Promise((resolve, reject) => {
  const args = [translateService, '--host', '127.0.0.1', '--port', String(port)];
  if (noLibrary) args.push('--no-library');
  const child = spawn(python, args, { stdio: ['ignore', 'pipe', 'inherit'] });
  let settled = false;
  child.stdout.on('data', (chunk) => {
    if (settled || !String(chunk).includes('服务已启动')) return;
    settled = true;
    resolve(child);
  });
  child.on('error', (error) => {
    if (settled) return;
    settled = true;
    reject(error);
  });
  child.on('close', (code) => {
    if (settled) return;
    settled = true;
    reject(new Error(`翻译服务启动失败（退出码 ${code}）`));
  });
});

/** 空文本探测：服务返回 400 即说明已就绪，不消耗翻译额度。 */
const waitTranslateReady = async (port) => {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/translate?q=&langpair=en|zh`);
      if (response.status === 400) return true;
    } catch {
      // 服务尚未监听，继续等待
    }
    await sleep(500);
  }
  return false;
};

const GIB = 1024 * 1024 * 1024;

const buildJobs = (args, translatorUrl) => [
  {
    key: 'games',
    title: '游戏库采集',
    dir: path.join(repoRoot, 'tools', 'game-collector'),
    enabled: args.games > 0,
    args: [],
    env: {
      // 批量补库翻完全站列表页；日常定时任务仍由工作流用 8 页小窗口。
      COLLECTOR_LIST_PAGES: 'all',
      COLLECTOR_LIMIT: String(args.games),
      // 回补旧映射不是本次重点，限制上限减少耗时。
      COLLECTOR_MAPPING_REFRESH_LIMIT: '50',
      COLLECTOR_IMAGE_REPO_BUDGET: String(2 * GIB),
      ...(translatorUrl ? { COLLECTOR_TRANSLATOR_URL: translatorUrl } : {}),
    },
  },
  {
    key: 'mods',
    title: 'MOD 采集',
    dir: path.join(repoRoot, 'tools', 'mod-collector'),
    enabled: args.mods > 0,
    args: ['--window', String(args.mods * 2), '--limit', String(args.mods)],
    env: {
      COLLECTOR_SCAN_LIMIT: String(args.mods * 3),
      // 逐游戏扫描会按已收录游戏数放大请求，批量时压到最小。
      COLLECTOR_PER_GAME_WINDOW: '1',
      COLLECTOR_MOD_IMAGE_REPO_BUDGET: String(GIB),
    },
  },
  {
    key: 'trainers',
    title: '修改器采集',
    dir: path.join(repoRoot, 'tools', 'trainer-collector'),
    enabled: args.trainers > 0,
    // pending 多于 limit 时采集器自动按发布日期从旧到新补库。
    args: ['--pages', '20', '--limit', String(args.trainers)],
    env: {},
  },
  {
    key: 'guides',
    title: '攻略采集',
    dir: path.join(repoRoot, 'tools', 'guide-collector'),
    enabled: args.guides > 0,
    args: ['--limit', String(args.guides)],
    env: {},
  },
];

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[batch] ${error.message}`);
    console.error(HELP_TEXT);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(HELP_TEXT);
    return;
  }

  const selected = buildJobs(args, null).filter((job) => job.enabled && (!args.only || job.key === args.only));
  if (!selected.length) {
    console.log('[batch] 没有要运行的类别（对应数量为 0 或 --only 未命中）。');
    return;
  }

  for (const job of selected) {
    if (!(await hasDependencies(job.dir))) {
      console.error(`[batch] ${job.title} 缺少依赖：请先在 ${path.relative(repoRoot, job.dir)} 执行 pnpm install`);
      process.exitCode = 1;
      return;
    }
  }

  // 游戏需要翻译：优先用已配置的环境变量，否则启动本地 Python 翻译服务。
  let translatorUrl = (process.env.COLLECTOR_TRANSLATOR_URL ?? '').trim();
  let serviceChild = null;
  if (selected.some((job) => job.key === 'games') && !translatorUrl && !args.noTranslateService) {
    const python = await findPython();
    if (!python) {
      console.warn('[batch] 未找到 Python，游戏将跳过简介翻译（可安装 Python 后重跑）。');
    } else {
      const library = await hasTranslators(python);
      if (!library) {
        console.warn('[batch] 未安装 translators 库，翻译服务仅用 MyMemory/LibreTranslate；可运行 `python -m pip install translators` 启用多引擎。');
      }
      try {
        serviceChild = await startTranslateService({ python, port: args.port, noLibrary: !library });
        if (!(await waitTranslateReady(args.port))) throw new Error('翻译服务未就绪');
        translatorUrl = `http://127.0.0.1:${args.port}/translate`;
        console.log(`[batch] 本地翻译服务已就绪：${translatorUrl}`);
      } catch (error) {
        console.error(`[batch] 本地翻译服务启动失败：${error.message}；游戏将跳过简介翻译。`);
        if (serviceChild) {
          try { serviceChild.kill(); } catch { /* 忽略 */ }
          serviceChild = null;
        }
      }
    }
  }

  try {
    const jobs = buildJobs(args, translatorUrl)
      .filter((job) => job.enabled && (!args.only || job.key === args.only));
    const dryRunNote = args.dryRun ? '（dry-run）' : '';
    console.log(`[batch] 计划：${jobs.map((job) => `${job.title}${dryRunNote}`).join(' → ')}`);
    const results = [];
    for (const job of jobs) {
      console.log(`\n[batch] ===== ${job.title} =====`);
      const code = await runCollector(job.dir, [...job.args, ...(args.dryRun ? ['--dry-run'] : [])], job.env);
      results.push({ title: job.title, code });
    }

    console.log('\n[batch] 汇总：');
    for (const result of results) {
      console.log(`  ${result.title}: ${result.code === 0 ? '成功' : `失败（退出码 ${result.code}）`}`);
    }
    if (results.some((result) => result.code !== 0)) process.exitCode = 1;
  } finally {
    if (serviceChild) {
      try { serviceChild.kill(); } catch { /* 忽略 */ }
    }
  }
}

main().catch((error) => {
  console.error(`[batch] ${error?.stack ?? error?.message ?? error}`);
  process.exitCode = 1;
});
