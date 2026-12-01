import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { z } from 'astro/zod';
import { modDownloadGroups, modDownloadLinkSchema } from '../src/lib/mod-meta.ts';
import { modGallerySchema } from '../src/lib/mod-gallery.ts';

const labels = { netdisk: '网盘', page: '页面', afdian: '赞助' };

test('下载信息 schema 接受三种类型与可选元数据', () => {
  const base = { label: '百度网盘', url: 'https://pan.baidu.com/s/1abc', code: 'abcd', size: '1.2GB', version: 'v1.3' };
  assert.deepEqual(modDownloadLinkSchema.parse({ ...base, type: 'netdisk' }), { ...base, type: 'netdisk' });
  assert.deepEqual(
    modDownloadLinkSchema.parse({ type: 'page', label: '游侠下载页', url: 'https://down.ali213.net/1' }),
    { type: 'page', label: '游侠下载页', url: 'https://down.ali213.net/1' },
  );
  assert.deepEqual(
    modDownloadLinkSchema.parse({ type: 'afdian', label: '作者主页', url: 'https://afdian.com/a/x' }),
    { type: 'afdian', label: '作者主页', url: 'https://afdian.com/a/x' },
  );
});

test('下载信息 schema 拒绝未知类型、缺失链接与非法 URL', () => {
  const base = { label: '百度网盘', url: 'https://pan.baidu.com/s/1abc' };
  assert.equal(modDownloadLinkSchema.safeParse({ ...base, type: 'magnet' }).success, false);
  assert.equal(modDownloadLinkSchema.safeParse({ ...base, type: 'bt' }).success, false);
  assert.equal(modDownloadLinkSchema.safeParse({ type: 'page', label: '游侠下载页' }).success, false);
  assert.equal(modDownloadLinkSchema.safeParse({ ...base, type: 'page', url: 'not a url' }).success, false);
});

test('下载信息按网盘/页面/赞助分组，固定顺序并省略空组', () => {
  assert.deepEqual(
    modDownloadGroups([
      { type: 'afdian', label: '作者主页', url: 'https://afdian.com/a/x' },
      { type: 'netdisk', label: '百度网盘', url: 'https://pan.baidu.com/s/1' },
      { type: 'page', label: '游侠下载页', url: 'https://down.ali213.net/1' },
      { type: 'netdisk', label: '阿里云盘', url: 'https://aliyun.com/x' },
    ], labels),
    [
      { type: 'netdisk', label: '网盘', links: [
        { type: 'netdisk', label: '百度网盘', url: 'https://pan.baidu.com/s/1' },
        { type: 'netdisk', label: '阿里云盘', url: 'https://aliyun.com/x' },
      ] },
      { type: 'page', label: '页面', links: [
        { type: 'page', label: '游侠下载页', url: 'https://down.ali213.net/1' },
      ] },
      { type: 'afdian', label: '赞助', links: [
        { type: 'afdian', label: '作者主页', url: 'https://afdian.com/a/x' },
      ] },
    ],
  );
  assert.deepEqual(modDownloadGroups([{ type: 'page', label: '游侠下载页', url: 'https://down.ali213.net/1' }], labels), [
    { type: 'page', label: '页面', links: [{ type: 'page', label: '游侠下载页', url: 'https://down.ali213.net/1' }] },
  ]);
  assert.deepEqual(modDownloadGroups(undefined, labels), []);
});

test('mod 截图画廊接受 0–4 张本地 WebP 与中文 alt', () => {
  const schema = modGallerySchema(z.string());
  const shots = (n) => Array.from({ length: n }, (_, i) => `../../assets/mods/mod-x/shot-${i + 1}.webp`);
  const alts = (n) => Array.from({ length: n }, (_, i) => `模组截图 ${i + 1}`);
  for (const n of [0, 1, 2, 4]) {
    const gallery = { screenshots: shots(n), screenshotAlts: alts(n) };
    assert.deepEqual(schema.parse(gallery), gallery);
  }
  assert.equal(schema.safeParse({ screenshots: shots(5), screenshotAlts: alts(5) }).success, false);
  assert.equal(schema.safeParse({ screenshots: shots(2), screenshotAlts: alts(1) }).success, false);
  assert.equal(
    schema.safeParse({ screenshots: ['https://example.com/shot-1.webp'], screenshotAlts: ['模组截图 1'] }).success,
    false,
  );
  assert.equal(schema.safeParse({ screenshots: shots(1), screenshotAlts: ['Screenshot 1'] }).success, false);
  assert.equal(
    schema.safeParse({ screenshots: ['../../assets/mods/mod-x/shot-2.webp'], screenshotAlts: ['模组截图 1'] }).success,
    false,
  );
});

test('desks.json 的 mods blurb 为规定文案', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const desks = JSON.parse(await fs.readFile(path.join(root, 'src/content/desks.json'), 'utf8'));
  assert.equal(
    desks.find((desk) => desk.id === 'mods')?.blurb,
    '模组推荐与获取：只收有明确来源、可核实的免费改动，附来源与下载信息。',
  );
});

