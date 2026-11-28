// 采集主流程。分阶段、单条容错：任何一条失败都只是被跳过并记原因，不会拖垮整轮。
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { collectCandidates } from './source.js';
import { resolve as resolveSteam } from './steam.js';
import { toChineseGenres } from './genres.js';
import { fetchImages } from './images.js';
import { writeBody } from './llm.js';
import { renderArticle, slugify, writeArticle } from './article.js';
import { hashGame, loadState, saveState } from './state.js';
import { lookupWikiName } from './wiki.js';
import { candidatesFromLlm, translateFromService } from './translate.js';
import { absorbName, loadNameMap, saveNameMap } from './namemap.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const today = () => new Date().toISOString().slice(0, 10);

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** 3A 倾向评分：源站热度为主，厂牌与配置完整度为辅。 */
function score(game) {
  let value = Math.log10((game.downloads ?? 0) + 1) * 2;
  if (game.major) value += 4;
  if (game.pcRecommended?.length) value += 1;
  return value;
}

/** 采集进度主键：优先 Steam appid，缺失时退回源站 sourceId。 */
const gameKey = (game) => String(game.appid ?? game.sourceId);

/** 连续失败达到阈值即转入放弃清单，避免同一款游戏每轮都白试。 */
export const MAX_RETRIES = 3;

/** 记录一次解析失败；返回 true 表示已放弃该条目。 */
export function recordFailure(state, entry, reason) {
  const key = gameKey(entry);
  const attempt = (state.retry[key]?.count ?? 0) + 1;
  state.retry[key] = { count: attempt, title: entry.title, reason };
  if (attempt >= MAX_RETRIES) {
    state.abandoned[key] = { ...state.retry[key], abandonedAt: today() };
    delete state.retry[key];
    console.warn(`[retry] ${entry.title} 连续 ${MAX_RETRIES} 次失败，转入放弃清单`);
    return true;
  }
  return false;
}

/** 清空某条目的待重试计数（成功即销账）。 */
export function clearRetry(state, game) {
  delete state.retry[gameKey(game)];
}

const normalizeKey = (text) =>
  (text ?? '').trim().toLowerCase().replace(/[\s:：\-–—]+/g, ' ');

/**
 * 源站常把中英文名拼在一起（`No Man's Sky 无人深空`）。标题只留中文，
 * 英文原名交给 subtitle；整名没有中文时原样返回，由调用方记日志。
 */
