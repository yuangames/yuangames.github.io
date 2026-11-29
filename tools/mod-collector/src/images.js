// 模组图片入库：头图 1 张 + 截图 0–4 张；统一压缩 WebP，落盘 site/src/assets/mods/<slug>/。
// 来源站的「封面」常是裁剪小 logo，所以在封面与全部截图里挑最清晰的一张当头图；
// 都低于宽度下限才跳过该 mod。截图失败只丢那张，剩余的顺序重排。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { config } from './config.js';
import { downloadBuffer } from './http.js';

/** 含第三方二维码的图一律淘汰：二维码会把读者带去站外，且常夹带广告与引流信息。 */
async function hasQrCode(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  // 只认解出内容的二维码：解不出内容的“方形纹理”多是误判（游戏截图里很常见）。
  return Boolean(code && code.data);
}

export class ModImageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ModImageError';
  }
}

const uniqueUrls = (values) => [...new Set((values ?? []).filter((url) => /^https?:\/\//i.test(url ?? '')))];

export function buildModImageCandidates(mod) {
  const screenshots = uniqueUrls(mod?.screenshots);
  return {
    cover: uniqueUrls([mod?.cover]),
    screenshots: screenshots.slice(0, config.image.screenshotCount),
    // 头图候选池：封面 + 全部截图（不限前 4 张），挑最清晰的一张。
    pool: [...new Set([...uniqueUrls([mod?.cover]), ...screenshots])].slice(0, config.image.coverPoolLimit),
  };
}

async function toWebp(buffer, role) {
  const oriented = await sharp(buffer).rotate().toBuffer();
  const { width } = await sharp(oriented).metadata();
  const minWidth = role === 'cover' ? config.image.coverMinWidth : config.image.shotMinWidth;
  if (width < minWidth) throw new ModImageError(`图片宽度 ${width}px 低于 ${minWidth}px`);
  if (await hasQrCode(oriented)) throw new ModImageError('图片含第三方二维码，淘汰');
  let quality = config.image.quality;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const out = await sharp(oriented)
      .resize({ width: config.image.maxWidth, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (out.length <= config.image.maxBytes) return out;
    quality -= 10;
  }
  throw new ModImageError(`图片压缩后仍超过 ${config.image.maxBytes} 字节`);
}

/** 图床累计大小：递归统计目录下所有文件大小（含各 mod 子目录）。 */
export async function directoryBytes(dir) {
  let total = 0;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await directoryBytes(file);
    else if (entry.isFile()) total += (await fs.stat(file)).size;
  }
  return total;
}

/**
 * 下载并压缩封面与截图。deferCommit 时返回 { images, commit, rollback, finish }，
 * 由调用方在文章写入成功后统一提交；否则直接提交并返回 images。
 */
export async function fetchModImages(mod, slug, options = {}) {
  const assetsDir = options.assetsDir ?? config.paths.assets;
  const download = options.download ?? downloadBuffer;
  const rename = options.rename ?? fs.rename;
  const dir = path.join(assetsDir, slug);
  const repoBudget = options.repoBudget ?? config.image.repoBudget;
  if ((await directoryBytes(assetsDir)) >= repoBudget) {
    throw new ModImageError('图床已达累计上限，无法入库');
  }

  const staging = path.join(assetsDir, `.${slug}-${process.pid}-${randomUUID()}`);
  const backup = `${staging}-old`;
  const candidates = buildModImageCandidates(mod);
  const errors = [];
  try {
    await fs.mkdir(staging, { recursive: true });
    const buffers = new Map();
    const load = async (url) => {
      if (!buffers.has(url)) buffers.set(url, await download(url));
      return buffers.get(url);
    };

    // 在封面与全部截图里挑最清晰的一张当头图；都低于宽度下限则跳过该 mod。
    const pool = [];
    for (const url of candidates.pool) {
      try {
        const webp = await toWebp(await load(url), 'shot');
        const { width } = await sharp(webp).metadata();
        pool.push({ url, webp, width });
      } catch (error) {
        errors.push(`${url}: ${error.message}`);
      }
    }
    pool.sort((a, b) => b.width - a.width);
    const best = pool[0];
    if (!best || best.width < config.image.coverMinWidth) {
      throw new ModImageError(`封面缺图或处理失败，跳过该 mod（${errors.join('；') || '无候选 URL'}）`);
    }
    await fs.writeFile(path.join(staging, 'cover.webp'), best.webp);

    const shots = [];
    const shotUrls = candidates.screenshots.filter((url) => url !== best.url);
    for (const url of shotUrls) {
      try {
        const webp = await toWebp(await load(url), 'shot');
        const index = shots.length + 1;
        const file = path.join(staging, `shot-${index}.webp`);
        await fs.writeFile(file, webp);
        shots.push({ role: `shot-${index}`, url, file });
      } catch (error) {
        console.warn(`[images] shot-${shots.length + 1} 候选失败：${error.message}`);
      }
    }
    const images = [
      { role: 'cover', url: best.url, file: path.join(dir, 'cover.webp') },
      ...shots.map((shot) => ({ role: shot.role, url: shot.url, file: path.join(dir, path.basename(shot.file)) })),
    ];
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
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}
