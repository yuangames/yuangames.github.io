// 采集主流程。分阶段、单条容错：任何一条失败都只是被跳过并记原因，不会拖垮整轮。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { collectCandidates } from './source.js';
import { resolve as resolveSteam } from './steam.js';
import { toChineseGenres } from './genres.js';
import { fetchImages } from './images.js';
import { writeBody } from './llm.js';
import { renderArticle, slugify, writeArticle } from './article.js';
import { hashGame, loadState, saveState } from './state.js';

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

const normalizeKey = (text) =>
  (text ?? '').trim().toLowerCase().replace(/[\s:：\-–—]+/g, ' ');

/** Steam 没给中文名时查兜底表；仍没有就用英文名，并在日志里标出来。 */
async function chineseName(game, nameMap) {
  const key = normalizeKey(game.nameEn);
  if (nameMap[key]) return nameMap[key];
  if (game.nameCn && game.nameCn !== game.nameEn) return game.nameCn;
  console.warn(`[name] ${game.nameEn} 无中文名，暂用英文标题`);
  return game.nameEn;
}

async function resolveGame(entry, nameMap, majorStudios) {
  const raw = await resolveSteam(entry);
  if (!raw) return null;
  if (raw.isFree) {
    console.log(`[steam] ${entry.title} 是免费游玩，不在 3A 范围，跳过`);
    return null;
  }

  const genres = await toChineseGenres(raw.genres);
  const nameCn = await chineseName(raw, nameMap);
  const game = {
    ...entry,
    ...raw,
    nameCn,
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
async function seedPool(candidates, nameMap, majorStudios) {
  const ranked = candidates
    .filter((entry) => (entry.year || 0) >= config.minYear)
    .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
    .slice(0, config.scorePoolSize);

  const resolved = [];
  for (const entry of ranked) {
    // Steam 对请求频率敏感，串行加节流比并发碰运气稳。
    const game = await resolveGame(entry, nameMap, majorStudios);
    if (game) resolved.push(game);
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

async function publish(game, state, taken, dryRun) {
  const slug = await uniqueSlug(game.nameEn || game.title, taken);
  console.log(`[publish] ${game.nameCn} -> /games/${slug}`);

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
  state.games[game.sourceId] = {
    slug,
    hash: hashGame(game),
    postedAt: state.games[game.sourceId]?.postedAt ?? today(),
    updatedAt: today(),
    file,
  };
  return true;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const [nameMap, studioData] = await Promise.all([
    readJson(config.paths.nameMap, { names: {} }),
    readJson(config.paths.majorStudios, { studios: [] }),
  ]);
  const majorStudios = new Set((studioData.studios ?? []).map((name) => name.toLowerCase()));

  const candidates = await collectCandidates();
  console.log(`[source] 候选条目 ${candidates.length} 条`);

  const state = await loadState();
  if (state.seeded) {
    const known = new Set(state.pool.map((entry) => entry.sourceId));
    const fresh = candidates
      .filter((entry) => !known.has(entry.sourceId) && (entry.year || 0) >= config.minYear)
      .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
      .slice(0, 20);
    for (const entry of fresh) {
      const game = await resolveGame(entry, nameMap.names, majorStudios);
      if (game) state.pool.push(game);
      await sleep(350);
    }
    if (state.pool.length > config.maxPool) state.pool = state.pool.slice(0, config.maxPool);
    console.log(`[pool] 增量后 ${state.pool.length} 款`);
  } else {
    state.pool = await seedPool(candidates, nameMap.names, majorStudios);
    state.seeded = true;
    console.log(`[pool] 种子池 ${state.pool.length} 款`);
  }

  const byOldestFirst = (a, b) =>
    (a.releaseYear ?? 9999) - (b.releaseYear ?? 9999) || (b.downloads || 0) - (a.downloads || 0);

  const published = new Set(Object.keys(state.games));
  const queue = state.pool.filter((game) => !published.has(game.sourceId)).sort(byOldestFirst);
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
      await publish(game, state, taken, dryRun);
    } catch (error) {
      console.error(`[run] ${game.nameCn} 失败：${error.message}`);
    }
  }

  if (!dryRun) await saveState(state);
  console.log('[run] 完成');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
