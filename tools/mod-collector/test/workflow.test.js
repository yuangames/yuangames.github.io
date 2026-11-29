import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const script = path.join(root, 'tools', 'mod-collector', 'scripts', 'commit-collection.sh');
const token = `ghp_${'A'.repeat(36)}`;

const git = (cwd, args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result;
};

async function repository(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-collector-workflow-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  git(cwd, ['init', '-q']);
  await fs.mkdir(path.join(cwd, 'tools', 'mod-collector'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'tools', 'mod-collector', '.gitkeep'), '');
  git(cwd, ['add', '.']);
  git(cwd, ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture']);
  return cwd;
}

test('PAT 缺失或格式非法时在任何 Git 操作前失败', async (t) => {
  const cwd = await repository(t);
  const before = git(cwd, ['rev-parse', 'HEAD']).stdout;
  for (const value of ['', 'not-a-token', `ghp_${'A'.repeat(35)}`, `github_pat_${'B'.repeat(81)}`]) {
    const result = spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { ...process.env, PUSH_TOKEN: value } });
    assert.notEqual(result.status, 0, JSON.stringify(value));
    assert.match(result.stderr, /COLLECTOR_PUSH_TOKEN/);
  }
  assert.equal(git(cwd, ['rev-parse', 'HEAD']).stdout, before);
});

test('无暂存变更时跳过提交且创建文章与素材目录', async (t) => {
  const cwd = await repository(t);
  const result = spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { ...process.env, PUSH_TOKEN: token } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /没有变更/);
  assert.equal((await fs.stat(path.join(cwd, 'site/src/content/articles'))).isDirectory(), true);
  assert.equal((await fs.stat(path.join(cwd, 'site/src/assets/mods'))).isDirectory(), true);
});

test('定点暂存 state.json 与 merge-review.json，缺失时容忍', async (t) => {
  const cwd = await repository(t);
  await fs.mkdir(path.join(cwd, 'tools', 'mod-collector', 'data'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'tools', 'mod-collector', 'state.json'), '{"version":1}\n');
  await fs.writeFile(path.join(cwd, 'tools', 'mod-collector', 'data', 'merge-review.json'), '{"version":1,"groups":[]}\n');
  // 无远端时推送会失败，但本地提交必须已经生成并包含两份状态文件。
  spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { ...process.env, PUSH_TOKEN: token } });
  const committed = git(cwd, ['show', '--stat', '--oneline', 'HEAD']).stdout;
  assert.match(committed, /tools\/mod-collector\/state\.json/);
  assert.match(committed, /tools\/mod-collector\/data\/merge-review\.json/);
});

test('merge-review.json 缺失时仍提交 state.json', async (t) => {
  const cwd = await repository(t);
  await fs.writeFile(path.join(cwd, 'tools', 'mod-collector', 'state.json'), '{"version":1}\n');
  spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { ...process.env, PUSH_TOKEN: token } });
  const committed = git(cwd, ['show', '--stat', '--oneline', 'HEAD']).stdout;
  assert.match(committed, /tools\/mod-collector\/state\.json/);
  assert.doesNotMatch(committed, /merge-review\.json/);
});
