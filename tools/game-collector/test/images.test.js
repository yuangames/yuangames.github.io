import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../src/config.js';
import { fetchImages, GalleryError } from '../src/images.js';

const source = (name) => `https://img.byrutgame.org/${name}`;
const steam = (name) => `https://cdn.cloudflare.steamstatic.com/steam/apps/1/${name}`;

async function fixtures() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-gallery-'));
  const opaque = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#456789' } }).jpeg().toBuffer();
  const logo = await sharp({ create: { width: 400, height: 180, channels: 4, background: { r: 12, g: 34, b: 56, alpha: 0.4 } } }).png().toBuffer();
  return { dir, buffers: { jpg: opaque, png: logo } };
}

const completeGame = {
  appid: '1',
  coverCandidates: [steam('library_hero.jpg')],
  screenshots: [1, 2, 3, 4].map((n) => steam(`shot-${n}.jpg`)),
  detail: { logo: source('logo.png') },
};

test('六图落盘为本地 WebP，下载失败按角色兜底且 Logo 保留透明背景', async (t) => {
  const { dir, buffers } = await fixtures();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const savedBudget = config.image.repoBudget;
  config.image.repoBudget = Infinity;
  t.after(() => { config.image.repoBudget = savedBudget; });
  const calls = [];
  const images = await fetchImages({
    ...completeGame,
    cover: source('broken-cover.jpg'),
    detail: {
      ...completeGame.detail,
      cover: source('broken-cover.jpg'),
      screenshots: [source('broken-shot.jpg'), ...Array.from({ length: 3 }, (_, i) => source(`shot-${i + 1}.webp`))],
    },
  }, 'game-test', {
    assetsDir: dir,
    download: async (url) => {
      calls.push(url);
      if (url.includes('broken')) throw new Error('offline');
      return url.endsWith('.png') ? buffers.png : buffers.jpg;
    },
  });
  assert.deepEqual(images.map(({ role }) => role), ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo']);
  assert.ok(calls.indexOf(source('broken-cover.jpg')) < calls.indexOf(steam('library_hero.jpg')));
  assert.ok(calls.indexOf(source('broken-shot.jpg')) < calls.indexOf(steam('shot-1.jpg')));
  assert.deepEqual((await fs.readdir(path.join(dir, 'game-test'))).sort(), [
    'cover.webp', 'logo.webp', 'shot-1.webp', 'shot-2.webp', 'shot-3.webp', 'shot-4.webp',
  ]);
  for (const image of images) {
    const data = await fs.readFile(image.file);
    assert.equal(data.subarray(0, 4).toString(), 'RIFF');
    assert.equal(data.subarray(8, 12).toString(), 'WEBP');
    const metadata = await sharp(data).metadata();
    if (image.role === 'logo') {
      assert.deepEqual([metadata.width, metadata.height], [400, 180]);
      assert.equal(metadata.hasAlpha, true);
      const { data: pixels } = await sharp(data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.ok(pixels[3] < 255, '透明像素不能被压缩为不透明背景');
    } else {
      assert.equal(metadata.width, 1920);
      assert.equal(metadata.height, 960);
    }
  }
});

test('图片缺图或压缩失败时拒绝六图并保留旧目录', async (t) => {
  const { dir, buffers } = await fixtures();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const oldDir = path.join(dir, 'game-test');
  await fs.mkdir(oldDir, { recursive: true });
  await fs.writeFile(path.join(oldDir, 'cover.webp'), 'old-cover');
  await assert.rejects(fetchImages(completeGame, 'game-test', {
    assetsDir: dir,
    download: async (url) => url.endsWith('.png') ? Buffer.from('not an image') : buffers.jpg,
  }), (error) => error instanceof GalleryError && /logo\.webp/.test(error.message));
  assert.equal(await fs.readFile(path.join(oldDir, 'cover.webp'), 'utf8'), 'old-cover');
  assert.deepEqual(await fs.readdir(dir), ['game-test']);
  await assert.rejects(fetchImages({ ...completeGame, appid: '', detail: {} }, 'game-test', {
    assetsDir: dir,
    download: async () => buffers.jpg,
  }), /logo\.webp 缺图/);
  await assert.rejects(fetchImages(completeGame, 'game-test', {
    assetsDir: dir,
    download: async () => buffers.jpg,
  }), (error) => error instanceof GalleryError && /Logo 缺少透明背景/.test(error.message));
  const savedMaxBytes = config.image.maxBytes;
  config.image.maxBytes = 1;
  t.after(() => { config.image.maxBytes = savedMaxBytes; });
  await assert.rejects(fetchImages(completeGame, 'game-test', {
    assetsDir: dir,
    download: async () => buffers.jpg,
  }), (error) => error instanceof GalleryError && /压缩后仍超过/.test(error.message));
  assert.equal(await fs.readFile(path.join(oldDir, 'cover.webp'), 'utf8'), 'old-cover');
});

test('延迟图片提交后可回滚新目录并恢复旧图', async (t) => {
  const { dir, buffers } = await fixtures();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const oldDir = path.join(dir, 'game-test');
  await fs.mkdir(oldDir, { recursive: true });
  await fs.writeFile(path.join(oldDir, 'cover.webp'), 'old-cover');
  const publication = await fetchImages(completeGame, 'game-test', {
    assetsDir: dir,
    deferCommit: true,
    download: async (url) => url.endsWith('.png') ? buffers.png : buffers.jpg,
  });
  assert.equal(await fs.readFile(path.join(oldDir, 'cover.webp'), 'utf8'), 'old-cover');
  await publication.commit();
  assert.equal((await fs.readFile(path.join(oldDir, 'cover.webp'))).subarray(0, 4).toString(), 'RIFF');
  await publication.rollback();
  assert.equal(await fs.readFile(path.join(oldDir, 'cover.webp'), 'utf8'), 'old-cover');
  assert.deepEqual(await fs.readdir(dir), ['game-test']);
});

test('来源图清晰度不足时按角色使用 Steam 截图', async (t) => {
  const { dir, buffers } = await fixtures();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const small = await sharp({ create: { width: 600, height: 300, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const images = await fetchImages({
    ...completeGame,
    detail: { ...completeGame.detail, cover: source('cover.jpg'), screenshots: [source('small.jpg')] },
  }, 'game-test', {
    assetsDir: dir,
    download: async (url) => url.includes('small') ? small : url.endsWith('.png') ? buffers.png : buffers.jpg,
  });
  assert.equal(images[1].source, 'steam');
  assert.equal(images[1].url, steam('shot-1.jpg'));
});

test('来源图低于宽度下限时进入待审，不放大发布', async (t) => {
  const { dir, buffers } = await fixtures();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const cover = await sharp({ create: { width: 450, height: 675, channels: 3, background: '#456789' } }).jpeg().toBuffer();
  const shot = await sharp({ create: { width: 600, height: 300, channels: 3, background: '#456789' } }).jpeg().toBuffer();
  const oldDir = path.join(dir, 'game-test');
  await fs.mkdir(oldDir, { recursive: true });
  await fs.writeFile(path.join(oldDir, 'cover.webp'), 'old-cover');
  await assert.rejects(fetchImages({
    appid: '',
    detail: {
      cover: source('cover.jpg'),
      screenshots: [1, 2, 3, 4].map((n) => source(`shot-${n}.jpg`)),
      logo: source('logo.png'),
    },
  }, 'game-test', {
    assetsDir: dir,
    download: async (url) => url.endsWith('.png') ? buffers.png : url.includes('cover') ? cover : shot,
  }), (error) => error instanceof GalleryError && /cover\.webp 缺图或处理失败/.test(error.message));
  assert.equal(await fs.readFile(path.join(oldDir, 'cover.webp'), 'utf8'), 'old-cover');
});
