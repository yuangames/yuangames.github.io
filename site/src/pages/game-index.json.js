// 游戏索引投影：由 tools/game-collector 生成并提交，站点只读不生成。
// 文件缺失（首次构建、投影尚未生成）时返回空数组，不阻断构建。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const gameIndexFile = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'data',
  'game-index.json',
);

export async function GET() {
  let data = [];
  try {
    data = JSON.parse(await fs.readFile(gameIndexFile, 'utf8'));
  } catch {
    data = [];
  }
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
