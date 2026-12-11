// 本轮结果判定：计划了却零发布必须非零退出；种子池只剩未配来源的条目时按「空闲」成功退出，
// 由工作流摘要提示补充来源，避免每周一次无信息量的红灯。纯函数，便于离线测试。
export function runOutcome({ planned = 0, published = 0, unseeded = 0, idleStreak = 0 } = {}) {
  if (planned > 0 && published === 0) {
    return { ok: false, code: 1, idle: false, message: `本轮计划 ${planned} 个系列，但一个也没有发布成功` };
  }
  if (planned === 0 && unseeded > 0) {
    // 连续空闲轮次累加进消息：单看「无变更」无法区分正常与长期空转。
    const streak = Number.isInteger(idleStreak) && idleStreak > 0 ? `，已连续 ${idleStreak} 轮无产出` : '';
    return {
      ok: true,
      code: 0,
      idle: true,
      message: `空闲：可采集种子已全部处理${streak}；选品池还有 ${unseeded} 个种子缺少 channel/sourceUrl，待补充来源`,
    };
  }
  return { ok: true, code: 0, idle: false, message: `完成：计划 ${planned}，发布 ${published}，未配置来源 ${unseeded}` };
}
