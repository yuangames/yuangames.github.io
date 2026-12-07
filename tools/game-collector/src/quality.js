// 发布门：只保留能生成一篇合法文章的最低事实（appid、源站 id、标题、来源 URL）。
// 评分、评价数、语言、PC 配置、简介、中文名/类型等一律不再阻断发布：字段缺失时文章自动省略该部分。
import { hasRequirements, parseRequirements } from './requirements.js';

const HORROR = /恐怖|horror/i;

/** 恐怖类型不进站：中英文标签都识别。 */
export const isHorrorGenre = (genres) =>
  Array.isArray(genres) && genres.some((genre) => HORROR.test(String(genre ?? '')));

const SOURCE_KINDS = ['steam', 'byrutgame'];

const validLanguages = (values) => Array.isArray(values)
  && values.every((value) => typeof value === 'string' && value.trim());
const completeRequirements = (group) => {
  try {
    return hasRequirements(Array.isArray(group) ? parseRequirements(group.join('\n')) : group);
  } catch { return false; }
};

/**
 * 资料完整度信号，仅用于日志与回填审计，不再决定能否发布。
 * 字段缺失时返回对应代码，供调用方展示「这条还有哪些资料没补齐」。
 */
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
  const reasons = [];
  if (!/^[1-9]\d*$/.test(String(game.appid ?? ''))) reasons.push('appid');
  if (!/^[1-9]\d*$/.test(String(game.sourceId ?? ''))) reasons.push('source-id');
  const hasName = [game.nameCn, game.nameEn, game.title]
    .some((value) => typeof value === 'string' && value.trim());
  if (!hasName) reasons.push('name');
  const hasSource = [game.sourceUrl, game.url, game.storeUrl]
    .some((value) => typeof value === 'string' && /^https?:\/\//i.test(value));
  if (!hasSource) reasons.push('source-url');
  return [...new Set(reasons)];
}

export const publicationReady = (game) => requiredGameReasons(game).length === 0;
