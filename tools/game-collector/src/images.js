// 图片入库：统一压缩成 WebP，落盘到 site/src/assets/games/<slug>/。
// Astro 的 image() 只认仓库内路径，所以图床就是仓库本身。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { config } from './config.js';
import { downloadBuffer } from './http.js';
import { logoCandidatesFor } from './steam.js';

/** 含第三方二维码的图一律淘汰：二维码会把读者带去站外，且常夹带广告与引流信息。 */
async function hasQrCode(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  // 只认解出内容的二维码：解不出内容的“方形纹理”多是误判（游戏截图里很常见）。
  return Boolean(code && code.data);
}

const bytes = async (dir) => {
  try {
    const names = await fs.readdir(dir);
    let total = 0;
    for (const name of names) {
      const stat = await fs.stat(path.join(dir, name));
      total += stat.size;
    }
    return total;
  } catch {
    return 0;
  }
};

export const GALLERY_ROLES = ['cover', ...Array.from({ length: config.image.screenshotCount }, (_, index) => `shot-${index + 1}`), 'logo'];

export class GalleryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GalleryError';
  }
}

const uniqueUrls = (values) => [...new Set((values ?? []).filter((url) => /^https?:\/\//i.test(url ?? '')))];

/** 每个角色各自保持来源站优先、Steam 兜底，缺图不能挤占其他角色的位置。 */
export function buildImageCandidates(game) {
  const detail = game.detail ?? {};
  const sourceShots = uniqueUrls(detail.screenshots);
  const steamShots = uniqueUrls(game.screenshots).filter((url) => !sourceShots.includes(url));
  const covers = uniqueUrls([detail.cover, game.cover, ...(game.coverCandidates ?? []), game.capsule, game.header]);
  return [
    { role: 'cover', urls: covers.filter((url) => !sourceShots.includes(url)) },
    ...Array.from({ length: config.image.screenshotCount }, (_, index) => ({
      role: `shot-${index + 1}`,
      urls: uniqueUrls([sourceShots[index], steamShots[index]]),
    })),
    { role: 'logo', urls: uniqueUrls([detail.logo, ...logoCandidatesFor(game.appid)]) },
  ];
}

/** 压缩到满足体积上限；逐步降质，仍超则放弃这张图。 */
async function toWebp(buffer, role) {
  const { maxWidth, quality, maxBytes } = config.image;
  const minWidth = role === 'cover' ? config.image.coverMinWidth : config.image.shotMinWidth;
  const { data: oriented, info } = await sharp(buffer).rotate().toBuffer({ resolveWithObject: true });
  const metadata = await sharp(oriented).metadata();
  if (role !== 'logo' && info.width < minWidth) {
    const error = new Error(`图片宽度 ${info.width}px 低于 ${minWidth}px`);
    error.code = 'IMAGE_TOO_SMALL';
    throw error;
  }
  if (role === 'logo' && !metadata.hasAlpha) {
    throw new Error('Logo 缺少透明背景，无法作为透明标识');
  }
  if (role !== 'logo' && (await hasQrCode(oriented))) {
    throw new Error('图片含第三方二维码，淘汰');
  }
  let q = quality;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    // WebP 默认保留 alpha；Logo 不 resize、不 flatten、不 crop，保持原始比例与透明背景。
    const out = await sharp(oriented)
      .resize(role === 'logo' ? undefined : { width: maxWidth, withoutEnlargement: true })
      .webp({ quality: q })
      .toBuffer();
    if (out.length <= maxBytes) return out;
    q -= 12;
  }
  return null;
}

async function saveCandidate(url, role, filePath, download) {
  const buffer = await download(url);
  const webp = await toWebp(buffer, role);
  if (!webp) throw new Error(`压缩后仍超过 ${config.image.maxBytes} 字节：${url}`);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, webp);
  return { file: filePath };
}

/**
 * 六图全部成功才进入提交；deferCommit 时由调用方协调文章提交并在成功后清理旧图备份。
 * 临时目录与正式目录位于同一文件系统，提交失败或调用方回滚时恢复旧目录。
 */
export async function fetchImages(game, slug, options = {}) {
  const assetsDir = options.assetsDir ?? config.paths.assets;
  const download = options.download ?? downloadBuffer;
  const rename = options.rename ?? fs.rename;
  const dir = path.join(assetsDir, slug);
  const before = await bytes(assetsDir);
  if (before >= config.image.repoBudget) {
    throw new GalleryError('图床已达累计上限，六图无法齐备');
  }

  const staging = path.join(assetsDir, `.${slug}-${process.pid}-${randomUUID()}`);
  const backup = `${staging}-old`;
  const saved = [];
  let backedUp = false;
  let committed = false;
  let finished = false;

  const rollback = async () => {
    if (finished) return;
    try {
      if (committed) await rename(dir, staging);
      if (backedUp) await rename(backup, dir);
    } catch (error) {
      throw new Error(`图片回滚失败，备份保留在 ${backup}`, { cause: error });
    }
    committed = false;
    backedUp = false;
    await fs.rm(staging, { recursive: true, force: true });
  };

  try {
    await fs.mkdir(staging, { recursive: true });
    for (const { role, urls } of buildImageCandidates(game)) {
      const name = `${role}.webp`;
      const failures = [];
      for (const url of urls) {
        try {
          const candidate = await saveCandidate(url, role, path.join(staging, name), download);
          const image = { role, url, source: new URL(url).hostname.includes('byrutgame') ? 'byrutgame' : 'steam', file: candidate.file };
          saved.push(image);
          break;
        } catch (error) {
          failures.push(`${url}: ${error.message}`);
          console.warn(`[images] ${name} 候选失败：${error.message}`);
        }
      }
      if (saved.some((image) => image.role === role)) continue;
      // 封面是成稿底线；截图与 Logo 缺图只降级为「无画廊」，不再阻断发布。
      if (role === 'cover') {
        throw new GalleryError(`${name} 缺图或处理失败，无法成稿（${failures.join('；') || '无候选 URL'}）`);
      }
      console.warn(`[images] ${name} 缺图，跳过该角色：${failures.join('；') || '无候选 URL'}`);
    }
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }

  const images = saved.map((image) => ({ ...image, file: path.join(dir, path.basename(image.file)) }));
  const commit = async () => {
    if (finished || committed) return images;
    try {
      try {
        await fs.access(dir);
        await rename(dir, backup);
        backedUp = true;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await rename(staging, dir);
      committed = true;
    } catch (error) {
      try {
        await rollback();
      } catch (restoreError) {
        throw new AggregateError([error, restoreError], '图片提交失败且回滚失败');
      }
      throw error;
    }
    return images;
  };
  const finish = async () => {
    if (finished || !committed) return;
    if (backedUp) {
      await fs.rm(backup, { recursive: true, force: true }).catch((error) => {
        console.warn(`[images] 旧图备份清理失败，备份保留在 ${backup}：${error.message}`);
      });
    }
    backedUp = false;
    finished = true;
  };

  if (options.deferCommit) return { images, commit, rollback, finish };
  await commit();
  await finish();
  return images;
}
