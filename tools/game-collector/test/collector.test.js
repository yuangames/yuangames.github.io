// 离线单元测试：只覆盖纯解析与拼装逻辑，不触网。真实抓取链路在 CI 里验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseListPage, parseDetailPage, sourceIdFromUrl } from '../src/source.js';
import { parseSpecLines, toIsoDate } from '../src/steam.js';
import { renderArticle, slugify } from '../src/article.js';
import { hashGame, stableStringify } from '../src/state.js';import { config } from '../src/config.js';
import { sanitizeText, hasForbidden } from '../src/sanitize.js';
import { fallbackBody } from '../src/config.js';
import { absorbName, nameKey } from '../src/namemap.js';
import { translatorUrl } from '../src/translate.js';
import { stripDisambiguationForTest } from '../src/wiki.js';
import { recordFailure, clearRetry, MAX_RETRIES } from '../src/index.js';

const listHtml = `
<html><body>
<section class="pinned_line"><div class="fixnews">
  <article class="short_item"><div class="short_img" data-appid="999"><a href="/999-pinned.html"><img src="/p.webp"></a></div>
  <h3 class="short_title"><a href="/999-pinned.html">Pinned Game</a></h3></article>
</div></section>
<div class="nf-list">
  <article class="short_item">
    <div class="short_img" data-appid="292030">
      <a href="https://byrutgame.org/4483-the-witcher-3.html"><img data-src="https://img.byrutgame.org/cover.webp"></a>
    </div>
    <h3 class="short_title"><a href="https://byrutgame.org/4483-the-witcher-3.html">The Witcher 3</a></h3>
    <span class="short_year">2015</span>
    <span class="downloads i_downl">2 109 702</span>
  </article>
  <article class="short_item">
    <div class="short_img"><a href="/41037-khazan.html"><img src="/k.webp"></a></div>
    <h3 class="short_title"><a href="/41037-khazan.html">Khazan</a></h3>
    <span class="short_year">2025</span>
  </article>
</div>
</body></html>`;

test('parseListPage 跳过置顶区并抽出事实字段', () => {
  const entries = parseListPage(listHtml);
  assert.equal(entries.length, 2);
  const [witcher] = entries;
  assert.equal(witcher.sourceId, '4483');
  assert.equal(witcher.appid, '292030');
  assert.equal(witcher.cover, 'https://img.byrutgame.org/cover.webp');
  assert.equal(witcher.downloads, 2109702);
  assert.equal(witcher.year, 2015);
});

test('sourceIdFromUrl 认得详情页，拒绝栏目路径', () => {
  assert.equal(sourceIdFromUrl('https://byrutgame.org/4483-the-witcher-3.html'), '4483');
  assert.equal(sourceIdFromUrl('https://byrutgame.org/open-world/'), null);
});

test('parseDetailPage 取截图与简介', () => {
  const detail = parseDetailPage(
    '<html><body><h1>Witcher</h1><div class="full-story"><img src="/a.jpg"><p>描述</p></div></body></html>',
  );
  assert.equal(detail.title, 'Witcher');
  assert.deepEqual(detail.images, ['https://byrutgame.org/a.jpg']);
  assert.match(detail.description, /描述/);
});

test('parseSpecLines 把 HTML 拆成行', () => {
  const lines = parseSpecLines(
    '<ul><li><strong>OS:</strong> Windows 10</li><li><strong>Processor:</strong> i5</li></ul>',
  );
  assert.deepEqual(lines, ['OS: Windows 10', 'Processor: i5']);
  assert.deepEqual(parseSpecLines(''), []);
});

test('toIsoDate 覆盖中/俄/英三种写法', () => {
  assert.equal(toIsoDate('2015年5月18日'), '2015-05-18');
  assert.equal(toIsoDate('18 мая 2015'), '2015-05-18');
  assert.equal(toIsoDate('May 18, 2015'), '2015-05-18');
  assert.equal(toIsoDate(' soon'), '');
});

test('slugify 归一为可用文件名', () => {
  assert.equal(slugify("Assassin's Creed Shadows", 'x'), 'assassins-creed-shadows');
  assert.equal(slugify('全是中文', '4483'), '4483');
});