test('mod 条目按所属游戏、作者、下载信息、版本、简介、来源顺序渲染', { timeout: 600_000 }, async (t) => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const slug = `test-mod-${process.pid}`;
  const articleFile = path.join(root, 'src/content/articles', `${slug}.md`);
  const assetsDir = path.join(root, 'src/assets/mods', slug);
  await fs.mkdir(assetsDir, { recursive: true });
  t.after(() => fs.rm(articleFile, { force: true }));
  t.after(() => fs.rm(assetsDir, { recursive: true, force: true }));
  const image = await sharp({ create: { width: 120, height: 80, channels: 4, background: '#336699' } }).webp().toBuffer();
  for (const name of ['cover', 'shot-1', 'shot-2']) {
    await fs.writeFile(path.join(assetsDir, `${name}.webp`), image);
  }
  const sourceUrl = 'https://mod.3dmgame.com/mod/12345';
  const images = {
    screenshots: [`../../assets/mods/${slug}/shot-1.webp`, `../../assets/mods/${slug}/shot-2.webp`],
    screenshotAlts: ['测试模组截图 1', '测试模组截图 2'],
  };
  await fs.writeFile(articleFile, `---
title: "测试模组"
deck: "用于验证 MOD 渲染。"
desk: mods
byline: ["yuangames-games"]
date: 2026-11-29
hero: "../../assets/mods/${slug}/cover.webp"
heroAlt: "测试模组封面"
heroCredit: "封面来源：3DM MOD 站"
format: brief
game: game-factorio
modAuthor: "测试作者"
sourceName: "3DM MOD 站"
sourceUrl: "${sourceUrl}"
modVersion: "v1.3"
sourceUpdatedAt: "2026-11-20"
downloadLinks:
  - { type: "netdisk", label: "百度网盘", url: "https://pan.baidu.com/s/1abc", code: "abcd", size: "1.2GB", version: "v1.3" }
  - { type: "page", label: "游侠下载页", url: "https://down.ali213.net/1" }
  - { type: "afdian", label: "作者主页", url: "https://afdian.com/a/test" }
descriptionParagraphs: ["第一段简介。", "第二段简介。"]
descriptionSourceUrl: "${sourceUrl}"
images: ${JSON.stringify(images)}
---
测试正文。
`, 'utf8');
  const built = spawnSync(process.execPath, [path.join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024,
  });
  assert.equal(built.status, 0, `${built.stdout}\n${built.stderr}`);
  const html = await fs.readFile(path.join(root, 'dist/mods', slug, 'index.html'), 'utf8');
  const articleHtml = html.split(/<section[^>]*aria-labelledby="reading"/)[0];

  // 所属游戏链接到游戏条目，作者与来源站名可见。
  assert.match(articleHtml, /<a[^>]*href="\/games\/game-factorio\/"[^>]*>异星工厂<\/a>/);
  assert.match(articleHtml, /测试作者/);
  assert.match(articleHtml, /3DM MOD 站/);

  // 下载信息按网盘 / 页面 / 赞助分组，组内保留标签与元数据。
  for (const group of ['网盘', '页面', '赞助']) assert.match(articleHtml, new RegExp(group));
  for (const label of ['百度网盘', '游侠下载页', '作者主页']) assert.match(articleHtml, new RegExp(label));
  assert.match(articleHtml, /abcd/);
  assert.match(articleHtml, /1\.2GB/);

  // 版本与更新时间、中文简介、来源 URL。
  assert.match(articleHtml, /版本<\/dt>[\s\S]*?<dd>v1\.3<\/dd>/);
  assert.match(articleHtml, /更新时间[\s\S]*?<dd>2026-11-20<\/dd>/);
  assert.match(articleHtml, /第一段简介。/);
  assert.match(articleHtml, /第二段简介。/);
  assert.match(articleHtml, new RegExp(sourceUrl));

  // 截图按顺序渲染，alt 为中文。
  const shotPositions = ['测试模组截图 1', '测试模组截图 2'].map((alt) => articleHtml.indexOf(`alt="${alt}"`));
  assert.ok(shotPositions.every((position) => position >= 0));
  assert.deepEqual(shotPositions, [...shotPositions].sort((a, b) => a - b));

  // 页面顺序：所属游戏 → 作者 → 下载信息 → 版本 → 简介 → 来源地址。
  const order = [
    'href="/games/game-factorio/"',
    '测试作者',
    '百度网盘',
    '版本</dt>',
    '第一段简介。',
    sourceUrl,
  ].map((text) => articleHtml.indexOf(text));
  assert.ok(order.every((position) => position >= 0), `缺失顺序锚点：${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));

  // 旧游戏条目渲染不变。
  const gameHtml = await fs.readFile(path.join(root, 'dist/games/game-factorio', 'index.html'), 'utf8');
  assert.match(gameHtml, /alt="异星工厂（Factorio）游戏截图 1"/);
  assert.match(gameHtml, /游戏简介/);
});
