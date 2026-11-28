// 配图：只从 Steam 官方素材（胶囊图/头图/截图 CDN）取图，压缩成 WebP 入库
// workbuddy/src/assets/guides/<series>/。源站图一律不用。
// 下载与压缩都可注入：离线测试喂假 downloader，生产走真实 Steam CDN。
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { GuideImageError } from './errors.js';

// Steam 素材 CDN 白名单：store.steampowered.com 是商店页而不是图床，排除。
const STEAM_ASSET_HOSTS = /^(?:[a-z0-9-]+\.)*(?:steampowered|steamstatic)\.com$/i;

export function isSteamAssetUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (!STEAM_ASSET_HOSTS.test(host)) return false;
    return host !== 'store.steampowered.com';
  } catch {
    return false;
  }
}

/** 按 appid 拼出标准素材 URL（胶囊图优先，头图兜底）。截图 hash 只能来自 appdetails，需外部传入。 */
export function steamCandidates(appid, screenshots = []) {
  const base = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}`;
  const shots = [...screenshots].filter(isSteamAssetUrl);
  return [
    { role: 'cover', url: `${base}/capsule_616x353.jpg` },
    { role: 'cover-fallback', url: `${base}/header.jpg` },
    ...shots.map((url, index) => ({ role: `shot-${index + 1}`, url })),
  ];
}

const bytesOfDir = async (dir) => {
  let total = 0;
  for (const name of await fs.readdir(dir).catch(() => [])) {
    total += (await fs.stat(path.join(dir, name)).catch(() => null))?.size ?? 0;
  }
  return total;
};

export const repoImageSize = (dir = config.paths.assets) => bytesOfDir(dir);

/** 压缩到体积上限之内；逐步降质，仍超则返回 null（该图放弃）。 */
async function toWebp(buffer) {
  const { maxWidth, quality, maxBytes } = config.image;
  let q = quality;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const out = await sharp(buffer)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality: q })
      .toBuffer();
    if (out.length <= maxBytes) return out;
    q -= 12;
  }
  return null;
}

async function saveImage(url, file, download, created) {
  const buffer = Buffer.from(await download(url));
  const webp = await toWebp(buffer);
  if (!webp) throw new Error(`压缩后仍超过 ${config.image.maxBytes} 字节：${url}`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  // 只有「下载前不存在」的文件才算本轮新增：回滚时不能把上一轮的资产一起删掉。
  const existed = await fs.stat(file).then(() => true).catch(() => false);
  await fs.writeFile(file, webp);
  if (!existed) created.push(file);
  return { file, bytes: webp.length };
}

/**
 * 强制发布时的降级素材：官方图全部不可用，但正文仍要发。
 * 一张中性的深色占位图充当封面，alt 文案说明原因；真实资产恢复后再次采集会覆盖它。
 */
export async function writePlaceholderImage({ series, dir = config.paths.assets, created = [] }) {
  const file = path.join(dir, series, 'placeholder.webp');
  const webp = await sharp({
    create: { width: 1280, height: 720, channels: 3, background: { r: 28, g: 28, b: 30 } },
  })
    .webp({ quality: 80 })
    .toBuffer();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const existed = await fs.stat(file).then(() => true).catch(() => false);
  await fs.writeFile(file, webp);
  if (!existed) created.push(file);
  return { role: 'cover', placeholder: true, url: '', file, bytes: webp.length };
}

/**
 * 取一个系列需要的全部图。封面必成（失败则抛），配图尽力而为。
 *
 * @param {object} params
 * @param {number|string} params.appid Steam appid
 * @param {{capsule?:string,header?:string,screenshots?:string[]}} [params.assets] appdetails 提供的素材
 * @param {string} params.series 系列 slug，决定落盘目录
 * @param {Function} [params.download] 可注入的下载器 (url) => ArrayBuffer|Buffer
 * @param {string} [params.dir] 落盘根目录，默认 config.paths.assets
 * @returns {Promise<{images:Array,failures:string[],created:string[]}>}
 */
export async function fetchGuideImages({ appid, assets = {}, series, download, dir = config.paths.assets }) {
  if (!appid) throw new Error('fetchGuideImages 需要 steamAppid');
  if (!series) throw new Error('fetchGuideImages 需要 series');
  const target = path.join(dir, series);

  const before = await repoImageSize(dir);
  if (before >= config.image.repoBudget) {
    throw new GuideImageError(`图床累计已达上限 ${config.image.repoBudget} 字节，本轮跳过全部下载`);
  }

  // 封面候选按优先级：显式 capsule > 显式 header > 标准胶囊图 > 标准头图，逐个尝试直到成功。
  const coverCandidates = [
    assets.capsule,
    assets.header,
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_616x353.jpg`,
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
  ].filter((url) => isSteamAssetUrl(url));
  const shotUrls = [...new Set((assets.screenshots ?? []).filter(isSteamAssetUrl))].slice(
    0,
    Math.max(0, config.image.maxPerSeries - 1),
  );

  const fetcher = download ?? (async (url) => {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
      signal: AbortSignal.timeout(config.fetch.timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.arrayBuffer();
  });

  // 本轮新增的文件：门禁不过或写盘失败时回滚，不留孤儿素材。既有资产不动。
  const created = [];
  const failures = [];
  let cover = null;
  for (const url of coverCandidates) {
    try {
      const saved = await saveImage(url, path.join(target, 'cover.webp'), fetcher, created);
      cover = { role: 'cover', url, ...saved };
      break;
    } catch (error) {
      failures.push(`cover(${url})：${error.message}`);
    }
  }
  if (!cover) {
    throw new GuideImageError(
      `封面下载失败：${failures.join('；') || '没有可用封面素材'}`,
      { created },
    );
  }

  const images = [cover];
  for (let index = 0; index < shotUrls.length; index += 1) {
    const url = shotUrls[index];
    try {
      const saved = await saveImage(url, path.join(target, `shot-${index + 1}.webp`), fetcher, created);
      images.push({ role: `shot-${index + 1}`, url, ...saved });
    } catch (error) {
      failures.push(`shot-${index + 1}：${error.message}`);
    }
  }
  return { images, failures, created };
}
