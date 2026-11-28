// 配图测试：只走 Steam CDN 白名单、压缩入库、命名与上限约束，全部离线。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

import { isSteamAssetUrl, steamCandidates, fetchGuideImages } from '../src/images.js';
import { config } from '../src/config.js';

const png = async (seed) =>
  sharp({
    create: {
      width: 900 + (seed % 5) * 100,
      height: 600,
      channels: 3,
      background: { r: (seed * 37) % 256, g: (seed * 71) % 256, b: (seed * 113) % 256 },
    },
  })
    .png()
    .toBuffer();

const tmpDir = async () => fs.mkdtemp(path.join(os.tmpdir(), 'guide-images-'));

const STEAM = (i) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/ss_${i}.jpg`;

test('素材域名白名单：只认 Steam CDN，拒绝源站图床', () => {
  assert.equal(isSteamAssetUrl(STEAM(1)), true);
  assert.equal(isSteamAssetUrl('https://cdn.akamai.steamstatic.com/steam/apps/1/x.jpg'), true);
  assert.equal(isSteamAssetUrl('https://store.steampowered.com/app/1'), false);
  assert.equal(isSteamAssetUrl('https://img.gamersky.com/a.jpg'), false);
  assert.equal(isSteamAssetUrl('http://shared.akamai.steamstatic.com/x.jpg'), false);
  assert.equal(isSteamAssetUrl('not a url'), false);
});

test('按 appid 生成标准封面候选（胶囊图优先）', () => {
  const list = steamCandidates(1245620);
  assert.equal(list[0].role, 'cover');
  assert.match(list[0].url, /capsule_616x353\.jpg$/);
  assert.ok(list.every((item) => isSteamAssetUrl(item.url)));
});

test('下载压缩入库：封面 + 截图命名正确、体积受上限约束', async () => {
  const dir = await tmpDir();
  try {
    let serial = 0;
    const result = await fetchGuideImages({
      appid: 1245620,
      series: 'elden-ring',
      assets: {
        capsule: STEAM(9),
        screenshots: [STEAM(1), STEAM(2), STEAM(3)],
      },
      dir,
      download: async () => png(serial++),
    });
    assert.deepEqual(
      result.images.map((image) => image.role),
      ['cover', 'shot-1', 'shot-2', 'shot-3'],
    );
    for (const image of result.images) {
      const stat = await fs.stat(image.file);
      assert.ok(stat.size <= config.image.maxBytes, `${image.role} 超过单张上限`);
      assert.equal(path.basename(image.file), `${image.role}.webp`);
      assert.equal(path.basename(path.dirname(image.file)), 'elden-ring');
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('maxPerSeries 限制单系列图片数', async () => {
  const dir = await tmpDir();
  const original = config.image.maxPerSeries;
  config.image.maxPerSeries = 3;
  try {
    let serial = 0;
    const result = await fetchGuideImages({
      appid: 1,
      series: 'capped',
      assets: { capsule: STEAM(9), screenshots: [STEAM(1), STEAM(2), STEAM(3), STEAM(4)] },
      dir,
      download: async () => png(serial++),
    });
    assert.equal(result.images.length, 3);
    assert.equal(result.images.filter((image) => image.role.startsWith('shot-')).length, 2);
  } finally {
    config.image.maxPerSeries = original;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('封面全部失败则抛错，绝不返回无封面的半套图', async () => {
  const dir = await tmpDir();
  try {
    await assert.rejects(
      fetchGuideImages({ appid: 1, series: 'no-cover', dir, download: async () => { throw new Error('404'); } }),
      /封面下载失败/,
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('源站素材 URL 被忽略，回落到 appid 标准地址', async () => {
  const dir = await tmpDir();
  try {
    const seen = [];
    const result = await fetchGuideImages({
      appid: 1245620,
      series: 'fallback',
      assets: { capsule: 'https://img.gamersky.com/cover.jpg', screenshots: [] },
      dir,
      download: async (url) => {
        seen.push(url);
        return png(seen.length);
      },
    });
    assert.ok(seen.every((url) => isSteamAssetUrl(url)), `下载了非 Steam 地址：${seen.join(', ')}`);
    assert.match(seen[0], /shared\.akamai\.steamstatic\.com/);
    assert.equal(result.images.length, 1);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('图床累计上限触发时直接拒绝下载', async () => {
  const dir = await tmpDir();
  const original = config.image.repoBudget;
  // 空目录的当前占用是 0；上限设成 0 即视为已达上限。
  config.image.repoBudget = 0;
  try {
    await assert.rejects(
      fetchGuideImages({ appid: 1, series: 'budget', dir, download: async () => png(1) }),
      /累计已达上限/,
    );
  } finally {
    config.image.repoBudget = original;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
