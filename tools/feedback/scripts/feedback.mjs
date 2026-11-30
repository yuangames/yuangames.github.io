#!/usr/bin/env node
// 反馈处理工作流的编排辅助：解析 issue、判定配额、快照目标、回写结果。
// 纯 node，无依赖；由 .github/workflows/feedback.yml 分步调用。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hasMarker,
  parseFeedbackBody,
  TYPE_TO_WORKFLOW,
  TYPE_TO_EVENT,
  RESULT_MARKER,
} from '../src/parse.js';
import {
  checkQuota,
  recordTrigger,
  loadQuotaState,
  saveQuotaState,
} from '../src/quota.js';
import { compareOutcome, applyPendingName, parseNameMap } from '../src/result.js';
import { loadNameMap, saveNameMap } from '../../game-collector/src/namemap.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const repo = process.env.GITHUB_REPOSITORY ?? 'yuangames/yuangames.github.io';

const DECISION_FILE = 'feedback-decision.json';
const SNAPSHOT_FILE = 'feedback-snapshot.json';
const OUTCOME_FILE = 'feedback-outcome.json';
const COMMENT_FILE = 'feedback-comment.md';

const TERMINAL_LABELS = [
  'feedback:done',
  'feedback:failed',
  'feedback:skipped',
  'feedback:processing',
];

const OUTCOME_LABELS = {
  'page-updated': '游戏页面已更新',
  'mapping-updated': '游戏映射已更新',
  none: '未检测到内容变化',
};

