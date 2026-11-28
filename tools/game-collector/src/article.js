// 生成 Markdown 文章。frontmatter 用 JSON 字符串作为 YAML 标量：JSON 是 YAML 1.2 的子集，
// 这样不必为一次性的键值引入 yaml 依赖，引号与换行也不会写坏。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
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

/** 发布门：六个角色、WebP 文件名与中文 alt 缺一不可。 */
function galleryFields(game, images) {
  const roles = ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'];
  if (!Array.isArray(images) || images.length !== roles.length) throw new Error('画廊六图必须恰好包含六张图片');
  const found = new Map(images.map((image) => [image.role, image]));
  if (roles.some((role) => !found.has(role))) throw new Error('画廊必须包含封面、四张截图和 Logo 共六张图片');
  for (const role of roles) {
    const file = String(found.get(role).file ?? '').replace(/\\/g, '/');
    if (!file.endsWith(`/${role}.webp`)) throw new Error(`画廊文件必须为 ${role}.webp`);
  }
  const cover = found.get('cover');
  const shots = roles.slice(1, 5).map((role) => found.get(role));
  const logo = found.get('logo');
  const coverAlt = sanitizeText(game.coverAlt);
  const name = sanitizeText(game.nameCn);
  const subtitle = sanitizeText(game.nameEn);
  const logoAlt = `${name}（${subtitle}）游戏 Logo`;
  const screenshotAlts = shots.map((_, index) => `${name}（${subtitle}）游戏截图 ${index + 1}`);
  if (!/[一-鿿]/.test(coverAlt) || !/[一-鿿]/.test(logoAlt) || screenshotAlts.some((alt) => !/[一-鿿]/.test(alt))) {
    throw new Error('画廊六张图片必须提供中文 alt');
  }
  return { cover, coverAlt, shots, logo, logoAlt, screenshotAlts };
}

/** 组装 frontmatter 与正文，返回完整 Markdown 文本。 */
export function renderArticle({ game, images, body, slug, date = today }) {
  if (game.descriptionStatus === 'pending-review') {
    throw new Error(`简介待审，禁止成稿：${game.descriptionReviewReason || 'unknown'}`);
  }
  const gallery = galleryFields(game, images);
  const { cover, coverAlt, shots, logo, logoAlt, screenshotAlts } = gallery;

  const lines = [
    '---',
    `title: ${scalar(sanitizeText(game.nameCn))}`,
    // 英文原名固定在副标题位；导语只保留中文事实，不重复标题。
    `subtitle: ${scalar(sanitizeText(game.nameEn))}`,
    `deck: ${scalar(sanitizeText(game.deckLine))}`,
    `desk: 'games'`,
    `kicker: '游戏条目'`,
    `byline: ['yuangames-games']`,
    `date: '${game.publishedAt ?? date()}'`,
    game.contentUpdatedAt ? `contentUpdatedAt: '${game.contentUpdatedAt}'` : null,
    `hero: '${relativeToArticle(cover.file)}'`,
    `heroAlt: ${scalar(coverAlt)}`,
    `heroCredit: ${scalar(`封面来源：${cover.source === 'steam' ? 'Steam 官方素材' : 'byrutgame'}`)}`,
    `images: ${JSON.stringify({
      logo: relativeToArticle(logo.file),
      screenshots: shots.map((image) => relativeToArticle(image.file)),
      logoAlt,
      screenshotAlts,
    })}`,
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
  return lines.filter((line) => line !== null).join('\n').replace(/\n+$/, '\n');
}

/** 正文是否已符合符号规范；不合规则由调用方决定回退还是清洗。 */
export function bodyIsClean(text) {
  return !hasForbidden(text);
}

export async function writeArticle(slug, markdown, options = {}) {
  await fs.mkdir(config.paths.articles, { recursive: true });
  const file = path.join(config.paths.articles, `${slug}.md`);
  // 同目录临时文件保证 rename 不跨文件系统；失败时正式稿件仍保持原样。
  const temporary = path.join(config.paths.articles, `.${slug}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await (options.writeFile ?? fs.writeFile)(temporary, markdown, 'utf8');
    await (options.rename ?? fs.rename)(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return file;
}
