// 单页长文按 h2 边界切页。h2 可能直接挂在正文容器下，也可能包在 section/div 里，
// 这里统一找「离容器最近的祖先」作为分页边界，保证每个章节连同其包装节点整块移动。
import * as cheerio from 'cheerio';
import { normalizeText } from './util.js';

function headingTitle($, node) {
  const $node = $(node);
  const $heading = $node.is('h2') ? $node : $node.find('h2').first();
  return normalizeText($heading.text());
}

/**
 * @returns Array<{ title, html, textLength, headingCount }> 一段即一页；无有效内容时返回空数组。
 */
export function splitByH2($, root, { docTitle = '攻略', fallbackTitle } = {}) {
  const rootNode = root.get(0);
  if (!rootNode) return [];

  const boundaries = new Set();
  for (const heading of root.find('h2').get()) {
    let node = heading;
    while (node.parent && node.parent !== rootNode) node = node.parent;
    boundaries.add(node);
  }

  const groups = [];
  let introNodes = [];
  let current = null;
  for (const node of root.children().get()) {
    if (boundaries.has(node)) {
      current = { title: headingTitle($, node), nodes: [node] };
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
  return parts;
}
