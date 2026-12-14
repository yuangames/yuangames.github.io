import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const script = path.join(root, 'tools', 'guide-collector', 'scripts', 'commit-collection.sh');
const workflow = path.join(root, '.github', 'workflows', 'collect-guides.yml');
const token = `ghp_${'A'.repeat(36)}`;

const git = (cwd, args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result;
};

async function repository(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-workflow-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  git(cwd, ['init', '-q']);
  await fs.mkdir(path.join(cwd, 'site', 'src', 'content', 'articles'), { recursive: true });
  await fs.mkdir(path.join(cwd, 'site', 'src', 'assets', 'guides'), { recursive: true });
  await fs.mkdir(path.join(cwd, 'tools', 'guide-collector', 'data'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'tools', 'guide-collector', 'state.json'), '{}\n');
  await fs.writeFile(path.join(cwd, 'tools', 'guide-collector', 'data', 'picks.json'), '[]\n');
  git(cwd, ['add', '.']);
  git(cwd, ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture']);
  // 远端跟踪引用：同步与 rebase 兜底路径都需要它存在。
  git(cwd, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  return cwd;
}

// mode: ok（直推成功）、reject-once（首次 push 被拒后重推成功）、fail（push/fetch 均失败）。
async function runScript(cwd, pushToken, mode = 'fail') {
  const bin = path.join(cwd, 'bin');
  const log = path.join(cwd, 'git-calls.log');
  const counter = path.join(cwd, 'push-count');
  const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
  await fs.mkdir(bin, { recursive: true });
  const pushBranch =
    mode === 'ok'
      ? `if [ "$arg" = "push" ]; then
    printf 'push\\n' >> "${log}"
    exit 0
  fi`
      : mode === 'reject-once'
        ? `if [ "$arg" = "push" ]; then
    COUNT="$(cat "${counter}" 2>/dev/null || echo 0)"
    COUNT=$((COUNT + 1))
    echo "$COUNT" > "${counter}"
    printf 'push\\n' >> "${log}"
    if [ "$COUNT" -eq 1 ]; then
      exit 42
    fi
    exit 0
  fi`
        : `if [ "$arg" = "push" ]; then
    printf 'push\\n' >> "${log}"
    exit 42
  fi`;
  const fetchBranch =
    mode === 'fail'
      ? `if [ "$arg" = "fetch" ]; then
    printf 'fetch\\n' >> "${log}"
    exit 42
  fi`
      : `if [ "$arg" = "fetch" ]; then
    printf 'fetch\\n' >> "${log}"
    exit 0
  fi`;
  await fs.writeFile(
    path.join(bin, 'git'),
    `#!/bin/sh
for arg in "$@"; do
  ${pushBranch}
  ${fetchBranch}
done
printf '%s\\n' "$1" >> "${log}"
exec "${realGit}" "$@"
`,
  );
  await fs.chmod(path.join(bin, 'git'), 0o755);
  const result = spawnSync('bash', [script], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PUSH_TOKEN: pushToken,
      GIT_CALL_LOG: log,
      PUSH_COUNT_FILE: counter,
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    },
  });
  const calls = await fs.readFile(log, 'utf8').catch(() => '');
  return { ...result, calls };
}

const pushCount = (calls) => calls.trim().split('\n').filter((line) => line === 'push').length;
const fetchCount = (calls) => calls.trim().split('\n').filter((line) => line === 'fetch').length;

test('攻略采集工作流保留双槽排期、库存节奏与统一 PAT 推送脚本', async () => {
  const text = await fs.readFile(workflow, 'utf8');
  assert.match(text, /cron: '3 17 \* \* 3'/);
  assert.match(text, /cron: '3 17 \* \* 4'/);
  assert.match(text, /BACKLOG_THRESHOLD: '30'/);
  // 与其它采集器同构：推送统一走脚本，便于守护非快进兜底。
  assert.match(text, /run: bash tools\/guide-collector\/scripts\/commit-collection\.sh/);
  for (const secret of ['COLLECTOR_PUSH_TOKEN', 'COLLECTOR_LLM_BASE_URL']) {
    assert.ok(text.includes(`secrets.${secret}`), secret);
  }
});

test('PAT 缺失或格式非法时在任何 Git 操作前明确失败', async (t) => {
  const cwd = await repository(t);
  for (const value of ['', 'not-a-token', `ghp_${'A'.repeat(35)}`, `github_pat_${'B'.repeat(81)}`]) {
    const result = await runScript(cwd, value);
    assert.notEqual(result.status, 0, JSON.stringify(value));
    assert.match(result.stderr, /COLLECTOR_PUSH_TOKEN/);
    assert.equal(result.calls, '');
  }
});

test('直推成功时不做多余的同步与 rebase', async (t) => {
  const cwd = await repository(t);
  await fs.writeFile(path.join(cwd, 'tools/guide-collector/state.json'), '{"series":{}}\n');
  const result = await runScript(cwd, token, 'ok');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(pushCount(result.calls), 1);
  assert.equal(result.calls.includes('fetch'), false);
  assert.equal(result.calls.includes('rebase'), false);
});

test('远端已前进时先同步再重推，避免整轮采集白跑', async (t) => {
  const cwd = await repository(t);
  await fs.writeFile(path.join(cwd, 'site/src/content/articles/guide.md'), 'article');
  const result = await runScript(cwd, token, 'reject-once');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /远端 main 已前进/);
  assert.equal(pushCount(result.calls), 2);
  assert.equal(fetchCount(result.calls), 1);
  assert.ok(result.calls.trim().split('\n').includes('rebase'), '应执行 rebase 同步远端');
  const committed = git(cwd, ['show', '--pretty=format:', '--name-only', 'HEAD']).stdout;
  assert.match(committed, /site\/src\/content\/articles\/guide\.md/);
});

test('PAT push 与同步均失败时明确退出，且不回退 GITHUB_TOKEN', async (t) => {
  const cwd = await repository(t);
  await fs.writeFile(path.join(cwd, 'site/src/content/articles/guide.md'), 'article');
  await fs.mkdir(path.join(cwd, 'site/src/assets/guides/elden-ring'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'site/src/assets/guides/elden-ring/cover.webp'), 'image');
  await fs.writeFile(path.join(cwd, 'tools/guide-collector/state.json'), '{"series":{}}\n');
  const result = await runScript(cwd, token, 'fail');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PAT 同步远端 main 失败/);
  assert.equal(pushCount(result.calls), 1);
  assert.equal(fetchCount(result.calls), 1);
  assert.equal(result.stdout.includes(token), false);
  assert.equal(result.stderr.includes(token), false);
  const committed = git(cwd, ['show', '--pretty=format:', '--name-only', 'HEAD']).stdout;
  assert.match(committed, /site\/src\/content\/articles\/guide\.md/);
  assert.match(committed, /site\/src\/assets\/guides\/elden-ring\/cover\.webp/);
  assert.match(committed, /tools\/guide-collector\/state\.json/);
});

test('无暂存变更时跳过提交且仍先创建文章与素材目录', async (t) => {
  const cwd = await repository(t);
  const result = await runScript(cwd, token, 'ok');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /没有变更/);
  assert.equal(result.calls.includes('push'), false);
  assert.equal((await fs.stat(path.join(cwd, 'site/src/content/articles'))).isDirectory(), true);
  assert.equal((await fs.stat(path.join(cwd, 'site/src/assets/guides'))).isDirectory(), true);
});
