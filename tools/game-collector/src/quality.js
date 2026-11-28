import { hasRequirements, parseRequirements } from './requirements.js';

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
  && values.every((value) => String(value).trim());
const completeRequirements = (group) =>
  hasRequirements(Array.isArray(group) ? parseRequirements(group.join('\n')) : group);

/** Compatibility signal used while resolving structured facts. */
export function gameReviewReasons(game) {
  if (!game || typeof game !== 'object') return ['game'];
  const reasons = [];
  if (!(game.steamRating > 0 && game.steamRating <= 100)) reasons.push('steam-rating');
  if (!Number.isInteger(game.steamReviewCount) || game.steamReviewCount <= 0) reasons.push('steam-review-count');
  for (const kind of ['interface', 'subtitles']) {
    if (!validLanguages(game.languages?.[kind]) || !game.languages[kind].length
      || !SOURCE_KINDS.includes(game.languages[`${kind}Source`])) reasons.push(`language-${kind}`);
  }
  if (!validLanguages(game.languages?.audio) || !SOURCE_KINDS.includes(game.languages.audioSource)) reasons.push('language-audio');
  if (!completeRequirements(game.pcMinimum)) reasons.push('pc-minimum');
  if (!completeRequirements(game.pcRecommended)) reasons.push('pc-recommended');
  return reasons;
}

/** The shared hard publication gate for daily collection and audited backfill. */
export function requiredGameReasons(game) {
  if (!game || typeof game !== 'object') return ['game'];
  const reasons = gameReviewReasons(game);
  if (!/^\d+$/.test(String(game.appid ?? ''))) reasons.push('appid');
  if (!/^\d+$/.test(String(game.sourceId ?? ''))) reasons.push('source-id');
  for (const [field, value] of Object.entries({
    nameCn: game.nameCn, nameEn: game.nameEn, deckLine: game.deckLine, coverAlt: game.coverAlt,
    developer: game.developer, publisher: game.publisher, releaseDate: game.releaseDate,
    sourceVersion: game.sourceVersion, sourceUpdatedAt: game.sourceUpdatedAt, sourceUrl: game.sourceUrl ?? game.url,
  })) {
    if (!String(value ?? '').trim()) reasons.push(field);
  }
  if (!CHINESE.test(game.nameCn ?? '')) reasons.push('name-cn');
  if (!CHINESE.test(game.coverAlt ?? '')) reasons.push('cover-alt');
  if (!ISO_DATE.test(String(game.releaseDate ?? '')) || Number.isNaN(Date.parse(game.releaseDate))) reasons.push('release-date');
  if (!Array.isArray(game.genres) || !game.genres.length
    || game.genres.some((genre) => !String(genre).trim() || !CHINESE.test(genre))) reasons.push('genres');
  if (game.genres?.some((genre) => /抢先体验|early access/i.test(genre))) reasons.push('early-access');
  if (!Array.isArray(game.platforms) || !game.platforms.includes('PC')) reasons.push('platforms');
  if (game.descriptionStatus !== 'ready' || !Array.isArray(game.descriptionParagraphs) || !game.descriptionParagraphs.length
    || game.descriptionParagraphs.some((paragraph) => !String(paragraph).trim() || !CHINESE.test(paragraph))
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