test('renderArticle 输出合法 YAML frontmatter 且图片相对引用正确', () => {
  const md = renderArticle({
    game: {
      nameCn: '巫师3：狂猎',
      nameEn: 'The Witcher 3: Wild Hunt',
      developer: 'CD PROJEKT RED',
      publisher: '',
      releaseDate: '2015-05-18',
      platforms: ['Windows'],
      genres: ['角色扮演', '开放世界'],
      pcMinimum: ['OS: Windows 10'],
      storeUrl: 'https://store.steampowered.com/app/292030/',
      tags: ['角色扮演'],
      deckLine: 'CD PROJEKT RED 开发、2015年5月18日 发售的角色扮演作品。',
      coverAlt: '封面',
    },
    images: [{ role: 'cover', file: `${config.paths.assets}/game-x/cover.webp` }],
    body: '## 概览\n\n正文。',
    slug: 'game-the-witcher-3',
  });
  assert.match(md, /^---\n/);
  assert.match(md, /title: "巫师3：狂猎"/);
  assert.match(md, /hero: '\.\.\/\.\.\/assets\/games\/game-x\/cover\.webp'/);
  assert.match(md, /releaseDate: '2015-05-18'/);
  assert.match(md, /desk: 'games'/);
  assert.match(md, /## 概览/);
  // 发行商为空时不应写出空值行。
  assert.doesNotMatch(md, /publisher: ""/);
});

test('stableStringify 与 hashGame 对键序不敏感', () => {
  assert.equal(stableStringify({ a: 1, b: 2 }), stableStringify({ b: 2, a: 1 }));
  assert.equal(hashGame({ a: 1, b: [2, 3] }), hashGame({ b: [2, 3], a: 1 }));
});

test('sanitizeText 剥离 emoji 与书名号', () => {
  assert.equal(sanitizeText('开放世界😀角色扮演'), '开放世界角色扮演');
  assert.equal(sanitizeText('见「获取途径」一节'), '见获取途径一节');
  assert.equal(sanitizeText('『来源』标注'), '来源标注');
  assert.equal(sanitizeText('🎮 游戏 👾 (有 ZWJ👨‍👩‍👧)'), '游戏 (有 ZWJ)');
  // 普通标点与英文符号不受影响。
  assert.equal(sanitizeText('Windows 10 / 64-bit, i5-8400'), 'Windows 10 / 64-bit, i5-8400');
});

test('hasForbidden 判断文本是否含禁用字符', () => {
  assert.equal(hasForbidden('有 emoji 🎮'), true);
  assert.equal(hasForbidden('书名号「x」'), true);
  assert.equal(hasForbidden('干净的中文与 English'), false);
});

test('renderArticle 清洗标题与导语中的禁用符号', () => {
  const md = renderArticle({
    game: {
      nameCn: '某游戏😀',
      nameEn: 'Some Game',
      developer: 'Studio',
      publisher: '',
      releaseDate: '2020-01-01',
      platforms: ['Windows'],
      genres: ['动作'],
      pcMinimum: [],
      storeUrl: 'https://store.steampowered.com/app/1/',
      tags: ['动作'],
      deckLine: 'Studio 开发的「动作」作品。',
      coverAlt: '封面😀',
    },
    images: [{ role: 'cover', file: `${config.paths.assets}/game-x/cover.webp` }],
    body: '## 概览\n\n正文😀。',
    slug: 'game-some-game',
  });
  assert.doesNotMatch(md, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u);
  assert.doesNotMatch(md, /[「」『』]/);
  assert.match(md, /title: "某游戏"/);
  assert.match(md, /heroAlt: "封面"/);
});

test('renderArticle 的获取途径同时给出 Steam 与源站入口', () => {
  const md = renderArticle({
    game: {
      nameCn: '无人深空',
      nameEn: "No Man's Sky",
      developer: 'Hello Games',
      publisher: '',
      releaseDate: '2016-08-12',
      platforms: ['Windows'],
      genres: ['动作'],
      pcMinimum: [],
      storeUrl: 'https://store.steampowered.com/app/275850/',
      url: 'https://byrutgame.org/997-no-mans-sky.html',
      tags: ['动作'],
      deckLine: 'Hello Games 开发、2016年8月12日 发售的动作作品。',
      coverAlt: '封面',
    },
    images: [{ role: 'cover', file: `${config.paths.assets}/game-x/cover.webp` }],
    body: '## 一句话概览\n\n正文。',
    slug: 'game-no-mans-sky',
  });
  // 顺序固定：Steam 在左，源站在右。
  assert.match(
    md,
    /\{"label":"Steam 商店页","href":"https:\/\/store\.steampowered\.com\/app\/275850\/"\},\{"label":"源站页面","href":"https:\/\/byrutgame\.org\/997-no-mans-sky\.html"\}/,
  );
  assert.doesNotMatch(md, /获取方式/);
});

test('兜底正文不含获取方式小节', () => {
  const body = fallbackBody({
    nameCn: '无人深空',
    nameEn: "No Man's Sky",
    developer: 'Hello Games',
    publisher: 'Hello Games',
    releaseDate: '2016-08-12',
    platforms: ['Windows'],
    genres: ['动作'],
    pcRecommended: ['OS: Windows 10'],
    storeLinks: [{ label: 'Steam 商店页', href: 'https://example.invalid' }],
  });
  assert.doesNotMatch(body, /获取方式|获取途径/);
  assert.match(body, /一句话概览/);
  assert.match(body, /配置需求/);
});

test('词表回写按来源分流，机翻只进待核对区', () => {
  const map = { confirmed: {}, pending: {} };
  assert.equal(absorbName(map, 'Some Game', '某游戏', 'steam'), true);
  assert.equal(map.confirmed[nameKey('Some Game')], '某游戏');
  assert.equal(absorbName(map, 'Other Game', '另一款', 'llm'), true);
  assert.equal(map.pending[nameKey('Other Game')], '另一款');
  // 机翻结果不得进入正式区，可信来源也不得落入待核对区。
  assert.equal(Object.keys(map.confirmed).length, 1);
  assert.equal(Object.keys(map.pending).length, 1);
  // 同一词条重复吸收不覆盖既有值；已有正式词条时不再写入待核对区。
  assert.equal(absorbName(map, 'Some Game', '错译', 'translator'), false);
  assert.equal(map.confirmed[nameKey('Some Game')], '某游戏');
  assert.equal(map.pending[nameKey('Some Game')], undefined);
  // literal 不入表。
  assert.equal(absorbName(map, 'X Game', 'X Game（暂无通行译名）', 'literal'), false);
});

test('公共翻译通道未配置地址时明确关闭', () => {
  const saved = process.env.COLLECTOR_TRANSLATOR_URL;
  delete process.env.COLLECTOR_TRANSLATOR_URL;
  assert.equal(translatorUrl(), '');
  process.env.COLLECTOR_TRANSLATOR_URL = '  https://api.example/get  ';
  assert.equal(translatorUrl(), 'https://api.example/get');
  if (saved === undefined) delete process.env.COLLECTOR_TRANSLATOR_URL;
  else process.env.COLLECTOR_TRANSLATOR_URL = saved;
});

test('维基条目名去掉消歧义后缀', () => {
  assert.equal(stripDisambiguationForTest('某游戏 (游戏)'), '某游戏');
  assert.equal(stripDisambiguationForTest('某游戏 (2015年游戏)'), '某游戏');
  assert.equal(stripDisambiguationForTest('某游戏'), '某游戏');
});

test('解析失败按次数入队，达到阈值转放弃', () => {
  const state = { retry: {}, abandoned: {} };
  const entry = { sourceId: '9999', appid: '4242', title: 'Broken Game' };
  // 前两次只入队，不放弃。
  assert.equal(recordFailure(state, entry, 'Steam 解析失败'), false);
  assert.equal(recordFailure(state, entry, 'Steam 解析失败'), false);
  assert.equal(state.retry['4242'].count, 2);
  assert.deepEqual(Object.keys(state.abandoned), []);
  // 第三次触发放弃并留下原因。
  assert.equal(recordFailure(state, entry, 'Steam 解析失败'), true);
  assert.equal(state.retry['4242'], undefined);
  assert.equal(state.abandoned['4242'].reason, 'Steam 解析失败');
  assert.equal(state.abandoned['4242'].count, MAX_RETRIES);
  // 成功后销账。
  clearRetry(state, { sourceId: '1', appid: '7' });
  state.retry['7'] = { count: 1 };
  clearRetry(state, { sourceId: '1', appid: '7' });
  assert.equal(state.retry['7'], undefined);
});