function ghJson(endpoint) {
  const raw = execFileSync('gh', ['api', endpoint], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return JSON.parse(raw);
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function setOutputs(values) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value ?? ''}`);
  fs.appendFileSync(file, `${lines.join('\n')}\n`, 'utf8');
}

// slug / appid 来自公开的 issue 正文，先收敛再拼路径或 JSON，防路径穿越与注入。
function safeSlug(slug) {
  return typeof slug === 'string' && /^[A-Za-z0-9._-]+$/.test(slug) && !slug.includes('..')
    ? slug
    : '';
}

function safeAppid(appid) {
  return typeof appid === 'string' && /^\d+$/.test(appid) ? appid : '';
}

function pagePath(slug) {
  const safe = safeSlug(slug);
  return safe
    ? path.join(repoRoot, 'site', 'src', 'content', 'articles', `${safe}.md`)
    : '';
}

function mappingPath() {
  return path.join(repoRoot, 'tools', 'game-collector', 'data', 'game-list.json');
}

function findGame(appid) {
  if (!appid) return null;
  const data = JSON.parse(fs.readFileSync(mappingPath(), 'utf8'));
  return data.games.find((game) => String(game.appid) === String(appid)) ?? null;
}

function gitShow(relPath) {
  try {
    return execFileSync('git', ['show', `origin/main:${relPath}`], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

async function decide(issueNumber) {
  const issue = ghJson(`repos/${repo}/issues/${issueNumber}`);
  const comments = ghJson(`repos/${repo}/issues/${issueNumber}/comments?per_page=100`);
  const labels = (issue.labels ?? []).map((label) =>
    typeof label === 'string' ? label : label.name);
  const body = typeof issue.body === 'string' ? issue.body : '';

  const terminal = labels.find((label) => TERMINAL_LABELS.includes(label));
  if (terminal) {
    return { action: 'exit', reason: `terminal:${terminal}`, issue: issueNumber };
  }
  if (comments.some((comment) => String(comment.body ?? '').includes(RESULT_MARKER))) {
    return { action: 'exit', reason: 'terminal:result-comment', issue: issueNumber };
  }
  if (!labels.includes('feedback')) {
    return { action: 'exit', reason: 'no-feedback-label', issue: issueNumber };
  }
  if (!hasMarker(body)) {
    return { action: 'skip-no-marker', reason: 'no-marker', issue: issueNumber };
  }

  let entry;
  try {
    entry = parseFeedbackBody(body);
  } catch (error) {
    return { action: 'error', reason: `parse:${error.message}`, issue: issueNumber };
  }
  entry.appid = safeAppid(entry.appid);
  entry.slug = safeSlug(entry.slug);

  const workflow = TYPE_TO_WORKFLOW[entry.type] ?? null;
  const event = TYPE_TO_EVENT[entry.type] ?? null;
  const state = await loadQuotaState();
  const quota = checkQuota(state, Date.now());

  if (!quota.allowed) {
    return {
      action: 'skip-quota',
      reason: quota.reason,
      issue: issueNumber,
      entry,
      workflow,
      quota,
    };
  }
  if (!workflow) {
    return {
      action: 'done-no-dispatch',
      reason: 'no-workflow',
      issue: issueNumber,
      entry,
      workflow,
    };
  }

  // 只在真正派发采集器前消耗配额。
  const nextState = recordTrigger(state, Date.now());
  await saveQuotaState(nextState);

  return {
    action: 'dispatch',
    reason: 'dispatch',
    issue: issueNumber,
    entry,
    workflow,
    event,
    quota,
  };
}

async function snapshot() {
  const decision = readJson(DECISION_FILE);
  const { entry } = decision;
  const pageFile = pagePath(entry.slug)
    ? fs.readFileSync(pagePath(entry.slug), 'utf8')
    : null;
  const mappingEntry = findGame(entry.appid);
  writeJson(SNAPSHOT_FILE, {
    issue: decision.issue,
    slug: entry.slug,
    appid: entry.appid,
    pageFile,
    mappingEntry,
  });
  return { slug: entry.slug, appid: entry.appid };
}

async function outcome() {
  const snapshotState = readJson(SNAPSHOT_FILE);
  const decision = readJson(DECISION_FILE);
  const { entry } = decision;

  // 私有仓库也能拉取：显式 PAT 走 Authorization 头，不进 URL、不进日志。
  const token = process.env.PUSH_TOKEN ?? '';
  const fetchArgs = token
    ? [
      '-c',
      `http.extraHeader=Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
      'fetch',
      '--no-tags',
      'origin',
      'main',
    ]
    : ['fetch', '--no-tags', 'origin', 'main'];
  execFileSync('git', fetchArgs, { stdio: 'inherit' });

  const pageRel = snapshotState.slug
    ? `site/src/content/articles/${snapshotState.slug}.md`
    : '';
  const afterPage = pageRel ? gitShow(pageRel) : null;
  const afterMapping = gitShow('tools/game-collector/data/game-list.json');
  const mapping = afterMapping
    ? JSON.parse(afterMapping).games.find(
      (game) => String(game.appid) === String(snapshotState.appid),
    ) ?? null
    : null;

  const result = compareOutcome({
    before: {
      pageFile: snapshotState.pageFile,
      mappingEntry: snapshotState.mappingEntry,
    },
    after: { pageFile: afterPage, mappingEntry: mapping },
  });

  let pendingChanged = false;
  if (entry.suggestedNameCn && entry.nameEn) {
    // 以 origin/main 上的译名为基准：采集器刚推送的 pending 不应被工作树里的旧副本覆盖。
    const nameMap =
      parseNameMap(gitShow('tools/game-collector/data/name-map.json')) ??
      (await loadNameMap());
    pendingChanged = applyPendingName(nameMap, entry);
    if (pendingChanged) await saveNameMap(nameMap);
  }

  const payload = { outcome: result, pendingChanged, issue: decision.issue, entry };
  writeJson(OUTCOME_FILE, payload);

  const lines = [
    RESULT_MARKER,
    '',
    `反馈已处理（类型：${entry.type}）。`,
    '',
    `结果：${OUTCOME_LABELS[result]}。`,
  ];
  if (pendingChanged) {
    lines.push('', `建议中文名已登记待核对：${entry.suggestedNameCn}。`);
  }
  if (entry.suggestedNameEn) {
    lines.push('', `建议英文名：${entry.suggestedNameEn}。`);
  }
  fs.writeFileSync(COMMENT_FILE, `${lines.join('\n')}\n`, 'utf8');
  return payload;
}

const commands = {
  decide,
  snapshot,
  outcome,
};

const [command, arg] = process.argv.slice(2);
const handler = commands[command];
if (!handler) {
  console.error(`未知命令：${command}，可用：${Object.keys(commands).join(' / ')}`);
  process.exit(2);
}

try {
  const result = await handler(arg);
  if (command === 'decide') {
    writeJson(DECISION_FILE, result);
    setOutputs({
      action: result.action,
      reason: result.reason,
      issue: String(result.issue ?? ''),
      workflow: result.workflow ?? '',
      event: result.event ?? '',
      appid: result.entry?.appid ?? '',
      slug: result.entry?.slug ?? '',
      type: result.entry?.type ?? '',
    });
  }
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
