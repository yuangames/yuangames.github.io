// 第三方站名与水印词表：清洗模块与配置共用，新增渠道只改这一处。
// 站名词表按长度降序匹配，先吃掉「游民星空」再吃「游民」，避免留下半截站名。

export const SITE_NAME_VARIANTS = [
  '游民星空',
  'gamersky',
  '3DMGAME',
  '3dmgame',
  '游侠网',
  'ali213',
  '电玩巴士',
  'TapTap社区',
  '17173',
  'taptap',
  'tgbus',
  '游民',
  '游侠',
  '3DM',
  '3dm',
  'TapTap',
].sort((a, b) => b.length - a.length);

// 水印/版权角标/裸链接：命中即整段删除。URL 一律去掉——本站不保留任何站外链接。
export const WATERMARK_PATTERNS = [
  /https?:\/\/\S+/gi,
  /www\.\S+/gi,
  /本文(?:来源|出处|作者|原创|编译|整理|撰写)[：:][^\n]*/g,
  /版权(?:归|所有|声明|说明|归属)[^\n]*/g,
  /未经(?:本站|本网|许可|授权|同意|允许|书面(?:许可|授权))[^\n]*/g,
  /(?:禁止|不得|严禁|谢绝)(?:转载|改编|抄袭|搬运|摘编)[^\n]*/g,
  /转载[^。\n]{0,24}(?:注明|出处|授权|许可)/g,
  /责任编辑[：:]?\s*\S+/g,
  /(?:编辑|校对|撰文|整理|编译)[：:]\s*\S+/g,
  /原标题[：:][^\n]*/g,
  /扫码(?:关注|查看|二维码|阅读)[^\n]*/g,
  /(?:请关注|关注)(?:我们的)?(?:微信公众号|微博|抖音|头条号)[^\n]*/g,
  /©|(?:\(c\))|copyright/gi,
  /(?:文章|本文|内容|图片|文字)(?:仅|只)?(?:供|面向)[^\n]*/g,
];

/** 默认过滤集合；调用方可以整体替换或追加。 */
export const DEFAULT_FILTERS = Object.freeze({
  siteNames: Object.freeze([...SITE_NAME_VARIANTS]),
  watermarks: Object.freeze(WATERMARK_PATTERNS.map((re) => re.source)),
});

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 把字符串形态的 pattern 还原成正则（带 g，避免 lastIndex 复用问题）。 */
const compile = (source) => {
  const flags = /[gimsuy]*$/.exec(source)?.[0] ?? '';
  return new RegExp(source.replace(/^\/|\/[gimsuy]*$/g, ''), flags.includes('g') ? flags : `${flags}g`);
};

/**
 * 剥掉文本里的站名、水印与裸链接。只删标记，不改写其余措辞。
 * @param {string} text
 * @param {{siteNames?:string[],watermarks?:string[]}} [filters]
 */
export function stripNoiseText(text, filters = {}) {
  const names = filters.siteNames ?? SITE_NAME_VARIANTS;
  const marks = filters.watermarks ?? WATERMARK_PATTERNS.map((re) => re.source);
  let out = String(text ?? '');
  for (const name of names) {
    if (!name) continue;
    out = out.replace(new RegExp(escapeRegExp(name), 'gi'), '');
  }
  for (const pattern of marks) {
    if (!pattern) continue;
    const re = pattern instanceof RegExp ? new RegExp(pattern.source, pattern.flags.replace(/g/g, '') + 'g') : compile(pattern);
    out = out.replace(re, '');
  }
  // 删除残留的空括号与连续标点：站名/水印挖掉后常留下「（）」「：：」这类残渣。
  return out
    .replace(/[（(]\s*[）)]/g, '')
    .replace(/([：:，,。；;])\1+/g, '$1')
    .replace(/[ \t\u00a0]+/g, ' ');
}

/** 标题清洗：折叠空白 + 去站名水印 + 去首尾装饰标点。 */
export function sanitizeTitle(title, filters = {}) {
  const text = stripNoiseText(String(title ?? ''), filters).replace(/\s+/g, ' ').trim();
  return text.replace(/^[\s：:—\-–·、,，。]+|[\s：:—\-–·、,，。]+$/g, '');
}

/** 判断文本是否残留站名/水印/链接（质量门用）。 */
export function findResidualNoise(text, filters = {}) {
  const names = filters.siteNames ?? SITE_NAME_VARIANTS;
  const marks = filters.watermarks ?? WATERMARK_PATTERNS.map((re) => re.source);
  const hits = [];
  const value = String(text ?? '');
  for (const name of names) {
    if (name && new RegExp(escapeRegExp(name), 'i').test(value)) hits.push(`站名「${name}」`);
  }
  for (const pattern of marks) {
    const re = pattern instanceof RegExp ? new RegExp(pattern.source, pattern.flags) : compile(pattern);
    re.lastIndex = 0;
    if (re.test(value)) hits.push(`水印/外链「${typeof pattern === 'string' ? pattern : pattern.source}」`);
  }
  return [...new Set(hits)];
}
