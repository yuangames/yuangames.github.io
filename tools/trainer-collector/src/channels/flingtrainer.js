// flingtrainer.com 修改器适配器。
// 列表：https://flingtrainer.com/ 与 /page/N/，按 Recently Updated 倒序。
// 详情：/trainer/<slug>/，含标题、游戏版本、选项数、Last Updated、头图与简介。
// 按 ADR-0007 只保留免费下载且无需激活的条目；下载入口只记详情页本身。
import { config } from '../config.js';

const MONTHS = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

export const adapterId = 'flingtrainer';

const absolute = (value, base = config.sourceBase) => {
  if (!value) return '';
  try {
    return new URL(String(value).trim(), base).href;
  } catch {
    return '';
  }
};

const decodeEntities = (text) =>
  String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

/** 页面噪声段落：jQuery 残留、整行英文元数据、纯选项行。 */
const JUNK_PARAGRAPH =
  /jQuery|document\.ready|\bfunction\s*\(|\bvar\s+\w+\s*=|Game Version|Last Updated|^\d+\s+Options$/i;
const RAW_TRAINER_LINE = /\bTrainer\b[\s\S]*\bOptions\b|\bOptions\b[\s\S]*\bTrainer\b/i;

export const cleanParagraph = (text) =>
  decodeEntities(String(text ?? '')).replace(/\s+/g, ' ').trim();

export const isJunkParagraph = (paragraph) =>
  paragraph.length <= 1 || JUNK_PARAGRAPH.test(paragraph) || RAW_TRAINER_LINE.test(paragraph);

export const cleanDescriptionParagraphs = (paragraphs = []) => {
  const seen = new Set();
  const out = [];
  for (const raw of paragraphs) {
    const paragraph = cleanParagraph(raw);
    if (isJunkParagraph(paragraph) || seen.has(paragraph)) continue;
    seen.add(paragraph);
    out.push(paragraph);
    if (out.length >= 3) break;
  }
  return out;
};

const stripTags = (html) =>
  decodeEntities(String(html ?? '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();

/** 详情页可见日期可能是 "26 Nov 2026" 或 "November 26, 2026"。 */
const parseDate = (value) => {
  const text = String(value ?? '').trim();
  const dotted = /(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(text);
  if (dotted) return `${dotted[1]}-${dotted[2].padStart(2, '0')}-${dotted[3].padStart(2, '0')}`;
  let match = /(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/.exec(text);
  if (match) {
    const month = MONTHS[match[2].slice(0, 3)];
    if (month) return `${match[3]}-${month}-${match[1].padStart(2, '0')}`;
  }
  match = /([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/.exec(text);
  if (match) {
    const month = MONTHS[match[1].slice(0, 3)];
    if (month) return `${match[3]}-${month}-${match[2].padStart(2, '0')}`;
  }
  match = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(text);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  return '';
};

const slugFromUrl = (url) => {
  const match = /\/trainer\/([^/]+)\/?/.exec(url);
  return match ? match[1] : '';
};

/** 列表条目：标题、详情 URL、头图、可见的 Game Version / Options / Last Updated。 */
export function parseList(html = '') {
  const entries = [];
  const anchors = [...String(html).matchAll(/<a\b[^>]*href="(https?:\/\/flingtrainer\.com\/trainer\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  const seen = new Set();
  for (const anchor of anchors) {
    const url = absolute(decodeEntities(anchor[1]));
    const slug = slugFromUrl(url);
    if (!slug || seen.has(slug)) continue;
    const body = anchor[2];
    const title = stripTags((/<img\b[^>]*alt="([^"]*)"/i.exec(body)?.[1]) ?? body);
    const cover = absolute((/<img\b[^>]*(?:src|data-src)="([^"]+)"/i.exec(body)?.[1]) ?? '');
    if (!title) continue;
    seen.add(slug);
    entries.push({ sourceId: slug, title, url, cover });
  }
  return entries;
}

const extractAfter = (html, label) => {
  const pattern = new RegExp(`${label}\\s*[:：]?\\s*([\\s\\S]{0,160}?)(?:<\\/(?:p|div|li|span|td)>|\\s*·|\\s*\\|)`, 'i');
  return stripTags(pattern.exec(html)?.[1] ?? '');
};

/** 详情页：游戏名、作者、版本、选项、更新时间、简介、头图。 */
export function parseDetail(html = '', pageUrl = '') {
  const url = absolute(pageUrl, config.sourceBase);
  const sourceId = slugFromUrl(url);
  const h1Pattern = new RegExp('<h1\\b[^>]*>([\\s\\S]*?)<\\/h1>', 'i');
  const title = stripTags((h1Pattern.exec(html)?.[1]) ?? '')
    || stripTags((/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s*-\s*FLiNG Trainer\s*$/i, ''));
  // 标题去掉结尾 "Trainer" 即游戏名；真实页的 h1 可能带 <span> 后缀，优先取 h1 的首段文本。
  const h1First = title.split(/\s{2,}|\s+[A-Z][a-z]+\s*$/)[0].trim();
  const gameName = (h1First || title).replace(/\s*Trainer\s*$/i, '').trim()
    || stripTags((/Game Version\s*[:：]?\s*([\s\S]{0,200}?)(?:Last Updated|Options)/i.exec(html)?.[1]) ?? '');
  // 真实页在版本字段里插入平台 SVG 图标，先剥掉 SVG 再抓摘要文本。
  const withoutSvg = String(html).replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');
  const summaryText = stripTags(withoutSvg);
  const gameVersion = stripTags((/Game Version\s*:\s*([^·]+?)(?:\s*·|\s*$)/i.exec(summaryText)?.[1]) ?? '')
    || extractAfter(summaryText, 'Game Version');
  const options = Number.parseInt((/(\d+)\s*Options/i.exec(summaryText)?.[1]) ?? extractAfter(summaryText, 'Options') ?? '0', 10) || 0;
  const updatedAt = parseDate((/Last Updated\s*[:：]\s*([0-9]{4}\.[0-9]{2}\.[0-9]{2}|[0-9A-Za-z ,\/.-]{6,40})/i.exec(summaryText)?.[1]) ?? '');
  const jsonDate = (/datePublished["']?\s*[:=]\s*["']?(\d{4}-\d{2}-\d{2})[^"']*/i.exec(html)?.[1]) ?? '';
  // 发布日期优先取结构化 datePublished；更新时间才是页面上的 Last Updated。
  const publishedAt = jsonDate || updatedAt;
  const author = stripTags((/<a\b[^>]*href="[^"]*\/author\/[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(html)?.[1]) ?? '') || 'FLiNG';
  const cover = absolute((/<meta\b[^>]*property="og:image"[^>]*content="([^"]+)"/i.exec(html)?.[1])
    ?? (/wp-content\/uploads\/[^"']+\.(?:jpg|jpeg|png|webp)/i.exec(html)?.[0]) ?? '');
  const contentMatch = /<div\b[^>]*class="[^"]*(?:entry-content|post-content|article-content)[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>|<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  const content = contentMatch?.[1] ?? contentMatch?.[2] ?? html;
  const descriptionParagraphs = String(content)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n\n')
    .split(/\n{2,}/)
    .map((paragraph) => stripTags(paragraph))
    .filter((paragraph) => paragraph.length > 1 && !/^(?:Download|Options|Game Version|Last Updated|Trainer|FLiNG)\b/i.test(paragraph));
  return {
    sourceId,
    title: cleanParagraph(title),
    url,
    gameName: cleanParagraph(gameName),
    gameVersion,
    options,
    publishedAt,
    updatedAt,
    author: cleanParagraph(author),
    cover,
    descriptionParagraphs: cleanDescriptionParagraphs(descriptionParagraphs),
  };
}

export const listUrl = (page = 1) => (page <= 1 ? `${config.sourceBase}/` : `${config.sourceBase}/page/${page}/`);
