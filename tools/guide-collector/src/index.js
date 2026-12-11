// 攻略采集主入口：选品演算 → 逐系列抓取/切分（03）→ 清洗/配图/组装/质量门（04）→ 落盘 + 幂等。
// 任一系列失败只 markSkipped，不拖垮整轮；--dry-run 用内置 fixture 演示完整链路且不写仓库文件。
import { config } from './config.js';
import { parseArgs, HELP_TEXT } from './cli.js';
import { readPicks, validatePicks } from './picks.js';
import { selectSeries } from './plan.js';
import { loadState, saveState, occupiedSlugs, markSkipped, markPublished } from './state.js';
import { processSeries } from './pipeline.js';
import { writePages } from './article.js';
import { readGameEntry, metaFromGameEntry, mergeMeta } from './meta.js';
import { fetchSteamDetails, normalizeSteamData } from './steam.js';
import { getChannel } from './channels/index.js';
import { runDemoPipeline } from './demo.js';
import { runOutcome } from './run-outcome.js';
import { appendFile } from 'node:fs/promises';

/** 抓取模块接口（03 实现）：给定系列条目，返回多页正文材料或抛出错误。缺失时优雅降级。 */
async function loadFetcher() {
  try {
    const module = await import('./source.js');
    return typeof module.fetchSeries === 'function' ? module : null;
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') return null;
    throw error;
  }
}

// 北京时间切日，凌晨采集不记成前一天。
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

async function publishSeries(state, item, fetcher) {
  const forced = Boolean(item.forced);
  const startedAt = new Date().toISOString();
  const fetched = await fetcher.fetchSeries(item, { channel: item.channelOverride ?? null });
  const channelLabel = getChannel(fetched.channel)?.label ?? fetched.channel ?? '网络';

  // GameMeta 回填：Steam appdetails 兜底，游戏库条目覆盖。
  const gameEntry = await readGameEntry(item.gameSlug);
  const steamData = await fetchSteamDetails({ appid: item.steamAppid });
  const normalized = normalizeSteamData(steamData, item.title);
  const meta = mergeMeta(normalized.meta, metaFromGameEntry(gameEntry));

  const result = await processSeries({
    pick: item,
    fetched: { ...fetched, channelLabel },
    meta,
    assets: normalized.assets,
    deps: { forced },
  });

  if (!result.ok) {
    const reason = `质量门未通过：${(result.reasons ?? []).join('；')}`;
    console.warn(`[run] ${item.series} ${reason}`);
    markSkipped(state, item.series, reason, { sourceUrl: fetched.sourceUrl });
    return false;
  }

  // 全部门禁通过后才落盘；写出失败由 writePages 回滚并转成 markSkipped。
  // 图片的回滚交给 processSeries 的失败分支，这里只处理页面写盘失败后的清理。
  let files;
  try {
    files = await writePages(result.pages);
  } catch (error) {
    console.error(`[run] ${item.series} 写盘失败：${error.message}`);
    markSkipped(state, item.series, `写盘失败：${error.message}`, { sourceUrl: fetched.sourceUrl });
    return false;
  }
  markPublished(state, {
    series: item.series,
    sourceUrl: fetched.sourceUrl,
    contentHash: fetched.contentHash,
    pages: result.state.pages,
    pageRecords: result.pages.map((page) => ({
      page: page.page,
      sourceUrl: page.sourceUrl,
      splitMode: fetched.splitMode,
    })),
    forced,
    publishedAt: today(),
    fetchedAt: startedAt,
    // 采集路线已在 ADR-0003 下确认授权口径；此处如实登记，便于追溯。
    authorization: 'manual-review',
  });
  console.log(`[run] ${item.series} 已发布 ${files.length} 页，配图 ${result.images.length} 张`);
  return true;
}

async function main() {
  let options;
  try {
    options = parseArgs();
  } catch (error) {
    console.error(`[cli] ${error.message}`);
    console.error(HELP_TEXT);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log(HELP_TEXT);
    return;
  }

  const picks = await readPicks();
  const issues = validatePicks(picks);
  if (issues.length) {
    console.error('[picks] 选品池有问题，先修好再跑：');
    for (const issue of issues) console.error(`  - ${issue}`);
    process.exitCode = 1;
    return;
  }

  const state = await loadState();
  const taken = await occupiedSlugs(config.paths.articles);
  const limit = options.limit ?? config.guidesLimit;
  const { queue, skipped } = selectSeries({
    picks,
    state,
    taken,
    limit,
    forced: options.force,
    channel: options.channel ?? null,
  });

  console.log(`[run] 选品池 ${picks.length} 款，已发布系列 ${Object.keys(state.series).length} 个`);
  console.log(`[run] 本轮计划 ${queue.length} 个系列${options.dryRun ? '（dry-run，不落盘）' : ''}`);
  for (const item of queue) {
    console.log(`  - ${item.title} -> /guides/${item.series}${item.forced ? ' [forced]' : ''}`);
  }
  for (const item of skipped) {
    console.log(`  - ${item.series} 跳过：${item.reason}${item.forced ? ' [forced]' : ''}`);
  }

  // dry-run 只演算不落盘：包括 state.json 也不写。随后用内置 fixture 演示完整下游链路。
  if (options.dryRun) {
    try {
      await runDemoPipeline();
    } catch (error) {
      console.error(`[demo] 离线演示失败：${error?.stack ?? error?.message ?? error}`);
      process.exitCode = 1;
      return;
    }
    console.log('[run] dry-run 结束，未写任何仓库文件');
    return;
  }

  const fetcher = await loadFetcher();
  if (!fetcher) {
    console.log('[run] 抓取尚未接入（src/source.js 未实现），本轮只做选品演算，正常退出。');
    for (const item of skipped) {
      if (item.reason === 'duplicate' || item.config) continue;
      markSkipped(state, item.series, item.reason);
    }
    await saveState(state);
    return;
  }

  for (const item of skipped) {
    // 配置缺失不写 state：否则一次未知渠道会把种子永久锁死，修好后也再不会被选中。
    if (item.config) continue;
    markSkipped(state, item.series, item.reason);
  }

  let published = 0;
  for (const item of queue) {
    try {
      if (await publishSeries(state, { ...item, channelOverride: options.channel ?? null }, fetcher)) {
        published += 1;
      }
    } catch (error) {
      const reason = `${error.code ?? error.name}：${error.message}`;
      console.error(`[run] ${item.series} 处理失败：${reason}`);
      markSkipped(state, item.series, `处理失败：${reason}`, {
        sourceUrl: item.sourceUrl ?? item.seriesUrl ?? item.entryUrl ?? '',
      });
    }
  }

  const unseeded = skipped.filter((item) => item.config).length;
  // 判定只看计划与产出；连续轮次只影响文案，先判定再累加。
  const outcome = runOutcome({
    planned: queue.length,
    published,
    unseeded,
    idleStreak: state.idleStreak ?? 0,
  });
  if (outcome.idle) {
    state.idleStreak = (state.idleStreak ?? 0) + 1;
  } else if (state.idleStreak) {
    delete state.idleStreak;
  }
  await saveState(state);
  // 文案用累加后的轮次，保证日志、通知与落盘三者一致。
  const message = outcome.idle
    ? runOutcome({ planned: queue.length, published, unseeded, idleStreak: state.idleStreak }).message
    : outcome.message;
  console.log(`[run] ${message}`);
  if (outcome.idle) {
    console.log(`::warning::${message}`);
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary) await appendFile(summary, `### 攻略采集空闲\n\n${message}\n`);
  }
  if (!outcome.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`[fatal] ${error?.message ?? error}`);
  process.exitCode = 1;
});
