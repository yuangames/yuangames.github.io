import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTrainerArticle, trainerDeck } from '../src/article.js';

const trainer = (overrides = {}) => ({
  title: 'Cyberpunk 2077 Trainer',
  deck: 'deck',
  gameName: 'Cyberpunk 2077',
  gameSlug: '',
  modAuthor: 'FLiNG',
  sourceName: 'FLiNG Trainer',
  sourceUrl: 'https://example.invalid/trainer',
  modVersion: '1.0',
  sourceUpdatedAt: '2026-01-01',
  downloadLinks: [{ type: 'page', label: '下载页', url: 'https://example.invalid/trainer' }],
  descriptionParagraphs: ['一段说明'],
  cover: 'https://example.invalid/cover.webp',
  ...overrides,
});

test('有站内 slug 时 game 写 slug，页面可链接', () => {
  const markdown = renderTrainerArticle({
    trainer: trainer({ gameSlug: 'game-cyberpunk-2077' }),
    slug: 'trainer-cyberpunk-2077',
    date: '2026-11-30',
  });
  assert.match(markdown, /^game: "game-cyberpunk-2077"$/m);
});

test('站内无对应游戏时保留展示名，不产生死链', () => {
  const markdown = renderTrainerArticle({
    trainer: trainer(),
    slug: 'trainer-cyberpunk-2077',
    date: '2026-11-30',
  });
  assert.match(markdown, /^game: "Cyberpunk 2077"$/m);
});
test('trainerDeck 只由结构化字段生成，不夹带来源元数据', () => {
  assert.equal(
    trainerDeck({ gameName: 'Cyberpunk 2077', modAuthor: 'FLiNG', options: 46, gameVersion: 'v1.03-v2.5+', updatedAt: '2026-10-28' }),
    'FLiNG 制作的《Cyberpunk 2077》修改器，46 项功能，版本 v1.03-v2.5+，来源更新于 2026-10-28。',
  );
});
