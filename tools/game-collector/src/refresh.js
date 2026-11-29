// 重抓已发布条目的封面：state.json 的 games 提供 slug，pool 提供 appid/nameEn。
// 只覆盖 cover.webp，不动配图与文章；用于图源升级后回填存量。
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadState } from './state.js';
import { fetchImages } from './images.js';
import { coverCandidatesFor } from './steam.js';

async function main() {
  const state = await loadState();
  const bySource = new Map((state.pool ?? []).map((g) => [String(g.sourceId), g]));

  let ok = 0;
  let fail = 0;
  for (const [sourceId, record] of Object.entries(state.games ?? {})) {
    const entry = bySource.get(String(sourceId));
    if (!entry?.appid) {
      console.warn(`[refresh] ${record.slug} 在 pool 中缺 appid，跳过`);
      fail += 1;
      continue;
    }
    const game = {
      appid: String(entry.appid),
      nameEn: entry.nameEn ?? entry.title ?? '',
      capsule: entry.cover ?? '',
      coverCandidates: coverCandidatesFor(String(entry.appid), entry.cover ?? ''),
      screenshots: [],
    };
    try {
      const saved = await fetchImages(game, record.slug);
      if (saved.length > 0) {
        console.log(`[refresh] ${record.slug} -> ${saved[0].url}`);
        ok += 1;
      } else {
        console.warn(`[refresh] ${record.slug} 未取到封面`);
        fail += 1;
      }
    } catch (error) {
      console.error(`[refresh] ${record.slug} 失败：${error.message}`);
      fail += 1;
    }
  }
  console.log(`[refresh] 完成：成功 ${ok}，失败 ${fail}`);
  if (fail > 0) process.exitCode = 1;
}

const invokedDirectly = Boolean(process.argv[1])
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) await main();
