// 反馈入口的纯逻辑：预填 URL 口径与游戏匹配。浏览器脚本与 node 测试共用这一份，
// 不读 tools/（ADR-0008）。字段与对齐口径与 tools/feedback/src/parse.js 保持一致。

import { FEEDBACK_REPO } from './site-meta.js';

export const FEEDBACK_MARKER = '<!-- feedback-form:v1 -->';
export const FEEDBACK_ISSUE_REPO = FEEDBACK_REPO;

// 反馈类型的唯一有序枚举：value 进 issue 正文，labelKey 指向 i18n 文案。
export const FEEDBACK_TYPE_OPTIONS = [
  { value: '游戏资料', labelKey: 'feedbackTypeGame' },
  { value: '模组', labelKey: 'feedbackTypeMod' },
  { value: '修改器', labelKey: 'feedbackTypeTrainer' },
  { value: '攻略', labelKey: 'feedbackTypeGuide' },
  { value: '站点问题', labelKey: 'feedbackTypeSite' },
  { value: '其他', labelKey: 'feedbackTypeOther' },
] as const;

export type FeedbackEntry = {
  game: string;
  appid: string;
  slug: string;
  nameEn: string;
  type: string;
  suggestedNameCn: string;
  suggestedNameEn: string;
  content: string;
};

export type GameIndexEntry = {
  appid: string;
  slug: string;
  nameCn: string;
  nameEn: string;
  releaseDate?: string;
};

const FIELDS: Array<{ key: keyof FeedbackEntry; label: string }> = [
  { key: 'game', label: '游戏' },
  { key: 'appid', label: '游戏 appid' },
  { key: 'slug', label: '游戏页面' },
  { key: 'nameEn', label: '游戏英文名' },
  { key: 'type', label: '反馈类型' },
  { key: 'suggestedNameCn', label: '建议中文名' },
  { key: 'suggestedNameEn', label: '建议英文名' },
  { key: 'content', label: '反馈内容' },
];

// 模板中字段值统一从该显示列开始（CJK 按 2 列计），与 issue 模板保持一致。
const VALUE_COLUMN = 20;

export function buildIssueTitle(entry: FeedbackEntry): string {
  return `[反馈] ${entry.type} · ${entry.game}`;
}

export function buildIssueBody(entry: FeedbackEntry): string {
  const lines = [FEEDBACK_MARKER];
  for (const { key, label } of FIELDS) {
    lines.push(renderField(label, entry[key] ?? ''));
  }
  return lines.join('\n');
}

export function buildFeedbackUrl(entry: FeedbackEntry): string {
  const query = new URLSearchParams({
    title: buildIssueTitle(entry),
    body: buildIssueBody(entry),
    labels: 'feedback',
  });
  return `https://github.com/${FEEDBACK_ISSUE_REPO}/issues/new?${query.toString()}`;
}

function renderField(label: string, value: string): string {
  const prefix = `### ${label}`;
  const padding = ' '.repeat(Math.max(1, VALUE_COLUMN - displayWidth(prefix)));
  return `${prefix}${padding}${value}`;
}

function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    width += isWide(char.codePointAt(0)) ? 2 : 1;
  }
  return width;
}

function isWide(code: number | undefined): boolean {
  if (code === undefined) return false;
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0x303e) ||
    (code >= 0x3041 && code <= 0x33ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xa000 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1f64f) ||
    (code >= 0x1f900 && code <= 0x1f9ff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  );
}

// 归一化：大小写不敏感，去掉标点与空白，只留字母与数字。
export function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

// 选项上限：匹配再多也只渲染前 50 条。
export const MAX_OPTIONS = 50;

// 按中文名 / 英文名 / appid 过滤，最多返回 MAX_OPTIONS 条。
export function matchGames(games: GameIndexEntry[], query: string): GameIndexEntry[] {
  const needle = normalizeForMatch(query);
  if (!needle) return [];

  const scored: Array<{ game: GameIndexEntry; score: number; appid: number }> = [];
  for (const game of games) {
    const nameCn = normalizeForMatch(game.nameCn);
    const nameEn = normalizeForMatch(game.nameEn);
    const appid = normalizeForMatch(game.appid);
    const haystack = `${nameCn} ${nameEn} ${appid}`;
    if (!haystack.includes(needle)) continue;

    let score = 3;
    if (nameCn === needle || nameEn === needle || appid === needle) score = 0;
    else if (nameCn.startsWith(needle) || nameEn.startsWith(needle) || appid.startsWith(needle))
      score = 1;
    else if (haystack.startsWith(needle)) score = 2;

    scored.push({ game, score, appid: Number(game.appid) || 0 });
  }

  return scored
    .sort((a, b) => a.score - b.score || a.appid - b.appid)
    .slice(0, MAX_OPTIONS)
    .map(({ game }) => game);
}

// 选中项回填到「游戏」字段的显示口径，与 issue 模板示例一致。
export function gameLabel(game: GameIndexEntry): string {
  if (game.nameEn && game.nameCn) return `${game.nameEn}（${game.nameCn}）`;
  return game.nameCn || game.nameEn || game.appid;
}
