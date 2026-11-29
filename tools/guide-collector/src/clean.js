// HTML→Markdown 清洗。ADR-0003 的搬运路线：正文句子逐字保留，只做结构转换与噪声删除。
// 删除三类东西：第三方站名及其变体、所有 <a>（只留文字）、水印文本与常见版权角标。
// 源站图片一律丢弃——配图统一走 Steam 官方素材（src/images.js）。
import * as cheerio from 'cheerio';
import { stripNoiseText, sanitizeTitle } from './filters.js';
import { normalizeText } from './util.js';

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'blockquote', 'pre', 'table', 'figure', 'figcaption',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'header', 'footer', 'main',
]);

// 这些 class/id 形态本身就是水印/版权条，整节点删除。
const NOISE_ELEMENT_SELECTORS = [
  '[class*="watermark" i]', '[id*="watermark" i]',
  '[class*="copyright" i]', '[id*="copyright" i]',
  '[class*="poster-copy" i]', '[class*="article-copyright" i]',
  '[class*="editor" i][class*="tip" i]', '[class*="disclaimer" i]',
].join(',');

/** 行内节点的 Markdown。递归时只处理文本与行内标签，块级标签交给 renderBlock。 */
function inlineOf($, node, filters) {
  let out = '';
  for (const child of node.children ?? []) {
    if (child.type === 'text') {
      out += stripNoiseText(child.data, filters);
      continue;
    }
    if (child.type !== 'tag') continue; // 注释已在进入前剔除
    const name = String(child.name ?? '').toLowerCase();
    if (name === 'br') {
      out += '\n';
    } else if (name === 'img' || name === 'picture' || name === 'source' || name === 'video') {
      // 源站图与视频一律不进正文；图由 Steam 官方素材重新配。
      continue;
    } else if (name === 'strong' || name === 'b') {
      const inner = inlineOf($, child, filters).trim();
      out += inner ? `**${inner}**` : '';
    } else if (name === 'em' || name === 'i') {
      const inner = inlineOf($, child, filters).trim();
      out += inner ? `*${inner}*` : '';
    } else if (name === 'code') {
      out += `\`${inlineOf($, child, filters).replace(/`/g, '')}\``;
    } else if (name === 'del' || name === 's' || name === 'strike') {
      const inner = inlineOf($, child, filters).trim();
      out += inner ? `~~${inner}~~` : '';
    } else {
      out += inlineOf($, child, filters);
    }
  }
  return out;
}

function listItems($, el, ordered, filters) {
  const items = [];
  let index = 0;
  for (const li of el.children ?? []) {
    if (li.type !== 'tag' || String(li.name).toLowerCase() !== 'li') continue;
    index += 1;
    const $li = $(li);
    const nested = $li.find('ul, ol');
    const clone = $li.clone();
    clone.find('ul, ol').remove();
    const marker = ordered ? `${index}. ` : '- ';
    const text = inlineOf($, clone.get(0), filters).replace(/\s*\n+\s*/g, ' ').trim();
    let item = text ? `${marker}${text}` : marker.trimEnd();
    for (const sub of nested.toArray()) {
      const subMd = listItems($, sub, String(sub.name).toLowerCase() === 'ol', filters);
      item += `\n${subMd.split('\n').map((line) => `  ${line}`).join('\n')}`;
    }
    items.push(item);
  }
  return items.join('\n');
}

function tableMarkdown($, el, filters) {
  const rows = [];
  $(el)
    .find('tr')
    .each((_, tr) => {
      const cells = $(tr)
        .find('th, td')
        .map((_, cell) => inlineOf($, $(cell).get(0), filters).replace(/\|/g, '\\|').trim())
        .get();
      if (cells.length) rows.push(cells);
    });
  if (!rows.length) return '';
  const width = Math.max(...rows.map((row) => row.length));
  const pad = (row) => [...row, ...Array(width - row.length).fill('')];
  const lines = [`| ${pad(rows[0]).join(' | ')} |`, `|${Array(width).fill(' --- ').join('|')}|`];
  for (const row of rows.slice(1)) lines.push(`| ${pad(row).join(' | ')} |`);
  return lines.join('\n');
}