function pureChinese(name, nameEn) {
  const value = (name ?? '').trim();
  if (!value || !/[一-鿿]/.test(value)) return value;
  let out = value;
  const en = (nameEn ?? '').trim();
  if (en && out.toLowerCase().includes(en.toLowerCase())) {
    out = out.replace(new RegExp(en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
  }
  // Steam 偶有「名 (后缀)」的残渣，连同空括号一并清掉。
  out = out
    .replace(/[\s:：\-–—]*[（(]\s*[)）]/g, '')
    // DLC、资料片一类的扩展名不属于游戏本体名，整体剔除。
    .replace(/\s*(?:Expansion\s*|—\s*|- |-|:\s*).*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:：\-–—]+|[\s:：\-–—]+$/g, '')
    .trim();
  return out || value;
}

/**
 * 中文译名解析：Steam 官方名优先，其次站内词表，再次维基检索，
 * 最后才交给机器翻译。返回 { nameCn, source }，source 用于落库与词表回写。
 */
async function chineseName(game, confirmedMap) {
  const key = normalizeKey(game.nameEn);
  if (game.nameCn && game.nameCn !== game.nameEn) {
    return { nameCn: pureChinese(game.nameCn, game.nameEn), source: 'steam' };
  }
  if (confirmedMap[key]) return { nameCn: pureChinese(confirmedMap[key], game.nameEn), source: 'map' };

  const wiki = await lookupWikiName(game.nameEn);
  if (wiki) return { nameCn: wiki, source: 'wiki' };

  const candidates = await candidatesFromLlm(game.nameEn);
  if (candidates.length) return { nameCn: candidates[0], source: 'llm', candidates };

  const translated = await translateFromService(game.nameEn);
  if (translated) return { nameCn: translated, source: 'translator' };

  // 五层全失败：不能把英文名当主标题，也不能拿占位串冒充译名。
  // 记为待处理，交给人工或下一轮重试，本轮不发布这一条。
  console.warn(`[name] ${game.nameEn} 五层均未命中，本条暂不发布`);
  return null;
}

async function resolveGame(entry, confirmedMap, majorStudios) {
  const raw = await resolveSteam(entry);
  if (!raw) return null;
  // 免费游玩不在 3A 范围，不占用重试额度（属于明确的排除而非失败）。
  if (raw.isFree) {
    console.log(`[steam] ${entry.title} 是免费游玩，不在 3A 范围，跳过`);
    return null;
  }

  const genres = await toChineseGenres(raw.genres);
  const resolved = await chineseName(raw, confirmedMap);
  if (!resolved) return null;
  const { nameCn, source: nameSource } = resolved;
  const game = {
    ...entry,
    ...raw,
    nameCn,
    nameSource,
    genres,
    tags: [...genres.slice(0, 3), '游戏库'],
    deckLine:
      `${raw.developer || '原开发团队'} 开发、${raw.publisher || '发行方'} 发行` +
      `${raw.releaseText ? `，${raw.releaseText} 发售` : ''}的${genres[0] || '动作'}作品。`,
    coverAlt: `${nameCn}（${raw.nameEn}）官方封面图`,
  };
  game.major = majorStudios.has(game.developer) || majorStudios.has(game.publisher);
  return game;
}

/** 种子池：按热度取一批候选，逐个查 Steam，再用 3A 评分收敛到 seedPoolSize 款。 */
async function seedPool(candidates, confirmedMap, majorStudios, state) {
  const ranked = candidates
    .filter((entry) => (entry.year || 0) >= config.minYear)
    .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
    .slice(0, config.scorePoolSize);

  const resolved = [];
  for (const entry of ranked) {
    // Steam 对请求频率敏感，串行加节流比并发碰运气稳。
    const game = await resolveGame(entry, nameTable.confirmed, majorStudios);
    if (game) {
      clearRetry(state, game);
      resolved.push(game);
    } else {
      recordFailure(state, entry, 'Steam 解析失败');
    }
    await sleep(350);
  }

  return resolved
    .map((game) => ({ game, score: score(game) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, config.seedPoolSize)
    .map(({ game }) => game);
}

async function uniqueSlug(base, taken) {
  const root = `game-${slugify(base, base)}`.replace(/^-+|-+$/g, '') || 'entry';
  let slug = root;
  let n = 2;
  while (taken.has(slug)) slug = `${root}-${n++}`;
  taken.add(slug);
  return slug;
}

async function publish(game, state, taken, dryRun, nameTable) {
  const slug = await uniqueSlug(game.nameEn || game.title, taken);
  console.log(`[publish] ${game.nameCn} -> /games/${slug}`);

  // 译名一经使用即按来源落表：可信来源进 confirmed，机翻进 pending。
  if (!dryRun && absorbName(nameTable, game.nameEn, game.nameCn, game.nameSource)) {
    console.log(`[namemap] 已收录 ${game.nameEn} <- ${game.nameCn}（${game.nameSource}）`);
  }

  // dry-run 只演算不落盘，封面路径先占位，便于检视生成的 frontmatter。
  const images = dryRun
    ? [{ role: 'cover', url: '', file: path.join(config.paths.assets, slug, 'cover.webp') }]
    : await fetchImages(game, slug);
  if (images.length === 0) {
    console.warn(`[publish] ${game.nameCn} 未取到封面，跳过本轮`);
    return false;
  }

  const body = dryRun ? '（dry-run，不写正文）' : await writeBody(game);
  const markdown = renderArticle({ game, images, body, slug });

  if (dryRun) {
    console.log(markdown.split('\n').slice(0, 22).join('\n'));
    return true;
  }

  const file = await writeArticle(slug, markdown);
  // appid 为主键：同一款游戏只占一条；资料变化时原地更新，发布日期不变。
  const key = String(game.appid ?? game.sourceId);
  state.games[key] = {
    slug,
    hash: hashGame(game),
    postedAt: state.games[key]?.postedAt ?? today(),
    updatedAt: today(),
    file,
    sourceId: game.sourceId ?? null,
  };
  state.aliases[game.sourceId] = key;
  return true;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const [studioData, nameTable] = await Promise.all([
    readJson(config.paths.majorStudios, { studios: [] }),
    loadNameMap(),
  ]);
  const majorStudios = new Set((studioData.studios ?? []).map((name) => name.toLowerCase()));

  const candidates = await collectCandidates();
  console.log(`[source] 候选条目 ${candidates.length} 条`);

  const state = await loadState();

  // 待重试的条目优先补采，避免因一次网络抖动永久漏掉一款游戏。
  const retryEntries = Object.entries(state.retry)
    .map(([key, record]) => ({
      sourceId: state.aliases?.[key] ?? key,
      appid: key,
      title: record.title,
      url: candidates.find((entry) => String(entry.sourceId) === key)?.url ?? '',
      year: 0,
      downloads: Number.MAX_SAFE_INTEGER,
      cover: '',
    }))
    .filter((entry) => entry.url);
  if (retryEntries.length) {
    console.log(`[retry] 待补采 ${retryEntries.length} 条`);
    for (const entry of retryEntries) {
      const game = await resolveGame(entry, nameTable.confirmed, majorStudios);
      if (game) {
        clearRetry(state, game);
        if (!state.pool.some((item) => gameKey(item) === gameKey(game))) state.pool.push(game);
      } else {
        recordFailure(state, entry, 'Steam 解析仍未成功');
      }
      await sleep(350);
    }
  }

  if (state.seeded) {
    const known = new Set(state.pool.map((entry) => entry.sourceId));
    const fresh = candidates
      .filter((entry) => !known.has(entry.sourceId) && (entry.year || 0) >= config.minYear)
      .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
      .slice(0, 20);
    for (const entry of fresh) {
      const game = await resolveGame(entry, nameTable.confirmed, majorStudios);
      if (game) {
        clearRetry(state, game);
        state.pool.push(game);
      } else {
        recordFailure(state, entry, 'Steam 解析失败');
      }
      await sleep(350);
    }
    if (state.pool.length > config.maxPool) state.pool = state.pool.slice(0, config.maxPool);
    console.log(`[pool] 增量后 ${state.pool.length} 款`);
  } else {
    state.pool = await seedPool(candidates, nameTable.confirmed, majorStudios, state);
    state.seeded = true;
    console.log(`[pool] 种子池 ${state.pool.length} 款`);
  }

  const byOldestFirst = (a, b) =>
    (a.releaseYear ?? 9999) - (b.releaseYear ?? 9999) || (b.downloads || 0) - (a.downloads || 0);

  const published = new Set(Object.keys(state.games));
  const queue = state.pool.filter((game) => !published.has(gameKey(game))).sort(byOldestFirst);
  const todo = queue.slice(0, config.perRunLimit);

  console.log(`[run] 待发布 ${todo.length} 篇${dryRun ? '（dry-run）' : ''}`);
  // 幂等：已存在的文件名和已发布的 slug 都算占用，重复运行不会再造一条。
  const files = await fs.readdir(config.paths.articles).catch(() => []);
  const taken = new Set(
    files
      .filter((name) => name.endsWith('.md'))
      .map((name) => name.slice(0, -3))
      .concat(Object.values(state.games).map((record) => record.slug)),
  );
  for (const game of todo) {
    try {
      await publish(game, state, taken, dryRun, nameTable);
    } catch (error) {
      console.error(`[run] ${game.nameCn} 失败：${error.message}`);
    }
  }

  if (!dryRun) {
    await saveNameMap(nameTable);
    await saveState(state);
  }
  console.log('[run] 完成');
}

// 直接运行时才启动采集；被测试导入时不触发。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
