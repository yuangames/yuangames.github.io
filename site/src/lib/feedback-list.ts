// 反馈列表页的构建期数据。GitHub Issue 是唯一真相源：站点在构建时读取带 `feedback` 标签的
// issue 与结果评论，把展示需要的字段抽成纯函数，页面只负责取数与排版。
//
// 这里不读 `tools/`（ADR-0008）：标记与字段名是 issue 契约的一部分，随页面各自声明一份。

export const RESULT_MARKER = '<!-- feedback-result:v1 -->';

export type FeedbackStatus = 'processing' | 'done' | 'failed' | 'skipped' | 'pending';

// 同一 issue 理论上只有一个状态标签；完成是终态，优先于仍在流转的处理中。
const STATUS_LABELS: Array<[FeedbackStatus, string]> = [
  ['done', 'feedback:done'],
  ['failed', 'feedback:failed'],
  ['skipped', 'feedback:skipped'],
  ['processing', 'feedback:processing'],
];

export interface GithubIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  created_at: string;
  labels: Array<string | { name?: string }>;
  pull_request?: unknown;
}

export interface GithubComment {
  body: string | null;
  created_at: string;
}

export interface FeedbackListEntry {
  number: number;
  title: string;
  url: string;
  status: FeedbackStatus;
  game: string;
  type: string;
  createdAt: string;
  summary: string | null;
}

/** 标签里的状态；没有状态标签时是待处理。 */
export function statusFromLabels(labels: Array<string | { name?: string }>): FeedbackStatus {
  const names = new Set(
    labels
      .map((label) => (typeof label === 'string' ? label : label.name ?? ''))
      .filter(Boolean),
  );
  for (const [status, label] of STATUS_LABELS) {
    if (names.has(label)) return status;
  }
  return 'pending';
}

// 字段名按长度倒序，先认长标签：`### 游戏 appid` 不能被 `### 游戏` 抢走。
const FIELD_LABELS = [
  '游戏 appid',
  '游戏页面',
  '游戏英文名',
  '建议中文名',
  '建议英文名',
  '反馈类型',
  '反馈内容',
  '游戏',
].sort((a, b) => [...b].length - [...a].length);

/** 这一行是哪个字段；值前的对齐空格不算标签的一部分。 */
function fieldLabel(line: string): string | null {
  for (const label of FIELD_LABELS) {
    const prefix = `### ${label}`;
    if (!line.startsWith(prefix)) continue;
    const rest = line.slice(prefix.length);
    if (rest.length === 0 || /^\s/.test(rest)) return label;
  }
  return null;
}

/**
 * 从 issue 正文取游戏名与反馈类型。正文没有对应字段时留空，由调用方决定兜底。
 */
export function parseFeedbackFields(body: string | null | undefined): {
  game: string;
  type: string;
} {
  const fields = { game: '', type: '' };
  if (!body) return fields;

  for (const line of body.split(/\r?\n/)) {
    const label = fieldLabel(line);
    if (label === '游戏') fields.game = line.slice('### 游戏'.length).trim();
    else if (label === '反馈类型') fields.type = line.slice('### 反馈类型'.length).trim();
  }
  return fields;
}

/**
 * 取最新一条含结果前缀的评论，剥掉前缀。没有结果评论时返回 null。
 */
export function resultSummary(comments: GithubComment[]): string | null {
  let newest: GithubComment | null = null;
  for (const comment of comments) {
    if (typeof comment.body !== 'string' || !comment.body.includes(RESULT_MARKER)) continue;
    if (!newest || (comment.created_at ?? '') >= (newest.created_at ?? '')) newest = comment;
  }
  if (!newest || typeof newest.body !== 'string') return null;
  const summary = newest.body.slice(newest.body.indexOf(RESULT_MARKER) + RESULT_MARKER.length).trim();
  return summary === '' ? null : summary;
}

/** 把一条 issue 和它的评论合成列表项。 */
export function toFeedbackEntry(
  issue: GithubIssue,
  comments: GithubComment[],
): FeedbackListEntry {
  const { game, type } = parseFeedbackFields(issue.body);
  return {
    number: issue.number,
    title: issue.title,
    url: issue.html_url,
    status: statusFromLabels(issue.labels),
    game: game || issue.title,
    type,
    createdAt: issue.created_at,
    summary: resultSummary(comments),
  };
}

/**
 * 按提交时间倒序排列；同一时间按 issue 号倒序，保证顺序确定，不随接口返回顺序漂移。
 */
export function sortFeedbackEntries(entries: FeedbackListEntry[]): FeedbackListEntry[] {
  return [...entries].sort(
    (left, right) =>
      Date.parse(right.createdAt) - Date.parse(left.createdAt) || right.number - left.number,
  );
}
