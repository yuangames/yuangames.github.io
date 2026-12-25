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
    .slice(0, 60);
  return slug || fallback;
};

const imagePath = (slug, file) => `../../assets/trainers/${slug}/${file}`;

/** 简介统一由结构化字段生成，避免把来源页的英文元数据行当正文。 */
export const trainerDeck = ({ gameName, modAuthor, options = 0, gameVersion = '', updatedAt = '' }) => {
  const parts = [`${modAuthor || 'FLiNG'} 制作的《${gameName}》修改器`];
  if (options > 0) parts.push(`${options} 项功能`);
  if (gameVersion) parts.push(`版本 ${gameVersion}`);
  if (updatedAt) parts.push(`来源更新于 ${updatedAt}`);
  return `${parts.join('，')}。`;
};

export function renderTrainerArticle({ trainer, slug, date }) {
  const deck = trainer.deck || trainer.descriptionParagraphs?.[0] || trainer.title;
  const heroAlt = trainer.coverAlt || `${trainer.gameName} 修改器封面图`;
  // 站内有对应游戏条目时写 slug 供页面链接，否则保留展示名。
  const gameRef = trainer.gameSlug || trainer.gameName;
  const lines = [
    '---',
    `title: ${scalar(trainer.title)}`,
    `deck: ${scalar(deck)}`,
    `desk: 'trainers'`,
    `kicker: '修改器'`,
    `byline: ['yuangames-trainers']`,
    `date: '${date}'`,
    `hero: '${imagePath(slug, 'cover.webp')}'`,
    `heroAlt: ${scalar(heroAlt)}`,
    `heroCredit: ${scalar(`封面来源：${trainer.sourceName}`)}`,
    `heroFocus: 'center'`,
    `format: 'brief'`,
    'featured: false',
    gameRef ? `game: ${scalar(gameRef)}` : null,
    trainer.steamAppid ? `steamAppid: ${trainer.steamAppid}` : null,
    trainer.modAuthor ? `modAuthor: ${scalar(trainer.modAuthor)}` : null,
    trainer.sourceName ? `sourceName: ${scalar(trainer.sourceName)}` : null,
    trainer.sourceUrl ? `sourceUrl: ${scalar(trainer.sourceUrl)}` : null,
    trainer.modVersion ? `modVersion: ${scalar(trainer.modVersion)}` : null,
    trainer.sourceUpdatedAt ? `sourceUpdatedAt: ${scalar(trainer.sourceUpdatedAt)}` : null,
    trainer.downloadLinks?.length ? `downloadLinks: ${JSON.stringify(trainer.downloadLinks)}` : null,
    trainer.descriptionParagraphs?.length ? `descriptionParagraphs: ${JSON.stringify(trainer.descriptionParagraphs)}` : null,
    trainer.descriptionSourceUrl ? `descriptionSourceUrl: ${scalar(trainer.descriptionSourceUrl)}` : null,
    '---',
    '',
    '',
  ];
  return lines.filter((line) => line !== null).join('\n').replace(/\n+$/, '\n');
}

export async function writeArticle(slug, markdown, options = {}) {
  const articlesDir = options.articlesDir ?? config.paths.articles;
  await fs.mkdir(articlesDir, { recursive: true });
  const file = path.join(articlesDir, `${slug}.md`);
  const temporary = path.join(articlesDir, `.${slug}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, markdown, 'utf8');
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return file;
}
