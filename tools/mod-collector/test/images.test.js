import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { buildModImageCandidates, directoryBytes, fetchModImages } from '../src/images.js';

const png = (color, width = 1280, height = 720) =>
  sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();

const mod = (overrides = {}) => ({
  cover: 'https://mod.3dmgame.com/cover.png',
  screenshots: [
    'https://assets-mod.3dmgame.com/shot-1.webp',
    'https://assets-mod.3dmgame.com/shot-2.webp',
  ],
  ...overrides,
});

const download = async (url) => png(url.includes('cover') ? '#336699' : '#993366');

async function temporaryDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-images-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('候选图片：封面 1 张，截图最多 4 张且去重', () => {
  const candidates = buildModImageCandidates(mod({
    screenshots: ['https://a/1.webp', 'https://a/1.webp', 'https://a/2.webp', 'https://a/3.webp', 'https://a/4.webp', 'https://a/5.webp'],
  }));
  assert.equal(candidates.cover.length, 1);
  assert.equal(candidates.screenshots.length, 4);
});

test('下载封面与截图并压缩成仓库内 WebP', async (t) => {
  const assetsDir = await temporaryDir(t);
  const images = await fetchModImages(mod(), 'mod-x', { assetsDir, download });
  assert.equal(images.length, 3);
  assert.equal(images[0].role, 'cover');
  assert.equal(images[1].role, 'shot-1');
  assert.equal(images[2].role, 'shot-2');
  for (const image of images) {
    const file = path.join(assetsDir, 'mod-x', `${image.role}.webp`);
    assert.equal(image.file, file);
    const buffer = await fs.readFile(file);
    const metadata = await sharp(buffer).metadata();
    assert.equal(metadata.format, 'webp');
  }
});

test('封面缺失或处理失败时跳过该 mod，不落盘', async (t) => {
  const assetsDir = await temporaryDir(t);
  await assert.rejects(
    fetchModImages(mod({ cover: '', screenshots: [] }), 'mod-x', { assetsDir, download }),
    /封面/,
  );
  assert.deepEqual(await fs.readdir(assetsDir), []);
  await assert.rejects(
    fetchModImages(mod(), 'mod-x', { assetsDir, download: async () => { throw new Error('network'); } }),
    /network/,
  );
  assert.deepEqual(await fs.readdir(assetsDir), []);
});

test('封面是小图时改用最大的截图当头图', async (t) => {
  const assetsDir = await temporaryDir(t);
  const images = await fetchModImages(mod({
    cover: 'https://mod.3dmgame.com/small-logo.png',
    screenshots: ['https://assets-mod.3dmgame.com/big.webp'],
  }), 'mod-x', {
    assetsDir,
    download: async (url) => (url.includes('small-logo') ? png('#336699', 546, 307) : png('#993366', 1920, 1080)),
  });
  assert.equal(images[0].role, 'cover');
  assert.match(images[0].url, /big\.webp$/);
  const cover = await sharp(await fs.readFile(path.join(assetsDir, 'mod-x', 'cover.webp'))).metadata();
  assert.equal(cover.width, 1920);
});

test('所有候选都不可用时跳过该 mod', async (t) => {
  const assetsDir = await temporaryDir(t);
  await assert.rejects(
    fetchModImages(mod({ cover: '', screenshots: ['https://assets-mod.3dmgame.com/tiny.webp'] }), 'mod-x', {
      assetsDir,
      download: async () => { throw new Error('network'); },
    }),
    /封面/,
  );
  assert.deepEqual(await fs.readdir(assetsDir), []);
});

test('截图失败被跳过，其余截图顺序重排', async (t) => {
  const assetsDir = await temporaryDir(t);
  const flaky = async (url) => {
    if (url.includes('shot-1')) throw new Error('missing shot');
    return png('#123456');
  };
  const images = await fetchModImages(mod(), 'mod-x', { assetsDir, download: flaky });
  assert.deepEqual(images.map((image) => image.role), ['cover', 'shot-1']);
  const buffer = await fs.readFile(path.join(assetsDir, 'mod-x', 'shot-1.webp'));
  assert.equal((await sharp(buffer).metadata()).format, 'webp');
});

test('图床预算按目录递归累计嵌套文件大小', async (t) => {
  const assetsDir = await temporaryDir(t);
  await fs.mkdir(path.join(assetsDir, 'mod-a'), { recursive: true });
  await fs.mkdir(path.join(assetsDir, 'mod-b'), { recursive: true });
  await fs.writeFile(path.join(assetsDir, 'mod-a', 'cover.webp'), 'x'.repeat(100));
  await fs.writeFile(path.join(assetsDir, 'mod-b', 'shot-1.webp'), 'y'.repeat(250));
  assert.equal(await directoryBytes(assetsDir), 350);
  assert.equal(await directoryBytes(path.join(assetsDir, 'missing')), 0);
});

test('图床累计超过预算时不再下载新图', async (t) => {
  const assetsDir = await temporaryDir(t);
  await fs.mkdir(path.join(assetsDir, 'mod-old'), { recursive: true });
  await fs.writeFile(path.join(assetsDir, 'mod-old', 'cover.webp'), 'x'.repeat(500));
  let downloaded = 0;
  await assert.rejects(
    fetchModImages(mod(), 'mod-new', {
      assetsDir,
      repoBudget: 400,
      download: async () => { downloaded += 1; return png('#336699'); },
    }),
    /预算|上限/,
  );
  assert.equal(downloaded, 0);
  assert.deepEqual(await fs.readdir(assetsDir), ['mod-old']);
});

test('延迟提交时可回滚到旧图，成功后清理备份', async (t) => {
  const assetsDir = await temporaryDir(t);
  const dir = path.join(assetsDir, 'mod-x');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'cover.webp'), 'old-cover');

  const prepared = await fetchModImages(mod(), 'mod-x', { assetsDir, download, deferCommit: true });
  assert.ok(prepared.commit);
  await prepared.commit();
  assert.equal((await sharp(await fs.readFile(path.join(dir, 'cover.webp'))).metadata()).format, 'webp');

  await prepared.rollback();
  assert.equal(await fs.readFile(path.join(dir, 'cover.webp'), 'utf8'), 'old-cover');
});
