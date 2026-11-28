// 生成 Markdown 文章。frontmatter 用 JSON 字符串作为 YAML 标量：JSON 是 YAML 1.2 的子集，
// 这样不必为一次性的键值引入 yaml 依赖，引号与换行也不会写坏。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { sanitizeText, hasForbidden } from './sanitize.js';

const scalar = (value) => JSON.stringify(String(value));

const list = (values) =>
  Array.isArray(values) && values.length > 0 ? `[${values.map(scalar).join(', ')}]` : null;

export const slugify = (text, fallback) => {
  const slug = (text ?? '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || fallback;
};

/** 图片绝对路径 -> 文章文件里的相对引用。 */
const relativeToArticle = (file) =>
  path
    .relative(config.paths.articles, file)
    .split(path.sep)
    .join('/');

const today = () => new Date().toISOString().slice(0, 10);

/** 组装 frontmatter 与正文，返回完整 Markdown 文本。 */
export function renderArticle({ game, images, body, slug }) {
  if (game.descriptionStatus === 'pending-review') {
    throw new Error(`简介待审，禁止成稿：${game.descriptionReviewReason || 'unknown'}`);
  }
  const cover = images.find((image) => image.role === 'cover');
  if (!cover) throw new Error('缺少封面，无法成稿');

  const lines = [
    '---',
    `title: ${scalar(sanitizeText(game.nameCn))}`,
    // 英文原名固定在副标题位；导语只保留中文事实，不重复标题。
    `subtitle: ${scalar(sanitizeText(game.nameEn))}`,
    `deck: ${scalar(sanitizeText(game.deckLine))}`,
    `desk: 'games'`,
    `kicker: '游戏条目'`,
    `byline: ['yuangames-games']`,
    `date: ${today()}`,
    `hero: '${relativeToArticle(cover.file)}'`,
    `heroAlt: ${scalar(sanitizeText(game.coverAlt))}`,
    `heroCredit: '封面来源：Steam 官方商店素材'`,
    `heroFocus: 'center'`,
    `format: 'brief'`,
    `featured: false`,
    game.developer ? `developer: ${scalar(sanitizeText(game.developer))}` : null,
    game.developerSource ? `developerSource: ${scalar(game.developerSource)}` : null,
    game.publisher ? `publisher: ${scalar(sanitizeText(game.publisher))}` : null,
    game.publisherSource ? `publisherSource: ${scalar(game.publisherSource)}` : null,
    game.releaseDate ? `releaseDate: '${game.releaseDate}'` : null,
    typeof game.criticRating === 'number' && game.criticRating > 0 ? `criticRating: ${game.criticRating}` : null,
    game.criticRating === null ? 'criticRating: null' : null,
    typeof game.steamRating === 'number' && game.steamRating > 0 ? `steamRating: ${game.steamRating}` : null,
    Number.isInteger(game.steamReviewCount) && game.steamReviewCount > 0 ? `steamReviewCount: ${game.steamReviewCount}` : null,
    game.languages ? `languages: ${JSON.stringify(game.languages)}` : null,
    game.sourceVersion ? `version: ${scalar(sanitizeText(game.sourceVersion))}` : null,
    game.sourceUpdatedAt ? `sourceUpdatedAt: ${scalar(sanitizeText(game.sourceUpdatedAt))}` : null,
    typeof game.isConfirmed3A === 'boolean' ? `isConfirmed3A: ${game.isConfirmed3A}` : null,
    `platforms: ${list(game.platforms)}`,
    `genres: ${list(game.genres)}`,
    `storeLinks: ${JSON.stringify(
      [
        { label: 'Steam 商店页', href: game.storeUrl },
        { label: '源站页面', href: game.url },
      ].filter((l) => l.href),
    )}`,
    game.pcMinimum && (Array.isArray(game.pcMinimum) ? game.pcMinimum.length : Object.values(game.pcMinimum).some(Boolean))
      ? `pcMinimum: ${Array.isArray(game.pcMinimum) ? list(game.pcMinimum) : JSON.stringify(game.pcMinimum)}` : null,
    game.pcRecommended && (Array.isArray(game.pcRecommended) ? game.pcRecommended.length : Object.values(game.pcRecommended).some(Boolean))
      ? `pcRecommended: ${Array.isArray(game.pcRecommended) ? list(game.pcRecommended) : JSON.stringify(game.pcRecommended)}` : null,
    `sourceUrl: ${scalar(game.sourceUrl ?? game.url ?? game.storeUrl ?? '')}`,
    game.descriptionParagraphs?.length
      ? `descriptionParagraphs: ${JSON.stringify(game.descriptionParagraphs.map((paragraph) => sanitizeText(paragraph)))}`
      : null,
    game.descriptionSourceUrl ? `descriptionSourceUrl: ${scalar(game.descriptionSourceUrl)}` : null,
    `tags: ${list([
      ...(game.tags ?? []),
      ...(typeof game.isConfirmed3A === 'boolean' ? [game.isConfirmed3A ? '3A' : '3A 候选'] : []),
    ])}`,
    '---',
    '',
    bodyIsClean(body) ? body.replace(/\n{3,}/g, '\n\n').trim() : sanitizeText(body),
    '',
  ];
  return lines.filter((line) => line !== null).join('\n');
}

/** 正文是否已符合符号规范；不合规则由调用方决定回退还是清洗。 */
export function bodyIsClean(text) {
  return !hasForbidden(text);
}

export async function writeArticle(slug, markdown) {
  await fs.mkdir(config.paths.articles, { recursive: true });
  const file = path.join(config.paths.articles, `${slug}.md`);
  await fs.writeFile(file, markdown, 'utf8');
  return file;
}
