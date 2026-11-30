// 站点游戏索引投影：把主映射与发布状态压成站点构建期可直接读取的 JSON。
// 站点不读 tools/（ADR-0008），只消费这里生成的 site/src/data/game-index.json。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

const asString = (value) => (value == null ? '' : String(value));

/**
 * 投影条目：只取主映射、过滤已下架，slug 按 appid 查 state 的已发布记录。
 * appid 数值升序；appid 与 releaseDate 一律输出字符串，缺失填空串。
 */
export function buildGameIndex(games, state) {
  const published = state?.games ?? {};
  return (games ?? [])
    .filter((entry) => entry?.delisted !== true)
    .map((entry) => {
      const appid = asString(entry.appid);
      return {
        appid,
        slug: asString(published[appid]?.slug),
        nameCn: asString(entry.nameCn),
        nameEn: asString(entry.nameEn),
        releaseDate: asString(entry.releaseDate),
      };
    })
    .sort((left, right) => Number(left.appid) - Number(right.appid));
}

/** 写入投影：2 空格缩进 + 尾随换行；writer 可注入，便于测试与复用。 */
export async function writeGameIndex(file, games, state, { mkdir = fs.mkdir, writeFile = fs.writeFile } = {}) {
  const index = buildGameIndex(games, state);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  return index;
}

export const saveGameIndex = (games, state, file = config.paths.siteData.gameIndex, options = {}) =>
  writeGameIndex(file, games, state, options);
