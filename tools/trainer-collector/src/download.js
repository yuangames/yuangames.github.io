const FORBIDDEN = /(磁力|bt|magnet|torrent|破解|激活码?|注册机|crack|keygen|付费|购买|充值|支付|会员|vip|捆绑|整合包|含本体)/i;

export const forbiddenReason = (text) => (FORBIDDEN.test(String(text ?? '')) ? 'forbidden' : '');

/** 只记详情页入口；命中违禁词时丢弃。 */
export function trainerDownloadLink({ url, label = 'FLiNG Trainer 下载页' }) {
  if (!/^https?:\/\//i.test(url ?? '')) return undefined;
  if (forbiddenReason(`${label} ${url}`)) return undefined;
  return { type: 'page', label, url };
}
