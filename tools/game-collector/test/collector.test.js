// 离线单元测试：只覆盖纯解析与拼装逻辑，不触网。真实抓取链路在 CI 里验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseListPage, parseDetailPage, sourceIdFromUrl } from '../src/source.js';
import { parseSpecLines, toIsoDate } from '../src/steam.js';
import { renderArticle, slugify } from '../src/article.js';
import { hashGame, stableStringify } from '../src/state.js';
import { config } from '../src/config.js';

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
