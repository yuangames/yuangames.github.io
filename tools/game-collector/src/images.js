// 图片入库：统一压缩成 WebP，落盘到 workbuddy/src/assets/games/<slug>/。
// Astro 的 image() 只认仓库内路径，所以图床就是仓库本身。
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { downloadBuffer } from './http.js';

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

/** 压缩到满足体积上限；逐步降质，仍超则放弃这张图。 */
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

async function saveImage(url, filePath) {
  const buffer = await downloadBuffer(url);
  const webp = await toWebp(buffer);
  if (!webp) throw new Error(`压缩后仍超过 ${config.image.maxBytes} 字节：${url}`);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, webp);
  return filePath;
}

/**
 * 抓一篇条目需要的图。封面必成，配图尽力而为——配图全失败也要继续发布。
 * 返回 [{ role, url }]，role 为 cover / shot。
 */
export async function fetchImages(game, slug) {
  const dir = path.join(config.paths.assets, slug);
  const before = await repoImageSize();
  if (before >= config.image.repoBudget) {
    console.warn('[images] 图床已达累计上限，本轮跳过全部下载');
    return [];
  }

  const picked = [
    { role: 'cover', url: game.capsule || game.header },
    ...game.screenshots.slice(0, Math.max(0, config.image.maxPerEntry - 1)).map((url, i) => ({
      role: `shot-${i + 1}`,
      url,
    })),
  ].filter((item) => /^https?:\/\//i.test(item.url));

  const saved = [];
  for (const item of picked) {
    const name = item.role === 'cover' ? 'cover.webp' : `${item.role}.webp`;
    try {
      await saveImage(item.url, path.join(dir, name));
      saved.push({ ...item, file: path.join(dir, name) });
    } catch (error) {
      console.warn(`[images] ${name} 保存失败，跳过：${error.message}`);
      // 封面失败则整篇没有主视觉，这篇不发。
      if (item.role === 'cover') return [];
    }
  }
  return saved;
}
