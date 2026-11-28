// 攻略采集主入口：选品演算 → 逐系列抓取/切分（03）。03 只负责把 block 材料取回来并打印，
// 清洗、配图、组装与质量门在 04 接入；任一系列抓取失败只 markSkipped，不拖垮整轮。
import { config } from './config.js';
import { parseArgs, HELP_TEXT } from './cli.js';
import { readPicks, validatePicks } from './picks.js';
import { selectSeries } from './plan.js';
import { loadState, saveState, occupiedSlugs, markSkipped } from './state.js';

/** 抓取模块接口（03 实现）：给定系列条目，返回多页正文材料或抛出错误。缺失时优雅降级。 */
async function loadFetcher() {
  try {
    const module = await import('./source.js');
    return typeof module.fetchSeries === 'function' ? module : null;
  } catch (error) {
    // 本票不含真实抓取：src/source.js 未落地就是预期状态，不是异常。
    if (error?.code === 'ERR_MODULE_NOT_FOUND') return null;
    throw error;
  }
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
  const { queue, skipped } = selectSeries({ picks, state, taken, limit, forced: options.force });

  console.log(`[run] 选品池 ${picks.length} 款，已发布系列 ${Object.keys(state.series).length} 个`);
  console.log(`[run] 本轮计划 ${queue.length} 个系列${options.dryRun ? '（dry-run，不落盘）' : ''}`);
  for (const item of queue) {
    console.log(`  - ${item.title} -> /guides/${item.series}${item.forced ? ' [forced]' : ''}`);
  }
  for (const item of skipped) {
    console.log(`  - ${item.series} 跳过：${item.reason}${item.forced ? ' [forced]' : ''}`);
  }

  // dry-run 只演算不落盘：包括 state.json 也不写。
  if (options.dryRun) {
    console.log('[run] dry-run 结束，未写任何文件');
    return;
  }

  const fetcher = await loadFetcher();
  if (!fetcher) {
    console.log('[run] 抓取尚未接入（src/source.js 未实现），本轮只做选品演算，正常退出。');
    for (const item of skipped) {
      // 跳过原因落盘，下一轮不会反复打印同一条。
      if (item.reason === 'duplicate') continue;
      markSkipped(state, item.series, item.reason);
    }
    await saveState(state);
    return;
  }

  for (const item of skipped) markSkipped(state, item.series, item.reason);

  for (const item of queue) {
    try {
      const result = await fetcher.fetchSeries(item, { channel: options.channel ?? null });
      console.log(
        `[run] ${item.series} 抓取成功：${result.pages} 页（${result.splitMode}，${result.channel}），hash=${result.contentHash.slice(0, 12)}…`,
      );
      for (const block of result.blocks) {
        console.log(`  - p${block.page} ${block.title}｜${block.textLength} 字｜${block.sourceUrl}`);
      }
    } catch (error) {
      const reason = `抓取失败：${error.code ?? error.name}：${error.message}`;
      console.error(`[run] ${item.series} ${reason}`);
      markSkipped(state, item.series, reason, {
        sourceUrl: item.sourceUrl ?? item.seriesUrl ?? item.entryUrl ?? '',
      });
    }
  }

  await saveState(state);
  console.log('[run] 完成');
}

main().catch((error) => {
  console.error(`[fatal] ${error?.message ?? error}`);
  process.exitCode = 1;
});
