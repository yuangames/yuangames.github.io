import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const script = path.join(root, 'tools', 'game-collector', 'scripts', 'commit-collection.sh');
const workflow = path.join(root, '.github', 'workflows', 'collect.yml');
const token = `ghp_${'A'.repeat(36)}`;

const git = (cwd, args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result;
};

async function repository(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-workflow-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  git(cwd, ['init', '-q']);
  await fs.mkdir(path.join(cwd, 'tools', 'game-collector', 'data'), { recursive: true });
  await fs.mkdir(path.join(cwd, 'site', 'src', 'data'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'site', 'src', 'data', 'game-index.json'), '[]\n');
  await fs.writeFile(path.join(cwd, 'tools', 'game-collector', 'state.json'), '{}\n');
  await fs.writeFile(path.join(cwd, 'tools', 'game-collector', 'data', 'name-map.json'), '{}\n');
  await fs.writeFile(path.join(cwd, 'tools', 'game-collector', 'data', 'game-list.json'), '{"games":[]}\n');
  await fs.writeFile(path.join(cwd, 'tools', 'game-collector', 'data', 'coming-soon.json'), '{"games":[]}\n');
  git(cwd, ['add', '.']);
  git(cwd, ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture']);
  return cwd;
}

async function runScript(cwd, pushToken, fakeGit = false) {
  const bin = path.join(cwd, 'bin');
  const log = path.join(cwd, 'git-calls.log');
  if (fakeGit) {
    await fs.mkdir(bin, { recursive: true });
    // Delegate every non-push command to real Git; push/fetch deterministically fails offline.
    const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
    await fs.writeFile(path.join(bin, 'git'), `#!/bin/sh
for arg in "$@"; do
  if [ "$arg" = "push" ] || [ "$arg" = "fetch" ]; then
    printf '%s\\n' "$arg" >> "$GIT_CALL_LOG"
    exit 42
  fi
done
printf '%s\\n' "$1" >> "$GIT_CALL_LOG"
exec "${realGit}" "$@"
`);
    await fs.chmod(path.join(bin, 'git'), 0o755);
  }
  const result = spawnSync('bash', [script], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PUSH_TOKEN: pushToken,
      GIT_CALL_LOG: log,
      PATH: fakeGit ? `${bin}${path.delimiter}${process.env.PATH}` : process.env.PATH,
    },
  });
  const calls = await fs.readFile(log, 'utf8').catch(() => '');
  return { ...result, calls };
}

test('采集工作流保留每周定时与次日补跑、dry-run、默认限额并在发布前运行两套测试与站点检查构建', async () => {
  const text = await fs.readFile(workflow, 'utf8');
  assert.match(text, /cron: '17 16 \* \* 0'/);
  assert.match(text, /cron: '17 16 \* \* 1'/);
  assert.match(text, /event\.schedule.*17 16 \* \* 1/);
  assert.match(text, /COLLECTOR_LIST_PAGES: \$\{\{ vars\.COLLECTOR_LIST_PAGES \|\| '8' \}\}/);
  assert.match(text, /COLLECTOR_LIMIT: \$\{\{ inputs\.limit \|\| vars\.COLLECTOR_LIMIT \|\| '10' \}\}/);
  assert.match(text, /COLLECTOR_MAPPING_PAGES: \$\{\{ vars\.COLLECTOR_MAPPING_PAGES \|\| '3' \}\}/);
  // 四个采集工作流的手动触发参数统一为 dry_run + limit。
  assert.match(text, /limit:\s*\n\s*description: '单轮最多发布或更新几条/);
  assert.match(text, /node src\/index\.js \$\{\{ inputs\.dry_run && '--dry-run' \|\| '' \}\}/);
  assert.match(text, /name: Test collector[\s\S]*?run: pnpm check[\s\S]*?working-directory: tools\/game-collector/);
  assert.match(text, /name: Verify site build[\s\S]*?run: pnpm check && pnpm build/);
  assert.match(text, /name: Checkout[\s\S]*?persist-credentials: false/);
  for (const secret of ['COLLECTOR_PUSH_TOKEN', 'COLLECTOR_LLM_BASE_URL', 'COLLECTOR_LLM_API_KEY', 'COLLECTOR_LLM_MODEL', 'COLLECTOR_TRANSLATOR_URL']) {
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

test('PAT push 失败明确退出且不回退 GITHUB_TOKEN', async (t) => {
  const cwd = await repository(t);
  for (const dir of ['site/src/content/articles', 'site/src/assets/games']) {
    await fs.mkdir(path.join(cwd, dir), { recursive: true });
  }
  await fs.writeFile(path.join(cwd, 'site/src/content/articles/game.md'), 'article');
  await fs.mkdir(path.join(cwd, 'site/src/assets/games/game'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'site/src/assets/games/game/cover.webp'), 'image');
  await fs.writeFile(path.join(cwd, 'tools/game-collector/data/name-map.json'), '{"Game":"游戏"}\n');
  const result = await runScript(cwd, token, true);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PAT 同步远端 main 失败/);
  assert.equal(result.calls.trim().split('\n').filter((line) => line === 'push').length, 1);
  assert.equal(result.calls.trim().split('\n').filter((line) => line === 'fetch').length, 1);
  assert.equal(result.stdout.includes(token), false);
  assert.equal(result.stderr.includes(token), false);
  const committed = git(cwd, ['show', '--pretty=format:', '--name-only', 'HEAD']).stdout;
  assert.match(committed, /site\/src\/content\/articles\/game\.md/);
  assert.match(committed, /site\/src\/assets\/games\/game\/cover\.webp/);
  assert.match(committed, /tools\/game-collector\/data\/name-map\.json/);
});

test('映射文件有变化时随同一次提交推送', async (t) => {
  const cwd = await repository(t);
  await fs.writeFile(
    path.join(cwd, 'tools/game-collector/data/game-list.json'),
    '{"games":[{"appid":"1","nameEn":"One","nameCn":"一款"}]}\n',
  );
  await fs.writeFile(
    path.join(cwd, 'tools/game-collector/data/coming-soon.json'),
    '{"games":[{"nameEn":"","nameCn":"二款","matchStatus":"unmatched"}]}\n',
  );
  const result = await runScript(cwd, token, true);
  assert.equal(result.status, 1);
  const committed = git(cwd, ['show', '--pretty=format:', '--name-only', 'HEAD']).stdout;
  assert.match(committed, /tools\/game-collector\/data\/game-list\.json/);
  assert.match(committed, /tools\/game-collector\/data\/coming-soon\.json/);
});

test('无暂存变更时跳过提交且仍先创建文章与素材目录', async (t) => {
  const cwd = await repository(t);
  const result = await runScript(cwd, token);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /没有变更/);
  assert.equal(result.calls.includes('push'), false);
  assert.equal((await fs.stat(path.join(cwd, 'site/src/content/articles'))).isDirectory(), true);
  assert.equal((await fs.stat(path.join(cwd, 'site/src/assets/games'))).isDirectory(), true);
});
