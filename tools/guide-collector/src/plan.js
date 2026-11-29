// 选品演算：从 picks.json 取 status === 'pending' 的条目，按 priority 降序（同分保持池内顺序），
// 取满 guidesLimit；再用 state + 已占用文件名做幂等去重。纯函数，不碰磁盘、不触网，方便离线测试。
import { isDuplicate } from './state.js';
import { resolveChannel, pickEntryUrl } from './channels/index.js';

/**
 * 种子是否具备可抓取入口。返回 null 表示可采集；否则返回 'no-channel' / 'no-entry-url'。
 * channelOverride 对应 --channel：显式渠道可以救回域名未登记的 sourceUrl。
 */
export function pickReadiness(pick, channelOverride = null) {
  try {
    resolveChannel(pick, channelOverride);
  } catch {
    return 'no-channel';
  }
  return pickEntryUrl(pick) ? null : 'no-entry-url';
}

/**
 * 选出本轮候选。limit <= 0 表示不限量。返回 { queue, skipped }。
 *
 * - 正常模式：只看 status === 'pending'，按 priority 从高到低取，受 limit 约束，受幂等约束。
 *   未配 channel/sourceUrl 的种子是配置缺失，记为 config 跳过：不写 state、不占用 limit。
 * - --force 模式：只发布会被点名的系列，忽略 priority 排序、status、limit 与幂等去重——
 *   手动越门的语义就是「即使已发布过也要再发一次」，重复请求是操作失误而非状态异常。
 */
export function selectSeries({ picks, state, taken = new Set(), limit = 3, forced = [], channel = null }) {
  const forcedSet = new Set(forced.map((slug) => String(slug).trim()).filter(Boolean));
  const ordered = [...picks]
    .map((pick, index) => ({ pick, index }))
    .sort((a, b) => (b.pick.priority ?? 0) - (a.pick.priority ?? 0) || a.index - b.index)
    .map(({ pick }) => pick);

  const queue = [];
  const skipped = [];
  const seen = new Set();

  const push = (pick, forcedRun, { ignoreDuplicate = false } = {}) => {
    if (seen.has(pick.series)) return;
    seen.add(pick.series);
    const duplicate = !ignoreDuplicate
      && isDuplicate({ series: pick.series, sourceUrl: pick.sourceUrl }, state, taken);
    if (duplicate) {
      skipped.push({ series: pick.series, reason: 'duplicate', forced: forcedRun });
      return;
    }
    queue.push({ ...pick, forced: forcedRun });
  };

  if (forcedSet.size > 0) {
    // 按 --force 给出的顺序发布，便于 workflow_dispatch 的输入直接决定优先级。
    const bySeries = new Map(ordered.map((pick) => [pick.series, pick]));
    for (const slug of forced) {
      const pick = bySeries.get(slug);
      if (!pick) continue;
      const reason = pickReadiness(pick, channel);
      if (reason) {
        skipped.push({ series: pick.series, reason, forced: true, config: true });
        continue;
      }
      push(pick, true, { ignoreDuplicate: true });
    }
    return { queue, skipped };
  }

  for (const pick of ordered) {
    if (pick.status !== 'pending') continue;
    const reason = pickReadiness(pick, channel);
    if (reason) {
      skipped.push({ series: pick.series, reason, forced: false, config: true });
      continue;
    }
    if (limit > 0 && queue.length >= limit) break;
    push(pick, false);
  }

  return { queue, skipped };
}
