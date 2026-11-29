// 单页长文按 h2 边界切页。h2 可能直接挂在正文容器下，也可能包在 section/div 里，
// 这里统一找「离容器最近的祖先」作为分页边界，保证每个章节连同其包装节点整块移动。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { normalizeText } from './util.js';

function headingTitle($, node, headingSelectors = []) {
  const $node = $(node);
  const selector = headingSelectors.join(',');
  const $heading =
    $node.is('h2') || (selector && $node.is(selector)) ? $node : $node.find('h2').first();
  return normalizeText($heading.text());
}

/**
 * @returns Array<{ title, html, textLength, headingCount }> 一段即一页；无有效内容时返回空数组。
 */
export function splitByH2($, root, { docTitle = '攻略', fallbackTitle, headingSelectors = [] } = {}) {
  const rootNode = root.get(0);
  if (!rootNode) return [];

  const boundaries = new Set();
  const headingNodes = [...root.find('h2').get()];
  if (headingSelectors.length) headingNodes.push(...root.find(headingSelectors.join(',')).get());
  for (const heading of headingNodes) {
    let node = heading;
    while (node.parent && node.parent !== rootNode) node = node.parent;
    boundaries.add(node);
  }

  const groups = [];
  let introNodes = [];
  let current = null;
  for (const node of root.children().get()) {
    if (boundaries.has(node)) {
      current = { title: headingTitle($, node, headingSelectors), nodes: [node] };
      groups.push(current);
    } else if (current) {
      current.nodes.push(node);
    } else {
      introNodes.push(node);
    }
  }

  const parts = [];
  const pushGroup = (title, nodes, fallback) => {
    if (!nodes.length) return;
    const html = nodes
      .filter((node) => node.type === 'tag' || node.name === 'img')
      .map((node) => $.html(node))
      .filter(Boolean)
      .join('\n');
    if (!html.trim()) return;
    const $fragment = cheerio.load(html);
    const text = normalizeText($fragment('body').text());
    const images = $fragment('img').length;
    if (!text && !images) return;
    parts.push({
      title: title || fallback || docTitle,
      html,
      textLength: text.length,
      headingCount: $fragment('h2').length,
    });
  };

  if (introNodes.length) pushGroup('', introNodes, docTitle);
  for (const group of groups) pushGroup(group.title, group.nodes, `${docTitle}（续）`);
  // 过短的分页章节在此处并入相邻页（规格要求「不足则并入相邻页」）；门禁随后按清洗后的
  // Markdown 重新测量，合并后仍不达标才拒发。阈值取质量门口径，粗筛偏差由门禁兜底。
  const { parts: merged } = mergeShortParts(parts, { minPageChars: config.quality.minPageChars });
  return merged;
}

/**
 * 把过短的分页章节并入相邻页，再重排页码。顺序单趟：当前累积页与下一个候选比较，
 * 达标即定稿；每个保留页都不低于 limit，最坏情况下全部并成一页。
 *
 * @param {Array} parts 每项 {title,html,textLength,headingCount}
 * @param {{minPageChars?:number}} [options]
 * @returns {{parts:Array, merges:number}} 合并后页序列（page 从 1 重排）与被并掉的页数
 */
export function mergeShortParts(parts, options = {}) {
  const list = Array.isArray(parts) ? parts.filter((part) => part && part.html != null) : [];
  if (list.length <= 1) return { parts: renumber(list), merges: 0 };
  const limit = Number.isFinite(Number(options.minPageChars)) && Number(options.minPageChars) > 0
    ? Number(options.minPageChars)
    : 1;

  const merged = [];
  let buffer = null;
  let merges = 0;
  for (const part of list) {
    const nextHtml = buffer ? `${buffer.html}\n${part.html}` : String(part.html);
    const text = normalizeText(cheerio.load(nextHtml)('body').text());
    if (!buffer) {
      buffer = { ...part, html: nextHtml };
      if (text.length >= limit) {
        merged.push(buffer);
        buffer = null;
      }
      continue;
    }
    // 已有累积页：吸收当前段后达标就定稿，否则继续累积。
    buffer = { ...buffer, html: nextHtml };
    if (text.length >= limit) {
      merged.push(buffer);
      buffer = null;
      merges += 1;
    }
  }
  if (buffer) merged.push(buffer);

  return { parts: renumber(merged), merges };
}

function renumber(parts) {
  return parts.map((part, index) => ({
    ...part,
    page: index + 1,
    title: part.title || '',
    html: String(part.html),
    textLength: normalizeText(cheerio.load(part.html)('body').text()).length,
    headingCount: cheerio.load(part.html)('h2').length,
  }));
}
