// 本轮结果的统一判定：计划了却零发布，或池里还有未配来源的种子，都必须让本轮非零退出，
// 不能静默变绿。纯函数，便于离线测试。
export function runOutcome({ planned = 0, published = 0, unseeded = 0 } = {}) {
  if (planned > 0 && published === 0) {
    return { ok: false, code: 1, message: `本轮计划 ${planned} 个系列，但一个也没有发布成功` };
  }
  if (planned === 0 && unseeded > 0) {
    return { ok: false, code: 1, message: `选品池还有 ${unseeded} 个种子缺少 channel/sourceUrl，无法采集` };
  }
  return { ok: true, code: 0, message: `完成：计划 ${planned}，发布 ${published}，未配置来源 ${unseeded}` };
}
