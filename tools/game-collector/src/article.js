// 生成 Markdown 文章。frontmatter 用 JSON 字符串作为 YAML 标量：JSON 是 YAML 1.2 的子集，
// 这样不必为一次性的键值引入 yaml 依赖，引号与换行也不会写坏。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { sanitizeText } from './sanitize.js';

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

// 北京时间切日，与采集器其它日期口径一致。
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

const GALLERY_ROLES = ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'];

/**
 * 封面必成；六图齐全且文件名、中文 alt 都合法时才产出画廊，否则只保留封面。
 * 缺图不再阻断发布，frontmatter 里直接省略 images。
 */
function galleryFields(game, images, name) {
  const list = Array.isArray(images) ? images : [];
  const found = new Map(list.map((image) => [image.role, image]));
  const cover = found.get('cover');
  if (!cover) throw new Error('缺少封面，无法成稿');
  const subtitle = sanitizeText(game.nameEn || '');
  const coverAlt = sanitizeText(game.coverAlt) || `${name} 封面`;
  if (!GALLERY_ROLES.every((role) => found.has(role))) return { cover, coverAlt, gallery: null };
  const filesOk = GALLERY_ROLES.every((role) => {
    const file = String(found.get(role).file ?? '').replace(/\\/g, '/');
    return file.endsWith(`/${role}.webp`);
  });
  if (!filesOk) return { cover, coverAlt, gallery: null };
  const shots = ['shot-1', 'shot-2', 'shot-3', 'shot-4'].map((role) => found.get(role));
  const logo = found.get('logo');
  const logoAlt = `${name}（${subtitle}）游戏 Logo`;
  const screenshotAlts = shots.map((_, index) => `${name}（${subtitle}）游戏截图 ${index + 1}`);
  if (!/[一-鿿]/.test(coverAlt) || !/[一-鿿]/.test(logoAlt) || screenshotAlts.some((alt) => !/[一-鿿]/.test(alt))) {
    return { cover, coverAlt, gallery: null };
  }
  return { cover, coverAlt, gallery: { logo, logoAlt, shots, screenshotAlts } };
}

/** 组装 frontmatter 与正文，返回完整 Markdown 文本。 */
export function renderArticle({ game, images, slug, date = today() }) {
  const nameCn = sanitizeText(game.nameCn || game.nameEn || game.title || '');
  const nameEn = sanitizeText(game.nameEn || '');
  const { cover, coverAlt, gallery } = galleryFields(game, images, nameCn || game.title || '');
  const deckLine = sanitizeText(game.deckLine) || `${nameCn || nameEn} 游戏资料页。`;
  const tags = list([
    ...(game.tags ?? []),
    ...(typeof game.isConfirmed3A === 'boolean' ? [game.isConfirmed3A ? '3A' : '3A 候选'] : []),
  ]);
  const sourceUrl = [game.sourceUrl, game.url, game.storeUrl]
    .find((value) => typeof value === 'string' && /^https?:\/\//i.test(value)) ?? '';
  // 跨栏目同游戏导航的游戏身份键，取 Steam appid；非数字时省略，不写脏值。
  const appid = /^\d+$/.test(String(game.appid ?? '')) ? String(game.appid) : '';

  const lines = [
    '---',
    `title: ${scalar(nameCn || nameEn)}`,
    // 英文原名固定在副标题位；没有英文名时省略，避免空副标题。
    nameEn ? `subtitle: ${scalar(nameEn)}` : null,
    `deck: ${scalar(deckLine)}`,
    `desk: 'games'`,
    `kicker: '游戏'`,
    `byline: ['yuangames-games']`,
    `date: '${game.publishedAt ?? date}'`,
    game.contentUpdatedAt ? `contentUpdatedAt: '${game.contentUpdatedAt}'` : null,
    `hero: '${relativeToArticle(cover.file)}'`,
    `heroAlt: ${scalar(coverAlt)}`,
    `heroCredit: ${scalar(`封面来源：${cover.source === 'steam' ? 'Steam 官方素材' : 'byrutgame'}`)}`,
    gallery
      ? `images: ${JSON.stringify({
        logo: relativeToArticle(gallery.logo.file),
        screenshots: gallery.shots.map((image) => relativeToArticle(image.file)),
        logoAlt: gallery.logoAlt,
        screenshotAlts: gallery.screenshotAlts,
      })}`
      : null,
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
    list(game.platforms) ? `platforms: ${list(game.platforms)}` : null,
    list(game.genres) ? `genres: ${list(game.genres)}` : null,
    appid ? `steamAppid: ${appid}` : null,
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
    sourceUrl ? `sourceUrl: ${scalar(sourceUrl)}` : null,
    game.descriptionParagraphs?.length
      ? `descriptionParagraphs: ${JSON.stringify(game.descriptionParagraphs.map((paragraph) => sanitizeText(paragraph)))}`
      : null,
    game.descriptionSourceUrl ? `descriptionSourceUrl: ${scalar(game.descriptionSourceUrl)}` : null,
    tags ? `tags: ${tags}` : null,
    '---',
    '',
    '',
  ];
  return lines.filter((line) => line !== null).join('\n').replace(/\n+$/, '\n');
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
