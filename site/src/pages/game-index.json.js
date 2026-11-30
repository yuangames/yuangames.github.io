// 游戏索引投影：由 tools/game-collector 生成并提交，站点只读不生成。
// 文件缺失（首次构建、投影尚未生成）时返回空数组，不阻断构建。
import fs from 'node:fs/promises';
import path from 'node:path';

// Astro 在构建期执行本端点，import.meta.url 指向打包产物而非源文件，因此以站点根为基准解析。
const candidates = [
  path.join(process.cwd(), 'src', 'data', 'game-index.json'),
  path.join(process.cwd(), 'site', 'src', 'data', 'game-index.json'),
];

export async function GET() {
  for (const file of candidates) {
    try {
      return new Response(await fs.readFile(file, 'utf8'), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    } catch {}
  }
  return new Response('[]', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
