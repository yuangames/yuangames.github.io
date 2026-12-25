// 每日映射增量：Steam 新发售列表 + 游民快照，并按周回补已收录条目。
// 任一来源失败只记录原因并保留旧数据，不阻断游戏发布主流程。
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { fetchJson, fetchText } from './http.js';
import { appDetailsUrl, buildMappingEntry, classifyDetails, collectNewReleases, parseAppDetails } from './steam-list.js';
import { collectGamersky } from './gamersky.js';
import { absorbName, loadNameMap, saveNameMap } from './namemap.js';
import {
  entryKey,
  loadComingSoon,
  loadGameList,
  saveComingSoon,
  saveGameList,
  upsertGames,
} from './game-list.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const defaultToday = () => new Date().toISOString().slice(0, 10);

const daysSince = (from, to) => {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return Number.POSITIVE_INFINITY;
  return Math.floor((end - start) / 86_400_000);
};

const defaultFetchDetails = async (appid, language) =>
  parseAppDetails(await fetchJson(appDetailsUrl(appid, language)), appid);

/** 游民命中但缺英文名时补一次；失败保留空串，不阻断。 */
async function withEnglishName(entries, { fetchDetails, wait, limit, intervalMs }) {
  const result = [];
  let used = 0;
  for (const entry of entries) {
    if (entry.nameEn || used >= limit) {
      result.push(entry);
      continue;
    }
    used += 1;
    try {
      const en = await fetchDetails(entry.appid, 'english');
      result.push(en?.name ? { ...entry, nameEn: en.name } : entry);
    } catch {
      result.push(entry);
    }
    await wait(intervalMs);
  }
  return result;
}

/** 回补单条已收录游戏；两次都无有效数据视为已下架，其余失败保留旧条目。 */
async function refreshEntry(entry, { fetchDetails, wait, today, intervalMs }) {
  const cn = await fetchDetails(entry.appid, 'schinese');
  await wait(intervalMs);
  const en = await fetchDetails(entry.appid, 'english');
  // 网络错误会抛出，走到这里说明接口成功返回但没有数据。
  if (!cn && !en) return { appid: entry.appid, delisted: true, updatedAt: today };
  if (!cn || !en) return null;
  const classified = classifyDetails(cn);
  if (classified.status !== 'released') return null;
  return {
    ...buildMappingEntry({ appid: entry.appid, cn, en, releaseDate: classified.releaseDate, today }),
    gamerskyUrl: entry.gamerskyUrl ?? '',
    // 刷新成功即恢复上架状态；下架只在两次请求都无数据时标记。
    delisted: false,
    ...(entry.matchStatus ? { matchStatus: entry.matchStatus } : {}),
  };
}

/**
 * 一轮映射更新。Steam 与游民各自容错；游民结构变化会进 errors 并保留旧数据。
 * 返回报告，不改调用方传入的对象本身。
 */
