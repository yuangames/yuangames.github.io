// 把 Steam/来源站的配置片段统一为页面使用的六类字段，未知附注单独保留。
import * as cheerio from 'cheerio';

const SPEC_LABELS = [
  ['os', /^(?:操作系统|операционная система|ОС|OS)(?:\s*\*)?\s*[:：]/i],
  ['processor', /^(?:处理器|процессор|processor|cpu)\s*[:：]/i],
  ['memory', /^(?:内存|оперативная память|memory|ram)\s*[:：]/i],
  ['graphics', /^(?:显卡|видеокарта|graphics|video card|gpu)\s*[:：]/i],
  ['storage', /^(?:存储空间|место на диске|storage|hard drive|hard disk)\s*[:：]/i],
  ['directx', /^directx\s*[:：]/i],
  ['notes', /^(?:附注事项|附注|примечания|notes)\s*[:：]/i],
];

const EMPTY = {
  os: '', processor: '', memory: '', graphics: '', storage: '', directx: '', notes: '',
};

/** 同一组配置必须来自同一来源；不拼接最低与推荐两组的值。 */
export function parseRequirements(html = '', source) {
  if (!html) return undefined;
  const $ = cheerio.load(Array.isArray(html) ? html.join('') : html);
  $('br').replaceWith('\n');
  $('li, p, div, dt, dd').each((_, el) => $(el).append('\n'));
  let text = $.root().text().replace(/[ \t]+/g, ' ').replace(/\n+/g, '\n').trim();
  for (const [, pattern] of SPEC_LABELS) text = text.replace(pattern, '\n$& ');
  const result = { ...EMPTY };
  let key;
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    const match = SPEC_LABELS.find(([, pattern]) => pattern.test(line));
    if (match) {
      key = match[0];
      result[key] = line.replace(match[1], '').trim();
    } else if (key && line.trim()) {
      result[key] = `${result[key]} ${line.trim()}`.trim();
    }
  }
  const present = Object.values(result).some(Boolean);
  return present ? { ...result, source } : undefined;
}

export function hasRequirements(group) {
  if (!group) return false;
  if (Array.isArray(group)) return group.length > 0;
  return ['os', 'processor', 'memory', 'graphics', 'storage'].every((key) => group[key]?.trim());
}
