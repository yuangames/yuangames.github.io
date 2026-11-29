// 游戏简介边界：只处理 byrutgame 详情页的 .game_desc，且不允许下载、破解或激活内容进入正文。
const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIELDSET',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER',
  'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD', 'TFOOT',
  'TH', 'THEAD', 'TR', 'UL',
]);

const REMOVED_SELECTOR = [
  'script', 'style', 'noscript', 'iframe', 'form', 'button', 'input', 'select', 'textarea',
  'nav', '.ad', '.ads', '.advert', '.advertising', '.banner', '.download', '.downloads',
  '.social', '.socials', '.share', '.sharing', '.btn', '.buttons',
].join(',');

const CTA = /(?:скачать|загрузить|торрент|magnet|download|buy\s+now|click\s+here|купить|читать\s+дальше|перейти\s+по\s+ссылке|оставить\s+комментарий|下载|网盘|百度网盘|夸克|磁力|购买)/iu;
const CTA_PARAGRAPH = /^(?:(?:реклама|скачать|загрузить|торрент|magnet|download|buy\s+now|click\s+here|купить|читать\s+дальше|перейти\s+по\s+ссылке|оставить\s+комментарий)(?![\p{L}\p{N}_])|下载|网盘|百度网盘|夸克|磁力|购买)/iu;
const FORBIDDEN = /(?:magnet:\?xt|\.torrent\b|торрент|магнитн\w*\s+ссылка|bitcoin|btc\s+wallet|актив(?:ац|ир)\w*|взлом\w*|кряк\w*|repack|torrent|magnet|网盘|百度网盘|夸克|磁力|破解|激活|绕过|(?:скачать|загрузить|download)\s+(?:торрент|torrent|игру|game|ссылку|link)|(?:下载|点击下载)\s*(?:链接|地址|种子))/iu;

export function hasForbiddenDescriptionContent(text) {
  return FORBIDDEN.test(String(text ?? ''));
}

function normalizeParagraph(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * 从已经选中的 .game_desc 节点提取段落。块级标签与 <br> 都形成边界，
 * 因此不会把来源站的多段文字压成一整段。
 */
export function extractDescriptionParagraphs($, root) {
  if (!root?.length) return { paragraphs: [], error: 'missing-game-desc' };

  const clone = root.clone();
  clone.find(REMOVED_SELECTOR).remove();
  clone.find('a').each((_, element) => {
    if (CTA.test($(element).text() ?? '')) $(element).remove();
  });

  const raw = [];
  let buffer = '';
  const flush = () => {
    const paragraph = normalizeParagraph(buffer);
    if (paragraph) raw.push(paragraph);
    buffer = '';
  };
  const visit = (node) => {
    if (!node) return;
    if (node.type === 'text') {
      buffer += node.data ?? '';
      return;
    }
    if (node.type !== 'tag') return;
    const tag = String(node.tagName ?? node.name ?? '').toUpperCase();
    if (tag === 'BR') {
      flush();
      return;
    }
    if (BLOCK_TAGS.has(tag)) {
      flush();
      for (const child of node.children ?? []) visit(child);
      flush();
      return;
    }
    for (const child of node.children ?? []) visit(child);
  };
  for (const child of clone[0]?.children ?? []) visit(child);
  flush();

  const paragraphs = raw.filter((paragraph) => !CTA_PARAGRAPH.test(paragraph));
  if (paragraphs.some(hasForbiddenDescriptionContent)) {
    return { paragraphs: [], error: 'forbidden-content' };
  }
  if (paragraphs.length === 0) return { paragraphs: [], error: 'empty-game-desc' };
  return { paragraphs, error: '' };
}
