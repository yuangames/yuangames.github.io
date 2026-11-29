import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { fetchBuffer } from './http.js';

const allowedHost = (url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'flingtrainer.com' || host.endsWith('.flingtrainer.com') || host === 'flingtrainer.com.wpenginepowered.com';
  } catch {
    return false;
  }
};

export async function fetchTrainerCover(url, slug) {
  if (!allowedHost(url)) return '';
  const buffer = await fetchBuffer(url);
  await fs.mkdir(path.join(config.paths.assets, slug), { recursive: true });
  const file = path.join(config.paths.assets, slug, 'cover.webp');
  await sharp(buffer).resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 82 }).toFile(file);
  return file;
}
