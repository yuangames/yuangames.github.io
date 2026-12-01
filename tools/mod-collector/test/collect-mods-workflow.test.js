import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const workflowPath = path.join(root, '.github', 'workflows', 'collect-mods.yml');

const readWorkflow = () => fs.readFile(workflowPath, 'utf8');

test('collect-mods.yml 存在且启用每周定时、次日补跑与手动触发', async () => {
  const source = await readWorkflow();
  assert.match(source, /cron:\s*'17 18 \* \* 1'/);
  assert.match(source, /cron:\s*'17 18 \* \* 2'/);
  assert.match(source, /workflow_dispatch:/);
});

test('手动触发暴露 dry_run 布尔与可选 limit', async () => {
  const source = await readWorkflow();
  assert.match(source, /dry_run:\s*$/m);
  assert.match(source, /^\s{8}type:\s*boolean$/m);
  assert.match(source, /limit:\s*$/m);
  assert.match(source, /^\s{8}required:\s*false$/m);
});

test('检出禁用凭据持久化，pnpm 与 Node 版本固定，缓存同时覆盖两个 lockfile', async () => {
  const source = await readWorkflow();
  assert.match(source, /actions\/checkout@v7/);
  assert.match(source, /persist-credentials:\s*false/);
  assert.match(source, /pnpm\/action-setup@v6/);
  assert.match(source, /version:\s*10\.34\.5/);
  assert.match(source, /actions\/setup-node@v7/);
  assert.match(source, /node-version:\s*22/);
  assert.match(source, /cache:\s*pnpm/);
  assert.match(source, /tools\/mod-collector\/pnpm-lock\.yaml/);
  assert.match(source, /site\/pnpm-lock\.yaml/);
});

test('安装 mod-collector 与 site 依赖并运行采集器测试', async () => {
  const source = await readWorkflow();
  assert.match(source, /pnpm install --frozen-lockfile/);
  assert.match(source, /working-directory:\s*tools\/mod-collector/);
  assert.match(source, /working-directory:\s*site/);
  assert.match(source, /pnpm --dir tools\/mod-collector check/);
});

test('采集步骤复用 LLM 密钥，并按 dry_run 与 limit 传参', async () => {
  const source = await readWorkflow();
  for (const key of ['COLLECTOR_LLM_BASE_URL', 'COLLECTOR_LLM_API_KEY', 'COLLECTOR_LLM_MODEL']) {
    assert.match(source, new RegExp(`secrets\\.${key}`), key);
  }
  assert.match(source, /DRY_RUN_INPUT/);
  assert.match(source, /LIMIT_INPUT/);
  assert.match(source, /--dry-run/);
  assert.match(source, /--limit/);
  assert.match(source, /node src\/index\.js/);
});

test('非 dry-run 才验证站点构建并用提交脚本推送', async () => {
  const source = await readWorkflow();
  assert.match(source, /if:\s*\$\{\{\s*!inputs\.dry_run\s*\}\}/);
  assert.match(source, /pnpm check && pnpm build/);
  assert.match(source, /SITE_URL:\s*https:\/\/yuangames\.github\.io/);
  assert.match(source, /bash tools\/mod-collector\/scripts\/commit-collection\.sh/);
  assert.match(source, /PUSH_TOKEN:\s*\$\{\{\s*secrets\.COLLECTOR_PUSH_TOKEN\s*\}\}/);
});

test('并发分组为 mod-collector 且不取消进行中的运行，权限只写 contents', async () => {
  const source = await readWorkflow();
  assert.match(source, /group:\s*mod-collector/);
  assert.match(source, /cancel-in-progress:\s*false/);
  assert.match(source, /permissions:\s*\n\s*contents:\s*write/);
});

test('workflow 不引用旧 workbuddy 路径', async () => {
  const source = await readWorkflow();
  assert.equal(source.toLowerCase().includes('workbuddy'), false);
});
