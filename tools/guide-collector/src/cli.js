// 命令行解析。只认三个开关：--dry-run / --force <a,b,c> / --limit <n> / --help。
// 参数透传口径与游戏库采集器一致：pnpm collect -- --dry-run。
export function parseArgs(argv = process.argv.slice(2)) {
  const options = { dryRun: false, force: [], limit: null, help: false, unknown: [] };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--force') {
      const value = argv[++i];
      if (value === undefined) throw new Error('--force 需要一个值，形如 --force elden-ring,baldurs-gate-3');
      options.force.push(...splitList(value));
    } else if (arg.startsWith('--force=')) {
      options.force.push(...splitList(arg.slice('--force='.length)));
    } else if (arg === '--limit') {
      const value = Number.parseInt(argv[++i] ?? '', 10);
      if (!Number.isFinite(value) || value <= 0) throw new Error('--limit 需要一个正整数');
      options.limit = value;
    } else if (arg.startsWith('--limit=')) {
      const value = Number.parseInt(arg.slice('--limit='.length), 10);
      if (!Number.isFinite(value) || value <= 0) throw new Error('--limit 需要一个正整数');
      options.limit = value;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      options.unknown.push(arg);
    }
  }

  options.force = [...new Set(options.force)];
  return options;
}

function splitList(value) {
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export const HELP_TEXT = `用法：node src/index.js [选项]

  --dry-run            只演算并打印本轮计划，不写任何文件
  --force <a,b,c>      强制发布指定系列（逗号分隔），绕过后续质量门并标记 forced
  --limit <n>          覆盖本轮发布上限（默认取 GUIDES_LIMIT / COLLECTOR_GUIDES_LIMIT）
  --help               显示本帮助`;
