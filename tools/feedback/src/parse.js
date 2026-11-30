export const MARKER = '<!-- feedback-form:v1 -->';
export const RESULT_MARKER = '<!-- feedback-result:v1 -->';

export const TYPE_TO_WORKFLOW = Object.freeze({
  游戏资料: 'collect',
  模组: 'collect-mods',
  修改器: 'collect-modifiers',
  攻略: 'collect-guides',
  站点问题: null,
  其他: null,
});

// repository_dispatch 的 event_type：每个采集器只订阅自己的事件，避免一次反馈触发全部采集器。
// deploy.yml 仍订阅通用的 `feedback`，由反馈流程末尾显式触发重建。
export const TYPE_TO_EVENT = Object.freeze({
  游戏资料: 'feedback-collect',
  模组: 'feedback-mods',
  修改器: 'feedback-modifiers',
  攻略: 'feedback-guides',
  站点问题: null,
  其他: null,
});

const TYPES = Object.keys(TYPE_TO_WORKFLOW);

const FIELDS = [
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

const LABELS = [...FIELDS.map((field) => field.label)].sort(
  (a, b) => [...b].length - [...a].length,
);

export function hasMarker(body) {
  return typeof body === 'string' && body.includes(MARKER);
}

export function parseFeedbackBody(body) {
  if (!hasMarker(body)) return null;

  const lines = body.split(/\r?\n/);
  const entry = {
    game: '',
    appid: '',
    slug: '',
    nameEn: '',
    type: '',
    suggestedNameCn: '',
    suggestedNameEn: '',
    content: '',
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith('### ')) continue;

    const label = LABELS.find((candidate) => line.startsWith(`### ${candidate}`));
    if (!label) continue;

    const field = FIELDS.find((candidate) => candidate.label === label);
    const prefix = `### ${label}`;

    if (field.key === 'content') {
      entry.content = lines.slice(index).join('\n').slice(prefix.length).trim();
      break;
    }

    entry[field.key] = line.slice(prefix.length).trim();
  }

  if (!TYPES.includes(entry.type)) {
    throw new Error(
      `反馈类型非法：${entry.type || '(空)'}，应为 ${TYPES.join(' / ')}`,
    );
  }

  return entry;
}

export function buildIssueTitle(entry) {
  return `[反馈] ${entry.type} · ${entry.game}`;
}

export function buildIssueBody(entry) {
  const lines = [MARKER];
  for (const { key, label } of FIELDS) {
    lines.push(renderField(label, entry[key] ?? ''));
  }
  return lines.join('\n');
}

function renderField(label, value) {
  const prefix = `### ${label}`;
  const padding = ' '.repeat(Math.max(1, VALUE_COLUMN - displayWidth(prefix)));
  return `${prefix}${padding}${value}`;
}

function displayWidth(text) {
  let width = 0;
  for (const char of text) {
    width += isWide(char.codePointAt(0)) ? 2 : 1;
  }
  return width;
}

function isWide(code) {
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
