import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { z } from 'astro/zod';
import { gameGallerySchema } from '../src/lib/game-gallery.ts';

const schema = gameGallerySchema(z.string());
const gallery = {
  logo: '../../assets/games/game-x/logo.webp',
  screenshots: [1, 2, 3, 4].map((n) => `../../assets/games/game-x/shot-${n}.webp`),
  logoAlt: '巫师3游戏 Logo',
  screenshotAlts: [1, 2, 3, 4].map((n) => `巫师3游戏截图 ${n}`),
};

test('构建页按封面、标题、Logo、四截图顺序渲染六个中文 alt', { timeout: 600_000 }, async (t) => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const slug = `test-gallery-${process.pid}`;
  const articleFile = path.join(root, 'src/content/articles', `${slug}.md`);
  const assetsDir = path.join(root, 'src/assets/games', slug);
  await fs.mkdir(assetsDir, { recursive: true });
  t.after(() => fs.rm(articleFile, { force: true }));
  t.after(() => fs.rm(assetsDir, { recursive: true, force: true }));
  const image = await sharp({ create: { width: 120, height: 80, channels: 4, background: '#336699' } }).webp().toBuffer();
  for (const name of ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo']) {
    await fs.writeFile(path.join(assetsDir, `${name}.webp`), image);
  }
  const images = {
    logo: `../../assets/games/${slug}/logo.webp`,
    screenshots: [1, 2, 3, 4].map((n) => `../../assets/games/${slug}/shot-${n}.webp`),
    logoAlt: '画廊测试游戏 Logo',
    screenshotAlts: [1, 2, 3, 4].map((n) => `画廊测试游戏截图 ${n}`),
  };
  await fs.writeFile(articleFile, `---
title: "画廊测试游戏"
subtitle: "Gallery Test"
deck: "测试六图画廊。"
desk: games
byline: ["yuangames-games"]
date: 2026-11-28
hero: "../../assets/games/${slug}/cover.webp"
heroAlt: "画廊测试封面"
heroCredit: "封面来源：byrutgame"
format: brief
images: ${JSON.stringify(images)}
languages: ${JSON.stringify({ interface: ['简体中文'], audio: [], subtitles: ['英语'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' })}
---
测试正文。
`, 'utf8');
  const built = spawnSync(process.execPath, [path.join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024,
  });
  assert.equal(built.status, 0, `${built.stdout}\n${built.stderr}`);
  const html = await fs.readFile(path.join(root, 'dist/games', slug, 'index.html'), 'utf8');
  const articleHtml = html.split(/<section[^>]*aria-labelledby="reading"/)[0];
  assert.equal((articleHtml.match(/<img\b/g) ?? []).length, 6);
  const galleryTags = articleHtml.match(/<img\b[^>]*>/g) ?? [];
  const [coverTag, ...galleryOnly] = galleryTags;
  // 头图用 AVIF（与其它详情页一致），Logo 与四张截图保持站内 WebP。
  assert.match(coverTag, /src="\/_astro\/[^"]+\.avif"/);
  assert.ok(galleryOnly.every((tag) => /src="\/_astro\/[^"]+\.webp"/.test(tag)));
  assert.ok(galleryTags.every((tag) => /alt="[^"]*[一-鿿][^"]*"/.test(tag)));
  const positions = [
    'alt="画廊测试封面"', '<h1', 'alt="画廊测试游戏 Logo"',
    ...[1, 2, 3, 4].map((n) => `alt="画廊测试游戏截图 ${n}"`),
  ].map((text) => articleHtml.indexOf(text));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(html, /配音语言[\s\S]*?<dd>无配音<\/dd>/);
  assert.match(html, /界面语言[\s\S]*?<dd>简体中文<\/dd>/);
  assert.match(html, /字幕语言[\s\S]*?<dd>英语<\/dd>/);
});

test('画廊 schema 接受六图固定文件名与中文 alt', () => {
  assert.deepEqual(schema.parse(gallery), gallery);
});

test('画廊 schema 拒绝残缺、外链、非 WebP 和英文 alt', () => {
  assert.equal(schema.safeParse({ ...gallery, screenshots: gallery.screenshots.slice(0, 3) }).success, false);
  assert.equal(schema.safeParse({ ...gallery, logo: 'https://example.com/logo.webp' }).success, false);
  assert.equal(schema.safeParse({ ...gallery, logo: '../../assets/games/game-x/logo.png' }).success, false);
  assert.equal(schema.safeParse({ ...gallery, logoAlt: 'Game logo' }).success, false);
  assert.equal(schema.safeParse({ ...gallery, screenshotAlts: [1, 2, 3, 4].map(() => 'Screenshot') }).success, false);
  assert.equal(schema.safeParse({ ...gallery, screenshots: [1, 2, 3, 5].map((n) => `../../assets/games/game-x/shot-${n}.webp`) }).success, false);
});
