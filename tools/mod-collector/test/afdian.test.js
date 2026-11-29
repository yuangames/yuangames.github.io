import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  parseProfile,
  parseModList,
  parseModDetail,
  isModRelease,
  extractGameName,
  collectCandidates,
  fetchModDetail,
} from '../src/channels/afdian.js';
import { filterDownloadLinks } from '../src/download.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'afdian', name), 'utf8');
const jsonFixture = async (name) => JSON.parse(await fixture(name));

test('作者资料解析：url_slug -> user_id', async () => {
  const profile = parseProfile(await jsonFixture('profile.json'));
  assert.equal(profile.userId, '0965b2ea8d0c11ea977252540025c377');
  assert.equal(profile.name, '幽月琉璃Luna');
  assert.equal(profile.slug, 'shiqiluna');
});

test('游戏名提取：书名号、方括号与 mod 关键词切分', () => {
  assert.equal(extractGameName('Rimworld[血肉重铸]mod已更新1.6'), 'Rimworld');
  assert.equal(extractGameName('《无人深空》XXX MOD'), '无人深空');
  assert.equal(extractGameName('【星露谷mod】4.20~6.1星露谷模组合集'), '星露谷');
  assert.equal(extractGameName('新加入开发项目（Cataclysm）'), '');
});

test('只保留公开、有正文、明确 mod 发布/更新的帖子', async () => {
  const payload = await jsonFixture('posts.json');
  const posts = payload.data.list;
  assert.equal(isModRelease(posts[0]), true);
  assert.equal(isModRelease(posts[1]), false);
  assert.equal(isModRelease(posts[2]), false);
  const entries = parseModList(payload, { authorSlug: 'shiqiluna', authorName: '幽月琉璃Luna' });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceId, 'p1');
  assert.equal(entries[0].gameName, 'Rimworld');
  assert.equal(entries[0].modAuthor, '幽月琉璃Luna');
  assert.equal(entries[0].afdianUrl, 'https://afdian.com/a/shiqiluna');
  assert.equal(entries[0].cover, 'https://pic1.afdiancdn.com/cover.jpg');
  assert.deepEqual(entries[0].screenshots, ['https://pic1.afdiancdn.com/post1.jpg']);
});

test('详情：下载入口只记录作者页，简介来自公开正文', async () => {
  const payload = await jsonFixture('posts.json');
  const [entry] = parseModList(payload, { authorSlug: 'shiqiluna', authorName: '幽月琉璃Luna' });
  const detail = parseModDetail(entry, entry.url);
  assert.equal(detail.title, 'Rimworld[血肉重铸]mod已更新1.6');
  assert.equal(detail.url, 'https://afdian.com/p/p1');
  assert.equal(detail.gameName, 'Rimworld');
  assert.equal(detail.modVersion, '1.6');
  assert.equal(detail.downloadEntries.length, 1);
  assert.equal(detail.downloadEntries[0].url, 'https://afdian.com/a/shiqiluna');
  const { links } = filterDownloadLinks({ downloadEntries: detail.downloadEntries });
  assert.equal(links.length, 1);
  assert.equal(links[0].type, 'afdian');
  assert.ok(detail.descriptionParagraphs.some((paragraph) => paragraph.includes('血肉重铸')));
});

test('候选窗口：按 sources.json 的 authors 拉公开 mod 帖', async () => {
  const calls = [];
  const entries = await collectCandidates({
    window: 5,
    source: { authors: ['shiqiluna'] },
    fetchJson: async (url) => {
      calls.push(url);
      return url.includes('get-profile-by-slug') ? jsonFixture('profile.json') : jsonFixture('posts.json');
    },
    sleep: async () => {},
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceId, 'p1');
  assert.match(calls[0], /get-profile-by-slug\?url_slug=shiqiluna$/);
  assert.match(calls[1], /post\/get-list\?user_id=0965/);
});

test('候选窗口无效时抛错', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, source: { authors: ['x'] }, fetchJson: async () => { throw new Error('不该请求'); } }),
    /候选窗口无效/,
  );
});

test('详情复用列表项；缺少条目数据时明确失败', async () => {
  const payload = await jsonFixture('posts.json');
  const [entry] = parseModList(payload, { authorSlug: 'shiqiluna' });
  const detail = await fetchModDetail('p1', { entry });
  assert.equal(detail.sourceId, 'p1');
  await assert.rejects(fetchModDetail('p1', {}), /缺少爱发电条目数据/);
});