function renderBlock($, el, filters) {
  const name = String(el.name ?? '').toLowerCase();
  const level = Number.parseInt(name.slice(1), 10);
  if (/^h[1-6]$/.test(name)) {
    const text = inlineOf($, el, filters).replace(/\s+/g, ' ').trim();
    return text ? `${'#'.repeat(Math.min(Math.max(level, 2), 6))} ${text}` : '';
  }
  if (name === 'hr') return '---';
  if (name === 'pre') {
    const text = $(el).text().replace(/\n{3,}/g, '\n\n').trim();
    return text ? `\`\`\`\n${text}\n\`\`\`` : '';
  }
  if (name === 'blockquote') {
    const inner = renderBlocks($, el, filters);
    return inner
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n');
  }
  if (name === 'ul' || name === 'ol') return listItems($, el, name === 'ol', filters);
  if (name === 'table') return tableMarkdown($, el, filters);
  if (name === 'figure' || name === 'figcaption') {
    const caption = inlineOf($, el.find('figcaption').get(0) ?? el, filters).trim();
    return caption || '';
  }
  if (BLOCK_TAGS.has(name)) {
    const hasBlockChild = (el.children ?? []).some(
      (child) => child.type === 'tag' && BLOCK_TAGS.has(String(child.name).toLowerCase()),
    );
    if (hasBlockChild) return renderBlocks($, el, filters);
    return inlineOf($, el, filters).replace(/\n{3,}/g, '\n\n').trim();
  }
  return inlineOf($, el, filters).trim();
}

function renderBlocks($, container, filters) {
  const chunks = [];
  for (const child of container.children ?? []) {
    if (child.type === 'text') {
      const text = stripNoiseText(child.data, filters).trim();
      if (text) chunks.push(text);
    } else if (child.type === 'tag') {
      const md = renderBlock($, child, filters);
      if (md && md.trim()) chunks.push(md.trim());
    }
  }
  return chunks.join('\n\n');
}

/** 去掉 Markdown 装饰符号后的近似正文字数：门槛判定用，不是精确排版字数。 */
export function countChars(markdown) {
  const plain = String(markdown ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]*)\*\*/g, '$1');
  return normalizeText(plain).replace(/\s+/g, '').length;
}

export function countH2(markdown) {
  return (String(markdown ?? '').match(/^##(?!#)\s+\S/gm) ?? []).length;
}

/** 按顺序取出全部 h2 标题文字（分节规范化与 LLM 提示用）。 */
export function extractH2Titles(markdown) {
  return String(markdown ?? '')
    .split('\n')
    .filter((line) => /^##(?!#)\s+\S/.test(line))
    .map((line) => line.replace(/^##\s+/, '').trim())
    .filter(Boolean);
}

/**
 * HTML 片段 → Markdown 正文。返回 { markdown, title, textLength, headingCount }。
 *
 * @param {string} html 已去除 script/导航/广告的正文片段（03 的 block.html）
 * @param {{siteNames?:string[],watermarks?:string[],title?:string}} [options]
 */
export function cleanHtmlToMarkdown(html, options = {}) {
  const filters = {
    siteNames: options.siteNames,
    watermarks: options.watermarks,
  };
  const $ = cheerio.load(String(html ?? ''));
  $('body').find('*').addBack().contents().filter((_, node) => node.type === 'comment').remove();
  $(NOISE_ELEMENT_SELECTORS).remove();
  // 链接全部解包成纯文本；href 里的外链信息不保留。
  $('a').each((_, el) => $(el).replaceWith($(el).contents()));
  // 源站图片/视频一律丢弃，配图由 Steam 官方素材重配。
  $('img, picture, source, video, iframe').remove();

  // 渠道专属小节标题（如游民 GsWeTxt1/2/3）不是 h2/h3，统一提升为 h2，
  // 否则质量门永远数不到分节。只改标签，不改文字。
  const headingSelectors = Array.isArray(options.headingSelectors) ? options.headingSelectors : [];
  if (headingSelectors.length) {
    $(headingSelectors.join(',')).each((_, element) => {
      const $el = $(element);
      $el.replaceWith($('<h2>').html($el.html()));
    });
  }

  const markdown = renderBlocks($, $('body').get(0), filters)
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    markdown,
    title: sanitizeTitle(options.title, filters),
    textLength: countChars(markdown),
    headingCount: countH2(markdown),
  };
}
