// 验收：头版（100vw 大图）必须有足够分辨率，避免再把小图放大到全屏。
// 构建后运行：pnpm check:plates。natural width < 1920 或 srcset 没有 ≥1920 的候选即失败。
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(import.meta.dirname, '../dist');
const MIN_WIDTH = 1920;

const walk = (dir) => {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(file));
    else if (entry.isFile() && file.endsWith('.html')) out.push(file);
  }
  return out;
};

let checked = 0;
const failures = [];
for (const file of walk(dist)) {
  const html = fs.readFileSync(file, 'utf8');
  for (const match of html.matchAll(/<img[^>]*>/g)) {
    const tag = match[0];
    const sizes = / sizes="([^"]+)"/.exec(tag)?.[1] ?? '';
    if (sizes !== '100vw') continue;
    const natural = Number(/ width="(\d+)"/.exec(tag)?.[1] ?? 0);
    const srcset = / srcset="([^"]+)"/.exec(tag)?.[1] ?? '';
    const candidates = srcset.split(',').map((part) => Number(/\s(\d+)w$/.exec(part.trim())?.[1] ?? 0));
    const largest = candidates.length ? Math.max(...candidates) : natural;
    checked += 1;
    const page = path.relative(dist, file).replace(/\\/g, '/');
    if (natural < MIN_WIDTH) failures.push(`${page}: natural ${natural}px < ${MIN_WIDTH}px`);
    else if (largest < MIN_WIDTH) failures.push(`${page}: srcset 最大 ${largest}w < ${MIN_WIDTH}w`);
  }
}

console.log(`[plates] 检查 ${checked} 个头版图片`);
if (failures.length) {
  console.error(`[plates] ${failures.length} 个头版分辨率不足：`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('[plates] 全部达标');
