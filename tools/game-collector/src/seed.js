// 一次性种子回填：把已发布游戏与来源站 TOP 250 解析后写入游戏基础映射。
// 幂等：已在映射或观察名单里的 appid 直接跳过，不覆盖任何既有中文名。
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { fetchJson } from './http.js';
import { collectTopCandidates } from './source.js';
import { buildMappingEntry, parseAppDetails } from './steam-list.js';
import { toIsoDate } from './steam.js';
import { nameKey } from './namemap.js';
import {
  loadComingSoon,
  loadGameList,
  saveComingSoon,
  saveGameList,
  upsertGames,
} from './game-list.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const defaultToday = () => new Date().toISOString().slice(0, 10);

const detailsUrl = (appid, language) => {
  const url = new URL('https://store.steampowered.com/api/appdetails');
  url.searchParams.set('appids', String(appid));
  url.searchParams.set('l', language);
  url.searchParams.set('cc', 'CN');
  return url.href;
};

const searchUrl = (term) => {
  const url = new URL('https://store.steampowered.com/api/storesearch/');
  url.searchParams.set('term', term);
  url.searchParams.set('l', 'english');
  url.searchParams.set('cc', 'CN');
  return url.href;
};

/** 来源站标题反查 appid；只认归一化后与标题完全相等的首条，不猜。 */
export async function findAppIdByTitle(title, { fetchJson: requestJson = fetchJson } = {}) {
  const payload = await requestJson(searchUrl(title));
  const hit = payload?.items?.[0];
  if (!hit?.id) return null;
  return nameKey(hit.name ?? '') === nameKey(title) ? String(hit.id) : null;
}

const defaultFetchDetails = async (appid, language) =>
  parseAppDetails(await fetchJson(detailsUrl(appid, language)), appid);

/**
 * 回填种子。`topEntries` 缺 appid 时按标题反查 Steam；后续逐条补中英文资料。
 * 返回报告而非抛出单条失败，整轮失败只来自 state 读取或写入。
 */
export async function seedMapping({
  stateFile = config.paths.stateFile,
  topEntries = [],
  mapping,
  comingSoon,
  fetchDetails = defaultFetchDetails,
  findAppId = findAppIdByTitle,
  sleep: wait = defaultSleep,
  now = defaultToday,
  dryRun = false,
  saveMain = saveGameList,
  saveSoon = saveComingSoon,
} = {}) {
  const state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
  const appids = new Set(Object.keys(state.games ?? {}).map(String));
  const unmatched = [];

  for (const entry of topEntries) {
    if (entry.appid) {
      appids.add(String(entry.appid));
      continue;
    }
    if (!entry.title) continue;
    try {
      const found = await findAppId(entry.title);
      if (found) appids.add(String(found));
      else unmatched.push({ title: entry.title, reason: 'name-not-matched' });
    } catch (error) {
      unmatched.push({ title: entry.title, reason: 'search-failed', detail: error.message });
    }
    await wait(config.mapping.requestIntervalMs);
  }

  const known = new Set(
    [...mapping.games, ...comingSoon.games]
      .map((entry) => entry.appid)
      .filter((appid) => appid != null)
      .map(String),
  );
  const today = now();
  const mainIncoming = [];
  const soonIncoming = [];
  const failed = [];
  let skipped = 0;

  for (const appid of appids) {
    if (known.has(appid)) {
      skipped += 1;
      continue;
    }
    let cn;
    let en;
    try {
      cn = await fetchDetails(appid, 'schinese');
      await wait(config.mapping.requestIntervalMs);
      en = await fetchDetails(appid, 'english');
    } catch (error) {
      failed.push({ appid, reason: 'details-failed', detail: error.message });
      continue;
    }
    if (!cn || !en) {
      failed.push({ appid, reason: 'no-data' });
      continue;
    }
    if (cn.type && cn.type !== 'game') {
      failed.push({ appid, reason: 'not-a-game', detail: cn.type });
      continue;
    }
    if (cn.releaseDate.comingSoon) {
      soonIncoming.push({
        ...buildMappingEntry({ appid, cn, en, releaseDate: '', today }),
        matchStatus: 'matched',
      });
      continue;
    }
    if (!cn.platforms.windows) {
      failed.push({ appid, reason: 'not-windows' });
      continue;
    }
    const releaseDate = toIsoDate(cn.releaseDate.date);
    if (!releaseDate) {
      failed.push({ appid, reason: 'missing-release-date', detail: cn.releaseDate.date });
      continue;
    }
    mainIncoming.push(buildMappingEntry({ appid, cn, en, releaseDate, today }));
  }

  if (!dryRun) {
    if (mainIncoming.length) await saveMain(upsertGames(mapping, mainIncoming, { today }));
    if (soonIncoming.length) await saveSoon(upsertGames(comingSoon, soonIncoming, { today }));
  }

  return {
    added: mainIncoming.length,
    soonAdded: soonIncoming.length,
    skipped,
    unmatched,
    failed,
  };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const mapping = await loadGameList();
  const comingSoon = await loadComingSoon();
  const topEntries = await collectTopCandidates();
  console.log(`[seed] state 已有条目：读取中；TOP ${topEntries.length} 条`);
  const report = await seedMapping({ mapping, comingSoon, topEntries, dryRun });
  console.log(`[seed] ${JSON.stringify(report)}${dryRun ? '（dry-run）' : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}