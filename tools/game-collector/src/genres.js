// Steam 的类型标签是英文的，站点要求正文与标签全中文，所以过一遍映射表。
// 表里没有的保留原文——不编造译名，总比写错强。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

let map = null;

async function load() {
  if (map) return map;
  const file = await fs.readFile(config.paths.genreMap, 'utf8');
  map = JSON.parse(file);
  return map;
}

export const toChineseGenres = async (genres = []) => {
  const dict = await load();
  return genres.map((genre) => dict[genre] ?? genre);
};
