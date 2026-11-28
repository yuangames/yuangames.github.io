import { hasRequirements, parseRequirements } from './requirements.js';
import { hasForbiddenDescriptionContent } from './description.js';

const CHINESE = /[一-鿿]/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCE_KINDS = ['steam', 'byrutgame'];
const isSourceUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && (url.hostname === 'byrutgame.org' || url.hostname.endsWith('.byrutgame.org'))
      && /^\/\d+-[^/]+\.html$/.test(url.pathname);
  } catch { return false; }
};

const validLanguages = (values) => Array.isArray(values)
  && values.every((value) => typeof value === 'string' && value.trim());
const completeRequirements = (group) => {
  try {
    return hasRequirements(Array.isArray(group) ? parseRequirements(group.join('\n')) : group);
  } catch { return false; }
};
const validIsoDate = (value) => {
  const text = String(value ?? '');
  return ISO_DATE.test(text) && !Number.isNaN(Date.parse(text))
    && new Date(`${text}T00:00:00.000Z`).toISOString().slice(0, 10) === text;
};

/** Compatibility signal used while resolving structured facts. */
export function gameReviewReasons(game) {
  if (!game || typeof game !== 'object') return ['game'];
  const reasons = [];
  if (typeof game.steamRating !== 'number' || !Number.isFinite(game.steamRating)
    || !(game.steamRating > 0 && game.steamRating <= 100)) reasons.push('steam-rating');
  if (!Number.isInteger(game.steamReviewCount) || game.steamReviewCount <= 0) reasons.push('steam-review-count');
  for (const kind of ['interface', 'subtitles']) {
    if (!validLanguages(game.languages?.[kind]) || !game.languages[kind].length
      || !SOURCE_KINDS.includes(game.languages[`${kind}Source`])) reasons.push(`language-${kind}`);
  }
  if (!validLanguages(game.languages?.audio) || !SOURCE_KINDS.includes(game.languages.audioSource)) reasons.push('language-audio');
  if (!completeRequirements(game.pcMinimum)) reasons.push('pc-minimum');
  if (!completeRequirements(game.pcRecommended)) reasons.push('pc-recommended');
  for (const [group, code] of [['pcMinimum', 'pc-minimum-source'], ['pcRecommended', 'pc-recommended-source']]) {
    // 旧文章数组没有来源元数据，继续兼容；新结构化配置必须明确来源。
    if (game[group] && !Array.isArray(game[group]) && !SOURCE_KINDS.includes(game[group].source)) reasons.push(code);
  }
  return reasons;
}

/** The shared hard publication gate for daily collection and audited backfill. */
export function requiredGameReasons(game) {
  if (!game || typeof game !== 'object') return ['game'];
  const reasons = gameReviewReasons(game);
  if (!/^[1-9]\d*$/.test(String(game.appid ?? ''))) reasons.push('appid');
  if (!/^[1-9]\d*$/.test(String(game.sourceId ?? ''))) reasons.push('source-id');
  for (const [field, value] of Object.entries({
    nameCn: game.nameCn, nameEn: game.nameEn, deckLine: game.deckLine, coverAlt: game.coverAlt,
    developer: game.developer, publisher: game.publisher, releaseDate: game.releaseDate,
    sourceVersion: game.sourceVersion, sourceUpdatedAt: game.sourceUpdatedAt, sourceUrl: game.sourceUrl ?? game.url,
  })) {
    if (typeof value !== 'string' || !value.trim()) reasons.push(field);
  }
  if (!CHINESE.test(game.nameCn ?? '')) reasons.push('name-cn');
  if (!CHINESE.test(game.coverAlt ?? '')) reasons.push('cover-alt');
  if (!validIsoDate(game.releaseDate)) reasons.push('release-date');
  if (!Array.isArray(game.genres) || !game.genres.length
    || game.genres.some((genre) => typeof genre !== 'string' || !genre.trim() || !CHINESE.test(genre))) reasons.push('genres');
  if (Array.isArray(game.genres) && game.genres.some((genre) => /抢先体验|early access/i.test(genre))) reasons.push('early-access');
  if (!Array.isArray(game.platforms) || !game.platforms.includes('PC')
    || game.platforms.some((platform) => typeof platform !== 'string' || !platform.trim())) reasons.push('platforms');
  const description = Array.isArray(game.descriptionParagraphs) ? game.descriptionParagraphs : [];
  if (game.descriptionStatus !== 'ready' || !description.length
    || description.some((paragraph) => typeof paragraph !== 'string' || !paragraph.trim() || !CHINESE.test(paragraph))
    || description.some((paragraph) => /[А-Яа-яЁё]/u.test(paragraph) || hasForbiddenDescriptionContent(paragraph))
    || game.descriptionSourceUrl !== (game.sourceUrl ?? game.url)) reasons.push('description');
  if (!isSourceUrl(game.sourceUrl ?? game.url)) reasons.push('source-url');
  try {
    const store = new URL(game.storeUrl);
    const match = store.pathname.match(/^\/app\/(\d+)(?:\/|$)/);
    if (store.protocol !== 'https:' || store.hostname !== 'store.steampowered.com' || !match) reasons.push('steam-store-url');
    else if (match[1] !== String(game.appid)) reasons.push('steam-store-appid');
  } catch { reasons.push('steam-store-url'); }
  return [...new Set(reasons)];
}

export const publicationReady = (game) => game?.descriptionStatus === 'ready' && !game.needsReview
  && requiredGameReasons(game).length === 0;
