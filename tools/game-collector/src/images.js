// 图片入库：统一压缩成 WebP，落盘到 workbuddy/src/assets/games/<slug>/。
// Astro 的 image() 只认仓库内路径，所以图床就是仓库本身。
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { downloadBuffer } from './http.js';
import { logoCandidatesFor } from './steam.js';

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

export const repoImageSize = () => bytes(config.paths.assets);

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
async function toWebp(buffer, role, allowSmall = false) {
  const { maxWidth, quality, maxBytes, minWidth } = config.image;
  const { data: oriented, info } = await sharp(buffer).rotate().toBuffer({ resolveWithObject: true });
  const metadata = await sharp(oriented).metadata();
  if (role !== 'logo' && !allowSmall && info.width < minWidth) {
    const error = new Error(`图片宽度 ${info.width}px 低于 ${minWidth}px`);
    error.code = 'IMAGE_TOO_SMALL';
    throw error;
  }
  if (role === 'logo' && !metadata.hasAlpha) {
    throw new Error('Logo 缺少透明背景，无法作为透明标识');
  }
  let q = quality;
  for (let attempt = 0; attempt < 4; attempt += 1) {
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
  let small = false;
  let webp;
  try {
    webp = await toWebp(buffer, role);
  } catch (error) {
    if (error.code !== 'IMAGE_TOO_SMALL') throw error;
    // 先继续尝试 Steam 高清候选；若兜底也不可用，再使用这份不放大的来源图。
    webp = await toWebp(buffer, role, true);
    small = true;
  }
  if (!webp) throw new Error(`压缩后仍超过 ${config.image.maxBytes} 字节：${url}`);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, webp);
  return { file: filePath, small };
}

/**
 * 六图全部成功才替换目录；任一角色耗尽候选都抛 GalleryError，由发布流程记入待审。
 * 先写临时目录，失败时旧图与旧文章均不受影响。
 */
export async function fetchImages(game, slug, options = {}) {
  const assetsDir = options.assetsDir ?? config.paths.assets;
  const download = options.download ?? downloadBuffer;
  const dir = path.join(assetsDir, slug);
  const before = await bytes(assetsDir);
  if (before >= config.image.repoBudget) {
    throw new GalleryError('图床已达累计上限，六图无法齐备');
  }

  const staging = path.join(assetsDir, `.${slug}-${process.pid}-${Date.now()}`);
  const backup = `${staging}-old`;
  const saved = [];
  let backedUp = false;
  try {
    await fs.mkdir(staging, { recursive: true });
    for (const { role, urls } of buildImageCandidates(game)) {
      const name = `${role}.webp`;
      const failures = [];
      let smallFallback = null;
      for (const url of urls) {
        try {
          const candidate = await saveCandidate(url, role, path.join(staging, name), download);
          const image = { role, url, source: new URL(url).hostname.includes('byrutgame') ? 'byrutgame' : 'steam', file: candidate.file };
          if (candidate.small) {
            smallFallback ??= image;
            continue;
          }
          saved.push(image);
          break;
        } catch (error) {
          failures.push(`${url}: ${error.message}`);
          console.warn(`[images] ${name} 候选失败：${error.message}`);
        }
      }
      if (!saved.some((image) => image.role === role)) {
        if (smallFallback) saved.push(smallFallback);
        else throw new GalleryError(`${name} 缺图或处理失败，画廊进入待审（${failures.join('；') || '无候选 URL'}）`);
      }
    }
    if (saved.length !== GALLERY_ROLES.length) throw new GalleryError('画廊不足六张，进入待审');
    // 目录切换也保留回滚点：重命名失败时恢复旧图，而不是先删除旧内容。
    try {
      await fs.access(dir);
      await fs.rename(dir, backup);
      backedUp = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await fs.rename(staging, dir);
    backedUp = false;
    await fs.rm(backup, { recursive: true, force: true }).catch((error) => {
      console.warn(`[images] 旧图备份清理失败：${error.message}`);
    });
    return saved.map((image) => ({ ...image, file: path.join(dir, path.basename(image.file)) }));
  } catch (error) {
    if (backedUp) await fs.rename(backup, dir).catch((restoreError) => {
      console.error(`[images] 旧图恢复失败，备份保留在 ${backup}：${restoreError.message}`);
    });
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}
