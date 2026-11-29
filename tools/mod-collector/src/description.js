// 3DM 详情页 mods_content 是 Markdown 或 HTML 混排的中文正文。
// 清洗目标：去掉标题符号、列表符号、链接与标签，只留可读的中文段落；
// 广告、按钮与下载引导段落不进入简介（docs/mods-template.md 第 5.3 节）。
const ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—',
  hellip: '…', copy: '©', reg: '®', trade: '™', middot: '·', times: '×',
};

const decodeEntities = (text) =>
  String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);

const CTA_PARAGRAPH =
  /^(?:(?:下载地址|下载链接|点击下载|立即安装|安装包|网盘|百度网盘|夸克网盘|磁力|购买|付费|赞助|捐赠|支持作者|原文链接|原址|来源|参考链接|友情链接|关于我们|联系方式)(?![\p{L}\p{N}_])|[a-z]+:\/{2}|\s*$)/iu;

const FORBIDDEN_PARAGRAPH = /magnet:\?|\.torrent\b|磁力|种子|破解|激活码|注册机|keygen|\bcrack\b|付费|支付|充值|购买链接/i;
// 短小的购买/赞助引导句不是模组介绍，整段丢弃。
const CTA_ANYWHERE = /(?:欢迎|请)?(?:购买|付费|支付|充值|赞助|捐赠|扫码|进群下载)/;

const isUrlOnly = (text) => /^(?:https?:\/\/\S+|\S+\.\S{2,}\/\S*)$/i.test(text) && /https?:\/\//i.test(text);

const normalize = (text) => String(text).replace(/\s+/g, ' ').trim();

/** 去掉 Markdown 图片与链接语法，只留可读文字。 */
const stripMarkdownInline = (text) =>
  String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:\/\/[^>]+)>/g, '$1')
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1')
    .replace(/\*\*|__|~~/g, '')
    .replace(/(^|[\s"'(])\*([^*\n]+)\*/g, '$1$2')
    .replace(/(^|[\s"'(])_([^_\n]+)_/g, '$1$2');

const stripHtml = (html) =>
  String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|iframe|form|button|input|select|textarea)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|table|section|article|blockquote|pre|figure|figcaption|header|footer|nav|aside|dl|dt|dd)>/gi, '\n\n')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');

/**
 * 把来源正文清洗成段落。返回 { paragraphs, error }；
 * error 为 'empty' 表示没有可用简介，调用方应按质量门跳过。
 */
export function cleanDescription(source) {
  const raw = String(source ?? '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return { paragraphs: [], error: 'empty' };

  // 代码块整体保留为一段，避免安装路径被拆成噪声段落。
  const codeBlocks = [];
  let text = raw.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => {
    codeBlocks.push(normalize(code));
    return `\n\nCODE_${codeBlocks.length - 1}\n\n`;
  });

  text = stripHtml(text);
  text = decodeEntities(text);

  const lines = text.split('\n');
  const chunks = [];
  let buffer = [];
  const flush = () => {
    const paragraph = normalize(stripMarkdownInline(buffer.join(' ')));
    if (paragraph) chunks.push(paragraph);
    buffer = [];
  };
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    // 列表项各自成段，标题符号与引用符号去掉。
    if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line) || /^#{1,6}\s/.test(trimmed) || /^>\s?/.test(trimmed)) {
      flush();
      buffer.push(trimmed.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/^#{1,6}\s*/, '').replace(/^>\s?/, ''));
      flush();
      continue;
    }
    if (/^\s*(?:[-*_])\s*(?:[-*_]\s*){2,}$/.test(trimmed)) {
      flush();
      continue;
    }
    buffer.push(trimmed);
  }
  flush();

  const paragraphs = [];
  for (const paragraph of chunks) {
    const code = /^CODE_(\d+)$/.exec(paragraph);
    if (code) {
      const value = codeBlocks[Number(code[1])];
      if (value) paragraphs.push(value);
      continue;
    }
    if (isUrlOnly(paragraph)) continue;
    if (CTA_PARAGRAPH.test(paragraph)) continue;
    if (paragraph.length <= 24 && CTA_ANYWHERE.test(paragraph)) continue;
    if (FORBIDDEN_PARAGRAPH.test(paragraph)) continue;
    paragraphs.push(paragraph);
  }

  if (paragraphs.length === 0) return { paragraphs: [], error: 'empty' };
  return { paragraphs, error: '' };
}
