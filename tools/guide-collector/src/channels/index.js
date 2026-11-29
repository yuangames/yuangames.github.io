// 渠道注册表：六个来源的适配器 + 选择/推断逻辑。
// picks 条目可显式写 channel，也可以只写 sourceUrl/seriesUrl/entryUrl，由域名推断；
// 两者都没有时抛 UnknownChannelError，由上层 markSkipped 记录，绝不猜渠道硬抓。
import gamersky from './gamersky.js';
import d3dmgame from './3dmgame.js';
import ali213 from './ali213.js';
import s17173 from './17173.js';
import tgbus from './tgbus.js';
import taptap from './taptap.js';
import { UnknownChannelError } from '../errors.js';

export const CHANNELS = [gamersky, d3dmgame, ali213, s17173, tgbus, taptap].map((channel) => ({
  id: channel.id,
  label: channel.label,
  hosts: [...(channel.hosts ?? [])],
  pageSelectors: [...(channel.pageSelectors ?? [])],
  contentSelectors: [...(channel.contentSelectors ?? [])],
  titleSelectors: [...(channel.titleSelectors ?? [])],
  headingSelectors: [...(channel.headingSelectors ?? [])],
  stripSelectors: [...(channel.stripSelectors ?? [])],
}));

const byId = new Map(CHANNELS.map((channel) => [channel.id, channel]));

export function listChannels() {
  return CHANNELS.map((channel) => ({ ...channel }));
}

export const listChannelIds = () => CHANNELS.map((channel) => channel.id);

export function getChannel(id) {
  return byId.get(String(id ?? '').trim()) ?? null;
}

function hostMatches(host, pattern) {
  const normalize = (value) => String(value ?? '').toLowerCase().replace(/^www\./, '');
  const left = normalize(host);
  const right = normalize(pattern);
  return left === right || left.endsWith(`.${right}`);
}

export function matchChannelByHost(host) {
  if (!host) return null;
  return CHANNELS.find((channel) => channel.hosts.some((pattern) => hostMatches(host, pattern))) ?? null;
}

function hostOf(url) {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return '';
  }
}

/** 入口 URL 的候选字段。picks.json 当前种子没有这些字段，属于为真实抓取预留的可扩展位。 */
export const ENTRY_URL_FIELDS = ['sourceUrl', 'seriesUrl', 'entryUrl', 'url', 'guideUrl'];

export function pickEntryUrl(pick = {}) {
  for (const field of ENTRY_URL_FIELDS) {
    const value = pick[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

/**
 * 解析渠道。优先级：调用方显式 override > pick.channel > pick.sourceUrl 等入口 URL 的域名。
 * 都得不到时抛 UnknownChannelError（可识别错误）。
 */
export function resolveChannel(pick = {}, override = null) {
  const explicit = override ?? pick.channel ?? pick.channelId ?? null;
  if (explicit) {
    const channel = getChannel(explicit);
    if (!channel) throw new UnknownChannelError(`未知渠道：${explicit}`);
    return channel;
  }
  const entryUrl = pickEntryUrl(pick);
  if (entryUrl) {
    const channel = matchChannelByHost(hostOf(entryUrl));
    if (channel) return channel;
  }
  throw new UnknownChannelError(
    `无法判定渠道：picks 条目缺少 channel 或可识别的 sourceUrl（当前条目 series=${pick.series ?? '?'}）`,
  );
}
