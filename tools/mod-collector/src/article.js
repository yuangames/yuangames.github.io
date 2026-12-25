// 模组条目成稿：frontmatter 用 JSON 标量（YAML 1.2 子集），正文留空——
// 简介、下载信息与截图都由 ModMeta / ModGallery 渲染，见 docs/mods-template.md 第 4 节。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';

const scalar = (value) => JSON.stringify(String(value));

export const slugify = (text, fallback = '') => {
  const slug = (text ?? '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || fallback;
};

const imagePath = (slug, file) => `../../assets/mods/${slug}/${file}`;

/** 组装模组条目的完整 Markdown。 */
export function renderModArticle({ mod, slug, date }) {
  const screenshots = Array.isArray(mod.screenshots) ? mod.screenshots : [];
  const screenshotAlts = Array.isArray(mod.screenshotAlts) ? mod.screenshotAlts : [];
  const deck = mod.deck || mod.descriptionParagraphs?.[0] || mod.title;
  const heroAlt = mod.coverAlt || `${mod.gameTitle || mod.game}模组《${mod.title}》封面图`;
  const lines = [
    '---',
    `title: ${scalar(mod.title)}`,
    `deck: ${scalar(deck)}`,
    `desk: 'mods'`,
    `kicker: '模组'`,
    `byline: ['yuangames-mods']`,
    `date: '${date}'`,
    `hero: '${imagePath(slug, 'cover.webp')}'`,
    `heroAlt: ${scalar(heroAlt)}`,
    `heroCredit: ${scalar(`封面来源：${mod.sourceName}`)}`,
    `heroFocus: 'center'`,
    `format: 'brief'`,
    'featured: false',
    mod.game ? `game: ${scalar(mod.game)}` : null,
    mod.steamAppid ? `steamAppid: ${mod.steamAppid}` : null,
    mod.modAuthor ? `modAuthor: ${scalar(mod.modAuthor)}` : null,
    mod.sourceName ? `sourceName: ${scalar(mod.sourceName)}` : null,
    mod.sourceUrl ? `sourceUrl: ${scalar(mod.sourceUrl)}` : null,
    mod.sources?.length
      ? `sources: ${JSON.stringify(mod.sources.map(({ name, url }) => ({ name, url })))}`
      : null,
    mod.modVersion ? `modVersion: ${scalar(mod.modVersion)}` : null,
    mod.sourceUpdatedAt ? `sourceUpdatedAt: ${scalar(mod.sourceUpdatedAt)}` : null,
    mod.downloadLinks?.length ? `downloadLinks: ${JSON.stringify(mod.downloadLinks)}` : null,
    mod.descriptionParagraphs?.length
      ? `descriptionParagraphs: ${JSON.stringify(mod.descriptionParagraphs)}`
      : null,
    mod.descriptionSourceUrl ? `descriptionSourceUrl: ${scalar(mod.descriptionSourceUrl)}` : null,
    `images: ${JSON.stringify({ screenshots: screenshots.map((file) => imagePath(slug, file)), screenshotAlts })}`,
    '---',
    '',
    '',
  ];
  return lines.filter((line) => line !== null).join('\n').replace(/\n+$/, '\n');
}

/** 同目录临时文件写入后 rename，失败时正式稿件保持原样。 */
export async function writeArticle(slug, markdown, options = {}) {
  const articlesDir = options.articlesDir ?? config.paths.articles;
  const writeFile = options.writeFile ?? fs.writeFile;
  const rename = options.rename ?? fs.rename;
  await fs.mkdir(articlesDir, { recursive: true });
  const file = path.join(articlesDir, `${slug}.md`);
  const temporary = path.join(articlesDir, `.${slug}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, markdown, 'utf8');
    await rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return file;
}
