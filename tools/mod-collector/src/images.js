// 模组图片入库：封面必填，截图 0–4 张；统一压缩 WebP，落盘 site/src/assets/mods/<slug>/。
// 封面失败或处理失败才跳过该 mod；截图失败只丢那张，剩余的顺序重排。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { config } from './config.js';
import { downloadBuffer } from './http.js';

export class ModImageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ModImageError';
  }
}

const uniqueUrls = (values) => [...new Set((values ?? []).filter((url) => /^https?:\/\//i.test(url ?? '')))];

export function buildModImageCandidates(mod) {
  return {
    cover: uniqueUrls([mod?.cover]),
    screenshots: uniqueUrls(mod?.screenshots).slice(0, config.image.screenshotCount),
  };
}

async function toWebp(buffer) {
  const oriented = await sharp(buffer).rotate().toBuffer();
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

async function saveCandidate(url, filePath, download) {
  const buffer = await download(url);
  const webp = await toWebp(buffer);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, webp);
  return { url, file: filePath };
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
  const coverErrors = [];
  let cover = null;
  try {
    await fs.mkdir(staging, { recursive: true });
    for (const url of candidates.cover) {
      try {
        cover = await saveCandidate(url, path.join(staging, 'cover.webp'), download);
        break;
      } catch (error) {
        coverErrors.push(`${url}: ${error.message}`);
      }
    }
    if (!cover) throw new ModImageError(`封面缺图或处理失败，跳过该 mod（${coverErrors.join('；') || '无候选 URL'}）`);

    const shots = [];
    for (const [index, url] of candidates.screenshots.entries()) {
      try {
        const saved = await saveCandidate(url, path.join(staging, `raw-${index}.webp`), download);
        shots.push(saved);
      } catch (error) {
        console.warn(`[images] shot-${index + 1} 候选失败：${error.message}`);
      }
    }
    for (const [index, shot] of shots.entries()) {
      const name = `shot-${index + 1}.webp`;
      await rename(shot.file, path.join(staging, name));
      shot.file = path.join(staging, name);
      shot.role = `shot-${index + 1}`;
    }
    const images = [
      { role: 'cover', url: cover.url, file: path.join(dir, 'cover.webp') },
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