export async function updateMapping({
  mapping,
  comingSoon,
  nameTable,
  today = defaultToday(),
  dryRun = false,
  fetchJson: requestJson = fetchJson,
  fetchText: requestText = fetchText,
  sleep: wait = defaultSleep,
  pages = config.mapping.steamListPages,
  refreshAfterDays = config.mapping.refreshAfterDays,
  refreshLimit = config.mapping.refreshLimit,
  promoteLimit = config.mapping.promoteLimit ?? 10,
  enrichLimit = config.mapping.enrichLimit,
  intervalMs = config.mapping.requestIntervalMs,
  jitterMs = config.mapping.jitterMs ?? 0,
  random = Math.random,
  // 反馈派发传入的 Steam appid：不在映射里时按 appid 直查并补入主映射，供后续采集使用。
  feedbackAppid = '',
  fetchDetails = defaultFetchDetails,
  steamCollector = collectNewReleases,
  gamerskyCollector = collectGamersky,
  saveMain = saveGameList,
  saveSoon = saveComingSoon,
} = {}) {
  const errors = [];
  const knownAppids = [...mapping.games, ...comingSoon.games]
    .map((entry) => entry.appid)
    .filter((appid) => appid != null)
    .map(String);

  let steamEntries = [];
  try {
    const result = await steamCollector({
      pages,
      knownAppids,
      fetchJson: requestJson,
      sleep: wait,
      now: () => today,
    });
    steamEntries = result.entries ?? [];
  } catch (error) {
    errors.push({ stage: 'steam', reason: error.message });
  }

  let gamersky = { main: [], comingSoon: [], pending: [], unmatched: [] };
  try {
    const html = await requestText(config.mapping.gamerskyUrl);
    gamersky = await gamerskyCollector({
      html,
      games: [...mapping.games, ...comingSoon.games],
      fetchJson: requestJson,
      sleep: wait,
      now: () => today,
    });
  } catch (error) {
    errors.push({ stage: 'gamersky', reason: error.message });
  }

  // 1. 请求间隔叠加随机抖动，规避固定节奏触发的限流。
  // 2. 连续 429 达上限即中止本轮回补，剩余条目留下一轮，避免越打越限。
  const waitJitter = (ms) => wait(ms + Math.floor(random() * (jitterMs + 1)));
  const RATE_LIMIT_BREAK = 3;
  const isRateLimit = (message) => /HTTP 429\b/.test(String(message));

  const gamerskyMain = await withEnglishName(gamersky.main ?? [], {
    fetchDetails,
    wait: waitJitter,
    limit: enrichLimit,
    intervalMs,
  });

  const beforeMain = new Set(mapping.games.map((entry) => entryKey(entry)));
  const beforeSoon = new Set(comingSoon.games.map((entry) => entryKey(entry)));

  let nextMain = upsertGames(mapping, [...steamEntries, ...gamerskyMain], { today });
  let nextSoon = upsertGames(comingSoon, gamersky.comingSoon ?? [], { today });

  const feedbackId = /^[1-9]\d*$/.test(String(feedbackAppid ?? '')) ? String(feedbackAppid) : '';
  let feedbackAdded = 0;
  if (feedbackId && !nextMain.games.some((entry) => String(entry.appid) === feedbackId)) {
    try {
      const cn = await fetchDetails(feedbackId, 'schinese');
      await waitJitter(intervalMs);
      const en = await fetchDetails(feedbackId, 'english');
      if (cn && en) {
        const classified = classifyDetails(cn);
        if (classified.status === 'released') {
          const addedEntry = buildMappingEntry({
            appid: feedbackId,
            cn,
            en,
            releaseDate: classified.releaseDate,
            today,
          });
          nextMain = upsertGames(nextMain, [addedEntry], { today });
          feedbackAdded = 1;
        } else {
          errors.push({ stage: 'feedback', appid: feedbackId, reason: `steam 未正式发售：${classified.status}` });
        }
      } else {
        errors.push({ stage: 'feedback', appid: feedbackId, reason: 'steam 未返回完整的中英文数据' });
      }
    } catch (error) {
      errors.push({ stage: 'feedback', appid: feedbackId, reason: error.message });
    }
  }

  const stale = nextMain.games
    .filter((entry) => daysSince(entry.updatedAt, today) >= refreshAfterDays)
    // 先刷新最久未更新的条目，避免 appid 排序让后段条目永远轮不到。
    .sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)))
    .slice(0, refreshLimit);
  const refreshed = [];
  let consecutive429 = 0;
  for (const entry of stale) {
    try {
      const updated = await refreshEntry(entry, { fetchDetails, wait: waitJitter, today, intervalMs });
      if (updated) refreshed.push(updated);
      consecutive429 = 0;
    } catch (error) {
      errors.push({ stage: 'refresh', appid: entry.appid, reason: error.message });
      if (!isRateLimit(error.message)) {
        consecutive429 = 0;
        continue;
      }
      consecutive429 += 1;
      if (consecutive429 >= RATE_LIMIT_BREAK) break;
    }
  }
  if (refreshed.length) {
    nextMain = upsertGames(nextMain, refreshed, { today, touchUpdatedAt: true, allowUndelist: true });
  }

  // 观察名单晋升：已正式发售的条目移出 coming-soon，进入主映射。
  const promoteCandidates = nextSoon.games
    .filter((entry) => entry.appid != null)
    .sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)))
    .slice(0, promoteLimit);
  const promoted = [];
  let promote429 = 0;
  for (const entry of promoteCandidates) {
    try {
      const updated = await refreshEntry(entry, { fetchDetails, wait: waitJitter, today, intervalMs });
      if (updated && updated.delisted !== true) {
        // matchStatus 只属于观察名单，主映射 schema 不接受该字段。
        const { matchStatus, ...mainEntry } = updated;
        promoted.push(mainEntry);
      }
      promote429 = 0;
    } catch (error) {
      errors.push({ stage: 'promote', appid: entry.appid, reason: error.message });
      if (!isRateLimit(error.message)) {
        promote429 = 0;
        continue;
      }
      promote429 += 1;
      if (promote429 >= RATE_LIMIT_BREAK) break;
    }
  }
  const promotedKeys = new Set(promoted.map(entryKey));
  if (promoted.length) {
    nextMain = upsertGames(nextMain, promoted, { today, touchUpdatedAt: true, allowUndelist: true });
    nextSoon = {
      ...nextSoon,
      games: nextSoon.games.filter((entry) => !promotedKeys.has(entryKey(entry))),
    };
  }

  let pendingAdded = 0;
  for (const item of gamersky.pending ?? []) {
    if (nameTable && absorbName(nameTable, item.nameEn || '', item.nameCn, 'gamersky')) pendingAdded += 1;
  }

  if (!dryRun) {
    await saveMain(nextMain);
    await saveSoon(nextSoon);
  }

  return {
    ok: errors.length === 0,
    added: nextMain.games.filter((entry) => !beforeMain.has(entryKey(entry)) && !promotedKeys.has(entryKey(entry))).length,
    feedbackAdded,
    soonAdded: nextSoon.games.filter((entry) => !beforeSoon.has(entryKey(entry))).length,
    refreshed: refreshed.length,
    promoted: promoted.length,
    pendingAdded,
    unmatched: gamersky.unmatched?.length ?? 0,
    errors,
  };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const mapping = await loadGameList();
  const comingSoon = await loadComingSoon();
  const nameTable = await loadNameMap();
  const report = await updateMapping({ mapping, comingSoon, nameTable, dryRun });
  if (!dryRun) await saveNameMap(nameTable);
  console.log(`[mapping] ${JSON.stringify(report)}${dryRun ? '（dry-run）' : ''}`);
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}