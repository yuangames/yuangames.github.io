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
  const cover = images.find((image) => image.role === 'cover');
  if (!cover) throw new Error('缺少封面，无法成稿');

  const lines = [
    '---',
    `title: ${scalar(sanitizeText(game.nameCn))}`,
    // 英文原名固定在副标题位；deck 首段再出现一次，作为导语。
    `subtitle: ${scalar(sanitizeText(game.nameEn))}`,
    `deck: ${scalar(sanitizeText(`${game.nameEn}｜${game.deckLine}`))}`,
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
    game.developer ? `developer: ${scalar(game.developer)}` : null,
    game.publisher ? `publisher: ${scalar(game.publisher)}` : null,
    game.releaseDate ? `releaseDate: '${game.releaseDate}'` : null,
    `platforms: ${list(game.platforms)}`,
    `genres: ${list(game.genres)}`,
    `storeLinks: ${JSON.stringify(
      [
        { label: 'Steam 商店页', href: game.storeUrl },
        { label: '源站页面', href: game.url },
      ].filter((l) => l.href),
    )}`,
    game.pcMinimum?.length ? `pcMinimum: ${list(game.pcMinimum)}` : null,
    game.pcRecommended?.length ? `pcRecommended: ${list(game.pcRecommended)}` : null,
    `sourceName: ${scalar('byrutgame（原始条目）')}`,
    `sourceUrl: ${scalar(game.url ?? game.storeUrl ?? '')}`,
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
