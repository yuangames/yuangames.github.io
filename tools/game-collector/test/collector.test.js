// 离线单元测试：只覆盖纯解析与拼装逻辑，不触网。真实抓取链路在 CI 里验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  collectTopCandidates,
  collectCandidates,
  parseListPage,
  parseTopPage,
  parseDetailPage,
  sourceIdFromUrl,
} from '../src/source.js';
import { isReleasedPcGame, logoCandidatesFor, parseLanguages, parseSpecLines, resolve, toIsoDate } from '../src/steam.js';
import { parseRequirements } from '../src/requirements.js';
import { buildImageCandidates, fetchImages, GalleryError } from '../src/images.js';
import { renderArticle, slugify, writeArticle } from '../src/article.js';
import { hashGame, stableStringify, migrateState, loadState, saveState } from '../src/state.js';import { config } from '../src/config.js';
import { sanitizeText, hasForbidden } from '../src/sanitize.js';
import { downloadBuffer } from '../src/http.js';
import { absorbName, nameKey } from '../src/namemap.js';
import { translateFromService, translatorUrl, translateDescriptionParagraphs } from '../src/translate.js';
import { stripDisambiguationForTest } from '../src/wiki.js';
import { prepareDailyCandidates, publish, recordFailure, clearRetry, resolveGame, runDaily, MAX_RETRIES } from '../src/index.js';
import { buildCandidateReport, loadWhitelist, parseWhitelist, renderCandidateReport } from '../src/selection.js';
import { requiredGameReasons } from '../src/backfill.js';
import { isHorrorGenre } from '../src/quality.js';

test('采集器所有模块均可离线导入且不启动采集', async () => {
  const sourceDir = path.dirname(fileURLToPath(new URL('../src/index.js', import.meta.url)));
  for (const name of (await fs.readdir(sourceDir)).filter((name) => name.endsWith('.js')).sort()) {
    await import(new URL(`../src/${name}`, import.meta.url).href);
  }
});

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

test('parseTopPage 只取全部时间榜并保留榜单序号与体积', () => {
  const entries = parseTopPage(`
    <div class="cat-panes">
      <div class="cat-pane" data-tab-key="top"><div class="cat-list">
        <article class="short_item"><div class="short_img"><span class="short_size">8 ГБ</span></div>
          <h3 class="short_title"><a href="/1-top-game.html">Top Game</a></h3>
          <span class="short_year">2020</span><span class="downloads">2 000</span></article>
        <article class="short_item"><div class="short_img"><span class="short_size">900 МБ</span></div>
          <h3 class="short_title"><a href="/2-small-game.html">Small Game</a></h3></article>
      </div></div>
      <div class="cat-pane" data-tab-key="rising"><div class="cat-list">
        <article class="short_item"><h3 class="short_title"><a href="/3-rising.html">Rising</a></h3></article>
      </div></div>
    </div>`);
  assert.deepEqual(
    entries.map(({ sourceId, topRank, sizeText }) => ({ sourceId, topRank, sizeText })),
    [
      { sourceId: '1', topRank: 1, sizeText: '8 ГБ' },
      { sourceId: '2', topRank: 2, sizeText: '900 МБ' },
    ],
  );
});

test('collectTopCandidates 跟随 AJAX 分页并稳定补齐前 250 名', async () => {
  const item = (id) => `<article class="short_item"><h3 class="short_title"><a href="/${id}-game.html">Game ${id}</a></h3></article>`;
  const first = `<div class="cat-pane" data-tab-key="top">${item(1)}
    <div class="cat-more" data-cat="230" data-tab="3" data-v="123">
      <button data-page="2"></button><button data-page="3"></button>
    </div></div>`;
  const calls = [];
  const entries = await collectTopCandidates({
    fetchPage: async (url) => {
      calls.push(url);
      if (url.endsWith('/top-torrent-games/')) return first;
      const page = Number(new URL(url).searchParams.get('page'));
      return page === 2 ? item(2) : page === 3 ? item(3) : '';
    },
  });
  assert.deepEqual(entries.map((entry) => [entry.sourceId, entry.topRank]), [['1', 1], ['2', 2], ['3', 3]]);
  assert.equal(calls.length, 4);
  assert.match(calls[1], /mod=taby_kategorij&cat=230&tab=3&v=123&page=2/);
  assert.match(calls[2], /page=3/);
});

test('TOP 250 不被首屏导航按钮截断且重复项不占排名', async () => {
  const item = (id) => `<article class="short_item"><h3 class="short_title"><a href="/${id}-game.html">Game ${id}</a></h3></article>`;
  const first = `<div class="cat-pane" data-tab-key="top">${item(1)}${item(1)}
    <div class="cat-more" data-cat="230" data-tab="3" data-v="123"><button data-page="2"></button></div></div>`;
  const entries = await collectTopCandidates({
    fetchPage: async (url) => {
      if (url.endsWith('/top-torrent-games/')) return first;
      const page = Number(new URL(url).searchParams.get('page'));
      return page === 2 ? `${item(2)}${item(3)}` : page === 3 ? item(4) : '';
    },
  });
  assert.deepEqual(entries.map((entry) => [entry.sourceId, entry.topRank]), [['1', 1], ['2', 2], ['3', 3], ['4', 4]]);
});

test('collectTopCandidates 首屏加 AJAX 最多取前 250 条', async () => {
  const item = (id) => `<article class="short_item"><h3 class="short_title"><a href="/${id}-game.html">Game ${id}</a></h3></article>`;
  const firstIds = Array.from({ length: 32 }, (_, index) => index + 1);
  const first = `<div class="cat-pane" data-tab-key="top">${firstIds.map(item).join('')}
    <div class="cat-more" data-cat="230" data-tab="3" data-v="123">
      ${Array.from({ length: 8 }, (_, index) => `<button data-page="${index + 2}"></button>`).join('')}
    </div></div>`;
  const calls = [];
  const entries = await collectTopCandidates({
    fetchPage: async (url) => {
      calls.push(url);
      if (url.endsWith('/top-torrent-games/')) return first;
      const page = Number(new URL(url).searchParams.get('page'));
      const start = (page - 1) * 32 + 1;
      return Array.from({ length: 32 }, (_, index) => item(start + index)).join('');
    },
  });
  assert.equal(entries.length, 250);
  assert.equal(entries[0].topRank, 1);
  assert.equal(entries[249].topRank, 250);
  assert.equal(calls.length, 8);
  assert.equal(calls.some((url) => url.includes('page=9')), false);
});

test('每日列表扫描完整读取配置窗口内的每一页并合并去重', async () => {
  const item = (id) => `<article class="short_item"><h3 class="short_title"><a href="/${id}-game.html">Game ${id}</a></h3></article>`;
  const calls = [];
  const entries = await collectCandidates({
    pages: 3,
    fetchPage: async (url) => {
      calls.push(url);
      return `${item(1)}${item(calls.length)}`;
    },
  });
  assert.deepEqual(calls, [
    'https://byrutgame.org/',
    'https://byrutgame.org/page/2/',
    'https://byrutgame.org/page/3/',
  ]);
  assert.deepEqual(entries.map((entry) => entry.sourceId), ['1', '2', '3']);
});

test('不限页扫描：一直翻到空页，并按游戏名或 ID 去重', async () => {
  const item = (id, title) => `<article class="short_item"><h3 class="short_title"><a href="/${id}-game.html">${title}</a></h3></article>`;
  const calls = [];
  const entries = await collectCandidates({
    pages: 0,
    fetchPage: async (url) => {
      calls.push(url);
      if (url.endsWith('byrutgame.org/')) return `${item(1, 'First Game')}${item(2, 'New Game')}`;
      const page = Number(new URL(url).pathname.match(/page\/(\d+)/)[1]);
      if (page === 2) return `${item(2, 'New Game')}${item(3, 'Old Game')}`;
      if (page === 3) return `${item(3, 'Old Game')}`;
      return '';
    },
  });
  assert.equal(calls.length, 4);
  assert.deepEqual(entries.map((entry) => entry.sourceId), ['1', '2', '3']);
});

test('不限页扫描：翻过最后一页的 404 视为正常结束', async () => {
  const item = '<article class="short_item"><h3 class="short_title"><a href="/1-game.html">Game</a></h3></article>';
  const entries = await collectCandidates({
    pages: 0,
    fetchPage: async (url) => {
      if (url.endsWith('/page/2/')) throw Object.assign(new Error('HTTP 404'), { status: 404 });
      return item;
    },
  });
  assert.deepEqual(entries.map((entry) => entry.sourceId), ['1']);
});

test('列表任一分页失败时明确失败，不把部分扫描当作完整结果', async () => {
  const item = '<article class="short_item"><h3 class="short_title"><a href="/1-game.html">Game</a></h3></article>';
  await assert.rejects(collectCandidates({
    pages: 2,
    fetchPage: async (url) => {
      if (url.endsWith('/page/2/')) throw new Error('offline page');
      return item;
    },
  }), /offline page/);
});

test('sourceIdFromUrl 认得详情页，拒绝栏目路径', () => {
  assert.equal(sourceIdFromUrl('https://byrutgame.org/4483-the-witcher-3.html'), '4483');
  assert.equal(sourceIdFromUrl('https://byrutgame.org/open-world/'), null);
});

test('parseDetailPage 只取 game_desc，保留段落并清理广告与下载引导', () => {
  const detail = parseDetailPage(`
    <html><body>
      <div class="full-story"><p>其他正文不得进入简介</p></div>
      <div class="game_desc">
        <p>第一段：游戏发生在开放世界。</p>
        <div class="ad">Реклама</div>
        <p>第二段：玩家可以探索遗迹。</p>
        <p>Режим Download Manager входит в состав игры.</p>
        <button type="button">Скачать</button>
        <p>Скачать игру по ссылке</p>
        <p><a href="/download.torrent">Скачать торрент</a></p>
      </div>
    </body></html>`,
  );
  assert.equal(detail.title, '');
  assert.deepEqual(detail.descriptionParagraphs, [
    '第一段：游戏发生在开放世界。',
    '第二段：玩家可以探索遗迹。',
    'Режим Download Manager входит в состав игры.',
  ]);
  assert.equal(detail.descriptionError, '');
});

test('parseDetailPage 的 game_desc 用 br 保留换行段落', () => {
  const detail = parseDetailPage('<div class="game_desc"><p>第一行<br><br>第二行</p></div>');
  assert.deepEqual(detail.descriptionParagraphs, ['第一行', '第二行']);
  assert.equal(detail.descriptionError, '');
});

test('parseDetailPage 缺少 game_desc 时明确标记简介缺失', () => {
  const detail = parseDetailPage('<div class="full-story"><p>其他正文</p></div>');
  assert.deepEqual(detail.descriptionParagraphs, []);
  assert.equal(detail.descriptionError, 'missing-game-desc');
});

test('parseDetailPage 拒绝简介中的磁力、破解与激活内容', () => {
  const detail = parseDetailPage(`
    <div class="game_desc">
      <p>正常简介段落。</p>
      <p>Инструкция: отключите антивирус и активируйте игру ключом.</p>
    </div>`);
  assert.deepEqual(detail.descriptionParagraphs, []);
  assert.equal(detail.descriptionError, 'forbidden-content');
});

test('parseDetailPage 不把 активно 误判为激活内容，但仍拒绝真实禁忌', () => {
  const normal = parseDetailPage(`
    <div class="game_desc">
      <p>Игроки активно развивают поселение и исследуют новые территории.</p>
    </div>`);
  assert.deepEqual(normal.descriptionParagraphs, ['Игроки активно развивают поселение и исследуют новые территории.']);
  assert.equal(normal.descriptionError, '');

  for (const text of [
    'Инструкция: активируйте игру ключом.',
    'Активация обходится без лицензии.',
    'Скачать торрент по ссылке.',
    'Взломанная версия без активации.',
  ]) {
    const rejected = parseDetailPage(`<div class="game_desc"><p>${text}</p></div>`);
    assert.deepEqual(rejected.descriptionParagraphs, []);
    assert.ok(['forbidden-content', 'empty-game-desc'].includes(rejected.descriptionError));
  }
});

test('parseDetailPage 区分封面、四张以上原图截图与 Logo', () => {
  const detail = parseDetailPage(`
    <div class="game-window__body"><img src="//img.byrutgame.org/uploads/cover.webp"></div>
    <div class="full-story"><img src="/uploads/body.webp"></div>
    <h2>Скриншоты из игры</h2>
    <a href="https://img.byrutgame.org/uploads/shot-1.webp"><img src="https://img.byrutgame.org/uploads/thumbs/shot-1.webp"></a>
    <a href="https://img.byrutgame.org/uploads/shot-2.webp"><img src="/uploads/shot-2.webp"></a>
    <a href="/uploads/shot-3.webp"><img data-src="//img.byrutgame.org/uploads/thumbs/shot-3.webp"></a>
    <img src="/uploads/logo.webp" alt="Логотип Example">
    <img src="/uploads/shot-2.webp" alt="重复截图">`);
  assert.equal(detail.cover, 'https://img.byrutgame.org/uploads/cover.webp');
  assert.deepEqual(detail.screenshots, [
    'https://img.byrutgame.org/uploads/shot-1.webp',
    'https://img.byrutgame.org/uploads/shot-2.webp',
    'https://img.byrutgame.org/uploads/shot-3.webp',
  ]);
  assert.equal(detail.logo, 'https://byrutgame.org/uploads/logo.webp');
});

test('parseDetailPage 兼容新版 poster 与 scrblock，排除推荐位链接图片', () => {
  const detail = parseDetailPage(`
    <article class="main_content">
      <div class="poster-imgbox"><img src="https://img.byrutgame.org/uploads/cover.webp" data-thumb="https://img.byrutgame.org/uploads/thumbs/cover.webp"></div>
      <div class="scrblock">
        <a href="/uploads/shot-1.webp" data-lightbox="game-screenshots"><img src="https://img.byrutgame.org/uploads/thumbs/shot-1.webp"></a>
        <a href="/uploads/shot-2.webp"><img src="https://img.byrutgame.org/uploads/thumbs/shot-2.webp"></a>
      </div>
      <img src="/uploads/logo.webp" alt="Логотип Example">
      <a href="/other-game.html"><img src="/uploads/related.webp"></a>
      <a href="/"><img src="/uploads/non-image-link.webp"></a>
    </article>`);
  assert.equal(detail.cover, 'https://img.byrutgame.org/uploads/cover.webp');
  assert.deepEqual(detail.screenshots, [
    'https://img.byrutgame.org/uploads/shot-1.webp',
    'https://img.byrutgame.org/uploads/shot-2.webp',
  ]);
  assert.equal(detail.logo, 'https://byrutgame.org/uploads/logo.webp');
});

test('parseDetailPage 保留来源站版本、更新时间、开发商与当前详情 URL', () => {
  const detail = parseDetailPage(`
    <head><link rel="canonical" href="https://byrutgame.org/4483-current.html"></head>
    <div class="game_details">
      <h1>The Witcher 3: Wild Hunt - Remastered</h1>
      <div class="subhnamever js-ver">v 5.02 [Новая версия]</div>
      <ul class="ul-details">
        <li><span class="dateym">18 мая 2015</span></li>
        <li><span class="ul-details__label">Разработчик:</span> CD PROJEKT RED</li>
        <li><span class="ul-details__label">Издатель:</span> CD PROJEKT RED</li>
      </ul>
      <div class="tquote">Обновлено - <time datetime="2026-11-27T15:12:50+03:00">27 ноября 2026, 15:12</time></div>
    </div>`, 'https://byrutgame.org/4483-old.html');
  assert.equal(detail.sourceVersion, 'v 5.02 [Новая версия]');
  assert.equal(detail.sourceUpdatedAt, '27 ноября 2026, 15:12');
  assert.equal(detail.developer, 'CD PROJEKT RED');
  assert.equal(detail.publisher, 'CD PROJEKT RED');
  assert.equal(detail.url, 'https://byrutgame.org/4483-current.html');
});

test('parseDetailPage 提取全部下载规格与发售排除信号', () => {
  const detail = parseDetailPage(`
    <h1>Example</h1><span class="dateym">19 нояб. 2026</span>
    <span class="subver">Ранний доступ на русском языке</span>
    <span class="hv-badge" data-info="Неофициальный порт с эмулятором">PORT</span>
    <a class="itemdown_games">Скачать .torrent<span class="itemdown_size">7.99 ГБ</span></a>
    <a class="itemdown_nottorent1" data-size="7.99 ГБ">Скачать БЕЗ торрента</a>
    <fieldset id="other_repacks">
      <span class="dist_size">8 ГБ</span><span class="dist_size">16 384 МБ</span>
    </fieldset>
    <div data-size="100 ГБ">与下载规格无关</div>`);
  assert.deepEqual(detail.downloadSizes, ['7.99 ГБ', '8 ГБ', '16 384 МБ']);
  assert.equal(detail.releaseText, '19 нояб. 2026');
  assert.equal(detail.earlyAccess, true);
  assert.equal(detail.unofficialPort, true);
});

test('来源站仅提取明确的语言分类与配置事实，不从 Repack 描述推断语言', () => {
  const detail = parseDetailPage(`
    <h1>Example</h1>
    <span class="subver">Repack by R.G. Mechanics</span>
    <ul class="ul-details">
      <li><span class="ul-details__label">Язык интерфейса:</span> Русский, Английский</li>
      <li><span class="ul-details__label">Язык озвучки:</span> Русский</li>
      <li><span class="ul-details__label">Язык субтитров:</span> Английский</li>
    </ul><p>Русский язык озвучки в этом Repack</p>`);
  assert.deepEqual(detail.languages, {
    interface: ['Русский', 'Английский'], audio: ['Русский'], subtitles: ['Английский'], source: 'byrutgame',
  });
});

test('来源站最低与推荐配置分别解析，缺失时不从另一组补字段', () => {
  const detail = parseDetailPage(`
    <h1>Example</h1><section class="sysreq">
      <h3>Минимальные системные требования</h3><div>
        <dt>ОС:</dt><dd>Windows 10</dd><dt>Процессор:</dt><dd>i5</dd>
        <dt>Оперативная память:</dt><dd>8 ГБ</dd><dt>Видеокарта:</dt><dd>GTX 960</dd>
        <dt>Место на диске:</dt><dd>40 ГБ</dd><dt>DirectX:</dt><dd>11</dd>
      </div>
      <h3>Рекомендуемые системные требования</h3><div>
        <dt>ОС:</dt><dd>Windows 11</dd><dt>Процессор:</dt><dd>i7</dd>
      </div>
    </section>`);
  assert.equal(detail.pcMinimum.os, 'Windows 10');
  assert.equal(detail.pcMinimum.memory, '8 ГБ');
  assert.equal(detail.pcMinimum.directx, '11');
  assert.equal(detail.pcMinimum.source, 'byrutgame');
  assert.equal(detail.pcRecommended.os, 'Windows 11');
  assert.equal(detail.pcRecommended.processor, 'i7');
  assert.equal(detail.pcRecommended.memory, '');
  assert.equal(detail.pcRecommended.source, 'byrutgame');
});

test('parseDetailPage 不把原生无模拟器移植误判为非官方内容', () => {
  const detail = parseDetailPage(`
    <h1>Native Port</h1>
    <span class="hv-badge" data-info="Нативный порт с консоли, без эмулятора">PORT</span>`);
  assert.equal(detail.unofficialPort, false);
  assert.equal(parseDetailPage('<h1>Unofficial</h1><span class="subver">Неофициальный порт с эмулятором</span>').unofficialPort, true);
});

test('parseSpecLines 把 HTML 拆成行', () => {
  const lines = parseSpecLines(
    '<ul><li><strong>OS:</strong> Windows 10</li><li><strong>Processor:</strong> i5</li></ul>',
  );
  assert.deepEqual(lines, ['OS: Windows 10', 'Processor: i5']);
  assert.deepEqual(parseSpecLines(''), []);
});

test('Steam 配置统一为字段对象并保留同组 DirectX 与附注', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ 1: { success: true, data: {
    steam_appid: 1, name: '游戏', release_date: { date: '2020-01-01' }, platforms: { windows: true },
    pc_requirements: {
      minimum: '<ul><li><strong>OS:</strong> Windows 10</li><li><strong>Processor:</strong> i5</li><li><strong>Memory:</strong> 8 GB RAM</li><li><strong>Graphics:</strong> GTX 960</li><li><strong>Storage:</strong> 40 GB</li><li><strong>DirectX:</strong> Version 11</li></ul>',
      recommended: '<ul><li><strong>OS:</strong> Windows 11</li><li><strong>Processor:</strong> i7</li></ul>',
    },
  } } }));
  const game = await resolve({ appid: '1', title: '游戏' });
  assert.deepEqual(game.pcMinimum, {
    os: 'Windows 10', processor: 'i5', memory: '8 GB RAM', graphics: 'GTX 960', storage: '40 GB',
    directx: 'Version 11', notes: '', source: 'steam',
  });
  assert.equal(game.pcRecommended.os, 'Windows 11');
  assert.equal(game.pcRecommended.processor, 'i7');
  assert.equal(game.pcRecommended.memory, '');
});

test('toIsoDate 覆盖中/俄/英三种写法', () => {
  assert.equal(toIsoDate('2015年5月18日'), '2015-05-18');
  assert.equal(toIsoDate('2015 年 5 月 18 日'), '2015-05-18');
  assert.equal(toIsoDate('18 мая 2015'), '2015-05-18');
  assert.equal(toIsoDate('19 нояб. 2027'), '2027-11-19');
  assert.equal(toIsoDate('May 18, 2015'), '2015-05-18');
  assert.equal(toIsoDate('2015-05-18'), '2015-05-18');
  assert.equal(toIsoDate(' soon'), '');
});

test('Steam 解析保留官方英文名中的冒号与重制版后缀', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    if (String(url).includes('appreviews')) {
      return new Response(JSON.stringify({ success: 1, query_summary: { total_positive: 90, total_negative: 10 } }));
    }
    assert.match(String(url), /appdetails\?appids=292030/);
    return new Response(JSON.stringify({
      292030: {
        success: true,
        data: {
          steam_appid: 292030,
          name: '巫师3：狂猎 — 重制版',
          release_date: { date: '2015 年 5 月 18 日' },
          developers: ['CD PROJEKT RED'],
          publishers: ['CD PROJEKT RED'],
          genres: [{ description: '角色扮演' }],
          platforms: { windows: true },
          screenshots: Array.from({ length: 6 }, (_, index) => ({ path_full: `https://cdn.cloudflare.steamstatic.com/steam/apps/292030/shot-${index + 1}.jpg` })),
        },
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const game = await resolve({ appid: '292030', title: 'The Witcher 3: Wild Hunt - Remastered' });
  assert.equal(game.nameCn, '巫师3：狂猎 — 重制版');
  assert.equal(game.nameEn, 'The Witcher 3: Wild Hunt - Remastered');
  assert.equal(game.releaseDate, '2015-05-18');
  assert.equal(game.screenshots.length, 4);
  assert.match(game.screenshots[3], /shot-4\.jpg$/);
  assert.deepEqual(logoCandidatesFor('292030'), ['https://cdn.cloudflare.steamstatic.com/steam/apps/292030/logo.png']);
});

test('Steam Metacritic 仅保留有效分数，缺失或 0 分为空且不阻断解析', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let data = {
    steam_appid: 1, name: '游戏', release_date: { date: '2020-01-01' },
    platforms: { windows: true }, metacritic: { score: 0 },
  };
  globalThis.fetch = async () => new Response(JSON.stringify({ 1: { success: true, data } }));
  assert.equal((await resolve({ appid: '1', title: '游戏' })).criticRating, undefined);
  data = { ...data, metacritic: { score: 92 } };
  assert.equal((await resolve({ appid: '1', title: '游戏' })).criticRating, 92);
});

test('Steam 配置解析接受操作系统标签后的星号脚注', () => {
  const parsed = parseRequirements('<ul><li><strong>操作系统 *:</strong> Windows 10</li><li><strong>处理器:</strong> CPU</li><li><strong>内存:</strong> 8 GB</li><li><strong>显卡:</strong> GPU</li><li><strong>存储空间:</strong> 10 GB</li></ul>', 'steam');
  assert.equal(parsed.os, 'Windows 10');
});

test('Steam 严格 appid 模式失败后不得改用名称搜索', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('/api/appdetails')) return new Response(JSON.stringify({ 123: { success: false } }));
    if (url.includes('/api/storesearch')) return new Response(JSON.stringify({ items: [{ id: 999 }] }));
    throw new Error(`unexpected request: ${url}`);
  };
  assert.equal(await resolve({ appid: '123', title: 'Example' }, { strictAppid: true }), null);
  assert.equal(calls.some((url) => url.includes('/api/storesearch')), false);
});

test('Steam 好评率按评价汇总计算，缺失时保持待审信号且不借用 Metacritic', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const data = {
    steam_appid: 1, name: '游戏', release_date: { date: '2020-01-01' }, platforms: { windows: true },
    metacritic: { score: 90 },
  };
  let summary = undefined;
  globalThis.fetch = async (url) => {
    const payload = String(url).includes('appreviews')
      ? { success: 1, query_summary: summary }
      : { 1: { success: true, data } };
    return new Response(JSON.stringify(payload));
  };
  let game = await resolve({ appid: '1', title: '游戏' });
  assert.equal(game.steamRating, undefined);
  assert.equal(game.steamReviewCount, undefined);
  summary = { total_positive: 90, total_negative: 10, total_reviews: 100 };
  game = await resolve({ appid: '1', title: '游戏' });
  assert.equal(game.steamRating, 90);
  assert.equal(game.steamReviewCount, 100);
});

test('Steam 语言表按界面、配音、字幕分类并忽略不支持与仅英语附注', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ 1: { success: true, data: {
    steam_appid: 1, name: '游戏', release_date: { date: '2020-01-01' }, platforms: { windows: true },
    languages: `<div><strong>*</strong>具有完整音频支持的语言</div><ul>
      <li><b>简体中文</b><ul><li>普通话配音</li></ul></li>
      <li><b>英语</b><ul><li>不支持配音</li></ul></li>
      <li><b>俄语</b><ul><li>仅界面与字幕</li></ul></li>
      <li><b>日语</b><ul><li>字幕</li></ul></li>
    </ul>`,
  } } }));
  const game = await resolve({ appid: '1', title: '游戏' });
  assert.deepEqual(game.languages, {
    interface: ['简体中文', '英语', '俄语', '日语'], audio: ['简体中文'], subtitles: ['简体中文', '英语', '俄语', '日语'], source: 'steam',
  });
});

test('Steam 当前 appdetails 的 supported_languages 字段仍解析为三类语言', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    if (String(url).includes('appreviews')) return new Response(JSON.stringify({ success: 1, query_summary: { total_positive: 90, total_negative: 10 } }));
    return new Response(JSON.stringify({ 1: { success: true, data: {
      steam_appid: 1, name: '游戏', release_date: { date: '2020-01-01' }, platforms: { windows: true },
      supported_languages: '<table><tr><td>简体中文</td><td>✔</td><td>✔</td><td>✔</td></tr><tr><td>英语</td><td>✔</td><td>—</td><td>✔</td></tr></table>',
    } } }));
  };
  const game = await resolve({ appid: '1', title: '游戏' });
  assert.deepEqual(game.languages, {
    interface: ['简体中文', '英语'], audio: ['简体中文'], subtitles: ['简体中文', '英语'], source: 'steam',
  });
});

test('Steam 评价接口返回 HTML 时从官方商店页内嵌汇总补齐好评率与评价数', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    if (String(url).includes('appreviews')) return new Response('<html>Welcome to Steam</html>', { headers: { 'Content-Type': 'text/html' } });
    if (String(url).includes('/app/1/')) {
      const props = JSON.stringify({ summary_num_positive_reviews: 90, summary_num_reviews: 100 });
      return new Response(`<div data-featuretarget="appreviews" data-props="${props.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></div>`);
    }
    return new Response(JSON.stringify({ 1: { success: true, data: {
      steam_appid: 1, name: '游戏', release_date: { date: '2020-01-01' }, platforms: { windows: true },
    } } }));
  };
  const game = await resolve({ appid: '1', title: '游戏' });
  assert.equal(game.steamRating, 90);
  assert.equal(game.steamReviewCount, 100);
});

test('Steam 纯文本语言列表识别完整音频附注并保留无配音游戏', () => {
  assert.deepEqual(parseLanguages('英语<strong>*</strong><br><strong>*</strong>具有完全音频支持的语言'), {
    interface: ['英语'], audio: ['英语'], subtitles: ['英语'], source: 'steam',
  });
  assert.deepEqual(parseLanguages('简体中文<br>英语<br>俄语'), {
    interface: ['简体中文', '英语', '俄语'], audio: [], subtitles: ['简体中文', '英语', '俄语'], source: 'steam',
  });
});

test('Steam 语言支持表格按三列勾选状态分类', () => {
  const languages = parseLanguages(`<table>
    <tr><th>语言</th><th>界面</th><th>配音</th><th>字幕</th></tr>
    <tr><td>简体中文</td><td>✔</td><td>✔</td><td>✔</td></tr>
    <tr><td>英语</td><td>✔</td><td>—</td><td>✔</td></tr>
    <tr><td>日语</td><td>—</td><td>—</td><td>✔</td></tr>
  </table>`);
  assert.deepEqual(languages.interface, ['简体中文', '英语']);
  assert.deepEqual(languages.audio, ['简体中文']);
  assert.deepEqual(languages.subtitles, ['简体中文', '英语', '日语']);
});

test('Steam 资料只允许已发售 PC，缺失日期或未来日期均不发布', () => {
  assert.equal(isReleasedPcGame({ platforms: ['Windows'], releaseDate: '2020-01-01' }, '2026-11-28'), true);
  assert.equal(isReleasedPcGame({ platforms: ['Windows'], releaseDate: '2027-01-01' }, '2026-11-28'), false);
  assert.equal(isReleasedPcGame({ platforms: ['macOS'], releaseDate: '2020-01-01' }, '2026-11-28'), false);
  assert.equal(isReleasedPcGame({ platforms: ['Windows'], releaseDate: '' }, '2026-11-28'), false);
});

test('六图候选按角色保持 byrutgame 优先、Steam 兜底', () => {
  const candidates = buildImageCandidates({
    appid: '292030', cover: 'https://img.byrutgame.org/list.webp',
    detail: {
      cover: 'https://img.byrutgame.org/cover.webp', logo: 'https://img.byrutgame.org/logo.webp',
      screenshots: Array.from({ length: 5 }, (_, i) => `https://img.byrutgame.org/shot-${i + 1}.webp`),
    },
    coverCandidates: ['https://cdn.cloudflare.steamstatic.com/steam/apps/292030/library_hero.jpg'],
    screenshots: Array.from({ length: 5 }, (_, i) => `https://cdn.cloudflare.steamstatic.com/steam/apps/292030/steam-${i + 1}.jpg`),
  });
  assert.deepEqual(candidates.map((group) => group.role), ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo']);
  assert.deepEqual(candidates[0].urls.slice(0, 3), [
    'https://img.byrutgame.org/cover.webp', 'https://img.byrutgame.org/list.webp',
    'https://cdn.cloudflare.steamstatic.com/steam/apps/292030/library_hero.jpg',
  ]);
  assert.deepEqual(candidates[1].urls, [
    'https://img.byrutgame.org/shot-1.webp', 'https://cdn.cloudflare.steamstatic.com/steam/apps/292030/steam-1.jpg',
  ]);
  assert.deepEqual(candidates[5].urls.slice(0, 2), [
    'https://img.byrutgame.org/logo.webp', 'https://cdn.cloudflare.steamstatic.com/steam/apps/292030/logo.png',
  ]);
  assert.ok(candidates[1].urls.includes('https://img.byrutgame.org/shot-5.webp') === false);
});

test('文章写入或提交失败时保留旧稿并清理同目录临时文件', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-article-'));
  const savedArticles = config.paths.articles;
  config.paths.articles = dir;
  t.after(async () => {
    config.paths.articles = savedArticles;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const file = path.join(dir, 'game-test.md');
  await fs.writeFile(file, '旧文章', 'utf8');
  for (const stage of ['write', 'rename']) {
    const fail = async () => { throw Object.assign(new Error(`${stage} disk full`), { code: 'ENOSPC' }); };
    const options = stage === 'write'
      ? { writeFile: async (...args) => { await fs.writeFile(...args); await fail(); } }
      : { rename: fail };
    await assert.rejects(writeArticle('game-test', '新文章', options), new RegExp(`${stage} disk full`));
    assert.equal(await fs.readFile(file, 'utf8'), '旧文章');
    assert.deepEqual(await fs.readdir(dir), ['game-test.md']);
  }
});

test('slugify 归一为可用文件名', () => {
  assert.equal(slugify("Assassin's Creed Shadows", 'x'), 'assassins-creed-shadows');
  assert.equal(slugify('全是中文', '4483'), '4483');
});

const galleryImages = (slug) => ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo']
  .map((role) => ({
    role,
    file: path.join(config.paths.assets, `game-${slug}`, `${role}.webp`),
    source: role === 'logo' ? 'steam' : 'byrutgame',
  }));

const completeGame = (overrides = {}) => ({
  appid: '292030', sourceId: '4483', nameCn: '巫师3', nameEn: 'Witcher', nameSource: 'steam',
  descriptionStatus: 'ready', descriptionParagraphs: ['玩家探索开放世界。'],
  descriptionSourceUrl: 'https://byrutgame.org/4483-the-witcher-3.html',
  sourceUrl: 'https://byrutgame.org/4483-the-witcher-3.html',
  url: 'https://byrutgame.org/4483-the-witcher-3.html',
  coverAlt: '巫师3封面', deckLine: '开发商发行商发布的动作游戏。',
  developer: 'Studio', publisher: 'Publisher', releaseDate: '2015-05-18',
  sourceVersion: 'v1', sourceUpdatedAt: '2026-01-01', genres: ['动作'], platforms: ['PC'],
  storeUrl: 'https://store.steampowered.com/app/292030/',
  steamRating: 90, steamReviewCount: 100,
  languages: { interface: ['简体中文'], audio: [], subtitles: ['简体中文'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' },
  pcMinimum: { os: 'Windows 10', processor: 'i5', memory: '8 GB', graphics: 'GTX', storage: '40 GB', source: 'steam' },
  pcRecommended: { os: 'Windows 10', processor: 'i7', memory: '16 GB', graphics: 'RTX', storage: '40 GB', source: 'steam' },
  detail: {
    cover: 'https://img.byrutgame.org/cover.jpg',
    screenshots: [1, 2, 3, 4].map((n) => `https://img.byrutgame.org/shot-${n}.jpg`),
    logo: 'https://img.byrutgame.org/logo.png',
  },
  ...overrides,
});

test('恐怖类型不收录：中英文标签均跳过', () => {
  assert.equal(isHorrorGenre(['恐怖']), true);
  assert.equal(isHorrorGenre(['Horror']), true);
  assert.equal(isHorrorGenre(['动作', 'Horror']), true);
  assert.equal(isHorrorGenre(['动作', '冒险']), false);
  assert.equal(isHorrorGenre(undefined), false);
});

test('发布硬门只保留 appid、来源 id、标题与来源 URL', async () => {
  const game = completeGame({ criticRating: null });
  assert.deepEqual(requiredGameReasons(game), []);
  const cases = [
    ['appid', '', 'appid'], ['appid', '0', 'appid'],
    ['sourceId', '', 'source-id'], ['sourceId', '0', 'source-id'],
    ['nameCn', '', 'name'], ['sourceUrl', '', 'source-url'],
  ];
  for (const [field, value, code] of cases) {
    const invalid = { ...game, [field]: value };
    if (code === 'name') invalid.nameEn = '';
    if (code === 'source-url') { invalid.url = ''; invalid.storeUrl = ''; }
    assert.ok(requiredGameReasons(invalid).includes(code), field);
    const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
    assert.equal(await publish(invalid, state, new Set(), true, { confirmed: {}, pending: {} }), false, field);
    assert.ok(state.retry[String(invalid.appid ?? invalid.sourceId)].reason.includes(code), `${field} 必须进入实际发布门`);
  }
  // 评分、语言、简介等资料缺失不再阻断：这些字段由文章按需省略。
  assert.deepEqual(requiredGameReasons({
    appid: '1', sourceId: '1', nameCn: '游戏', sourceUrl: 'https://byrutgame.org/1-game.html',
    descriptionStatus: 'pending-review', steamRating: 0, languages: {},
  }), []);
});

async function publicationFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-publish-'));
  const savedArticles = config.paths.articles;
  const savedAssets = config.paths.assets;
  config.paths.articles = path.join(root, 'articles');
  config.paths.assets = path.join(root, 'assets', 'games');
  t.after(async () => {
    config.paths.articles = savedArticles;
    config.paths.assets = savedAssets;
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.mkdir(config.paths.articles, { recursive: true });
  const slug = 'game-test';
  const file = path.join(config.paths.articles, `${slug}.md`);
  const imageDir = path.join(config.paths.assets, slug);
  await fs.mkdir(imageDir, { recursive: true });
  await fs.writeFile(file, '旧文章', 'utf8');
  await fs.writeFile(path.join(imageDir, 'cover.webp'), 'old-cover');
  const game = completeGame({ version: 'new' });
  const state = {
    games: { '292030': { slug, hash: hashGame({ ...game, version: 'old' }), postedAt: '2020-01-02', file, sourceId: '4483' } },
    retry: {}, abandoned: {}, aliases: { '4483': '292030' },
  };
  const opaque = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#456789' } }).jpeg().toBuffer();
  const logo = await sharp({ create: { width: 400, height: 180, channels: 4, background: { r: 12, g: 34, b: 56, alpha: 0.4 } } }).png().toBuffer();
  const imageOptions = {
    assetsDir: config.paths.assets,
    deferCommit: true,
    download: async (url) => url.endsWith('.png') ? logo : opaque,
  };
  return { slug, file, imageDir, game, state, imageOptions };
}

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
    images: galleryImages('x'),
    body: '## 概览\n\n正文。',
    slug: 'game-the-witcher-3',
  });
  assert.match(md, /^---\n/);
  assert.match(md, /title: "巫师3：狂猎"/);
  assert.match(md, /hero: '\.\.\/\.\.\/assets\/games\/game-x\/cover\.webp'/);
  assert.match(md, /releaseDate: '2015-05-18'/);
  assert.match(md, /desk: 'games'/);
  assert.doesNotMatch(md, /## 概览/);
  // 发行商为空时不应写出空值行。
  assert.doesNotMatch(md, /publisher: ""/);
  // 旧文章没有新字段时仍按原结构生成，不写入空占位。
  assert.doesNotMatch(md, /^(version|sourceUpdatedAt|isConfirmed3A|developerSource|publisherSource):/m);
});

test('六图 frontmatter 固定文件名、中文 alt 和真实图片来源', () => {
  const md = renderArticle({
    game: { nameCn: '巫师3：狂猎', nameEn: 'The Witcher 3', coverAlt: '自定义封面', deckLine: '导语' },
    images: galleryImages('x'), body: '正文', slug: 'game-x',
  });
  assert.match(md, /^heroAlt: "自定义封面"$/m);
  assert.match(md, /^heroCredit: "封面来源：byrutgame"$/m);
  const images = JSON.parse(md.match(/^images: (.*)$/m)[1]);
  assert.deepEqual(images, {
    logo: '../../assets/games/game-x/logo.webp',
    screenshots: [1, 2, 3, 4].map((n) => `../../assets/games/game-x/shot-${n}.webp`),
    logoAlt: '巫师3：狂猎（The Witcher 3）游戏 Logo',
    screenshotAlts: [1, 2, 3, 4].map((n) => `巫师3：狂猎（The Witcher 3）游戏截图 ${n}`),
  });
  // 缺一张截图时不再拒稿：frontmatter 只保留封面，省略 images。
  const partial = renderArticle({
    game: { nameCn: '巫师3：狂猎', nameEn: 'The Witcher 3', coverAlt: '封面', deckLine: '导语' },
    images: galleryImages('x').filter((image) => image.role !== 'shot-4'), body: '正文', slug: 'game-x',
  });
  assert.match(partial, /^hero: '\.\.\/\.\.\/assets\/games\/game-x\/cover\.webp'$/m);
  assert.doesNotMatch(partial, /^images:/m);
});

test('基础资料页 frontmatter 写入来源字段且导语不重复英文名', () => {
  const md = renderArticle({
    game: {
      nameCn: '巫师3：狂猎 重制版', nameEn: 'The Witcher 3: Wild Hunt - Remastered',
      deckLine: 'CD PROJEKT RED 开发、发行的角色扮演作品。',
      developer: 'CD PROJEKT RED', developerSource: 'byrutgame',
      publisher: 'CD PROJEKT RED', publisherSource: 'steam',
      releaseDate: '2015-05-18', platforms: ['PC'], genres: ['角色扮演'],
      isConfirmed3A: true, sourceVersion: 'v 5.02 [Новая версия]',
      sourceUpdatedAt: '27 ноября 2026, 15:12',
      sourceUrl: 'https://byrutgame.org/4483-current.html',
      descriptionStatus: 'ready',
      descriptionParagraphs: ['玩家探索开放世界。', '第二段讲述战斗。'],
      descriptionSourceUrl: 'https://byrutgame.org/4483-current.html',
      storeUrl: 'https://store.steampowered.com/app/292030/', coverAlt: '封面',
    },
    images: galleryImages('x'),
    body: '正文', slug: 'game-x',
  });
  assert.match(md, /^subtitle: "The Witcher 3: Wild Hunt - Remastered"$/m);
  assert.match(md, /^deck: "CD PROJEKT RED 开发、发行的角色扮演作品。"$/m);
  assert.match(md, /^version: "v 5\.02 \[Новая версия\]"$/m);
  assert.match(md, /^sourceUpdatedAt: "27 ноября 2026, 15:12"$/m);
  assert.match(md, /^sourceUrl: "https:\/\/byrutgame\.org\/4483-current\.html"$/m);
  assert.match(md, /^descriptionParagraphs: \["玩家探索开放世界。","第二段讲述战斗。"\]$/m);
  assert.match(md, /^descriptionSourceUrl: "https:\/\/byrutgame\.org\/4483-current\.html"$/m);
  assert.match(md, /^isConfirmed3A: true$/m);
  assert.match(md, /^developerSource: "byrutgame"$/m);
  assert.match(md, /^publisherSource: "steam"$/m);
  assert.doesNotMatch(md, /^sourceName:/m);
});

test('文章写入评分、分类语言与结构化配置，缺失 Metacritic 显式为空', () => {
  const md = renderArticle({
    game: {
      nameCn: '游戏', nameEn: 'Game', deckLine: '介绍', coverAlt: '封面', criticRating: null,
      steamRating: 96.8, steamReviewCount: 12345,
      languages: { interface: ['简体中文'], interfaceSource: 'steam', audio: ['俄语'], audioSource: 'byrutgame', subtitles: ['英语'], subtitlesSource: 'steam' },
      pcMinimum: { os: 'Windows 11', processor: 'i5', source: 'steam' },
      pcRecommended: { os: 'Windows 11', processor: 'i7', source: 'byrutgame' },
    },
    images: galleryImages('x'),
    body: '正文', slug: 'game-x',
  });
  assert.match(md, /^criticRating: null$/m);
  assert.match(md, /^steamRating: 96\.8$/m);
  assert.match(md, /^steamReviewCount: 12345$/m);
  const languages = JSON.parse(md.match(/^languages: (.*)$/m)[1]);
  assert.deepEqual(languages.interface, ['简体中文']);
  assert.deepEqual(languages.audio, ['俄语']);
  assert.deepEqual(languages.subtitles, ['英语']);
  assert.equal(languages.audioSource, 'byrutgame');
  const pcMinimum = JSON.parse(md.match(/^pcMinimum: (.*)$/m)[1]);
  assert.equal(pcMinimum.os, 'Windows 11');
  assert.equal(pcMinimum.processor, 'i5');
  assert.equal(pcMinimum.source, 'steam');
  assert.match(md, /^pcRecommended: .*"source":"byrutgame"/m);
});

test('旧配置数组仍兼容写入，来源站 0.0 不写成评分', () => {
  const md = renderArticle({
    game: { nameCn: '旧游戏', nameEn: 'Old Game', deckLine: '介绍', coverAlt: '封面', criticRating: 0,
      pcMinimum: ['OS: Windows 10'], pcRecommended: ['OS: Windows 11'] },
    images: galleryImages('x'),
    body: '正文', slug: 'game-old',
  });
  assert.doesNotMatch(md, /^criticRating:/m);
  assert.match(md, /^pcMinimum: \["OS: Windows 10"\]$/m);
});

test('简介待审不再阻断成稿，frontmatter 直接省略简介字段', () => {
  const md = renderArticle({
    game: {
      nameCn: '某游戏', nameEn: 'Some Game', coverAlt: '封面',
      descriptionStatus: 'pending-review', descriptionReviewReason: 'translation-request-failed',
    },
    images: [{ role: 'cover', file: `${config.paths.assets}/game-x/cover.webp` }],
    body: '正文', slug: 'game-x',
  });
  assert.match(md, /^title: "某游戏"$/m);
  assert.doesNotMatch(md, /^descriptionParagraphs:/m);
  assert.doesNotMatch(md, /^images:/m);
});

test('文章标签只按确认结果区分 3A 与 3A 候选', () => {
  const game = {
    nameCn: '某游戏', nameEn: 'Some Game', developer: 'Studio',
    releaseDate: '2020-01-01', genres: ['动作'], storeUrl: 'https://example.invalid',
    tags: ['动作'], coverAlt: '封面',
  };
  const render = (isConfirmed3A) => renderArticle({
    game: { ...game, isConfirmed3A },
    images: galleryImages('x'),
    body: '正文', slug: 'game-x',
  });
  const tags = (markdown) => JSON.parse(markdown.match(/^tags: (.*)$/m)[1]);
  assert.deepEqual(tags(render(true)), ['动作', '3A']);
  assert.deepEqual(tags(render(false)), ['动作', '3A 候选']);
});

test('旧 sourceId 状态按 canonical appid 记录迁移且保留其 URL 进度', () => {
  const state = migrateState({
    version: 1, seeded: true, pool: [],
    games: {
      '4483': { slug: 'game-witcher', hash: 'h1', postedAt: '2020-01-02', file: 'old.md', appid: '292030' },
      '292030': { slug: 'duplicate', hash: 'h2', file: 'duplicate.md' },
    },
    aliases: {}, retry: { '4483': { count: 1, reason: 'offline' } },
    abandoned: { '4484': { count: 3, reason: 'missing' } },
  });
  assert.equal(state.version, 2);
  assert.deepEqual(state.games['4483'], undefined);
  assert.deepEqual(state.games['292030'], {
    slug: 'duplicate', hash: 'h2', file: 'duplicate.md', appid: '292030', sourceId: '4483',
  });
  assert.equal(state.aliases['4483'], '292030');
  assert.equal(state.retry['292030'].count, 1);
  assert.equal(state.retry['4483'], undefined);
  assert.equal(state.abandoned['4484'].reason, 'missing');
});

test('迁移为 appid 键时从旧池补回 sourceId 别名', () => {
  const state = migrateState({
    version: 1, pool: [{ sourceId: '4483', appid: '292030' }],
    games: { '292030': { slug: 'game-witcher', hash: 'h', postedAt: '2020-01-02', file: 'old.md' } },
    aliases: {}, retry: {}, abandoned: {},
  });
  assert.equal(state.games['292030'].sourceId, '4483');
  assert.equal(state.aliases['4483'], '292030');
});

test('状态文件损坏时显式失败，不静默清空已发布记录', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-state-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'state.json');
  await fs.writeFile(file, '{broken', 'utf8');
  await assert.rejects(loadState({ file }), SyntaxError);
});

test('状态迁移碰撞时 canonical appid 记录优先并补来源别名与失败进度', () => {
  const state = emptyStateForTest();
  state.aliases = { '4483': '292030' };
  state.games = {
    '4483': { slug: 'legacy', hash: 'old', file: '/home/runner/legacy.md', postedAt: '2020-01-02' },
    '292030': { slug: 'canonical', hash: 'new', file: '/local/canonical.md', postedAt: '2021-02-03' },
  };
  state.retry = {
    '4483': { count: 2, reason: 'offline' },
    '292030': { count: 1, reason: 'canonical-retry' },
  };
  state.abandoned = {
    '4484': { count: 3, reason: 'missing' },
    '4485': { count: 3, reason: 'legacy-abandoned' },
  };
  state.aliases['4484'] = '292040';
  state.aliases['4485'] = '292050';
  migrateState(state);
  assert.deepEqual(state.games['292030'], {
    slug: 'canonical', hash: 'new', file: '/local/canonical.md', postedAt: '2021-02-03',
    appid: '292030', sourceId: '4483',
  });
  assert.equal(state.games['4483'], undefined);
  assert.equal(state.aliases['4483'], '292030');
  assert.deepEqual(state.retry, { '292030': { count: 1, reason: 'canonical-retry', sourceId: '4483' } });
  assert.deepEqual(state.abandoned, {
    '292040': { count: 3, reason: 'missing', sourceId: '4484' },
    '292050': { count: 3, reason: 'legacy-abandoned', sourceId: '4485' },
  });
});

const emptyStateForTest = () => ({ version: 2, seeded: false, pool: [], games: {}, aliases: {}, retry: {}, abandoned: {} });

test('state 写入经同目录临时文件原子替换且失败时清理', async () => {
  const calls = [];
  let written;
  await saveState(emptyStateForTest(), {
    file: '/repo/state.json', mkdir: async () => {},
    writeFile: async (file, text) => { calls.push(['write', file]); written = text; },
    rename: async (from, to) => { calls.push(['rename', from, to]); },
    rm: async (file) => { calls.push(['rm', file]); },
  });
  assert.match(written, /"version": 2/);
  assert.equal(path.basename(calls[0][1]).startsWith('.state.json.'), true);
  assert.equal(path.resolve(calls[1][2]), path.resolve('/repo/state.json'));
  await assert.rejects(saveState(emptyStateForTest(), {
    file: '/repo/state.json', mkdir: async () => {},
    writeFile: async (file) => { calls.push(['write', file]); },
    rename: async () => { throw new Error('rename failed'); },
    rm: async (file) => { calls.push(['rm', file]); },
  }), /rename failed/);
  assert.equal(calls.at(-1)[0], 'rm');
});
test('stableStringify 与 hashGame 对键序不敏感', () => {
  assert.equal(stableStringify({ a: 1, b: 2 }), stableStringify({ b: 2, a: 1 }));
  assert.equal(hashGame({ a: 1, b: [2, 3] }), hashGame({ b: [2, 3], a: 1 }));
});

test('图片下载只允许官方 host 并逐跳校验重定向', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('image', { status: 200 }));
  await assert.rejects(downloadBuffer('https://evil.example/cover.jpg', {}, 0), /图片域名/);
  assert.equal(fetchMock.mock.callCount(), 0);

  fetchMock.mock.mockImplementation(async () => new Response(null, {
    status: 302, headers: { Location: 'https://evil.example/redirect.jpg' },
  }));
  await assert.rejects(downloadBuffer('https://img.byrutgame.org/cover.jpg', {}, 0), /重定向.*域名/);
  assert.equal(fetchMock.mock.callCount(), 1);

  let calls = 0;
  fetchMock.mock.mockImplementation(async () => {
    calls += 1;
    return calls === 1
      ? new Response(null, { status: 302, headers: { Location: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1/logo.png' } })
      : new Response('allowed-image', { status: 200 });
  });
  const buffer = await downloadBuffer('https://byrutgame.org/logo.png', {}, 0);
  assert.equal(buffer.toString(), 'allowed-image');
  assert.equal(calls, 2);
});

test('sanitizeText 剥离 emoji 与书名号', () => {
  assert.equal(sanitizeText('开放世界😀角色扮演'), '开放世界角色扮演');
  assert.equal(sanitizeText('见「获取途径」一节'), '见获取途径一节');
  assert.equal(sanitizeText('『来源』标注'), '来源标注');
  assert.equal(sanitizeText('《游戏》与〈资料〉'), '游戏与资料');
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
    images: galleryImages('x'),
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
    images: galleryImages('x'),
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

test('游戏文章不生成通用正文或下载地址', () => {
  const markdown = renderArticle({ game: completeGame(), images: galleryImages('x'), slug: 'game-test', body: '兜底正文' });
  assert.doesNotMatch(markdown, /兜底正文|一句话概览|下载地址/);
  assert.match(markdown, /descriptionParagraphs/);
});

test('词表回写只进待核对区，正式名以游戏基础映射为准', () => {
  const map = { confirmed: {}, pending: {} };
  assert.equal(absorbName(map, 'Some Game', '某游戏', 'steam'), true);
  assert.equal(map.pending[nameKey('Some Game')], '某游戏');
  assert.equal(map.confirmed[nameKey('Some Game')], undefined);
  assert.equal(absorbName(map, 'Other Game', '另一款', 'llm'), true);
  assert.equal(map.pending[nameKey('Other Game')], '另一款');
  assert.equal(Object.keys(map.confirmed).length, 0);
  assert.equal(Object.keys(map.pending).length, 2);
  // 同一词条重复吸收不覆盖既有值。
  assert.equal(absorbName(map, 'Some Game', '错译', 'translator'), false);
  assert.equal(map.pending[nameKey('Some Game')], '某游戏');
  // literal 不入表。
  assert.equal(absorbName(map, 'X Game', 'X Game（暂无通行译名）', 'literal'), false);
});

test('game_desc 段落通过免费翻译接口完整翻译并保持顺序', async () => {
  const source = [
    'Игрок исследует большой открытый мир и древние руины.',
    'Второй абзац рассказывает о сражениях и развитии персонажа.',
  ];
  const requests = [];
  const translations = ['玩家探索广阔的开放世界和古老遗迹。', '第二段讲述战斗和角色成长。'];
  const result = await translateDescriptionParagraphs(source, {
    translatorUrl: 'https://api.example/get',
    fetchImpl: async (url, init) => {
      const params = init?.method === 'GET'
        ? Object.fromEntries(new URL(url).searchParams)
        : Object.fromEntries(init.body);
      requests.push(params);
      return new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: translations[requests.length - 1] },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  assert.deepEqual(result.paragraphs, translations);
  assert.deepEqual(result.sourceParagraphs, source);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].langpair, 'ru|zh-CN');
  assert.equal(result.chunks, 2);
});

test('超长段落按免费接口查询上限分块，不静默截断', async () => {
  const sentence = 'Игрок исследует большой открытый мир и сражается с монстрами. ';
  const source = [sentence.repeat(20)];
  const sizes = [];
  const result = await translateDescriptionParagraphs(source, {
    translatorUrl: 'https://api.example/get',
    fetchImpl: async (url, init) => {
      const params = init?.method === 'GET'
        ? Object.fromEntries(new URL(url).searchParams)
        : Object.fromEntries(init.body);
      sizes.push(params.q.length);
      return new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: '中文翻译。' },
      }), { status: 200 });
    },
  });
  assert.ok(sizes.length > 1);
  assert.ok(sizes.every((size) => size <= 480), JSON.stringify(sizes));
  assert.equal(result.paragraphs.length, 1);
  assert.match(result.paragraphs[0], /中文翻译/);
  assert.equal(result.chunks, sizes.length);
});

test('代理丢弃长文本参数时自动拆分重试并完整翻译', async () => {
  const paragraph = 'Игрок исследует большой открытый мир и сражается с монстрами. '.repeat(8).trim();
  const sizes = [];
  const result = await translateDescriptionParagraphs([paragraph], {
    translatorUrl: 'https://api.example/get',
    fetchImpl: async (url, init) => {
      const contentType = String(init?.headers?.['Content-Type'] ?? '');
      const q = init?.method === 'GET'
        ? new URL(url).searchParams.get('q')
        : contentType.includes('json')
          ? JSON.parse(init.body).q
          : new URLSearchParams(init.body).get('q');
      sizes.push(q.length);
      if (q.length > 150) {
        return new Response(JSON.stringify({
          responseStatus: 403,
          responseDetails: 'NO QUERY SPECIFIED. EXAMPLE REQUEST: GET?Q=HELLO&LANGPAIR=EN|IT',
          responseData: { translatedText: 'NO QUERY SPECIFIED' },
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: '中文翻译。' },
      }), { status: 200 });
    },
  });
  assert.ok(sizes.length > 1);
  assert.ok(sizes.some((size) => size <= 150), JSON.stringify(sizes));
  assert.equal(result.paragraphs.length, 1);
  assert.match(result.paragraphs[0], /中文翻译/);
});

test('免费翻译接口额度用尽时提前结束整轮，不当作配置故障', async () => {
  await assert.rejects(
    translateDescriptionParagraphs(['Русский текст.'], {
      translatorUrl: 'https://api.example/get',
      fetchImpl: async () => new Response(JSON.stringify({
        responseStatus: 403,
        responseDetails: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.',
        quotaFinished: true,
      }), { status: 200 }),
    }),
    (error) => error.code === 'translation-quota-exhausted',
  );
});

test('简介翻译请求失败时进入待审而不是回退俄文', async () => {
  await assert.rejects(
    translateDescriptionParagraphs(['俄文简介。'], {
      translatorUrl: 'https://api.example/get',
      fetchImpl: async () => { throw new Error('offline'); },
    }),
    (error) => error.code === 'translation-request-failed',
  );
});

test('免费翻译接口返回 401/402/403 时按配置故障抛出，不降级为普通待审', async () => {
  for (const status of [401, 402, 403]) {
    await assert.rejects(
      translateDescriptionParagraphs(['俄文简介。'], {
        translatorUrl: 'https://api.example/get',
        fetchImpl: async () => new Response('denied', { status }),
      }),
      (error) => error.code === 'translation-provider-unavailable' && error.message.includes(String(status)),
    );
  }
});

test('翻译接口 429 时指数退避重试而非立即失败', async () => {
  const waits = [];
  let calls = 0;
  const result = await translateDescriptionParagraphs(['俄文简介。'], {
    translatorUrl: 'https://api.example/get',
    sleep: async (ms) => { waits.push(ms); },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return new Response('rate limited', { status: 429 });
      return new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: '中文简介。' },
      }), { status: 200 });
    },
  });
  assert.deepEqual(result.paragraphs, ['中文简介。']);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [1000]);
});

test('翻译接口持续 429 时按请求失败处理且不无限重试', async () => {
  const waits = [];
  let calls = 0;
  await assert.rejects(
    translateDescriptionParagraphs(['俄文简介。'], {
      // 使用 Google 域名以禁用额外兜底通道，聚焦验证单通道重试上限。
      translatorUrl: 'https://translate.googleapis.com/translate_a/single',
      sleep: async (ms) => { waits.push(ms); },
      fetchImpl: async () => {
        calls += 1;
        return new Response('rate limited', { status: 429 });
      },
    }),
    (error) => error.code === 'translation-request-failed',
  );
  // 三个内置通道各自独立重试：每通道 1 次首发加 3 次重试。
  assert.equal(calls, 12);
  assert.equal(waits.length, 9);
  assert.deepEqual(waits.slice(0, 3), [1000, 2000, 4000]);
});

test('单段异常超长的简介进入待审', async () => {
  await assert.rejects(
    translateDescriptionParagraphs(['ы'.repeat(6001)], {
      translatorUrl: 'https://api.example/get',
      fetchImpl: async () => new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: '中文。' },
      }), { status: 200 }),
    }),
    (error) => error.code === 'paragraph-too-long',
  );
});

test('翻译结果残留俄文或下载破解内容时拒绝发布', async () => {
  for (const [translatedText, code] of [
    ['Осталась русская строка.', 'untranslated-content'],
    ['请下载种子并激活游戏。', 'forbidden-content'],
  ]) {
    await assert.rejects(
      translateDescriptionParagraphs(['Исходный абзац.'], {
        translatorUrl: 'https://api.example/get',
        fetchImpl: async (url) => new Response(JSON.stringify(
          String(url).includes('translate.googleapis.com')
            ? [[[translatedText]]]
            : { responseStatus: 200, responseData: { translatedText } },
        ), { status: 200 }),
      }),
      (error) => error.code === code,
    );
  }
});

test('未配置免费翻译接口时简介翻译明确失败', async () => {
  const saved = process.env.COLLECTOR_TRANSLATOR_URL;
  delete process.env.COLLECTOR_TRANSLATOR_URL;
  try {
    await assert.rejects(
      translateDescriptionParagraphs(['俄文简介。']),
      (error) => error.code === 'translation-unavailable',
    );
  } finally {
    if (saved === undefined) delete process.env.COLLECTOR_TRANSLATOR_URL;
    else process.env.COLLECTOR_TRANSLATOR_URL = saved;
  }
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

test('免费接口译名去掉书名号等禁用符号', async () => {
  const name = await translateFromService('Elden Ring', {
    translatorUrl: 'https://api.example/get',
    fetchImpl: async (url) => new Response(JSON.stringify(
      String(url).includes('translate.googleapis.com')
        ? [[['艾尔登法环']]]
        : { responseStatus: 200, responseData: { translatedText: '《艾尔登法环》' } },
    ), { status: 200 }),
  });
  assert.equal(name, '艾尔登法环');
});

test('配置接口原样返回英文时改用 Google 免费接口', async () => {
  const name = await translateFromService('Elden Ring', {
    translatorUrl: 'https://api.example/get',
    fetchImpl: async (url) => {
      if (String(url).includes('translate.googleapis.com')) {
        return new Response(JSON.stringify([[['艾尔登法环']]]), { status: 200 });
      }
      return new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: 'Elden Ring' },
      }), { status: 200 });
    },
  });
  assert.equal(name, '艾尔登法环');
});

test('维基条目名去掉消歧义后缀', () => {
  assert.equal(stripDisambiguationForTest('某游戏 (游戏)'), '某游戏');
  assert.equal(stripDisambiguationForTest('某游戏 (2015年游戏)'), '某游戏');
  assert.equal(stripDisambiguationForTest('某游戏'), '某游戏');
});

test('小体积游戏同样进入候选，不再按 8GB 设门槛', () => {
  const report = buildCandidateReport([{
    sourceId: '10', title: 'Small Indie', downloads: 500, developer: 'Ubisoft',
    detail: { downloadSizes: ['500 МБ'] },
  }]);
  assert.equal(report.candidates.length, 1);
  assert.deepEqual(
    report.candidates[0].reasonCodes,
    ['list-entry'],
  );
  assert.equal(report.candidates[0].decision, 'candidate');
  assert.equal(report.candidates[0].isConfirmed3A, false);
  assert.equal(report.candidates[0].priority, 3);
  assert.equal(report.candidates[0].maxDownloadGb, 500 / 1024);
});

test('TOP 250 进入高优先候选，白名单命中才确认正式 3A', () => {
  const report = buildCandidateReport([
    { sourceId: '1', title: 'Top Indie', topRank: 250, detail: { downloadSizes: ['500 МБ'] } },
    { sourceId: '2', appid: '292030', title: 'The Witcher 3', detail: { downloadSizes: [] } },
  ], [{ appid: '292030', sourceId: '', title: '', confirmedBy: '维护者' }]);
  assert.equal(report.candidates.length, 2);
  const [top, confirmed] = report.candidates;
  assert.equal(top.decision, 'candidate');
  assert.equal(top.priority, 1);
  assert.deepEqual(top.reasonCodes, ['top-250']);
  assert.equal(confirmed.decision, 'confirmed');
  assert.equal(confirmed.isConfirmed3A, true);
  assert.equal(confirmed.priority, 1);
  assert.deepEqual(confirmed.reasonCodes, ['whitelist']);
  assert.equal(confirmed.confirmation.confirmedBy, '维护者');
});

test('未发售、抢先体验和非官方移植即使命中 TOP 与白名单也排除', () => {
  const entries = [
    { sourceId: '1', title: 'Future', topRank: 1, detail: { downloadSizes: ['20 ГБ'], releaseText: '19 нояб. 2027' } },
    { sourceId: '2', title: 'Early', topRank: 2, detail: { downloadSizes: ['20 ГБ'], earlyAccess: true } },
    { sourceId: '3', title: 'Unofficial', topRank: 3, detail: { downloadSizes: ['20 ГБ'], unofficialPort: true } },
  ];
  const whitelist = entries.map((entry) => ({ sourceId: entry.sourceId, title: entry.title, confirmedBy: '维护者' }));
  const report = buildCandidateReport(entries, whitelist, { today: '2026-11-28' });
  assert.equal(report.candidates.length, 0);
  assert.deepEqual(report.excluded.map((entry) => entry.reasonCodes), [
    ['unreleased'], ['early-access'], ['unofficial-port'],
  ]);
  assert.equal(report.excluded.every((entry) => entry.decision === 'excluded'), true);
});

test('未发售预排：观察名单命中与标题未来年份都不进入候选且不占额度', async () => {
  const entries = [
    { sourceId: '1', appid: '1547540', title: 'They Are Here', detail: { downloadSizes: ['20 ГБ'] } },
    { sourceId: '2', title: '某游戏 2027', detail: { downloadSizes: ['20 ГБ'] } },
    { sourceId: '3', title: '已发售游戏', downloads: 10, detail: { releaseText: '1 января 2020' } },
  ];
  const report = buildCandidateReport(entries, [], {
    today: '2026-12-11',
    watchEntries: [{ appid: '1547540', nameCn: '异星降临：外星人绑架事件', nameEn: '' }],
  });
  assert.deepEqual(report.excluded.map((entry) => [entry.sourceId, entry.reasonCodes]), [
    ['1', ['unreleased']], ['2', ['unreleased']],
  ]);
  assert.deepEqual(report.candidates.map((entry) => entry.sourceId), ['3']);
  // 预排后只剩 1 条可处理，未发售条目不再消耗新增额度。
  const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
  const resolved = [];
  const result = await runDaily(report, entries, state, { confirmed: {}, pending: {} }, {
    addLimit: 1,
    resolveGame: async (entry) => { resolved.push(entry.sourceId); return null; },
    sleep: async () => {},
  });
  assert.deepEqual(resolved, ['3']);
  assert.equal(result.failed, 1);
});

test('候选按优先级、下载量降序和稳定标识排序，人工确认位于第二级', () => {
  const entries = [
    { sourceId: '6', title: 'Size', downloads: 99999, detail: { downloadSizes: ['8 ГБ'] } },
    { sourceId: '5', title: 'Top tie', downloads: 20, topRank: 2 },
    { sourceId: '2', title: 'Manual', downloads: 1, confirmed3A: true, confirmedBy: '维护者' },
    { sourceId: '4', title: 'Top tie', downloads: 20, topRank: 1 },
    { sourceId: '3', title: 'Whitelist', downloads: 30 },
    { sourceId: '1', title: 'Top low', downloads: 1, topRank: 3 },
  ];
  const whitelist = [{ sourceId: '3', title: 'Whitelist', confirmedBy: '白名单' }];
  const report = buildCandidateReport(entries, whitelist, { today: '2026-11-28' });
  assert.deepEqual(report.candidates.map((entry) => entry.sourceId), ['3', '4', '5', '1', '2', '6']);
  assert.deepEqual(report.candidates.map((entry) => entry.priority), [1, 1, 1, 1, 2, 3]);
  assert.equal(report.candidates[4].confirmation.confirmedBy, '维护者');
  const reversed = buildCandidateReport([...entries].reverse(), whitelist, { today: '2026-11-28' });
  assert.deepEqual(reversed.candidates, report.candidates);
});

test('parseWhitelist 只接受明确确认并保留人工确认依据', () => {
  const entries = parseWhitelist(JSON.stringify({
    games: [
      { appid: 292030, sourceId: '4483', title: 'The Witcher 3', confirmed: true, confirmedBy: '维护者' },
      { appid: '275850', title: 'No Man\'s Sky', status: 'confirmed' },
      { appid: '123', title: 'Pending Game', confirmed: false },
      { title: 'Unreviewed Game' },
    ],
  }));
  assert.deepEqual(entries, [
    { appid: '292030', sourceId: '4483', title: 'The Witcher 3', confirmedBy: '维护者' },
    { appid: '275850', sourceId: '', title: 'No Man\'s Sky', confirmedBy: 'manual' },
  ]);
  assert.throws(() => parseWhitelist('{broken'), SyntaxError);
});

test('每日候选准备合并榜单与列表、按 appid 去重并逐项补详情', async () => {
  const top = [
    { sourceId: '1', url: 'https://byrutgame.org/1-top.html', title: 'Top one', topRank: 1, downloads: 10 },
    { sourceId: '2', url: 'https://byrutgame.org/2-top.html', title: 'Top two', topRank: 2, downloads: 20 },
  ];
  const list = [
    { sourceId: '1', url: 'https://byrutgame.org/1-top.html', title: 'Duplicate', topRank: undefined, downloads: 999, appid: '10' },
    { sourceId: '3', url: 'https://byrutgame.org/3-known.html', appid: '30', title: 'Known', downloads: 30 },
    { sourceId: '4', url: 'https://byrutgame.org/4-same.html', appid: '30', title: 'Same appid', downloads: 999, sizeText: '8 ГБ' },
    { sourceId: '5', url: 'https://byrutgame.org/5-large.html', title: 'Large', downloads: 5, sizeText: '8 ГБ' },
    { sourceId: '6', url: 'https://byrutgame.org/6-no-signal.html', title: 'No signal', downloads: 999, sizeText: '1 ГБ' },
  ];
  const calls = [];
  const { report } = await prepareDailyCandidates(top, list, [
    { sourceId: '3', title: 'Known', confirmedBy: '维护者' },
  ], {
    today: '2026-11-28',
    fetchDetail: async (url) => {
      calls.push(url);
      if (url.endsWith('/1-top.html') || url.endsWith('/5-large.html')) throw new Error('offline');
      return {
        title: 'Detail',
        downloadSizes: [url.endsWith('/6-no-signal.html') ? '1 ГБ' : '8 ГБ'],
        releaseText: url.endsWith('/2-top.html') ? '' : '1 января 2020',
      };
    },
  });
  assert.deepEqual(calls, [
    'https://byrutgame.org/1-top.html', 'https://byrutgame.org/2-top.html',
    'https://byrutgame.org/3-known.html', 'https://byrutgame.org/5-large.html',
    'https://byrutgame.org/6-no-signal.html',
  ]);
  assert.deepEqual(report.candidates.map((entry) => entry.sourceId), ['3', '2', '1', '6', '5']);
  assert.equal(report.candidates[2].appid, '10');
  assert.equal(report.candidates[0].confirmation.confirmedBy, '维护者');
  assert.equal(report.candidates[1].decision, 'pending-review');
  assert.deepEqual(report.candidates[1].reasonCodes, ['top-250', 'release-status-unknown']);
  assert.equal(report.candidates[2].decision, 'pending-review');
  assert.deepEqual(report.candidates[2].reasonCodes, ['top-250', 'detail-fetch-failed']);
  assert.equal(report.candidates[3].maxDownloadGb, 1);
  assert.deepEqual(report.candidates[3].reasonCodes, ['list-entry']);
  assert.equal(report.candidates[4].maxDownloadGb, 8);
  assert.deepEqual(report.candidates[4].reasonCodes, ['list-entry', 'detail-fetch-failed']);
  assert.deepEqual(report.excluded, []);
});

test('候选经报告与 Steam 解析后保留基础资料及来源口径', async () => {
  const entry = {
    sourceId: '4483', appid: '292030', title: 'The Witcher 3: Wild Hunt - Remastered',
    url: 'https://byrutgame.org/4483-old.html', year: 2015, topRank: 10,
  };
  const { report, entries } = await prepareDailyCandidates([], [entry], [
    { appid: '292030', sourceId: '4483', confirmedBy: '维护者' },
  ], {
    today: '2026-11-28',
    fetchDetail: async () => ({
      releaseText: '18 мая 2015', downloadSizes: ['50 ГБ'],
      url: 'https://byrutgame.org/4483-current.html',
      sourceVersion: 'v 5.02 [Новая версия]',
      sourceUpdatedAt: '27 ноября 2026, 15:12',
      developer: 'CD PROJEKT RED',
      publisher: 'CD PROJEKT RED',
      descriptionParagraphs: ['Игрок исследует открытый мир.', 'Второй абзац о сражениях.'],
    }),
  });
  const candidate = report.candidates[0];
  assert.equal(candidate.decision, 'confirmed');
  const game = await resolveGame({ ...entries[0], ...candidate }, {
    currentDate: '2026-11-28',
    resolveSteam: async () => ({
      appid: '292030', nameCn: '巫师3：狂猎 — 重制版',
      nameEn: 'The Witcher 3: Wild Hunt - Remastered', developer: '',
      publisher: '', releaseDate: '2015-05-18', releaseText: '2015年5月18日',
      genres: ['RPG', 'Open World'], platforms: ['Windows', 'macOS'],
      storeUrl: 'https://store.steampowered.com/app/292030/?l=schinese',
    }),
    translateDescription: async (source) => ({
      paragraphs: ['玩家探索开放世界。', '第二段讲述战斗。'],
      sourceParagraphs: source,
    }),
  });
  assert.equal(game.nameCn, '巫师3：狂猎 — 重制版');
  assert.equal(game.nameEn, 'The Witcher 3: Wild Hunt - Remastered');
  assert.equal(game.deckLine.includes(game.nameEn), false);
  assert.equal(game.isConfirmed3A, true);
  assert.deepEqual(game.platforms, ['PC', 'macOS']);
  assert.deepEqual(game.genres, ['角色扮演', '开放世界']);
  assert.equal(game.releaseDate, '2015-05-18');
  assert.equal(game.developer, 'CD PROJEKT RED');
  assert.equal(game.developerSource, 'byrutgame');
  assert.equal(game.publisher, 'CD PROJEKT RED');
  assert.equal(game.publisherSource, 'byrutgame');
  assert.equal(game.sourceVersion, 'v 5.02 [Новая версия]');
  assert.equal(game.sourceUpdatedAt, '27 ноября 2026, 15:12');
  assert.equal(game.url, 'https://byrutgame.org/4483-current.html');
  assert.equal(game.descriptionStatus, 'ready');
  assert.deepEqual(game.descriptionParagraphs, ['玩家探索开放世界。', '第二段讲述战斗。']);
  assert.equal(game.descriptionSourceUrl, 'https://byrutgame.org/4483-current.html');
});

test('简介翻译失败或缺块时保留待审状态且不写入俄文', async () => {
  const entry = {
    sourceId: '4483', appid: '292030', title: 'The Witcher 3', year: 2015,
    url: 'https://byrutgame.org/4483-current.html',
    detail: {
      releaseText: '18 мая 2015', downloadSizes: ['50 ГБ'],
      descriptionParagraphs: ['Игрок исследует открытый мир.'],
    },
  };
  const options = {
    currentDate: '2026-11-28',
    resolveSteam: async () => ({
      appid: '292030', nameCn: '巫师3：狂猎', nameEn: 'The Witcher 3',
      developer: 'CD PROJEKT RED', publisher: 'CD PROJEKT RED',
      releaseDate: '2015-05-18', releaseText: '2015年5月18日',
      genres: ['角色扮演'], platforms: ['Windows'], storeUrl: 'https://store.steampowered.com/app/292030/',
    }),
  };
  const failed = await resolveGame(entry, {
    ...options,
    translateDescription: async () => { throw Object.assign(new Error('offline'), { code: 'translation-request-failed' }); },
  });
  assert.equal(failed.descriptionStatus, 'pending-review');
  assert.equal(failed.descriptionReviewReason, 'translation-request-failed');
  assert.equal(failed.descriptionParagraphs, undefined);
  assert.equal(failed.descriptionSourceUrl, undefined);

  const cached = await resolveGame(entry, {
    ...options,
    translations: { [hashGame(entry.detail.descriptionParagraphs)]: ['已缓存的开放世界简介。'] },
    translateDescription: async () => { throw new Error('命中缓存时不应调用翻译'); },
  });
  assert.equal(cached.descriptionStatus, 'ready');
  assert.deepEqual(cached.descriptionParagraphs, ['已缓存的开放世界简介。']);

  const missing = await resolveGame({ ...entry, detail: { ...entry.detail, descriptionParagraphs: [] } }, {
    ...options,
    translateDescription: async () => { throw new Error('不应调用翻译'); },
  });
  assert.equal(missing.descriptionStatus, 'pending-review');
  assert.equal(missing.descriptionReviewReason, 'missing-description');
  assert.equal(missing.descriptionParagraphs, undefined);

  for (const [paragraphs, reason] of [
    [['只有第一段中文。'], 'paragraph-count-mismatch'],
    [['第一段中文。', '   '], 'translation-empty-paragraph'],
  ]) {
    const incomplete = await resolveGame({
      ...entry,
      detail: { ...entry.detail, descriptionParagraphs: ['第一段俄文。', '第二段俄文。'] },
    }, {
      ...options,
      translateDescription: async () => ({ paragraphs }),
    });
    assert.equal(incomplete.descriptionStatus, 'pending-review');
    assert.equal(incomplete.descriptionReviewReason, reason);
    assert.equal(incomplete.descriptionParagraphs, undefined);
  }
});

test('简介来源不是 byrutgame 时进入待审且不调用翻译', async () => {
  const game = await resolveGame({
    sourceId: '4483', appid: '292030', title: 'The Witcher 3',
    detail: {
      url: 'https://example.com/description',
      descriptionParagraphs: ['Игрок исследует открытый мир.'],
    },
  }, {
    resolveSteam: async () => ({
      appid: '292030', nameCn: '巫师3：狂猎', nameEn: 'The Witcher 3',
      releaseDate: '2015-05-18', releaseText: '2015年5月18日',
      genres: ['角色扮演'], platforms: ['Windows'],
    }),
    translateDescription: async () => { throw new Error('不应调用翻译'); },
  });
  assert.equal(game.descriptionStatus, 'pending-review');
  assert.equal(game.descriptionReviewReason, 'invalid-description-source');
  assert.equal(game.descriptionParagraphs, undefined);
});

test('免费但已正式发售的 PC 游戏仍按候选规则处理，不自动确认为 3A', async () => {
  const game = await resolveGame({
    sourceId: '1', appid: '1', title: 'Free Game', isConfirmed3A: false,
    url: 'https://byrutgame.org/1-free-game.html',
    detail: {
      url: 'https://byrutgame.org/1-free-game.html', releaseText: '1 января 2020',
      descriptionParagraphs: ['Игрок исследует открытый мир.'],
    },
  }, {
    resolveSteam: async () => ({
      appid: '1', nameCn: '免费游戏', nameEn: 'Free Game', isFree: true,
      developer: 'Studio', publisher: 'Studio', releaseDate: '2020-01-01', releaseText: '1 января 2020',
      genres: ['动作'], platforms: ['Windows'], steamRating: 90, steamReviewCount: 100,
      languages: { interface: ['简体中文'], audio: [], subtitles: ['简体中文'], source: 'steam' },
      pcMinimum: { os: 'Windows 10', processor: 'CPU', memory: '4 GB', graphics: 'GPU', storage: '1 GB', source: 'steam' },
      pcRecommended: { os: 'Windows 10', processor: 'CPU', memory: '8 GB', graphics: 'GPU', storage: '2 GB', source: 'steam' },
      storeUrl: 'https://store.steampowered.com/app/1/',
    }),
    translateDescription: async () => ({ paragraphs: ['玩家探索开放世界。'] }),
  });
  assert.ok(game);
  assert.equal(game.isFree, true);
  assert.equal(game.isConfirmed3A, false);
});

test('语言与配置以 Steam 为先，仅缺失类别用来源站并保留逐项来源', async () => {
  const game = await resolveGame({
    sourceId: '1', appid: '1', title: 'Game', detail: {
      releaseText: '1 января 2020',
      languages: { interface: ['Русский'], audio: ['Русский'], subtitles: ['Русский'], source: 'byrutgame' },
      pcMinimum: { os: 'Windows 7', processor: 'old', memory: '4 GB', graphics: 'old GPU', storage: '20 GB', source: 'byrutgame' },
      pcRecommended: { os: 'Windows 7', processor: 'old', memory: '4 GB', graphics: 'old GPU', storage: '20 GB', source: 'byrutgame' },
    },
  }, {
    resolveSteam: async () => ({
      appid: '1', nameCn: '游戏', nameEn: 'Game', releaseDate: '2020-01-01', releaseText: '2020-01-01',
      platforms: ['Windows'], genres: ['动作'], criticRating: 0,
      steamRating: 95, steamReviewCount: 100,
      languages: { interface: ['简体中文'], audio: [], subtitles: ['简体中文'], source: 'steam' },
      pcMinimum: { os: 'Windows 11', processor: 'i5', memory: '8 GB', graphics: 'GTX', storage: '40 GB', source: 'steam' },
      pcRecommended: { os: 'Windows 11', processor: 'i7', memory: '16 GB', graphics: 'RTX', storage: '40 GB', source: 'steam' },
    }),
  });
  assert.equal(game.criticRating, null);
  assert.equal(game.isConfirmed3A, false);
  assert.deepEqual(game.languages.interface, ['简体中文']);
  assert.deepEqual(game.languages.audio, []);
  assert.equal(game.languages.interfaceSource, 'steam');
  assert.equal(game.languages.audioSource, 'steam');
  assert.equal(game.pcMinimum.os, 'Windows 11');
  assert.equal(game.pcMinimum.source, 'steam');
  assert.equal(game.pcRecommended.processor, 'i7');
  assert.equal(game.needsReview, false);
});

test('Steam 好评率或评价数缺失进入待审，Metacritic 缺失不进入待审', async () => {
  const base = {
    appid: '1', nameCn: '游戏', nameEn: 'Game', releaseDate: '2020-01-01', releaseText: '2020-01-01',
    platforms: ['Windows'], genres: ['动作'],
    languages: { interface: ['简体中文'], audio: ['简体中文'], subtitles: ['简体中文'], source: 'steam' },
    pcMinimum: { os: 'Windows 11', processor: 'i5', memory: '8 GB', graphics: 'GTX', storage: '40 GB', source: 'steam' },
    pcRecommended: { os: 'Windows 11', processor: 'i7', memory: '16 GB', graphics: 'RTX', storage: '40 GB', source: 'steam' },
  };
  const resolveWith = (resolveSteam) => resolveGame({ sourceId: '1', title: 'Game', detail: {} }, { resolveSteam });
  const missing = await resolveWith(async () => ({ ...base, steamRating: 90 }));
  assert.equal(missing.needsReview, true);
  assert.deepEqual(missing.reviewReasons, ['steam-review-count']);
  const partial = await resolveWith(async () => ({ ...base, steamRating: 90, steamReviewCount: 100, pcRecommended: { os: 'Windows 11', source: 'steam' } }));
  assert.deepEqual(partial.reviewReasons, ['pc-recommended']);
  const ready = await resolveWith(async () => ({ ...base, criticRating: undefined, steamRating: 90, steamReviewCount: 100 }));
  assert.equal(ready.needsReview, false);
});

test('候选报告把缺少或含禁止内容的 game_desc 标记为待审', () => {
  const report = buildCandidateReport([
    { sourceId: '1', title: 'Missing', confirmed3A: true, detail: { releaseText: '1 января 2020', descriptionParagraphs: [] } },
    { sourceId: '2', title: 'Forbidden', confirmed3A: true, detail: { releaseText: '1 января 2020', descriptionParagraphs: [], descriptionError: 'forbidden-content' } },
    { sourceId: '3', title: 'Ready', confirmed3A: true, detail: { releaseText: '1 января 2020', descriptionParagraphs: ['俄文简介'] } },
  ], [], { today: '2026-11-28' });
  assert.equal(report.candidates[0].decision, 'pending-review');
  assert.deepEqual(report.candidates[0].reasonCodes, ['manual-confirmation', 'description-missing']);
  assert.equal(report.candidates[1].decision, 'pending-review');
  assert.deepEqual(report.candidates[1].reasonCodes, ['manual-confirmation', 'description-invalid']);
  assert.equal(report.candidates[2].decision, 'confirmed');
});

test('dry-run 文本逐项输出状态、稳定优先级和确认依据', () => {
  const report = buildCandidateReport([
    { sourceId: '2', title: 'Size', downloads: 50, detail: { downloadSizes: ['8 ГБ'] } },
    { sourceId: '1', title: 'Top', downloads: 10, topRank: 1 },
    { sourceId: '3', title: 'Future', topRank: 2, detail: { releaseText: '19 нояб. 2027' } },
  ], [], { today: '2026-11-28' });
  const output = renderCandidateReport(report);
  assert.match(output, /每日候选报告 2026-11-28/);
  assert.match(output, /\[待审\] Top.*优先级 1.*TOP 250/);
  assert.match(output, /\[待审\] Size.*优先级 3.*8GB/);
  assert.match(output, /\[排除\] Future.*尚未正式发售/);
  assert.ok(output.indexOf('Top') < output.indexOf('Size'));
  assert.equal(renderCandidateReport(buildCandidateReport([], [], { today: '2026-11-28' })), '每日候选报告 2026-11-28\n本轮无候选。');
});

test('白名单文件缺失返回空表，格式损坏必须显式失败', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-whitelist-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'confirmed-3a.json');
  assert.deepEqual(await loadWhitelist({ file }), []);
  await fs.writeFile(file, '{broken', 'utf8');
  await assert.rejects(loadWhitelist({ file }), SyntaxError);
});

test('内容变化时原地更新并保持 URL 与首次发布日期', async () => {
  const state = {
    games: { '292030': { slug: 'game-witcher', hash: hashGame({ version: 'old' }), postedAt: '2020-01-02', file: 'old.md' } },
    retry: {}, abandoned: {}, aliases: { '4483': '292030' },
  };
  const writes = [];
  const game = completeGame({ version: 'new' });
  const published = await publish(game, state, new Set(['game-witcher']), false, { confirmed: {}, pending: {} }, {
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeBody: async () => '## 新正文\n\n更新后的内容。',
    writeArticle: async (slug, markdown) => { writes.push({ slug, markdown }); return `articles/${slug}.md`; },
    today: () => '2026-11-29',
  });
  assert.equal(published, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].slug, 'game-witcher');
  assert.match(writes[0].markdown, /^date: '2020-01-02'$/m);
  assert.match(writes[0].markdown, /^contentUpdatedAt: '2026-11-29'$/m);
  assert.doesNotMatch(writes[0].markdown, /更新后的内容/);
  assert.deepEqual(state.games['292030'], {
    slug: 'game-witcher', hash: hashGame(game), postedAt: '2020-01-02', updatedAt: '2026-11-29',
    file: 'articles/game-witcher.md', sourceId: '4483',
  });
});

test('文章写入失败时回滚已提交图片并保留旧文章', async (t) => {
  const { slug, file, imageDir, game, state, imageOptions } = await publicationFixture(t);
  const previousState = structuredClone(state);
  await assert.rejects(publish(game, state, new Set([slug]), false, { confirmed: {}, pending: {} }, {
    fetchImages: (_game, slug) => fetchImages(_game, slug, imageOptions),
    writeBody: async () => '新正文',
    writeArticle: (slug, markdown) => writeArticle(slug, markdown, {
      rename: async () => { throw Object.assign(new Error('article disk full'), { code: 'ENOSPC' }); },
    }),
    today: () => '2026-11-29',
  }), /article disk full/);
  assert.equal(await fs.readFile(file, 'utf8'), '旧文章');
  assert.equal(await fs.readFile(path.join(imageDir, 'cover.webp'), 'utf8'), 'old-cover');
  assert.deepEqual(await fs.readdir(path.dirname(imageDir)), [slug]);
  assert.deepEqual(await fs.readdir(path.dirname(file)), [`${slug}.md`]);
  assert.deepEqual(state, previousState);
});

test('图片提交失败时恢复旧图且不写新文章或发布状态', async (t) => {
  const { slug, file, imageDir, game, state, imageOptions } = await publicationFixture(t);
  const previousState = structuredClone(state);
  let renameCalls = 0;
  let articleWrites = 0;
  const published = await publish(game, state, new Set([slug]), false, { confirmed: {}, pending: {} }, {
    fetchImages: (_game, slug) => fetchImages(_game, slug, {
      ...imageOptions,
      rename: async (from, to) => {
        renameCalls += 1;
        if (renameCalls === 2) throw Object.assign(new Error('image disk full'), { code: 'ENOSPC' });
        return fs.rename(from, to);
      },
    }),
    writeBody: async () => '新正文',
    writeArticle: async () => { articleWrites += 1; },
    today: () => '2026-11-29',
  });
  assert.equal(published, false);
  assert.equal(articleWrites, 0);
  assert.equal(await fs.readFile(file, 'utf8'), '旧文章');
  assert.equal(await fs.readFile(path.join(imageDir, 'cover.webp'), 'utf8'), 'old-cover');
  assert.deepEqual(await fs.readdir(path.dirname(imageDir)), [slug]);
  assert.deepEqual(await fs.readdir(path.dirname(file)), [`${slug}.md`]);
  assert.deepEqual(state.games, previousState.games);
  assert.equal(state.retry['292030'].count, 1);
  assert.match(state.retry['292030'].reason, /图片提交失败：image disk full/);
});

test('新文章写入失败时不得留下新图片目录', async (t) => {
  const { file, imageDir, game, state, imageOptions } = await publicationFixture(t);
  await fs.rm(file);
  await fs.rm(imageDir, { recursive: true });
  state.games = {};
  state.aliases = {};
  await assert.rejects(publish(game, state, new Set(), false, { confirmed: {}, pending: {} }, {
    fetchImages: (_game, slug) => fetchImages(_game, slug, imageOptions),
    writeBody: async () => '新正文',
    writeArticle: (slug, markdown) => writeArticle(slug, markdown, {
      rename: async () => { throw Object.assign(new Error('new article disk full'), { code: 'ENOSPC' }); },
    }),
  }), /new article disk full/);
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  await assert.rejects(fs.access(imageDir), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(path.dirname(imageDir)), []);
  assert.deepEqual(await fs.readdir(path.dirname(file)), []);
  assert.deepEqual(state.games, {});
});

test('文章与六图成功提交并保持 URL、首次发布日期和状态哈希', async (t) => {
  const { slug, file, imageDir, game, state, imageOptions } = await publicationFixture(t);
  state.retry['292030'] = { count: 1, reason: 'offline' };
  const published = await publish(game, state, new Set([slug]), false, { confirmed: {}, pending: {} }, {
    fetchImages: (_game, slug) => fetchImages(_game, slug, imageOptions),
    writeBody: async () => '## 新正文\n\n更新后的内容。',
    today: () => '2026-11-29',
  });
  assert.equal(published, true);
  const markdown = await fs.readFile(file, 'utf8');
  assert.match(markdown, /^date: '2020-01-02'$/m);
  assert.match(markdown, /^contentUpdatedAt: '2026-11-29'$/m);
  assert.match(markdown, /^hero: '\.\.\/assets\/games\/game-test\/cover\.webp'$/m);
  assert.doesNotMatch(markdown, /更新后的内容/);
  assert.deepEqual((await fs.readdir(imageDir)).sort(), [
    'cover.webp', 'logo.webp', 'shot-1.webp', 'shot-2.webp', 'shot-3.webp', 'shot-4.webp',
  ]);
  assert.equal((await fs.readFile(path.join(imageDir, 'cover.webp'))).subarray(0, 4).toString(), 'RIFF');
  assert.deepEqual(await fs.readdir(path.dirname(imageDir)), [slug]);
  assert.deepEqual(await fs.readdir(path.dirname(file)), [`${slug}.md`]);
  assert.deepEqual(state.games['292030'], {
    slug, hash: hashGame(game), postedAt: '2020-01-02', updatedAt: '2026-11-29', file, sourceId: '4483',
  });
  assert.equal(state.retry['292030'], undefined);
  assert.equal(state.aliases['4483'], '292030');
});

test('dry-run 不采集图片、不写正文或文章且不改变发布状态', async () => {
  const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
  const previousState = structuredClone(state);
  const game = completeGame({ nameCn: '测试游戏', nameEn: 'Test Game' });
  const published = await publish(game, state, new Set(), true, { confirmed: {}, pending: {} }, {
    fetchImages: async () => { throw new Error('dry-run 不应采集图片'); },
    writeBody: async () => { throw new Error('dry-run 不应写正文'); },
    writeArticle: async () => { throw new Error('dry-run 不应写文章'); },
  });
  assert.equal(published, true);
  assert.deepEqual(state, previousState);
});

test('每日运行发布候选条目并保留非正式 3A 分类', async () => {
  const top = completeGame({ appid: '1', sourceId: '1', nameCn: '榜单游戏', nameEn: 'Top Game', isConfirmed3A: false,
    storeUrl: 'https://store.steampowered.com/app/1/' });
  const large = completeGame({ appid: '2', sourceId: '2', nameCn: '大包游戏', nameEn: 'Large Game', isConfirmed3A: false,
    sourceUrl: 'https://byrutgame.org/2-large-game.html', url: 'https://byrutgame.org/2-large-game.html',
    descriptionSourceUrl: 'https://byrutgame.org/2-large-game.html', storeUrl: 'https://store.steampowered.com/app/2/' });
  const report = buildCandidateReport([
    { ...top, title: 'Top Game', topRank: 1, detail: { releaseText: '1 января 2020' } },
    { ...large, title: 'Large Game', detail: { releaseText: '1 января 2020', downloadSizes: ['8 ГБ'] } },
  ]);
  const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
  const markdown = [];
  const result = await runDaily(report, [top, large], state, { confirmed: {}, pending: {} }, {
    resolveGame: async (entry) => entry.appid === '1' ? top : large,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeBody: async () => '',
    writeArticle: async (slug, text) => { markdown.push(text); return `${slug}.md`; },
    sleep: async () => {},
  });
  assert.equal(result.added, 2);
  assert.equal(result.failed, 0);
  assert.equal(markdown.length, 2);
  assert.ok(markdown.every((text) => /^isConfirmed3A: false$/m.test(text)));
  assert.ok(markdown.every((text) => /"3A 候选"/.test(text)));
});

test('每日运行只新增缺失文章，哈希相同条目不重复发布', async () => {
  const unchanged = completeGame();
  const fresh = completeGame({ appid: '275850', sourceId: '997', nameCn: '无人深空', nameEn: 'No Mans Sky',
    sourceUrl: 'https://byrutgame.org/997-no-mans-sky.html', url: 'https://byrutgame.org/997-no-mans-sky.html',
    descriptionSourceUrl: 'https://byrutgame.org/997-no-mans-sky.html', storeUrl: 'https://store.steampowered.com/app/275850/' });
  const state = {
    games: { '292030': { slug: 'game-witcher', hash: hashGame(unchanged), postedAt: '2020-01-02', file: 'old.md' } },
    retry: {}, abandoned: {}, aliases: { '4483': '292030' },
  };
  const report = buildCandidateReport([
    { ...unchanged, title: 'Witcher', detail: { releaseText: '18 мая 2015' }, confirmed3A: true },
    { ...fresh, title: 'No Mans Sky', detail: { releaseText: '12 августа 2016' }, confirmed3A: true },
  ]);
  const writes = [];
  const result = await runDaily(report, [unchanged, fresh], state, { confirmed: {}, pending: {} }, {
    resolveGame: async (entry) => entry.appid === '292030' ? unchanged : fresh,
    artifactsComplete: async () => true,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeBody: async () => '正文',
    writeArticle: async (slug, markdown) => { writes.push({ slug, markdown }); return `${slug}.md`; },
    sleep: async () => {},
    today: () => '2026-11-29',
  });
  assert.deepEqual(result, { added: 1, updated: 0, unchanged: 1, retried: 0, failed: 0, abandoned: 0, backlog: 0 });
  assert.deepEqual(writes.map((write) => write.slug), ['game-no-mans-sky']);
  assert.equal(state.games['275850'].postedAt, '2026-11-29');
  assert.equal(state.aliases['997'], '275850');
  assert.equal(Object.keys(state.games).length, 2);
});

test('每日优先解析未发布候选，两类额度各自独立', async () => {
  const entries = Array.from({ length: 5 }, (_, index) => {
    const id = String(index + 1);
    return completeGame({
      appid: id, sourceId: id, nameCn: `游戏${id}`, nameEn: `Game ${id}`, topRank: index + 1,
      sourceUrl: `https://byrutgame.org/${id}-game.html`, url: `https://byrutgame.org/${id}-game.html`,
      descriptionSourceUrl: `https://byrutgame.org/${id}-game.html`,
      storeUrl: `https://store.steampowered.com/app/${id}/`,
    });
  });
  const report = buildCandidateReport(entries, [], { today: '2026-11-29' });
  const state = {
    games: { '1': { slug: 'game-1', hash: hashGame(entries[0]) } },
    retry: {}, abandoned: {}, aliases: {},
  };
  const resolved = [];
  // limit=2 未传分项额度：按对半分，新增 1、刷新 1。解析失败不计额度，故后续未发布候选仍会被解析。
  const result = await runDaily(report, entries, state, { confirmed: {}, pending: {} }, {
    limit: 2,
    resolveGame: async (entry) => { resolved.push(entry.sourceId); return null; },
    sleep: async () => {},
  });
  assert.deepEqual(resolved, ['2', '3', '4', '5', '1']);
  assert.equal(result.failed, 5);
});

test('Steam 解析后同一 appid 只发布一次并登记来源站别名', async () => {
  const candidates = [
    { sourceId: '1', title: 'First', confirmed3A: true, downloads: 10 },
    { sourceId: '2', title: 'Second', confirmed3A: true, downloads: 1 },
  ];
  const report = buildCandidateReport(candidates);
  const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
  const result = await runDaily(report, candidates, state, { confirmed: {}, pending: {} }, {
    resolveGame: async (entry) => completeGame({ sourceId: entry.sourceId }),
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeBody: async () => '正文', writeArticle: async (slug) => `${slug}.md`, sleep: async () => {},
  });
  assert.equal(result.added, 1);
  assert.deepEqual(Object.keys(state.games), ['292030']);
  assert.deepEqual(state.aliases, { '1': '292030', '2': '292030' });
});

test('哈希相同但文章或封面缺失时进入修复而非 unchanged', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-repair-'));
  const savedArticles = config.paths.articles;
  const savedAssets = config.paths.assets;
  config.paths.articles = path.join(root, 'articles');
  config.paths.assets = path.join(root, 'assets');
  t.after(async () => {
    config.paths.articles = savedArticles;
    config.paths.assets = savedAssets;
    await fs.rm(root, { recursive: true, force: true });
  });
  const game = completeGame();
  const slug = 'game-witcher';
  const file = path.join(config.paths.articles, `${slug}.md`);
  const imageDir = path.join(config.paths.assets, slug);
  await fs.mkdir(config.paths.articles, { recursive: true });
  await fs.mkdir(imageDir, { recursive: true });
  await fs.writeFile(file, '旧文章');
  await fs.writeFile(path.join(imageDir, 'cover.webp'), 'cover');
  const state = { games: { '292030': { slug, hash: hashGame(game), file } }, retry: {}, abandoned: {}, aliases: {} };
  const report = buildCandidateReport([{ ...game, title: game.nameEn, confirmed3A: true }]);
  const fetchImages = async (_game, target) => {
    await fs.mkdir(path.join(config.paths.assets, target), { recursive: true });
    for (const role of ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo']) {
      await fs.writeFile(path.join(config.paths.assets, target, `${role}.webp`), role);
    }
    return ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'].map((role) => ({
      role, source: 'byrutgame', file: path.join(config.paths.assets, target, `${role}.webp`),
    }));
  };
  // 文章 + 封面齐全即视为 unchanged，缺截图不再反复重建。
  const unchanged = await runDaily(report, [game], state, { confirmed: {}, pending: {} }, {
    resolveGame: async () => game,
    fetchImages: async () => { throw new Error('完整产物不应重复下载'); },
    sleep: async () => {},
  });
  assert.equal(unchanged.unchanged, 1);
  assert.equal(unchanged.updated, 0);

  // 封面缺失才进入修复。
  await fs.rm(path.join(imageDir, 'cover.webp'));
  const repaired = await runDaily(report, [game], state, { confirmed: {}, pending: {} }, {
    resolveGame: async () => game,
    fetchImages,
    sleep: async () => {},
  });
  assert.equal(repaired.updated, 1);
  assert.equal(repaired.unchanged, 0);
  assert.equal((await fs.readdir(imageDir)).length, 6);
});

test('跨平台绝对文章路径不影响当前环境中完整产物的 unchanged 判定', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'collector-portable-'));
  const savedArticles = config.paths.articles;
  const savedAssets = config.paths.assets;
  config.paths.articles = path.join(root, 'articles');
  config.paths.assets = path.join(root, 'assets');
  t.after(async () => {
    config.paths.articles = savedArticles;
    config.paths.assets = savedAssets;
    await fs.rm(root, { recursive: true, force: true });
  });
  const game = completeGame();
  const slug = 'game-witcher';
  await fs.mkdir(config.paths.articles, { recursive: true });
  await fs.mkdir(path.join(config.paths.assets, slug), { recursive: true });
  await fs.writeFile(path.join(config.paths.articles, `${slug}.md`), '完整文章');
  for (const role of ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo']) {
    await fs.writeFile(path.join(config.paths.assets, slug, `${role}.webp`), role);
  }
  const report = buildCandidateReport([{ ...game, title: game.nameEn, confirmed3A: true }]);
  for (const file of [
    '/home/runner/work/yuangames/yuangames.github.io/site/src/content/articles/game-witcher.md',
    'E:\\old-worktree\\site\\src\\content\\articles\\game-witcher.md',
  ]) {
    const state = {
      games: { '292030': { slug, hash: hashGame(game), file } },
      retry: {}, abandoned: {}, aliases: {},
    };
    const result = await runDaily(report, [game], state, { confirmed: {}, pending: {} }, {
      resolveGame: async () => game,
      writeArticle: async () => { throw new Error('完整产物不应重复发布'); },
      fetchImages: async () => { throw new Error('完整产物不应重复下载'); },
      sleep: async () => {},
    });
    assert.equal(result.unchanged, 1);
    assert.equal(result.updated, 0);
  }
});

test('每日运行更新已发布内容并保留原文件与首次发布日期', async () => {
  const previousGame = completeGame({ appid: '10', sourceId: '1', nameCn: '游戏', nameEn: 'Game',
    sourceUrl: 'https://byrutgame.org/1-game.html', url: 'https://byrutgame.org/1-game.html',
    descriptionSourceUrl: 'https://byrutgame.org/1-game.html', storeUrl: 'https://store.steampowered.com/app/10/', version: 'old' });
  const changed = { ...previousGame, version: 'new' };
  const state = {
    games: { '10': { slug: 'game-game', hash: hashGame(previousGame), postedAt: '2021-02-03', file: 'game-game.md' } },
    retry: {}, abandoned: {}, aliases: { '1': '10' },
  };
  const report = buildCandidateReport([{ ...changed, confirmed3A: true, detail: { releaseText: '1 января 2020' } }]);
  const writes = [];
  const result = await runDaily(report, [changed], state, { confirmed: {}, pending: {} }, {
    resolveGame: async () => changed,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeBody: async () => '更新正文',
    writeArticle: async (slug, markdown) => { writes.push({ slug, markdown }); return `${slug}.md`; },
    sleep: async () => {}, today: () => '2026-11-29',
  });
  assert.equal(result.updated, 1);
  assert.equal(result.added, 0);
  assert.equal(writes[0].slug, 'game-game');
  assert.match(writes[0].markdown, /^date: '2021-02-03'$/m);
  assert.equal(state.games['10'].postedAt, '2021-02-03');
  assert.equal(state.games['10'].hash, hashGame(changed));
});

test('每日发布默认新增与刷新各十篇，分项额度可覆盖', async () => {
  const entries = Array.from({ length: 25 }, (_, index) => ({
    ...completeGame({ appid: String(index + 1), sourceId: String(index + 1), nameCn: `游戏${index + 1}`, nameEn: `Game ${index + 1}`,
      sourceUrl: `https://byrutgame.org/${index + 1}-game.html`, url: `https://byrutgame.org/${index + 1}-game.html`,
      descriptionSourceUrl: `https://byrutgame.org/${index + 1}-game.html`, storeUrl: `https://store.steampowered.com/app/${index + 1}/`,
      version: `v${index + 1}` }),
  }));
  const report = buildCandidateReport(entries.map((entry) => ({ ...entry, confirmed3A: true, downloads: 100 - Number(entry.appid) })));
  const run = async (options) => {
    const calls = [];
    const result = await runDaily(report, entries, { games: {}, retry: {}, abandoned: {}, aliases: {} }, { confirmed: {}, pending: {} }, {
      resolveGame: async (entry) => entry,
      publish: async (game) => { calls.push(game.appid); return true; },
      sleep: async () => {}, ...options,
    });
    return { calls, result };
  };
  // 默认未传 limit 时用配置：新增 10、刷新 10；但候选全未发布，只消耗新增额度。
  assert.equal((await run()).calls.length, 10);
  // 显式 limit 未传分项额度时对半分；候选全未发布，只消耗新增额度。
  assert.equal((await run({ limit: 2 })).calls.length, 1);
  assert.equal((await run({ limit: 0 })).calls.length, 0);
  // 分项额度独立生效：新增 3、刷新 4。
  assert.equal((await run({ addLimit: 3, refreshLimit: 4 })).calls.length, 3);
});

test('新增额度与刷新额度互不挤占，各自独立计数', async () => {
  const entries = Array.from({ length: 25 }, (_, index) => completeGame({
    appid: String(index + 1), sourceId: String(index + 1), nameCn: `游戏${index + 1}`, nameEn: `Game ${index + 1}`,
    sourceUrl: `https://byrutgame.org/${index + 1}-game.html`, url: `https://byrutgame.org/${index + 1}-game.html`,
    descriptionSourceUrl: `https://byrutgame.org/${index + 1}-game.html`,
    storeUrl: `https://store.steampowered.com/app/${index + 1}/`,
  }));
  // 前 5 条已发布且内容有变，后 20 条未发布；两类各占各的额度。
  const state = {
    games: Object.fromEntries(entries.slice(0, 5).map((entry) => [entry.appid, { slug: `game-${entry.nameEn.toLowerCase().replace(/\s+/g, '-')}`, hash: 'stale', postedAt: '2020-01-01', file: `${entry.appid}.md` }])),
    retry: {}, abandoned: {}, aliases: {},
  };
  const report = buildCandidateReport(entries.map((entry) => ({ ...entry, confirmed3A: true })));
  const result = await runDaily(report, entries, state, { confirmed: {}, pending: {} }, {
    limit: 4,
    resolveGame: async (entry) => entry,
    artifactsComplete: async () => false,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeArticle: async (slug) => `${slug}.md`,
    sleep: async () => {},
  });
  assert.equal(result.added, 2);
  assert.equal(result.updated, 2);
});

test('未发布候选再多重试也不占用已发布刷新额度', async () => {
  const published = completeGame({
    appid: '1', sourceId: '1', nameCn: '已发布游戏', nameEn: 'Published Game', version: 'new',
  });
  const stale = completeGame({ appid: '2', sourceId: '2', nameCn: '积压游戏', nameEn: 'Stale Game' });
  // 积压未发布条目带重试标记：会先被解析，但解析失败后不得吃掉已发布刷新额度。
  const stateWithRetry = {
    games: { '1': { slug: 'game-published-game', hash: 'stale', postedAt: '2020-01-01', file: 'old.md' } },
    retry: { '2': { count: 1, title: '积压游戏', reason: 'Steam 解析失败', transient: true } },
    abandoned: {}, aliases: { '1': '1' },
  };
  const report = buildCandidateReport([
    { ...published, title: 'Published Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
    { ...stale, title: 'Stale Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
  ]);
  const writes = [];
  const result = await runDaily(report, [published, stale], stateWithRetry, { confirmed: {}, pending: {} }, {
    limit: 10,
    resolveGame: async (entry) => entry.appid === '1' ? entry : null,
    artifactsComplete: async () => false,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeArticle: async (slug) => { writes.push(slug); return `${slug}.md`; },
    sleep: async () => {},
  });
  assert.equal(result.added, 0);
  assert.equal(result.failed, 1);
  assert.equal(result.updated, 1);
  assert.deepEqual(writes, ['game-published-game']);
});

test('暂时性失败累计到上限后退出队列，不再白耗新增额度', async () => {
  const stale = completeGame({ appid: '2', sourceId: '2', nameCn: '积压游戏', nameEn: 'Stale Game' });
  const fresh = completeGame({
    appid: '3', sourceId: '3', nameCn: '新游戏', nameEn: 'Fresh Game',
    sourceUrl: 'https://byrutgame.org/3-fresh-game.html', url: 'https://byrutgame.org/3-fresh-game.html',
    descriptionSourceUrl: 'https://byrutgame.org/3-fresh-game.html', storeUrl: 'https://store.steampowered.com/app/3/',
  });
  // 积压条目已 transient 2 轮：本轮再失败一次即达上限 3，下轮起移出队列。
  const state = {
    games: {}, retry: { '2': { count: 0, title: '积压游戏', reason: 'Steam 解析失败', transient: true, transientRounds: 2 } },
    abandoned: {}, aliases: {},
  };
  const report = buildCandidateReport([
    { ...stale, title: 'Stale Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
    { ...fresh, title: 'Fresh Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
  ]);
  const writes = [];
  const result = await runDaily(report, [stale, fresh], state, { confirmed: {}, pending: {} }, {
    addLimit: 1,
    resolveGame: async (entry) => entry.appid === '3' ? fresh : null,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeArticle: async (slug) => { writes.push(slug); return `${slug}.md`; },
    sleep: async () => {},
  });
  assert.equal(state.retry['2'].transientRounds, 3);
  assert.equal(result.backlog, 0);
  assert.deepEqual(writes, ['game-fresh-game']);
  // 下一轮：积压条目不再被解析，额度全部留给可发布候选。
  const nextState = structuredClone(state);
  const resolved = [];
  const second = await runDaily(report, [stale, fresh], nextState, { confirmed: {}, pending: {} }, {
    addLimit: 1,
    resolveGame: async (entry) => { resolved.push(entry.sourceId); return entry.appid === '3' ? fresh : null; },
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeArticle: async (slug) => `${slug}.md`,
    sleep: async () => {},
  });
  assert.deepEqual(resolved, ['3']);
  assert.equal(second.backlog, 1);
});

test('积压条目进入主映射后恢复排队，不永久失去发布机会', async () => {
  const stale = completeGame({ appid: '2', sourceId: '2', nameCn: '积压游戏', nameEn: 'Stale Game' });
  const report = buildCandidateReport([
    { ...stale, title: 'Stale Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
  ]);
  const state = {
    games: {}, retry: { '2': { count: 0, title: 'Stale Game', reason: 'Steam 解析失败', transient: true, transientRounds: 5 } },
    abandoned: {}, aliases: {},
  };
  // 未进映射：仍是积压，不解析。
  const idle = await runDaily(report, [stale], structuredClone(state), { confirmed: {}, pending: {} }, {
    resolveGame: async () => { throw new Error('积压条目不应被解析'); },
    sleep: async () => {},
  });
  assert.equal(idle.backlog, 1);
  assert.equal(idle.failed, 0);
  // 进入主映射：退场计数清除，恢复解析与发布。
  const writes = [];
  const revived = await runDaily(report, [stale], state, { confirmed: {}, pending: {} }, {
    mappingGames: [{ appid: '2', nameEn: 'Stale Game', nameCn: '积压游戏', delisted: false }],
    resolveGame: async () => stale,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeArticle: async (slug) => { writes.push(slug); return `${slug}.md`; },
    sleep: async () => {},
  });
  assert.equal(revived.backlog, 0);
  assert.equal(revived.added, 1);
  assert.equal(state.retry['2'], undefined);
  assert.deepEqual(writes, ['game-stale-game']);
});

test('每日运行优先补偿待重试条目并在发布成功后销账', async () => {
  const normal = completeGame({ appid: '1', sourceId: '1', nameCn: '普通游戏', nameEn: 'Normal', storeUrl: 'https://store.steampowered.com/app/1/' });
  const retry = completeGame({ appid: '2', sourceId: '2', nameCn: '重试游戏', nameEn: 'Retry',
    sourceUrl: 'https://byrutgame.org/2-retry.html', url: 'https://byrutgame.org/2-retry.html',
    descriptionSourceUrl: 'https://byrutgame.org/2-retry.html', storeUrl: 'https://store.steampowered.com/app/2/' });
  const report = buildCandidateReport([
    { ...normal, downloads: 100, confirmed3A: true },
    { ...retry, downloads: 1, confirmed3A: true },
  ]);
  const state = { games: {}, retry: { '2': { count: 1, reason: 'offline' } }, abandoned: {}, aliases: {} };
  const calls = [];
  const result = await runDaily(report, [normal, retry], state, { confirmed: {}, pending: {} }, {
    resolveGame: async (entry) => { calls.push(`resolve:${entry.appid}`); return entry; },
    publish: async (game, ...args) => { calls.push(`publish:${game.appid}`); return publish(game, ...args); },
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeBody: async () => '正文',
    writeArticle: async (slug) => `${slug}.md`,
    sleep: async () => {},
  });
  assert.deepEqual(calls, ['resolve:2', 'resolve:1', 'publish:2', 'publish:1']);
  assert.equal(result.retried, 1);
  assert.equal(result.added, 2);
  assert.equal(state.retry['2'], undefined);
});

test('翻译接口账号故障不再中断整轮，只把该条记为失败', async () => {
  const entry = { sourceId: '1', appid: '1', title: 'Game', detail: { releaseText: '1 января 2020' } };
  const report = buildCandidateReport([entry], [], { today: '2026-11-29' });
  const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
  const result = await runDaily(report, [entry], state, { confirmed: {}, pending: {} }, {
    resolveGame: async () => { throw Object.assign(new Error('HTTP 402'), { code: 'translation-provider-unavailable' }); },
    sleep: async () => {},
  });
  assert.equal(result.failed, 1);
  assert.equal(result.added, 0);
  assert.match(state.retry['1'].reason, /HTTP 402/);
});

test('免费翻译额度用尽时提前结束整轮，不再解析后续候选', async () => {
  const entries = ['1', '2', '3'].map((id) => ({
    sourceId: id, appid: id, title: `Game ${id}`, detail: { releaseText: '1 января 2020' },
  }));
  const report = buildCandidateReport(entries, [], { today: '2026-11-29' });
  const calls = [];
  const result = await runDaily(
    report,
    entries,
    { games: {}, retry: {}, abandoned: {}, aliases: {}, translations: {} },
    { confirmed: {}, pending: {} },
    {
      resolveGame: async (entry) => {
        calls.push(entry.sourceId);
        return {
          ...entry,
          nameCn: `游戏${entry.sourceId}`,
          descriptionStatus: 'pending-review',
          descriptionReviewReason: 'translation-quota-exhausted',
        };
      },
      sleep: async () => {},
    },
  );
  assert.deepEqual(calls, ['1']);
  assert.equal(result.failed, 1);
  assert.equal(result.added, 0);
});

test('连续失败保留旧文章：暂时性失败不弃用，永久性失败第三次放弃', async () => {
  const old = completeGame({ appid: '10', sourceId: '1', nameCn: '旧游戏', nameEn: 'Old Game', storeUrl: 'https://store.steampowered.com/app/10/' });
  const freshState = () => ({
    games: { '10': { slug: 'game-old-game', hash: hashGame(old), postedAt: '2020-01-01', file: 'game-old-game.md' } },
    retry: {}, abandoned: {}, aliases: { '1': '10' },
  });
  const report = buildCandidateReport([{ ...old, confirmed3A: true }]);

  // 暂时性：Steam 解析失败只登记原因，不累计弃用次数。
  const transientState = freshState();
  for (let round = 1; round <= 3; round += 1) {
    const result = await runDaily(report, [old], transientState, { confirmed: {}, pending: {} }, {
      resolveGame: async () => null,
      sleep: async () => {},
    });
    assert.equal(result.failed, 1, `transient round ${round}: ${JSON.stringify(result)}`);
    assert.equal(transientState.retry['10'].count, 0);
    assert.equal(transientState.retry['10'].transient, true);
    assert.equal(result.abandoned, 0);
    assert.deepEqual(Object.keys(transientState.abandoned), []);
    assert.equal(transientState.games['10'].hash, hashGame(old));
  }

  // 永久性：图片采集失败累计三次后放弃。
  const permanentState = freshState();
  const failingOptions = {
    resolveGame: async () => old,
    fetchImages: async () => { throw new Error('logo.webp 缺图'); },
    sleep: async () => {},
  };
  for (let round = 1; round <= 3; round += 1) {
    const result = await runDaily(report, [old], permanentState, { confirmed: {}, pending: {} }, failingOptions);
    assert.equal(result.failed, 1, `images round ${round}: ${JSON.stringify(result)}`);
    if (round < 3) {
      assert.equal(permanentState.retry['10'].count, round);
      assert.deepEqual(Object.keys(permanentState.abandoned), []);
    } else {
      assert.equal(result.abandoned, 1);
      assert.equal(permanentState.retry['10'], undefined);
      assert.match(permanentState.abandoned['10'].reason, /logo\.webp/);
    }
    assert.equal(permanentState.games['10'].file, 'game-old-game.md');
  }
  const afterAbandon = await runDaily(report, [old], permanentState, { confirmed: {}, pending: {} }, {
    resolveGame: async () => { throw new Error('放弃条目不应再次解析'); },
  });
  assert.equal(afterAbandon.failed, 0);
  assert.equal(afterAbandon.abandoned, 0);
});

test('发布遇到六图失败进入待审且不写文章或发布状态', async () => {
  const state = { games: {}, retry: {}, abandoned: {}, aliases: {} };
  const game = completeGame({ nameCn: '巫师3', nameEn: 'Witcher' });
  const options = { fetchImages: async () => { throw new GalleryError('logo.webp 缺图'); } };
  const published = await publish(game, state, new Set(), false, { confirmed: {}, pending: {} }, options);
  assert.equal(published, false);
  assert.deepEqual(state.games, {});
  assert.equal(state.retry['292030'].count, 1);
  assert.match(state.retry['292030'].reason, /logo\.webp/);
  await publish(game, state, new Set(), false, { confirmed: {}, pending: {} }, options);
  await publish(game, state, new Set(), false, { confirmed: {}, pending: {} }, options);
  assert.equal(state.retry['292030'], undefined);
  assert.equal(state.abandoned['292030'].count, MAX_RETRIES);
});

test('简介待审不再阻断发布，只省略简介字段并正常成稿', async () => {
  const state = { games: { '292030': { slug: 'game-witcher', file: 'old.md' } }, retry: {}, abandoned: {}, aliases: {} };
  let imageCalls = 0;
  const published = await publish({
    appid: '292030', sourceId: '4483', nameCn: '巫师3', nameEn: 'Witcher', nameSource: 'steam',
    sourceUrl: 'https://byrutgame.org/4483-witcher.html',
    descriptionStatus: 'pending-review', descriptionReviewReason: 'translation-request-failed',
  }, state, new Set(), false, { confirmed: {}, pending: {} }, {
    fetchImages: async (_game, slug) => { imageCalls += 1; return galleryImages(slug); },
    writeArticle: async (slug) => `${slug}.md`,
  });
  assert.equal(published, true);
  assert.equal(imageCalls, 1);
  assert.equal(state.games['292030'].slug, 'game-witcher');
  assert.equal(state.retry['292030'], undefined);
});

test('解析失败按次数入队，达到阈值转放弃', () => {
  const state = { retry: {}, abandoned: {} };
  const entry = { sourceId: '9999', appid: '4242', title: 'Broken Game' };
  const reason = '图片采集失败：缺少 logo.webp';
  // 前两次只入队，不放弃。只有永久性失败才累计次数。
  assert.equal(recordFailure(state, entry, reason), false);
  assert.equal(state.aliases['9999'], '4242');
  assert.equal(recordFailure(state, entry, reason), false);
  assert.equal(state.retry['4242'].count, 2);
  assert.deepEqual(Object.keys(state.abandoned), []);
  // 第三次触发放弃并留下原因。
  assert.equal(recordFailure(state, entry, reason), true);
  assert.equal(state.retry['4242'], undefined);
  assert.equal(state.abandoned['4242'].reason, reason);
  assert.equal(state.abandoned['4242'].count, MAX_RETRIES);
  // 成功后销账。
  clearRetry(state, { sourceId: '1', appid: '7' });
  state.retry['7'] = { count: 1 };
  clearRetry(state, { sourceId: '1', appid: '7' });
  assert.equal(state.retry['7'], undefined);
});

test('暂时性失败只登记原因，不累计弃用次数', () => {
  const state = { retry: {}, abandoned: {} };
  const entry = { appid: '5150', title: 'Transient Game' };
  for (let i = 0; i < 5; i += 1) {
    assert.equal(recordFailure(state, entry, 'description,简介待审：translation-unavailable'), false);
  }
  assert.equal(state.retry['5150'].count, 0);
  assert.equal(state.retry['5150'].transient, true);
  assert.equal(state.abandoned['5150'], undefined);
  // Steam 解析失败同样视为暂时性。
  assert.equal(recordFailure(state, entry, 'Steam 解析失败'), false);
  assert.equal(state.retry['5150'].count, 0);
  // 之后遇到永久性失败，才从零开始累计。
  assert.equal(recordFailure(state, entry, '图片采集失败：缺少 logo.webp'), false);
  assert.equal(state.retry['5150'].count, 1);
  assert.equal(state.retry['5150'].transient, undefined);
});

test('限额不足时优先新增，不被已发布刷新挤占', async () => {
  const publishedGame = completeGame({
    appid: '1', sourceId: '1', nameCn: '已发布游戏', nameEn: 'Published Game', version: 'new',
  });
  const freshGame = completeGame({
    appid: '2', sourceId: '2', nameCn: '新游戏', nameEn: 'Fresh Game',
    sourceUrl: 'https://byrutgame.org/2-fresh-game.html', url: 'https://byrutgame.org/2-fresh-game.html',
    descriptionSourceUrl: 'https://byrutgame.org/2-fresh-game.html',
    storeUrl: 'https://store.steampowered.com/app/2/',
  });
  const state = {
    games: {
      '1': {
        slug: 'game-published-game', hash: hashGame({ ...publishedGame, version: 'old' }),
        postedAt: '2020-01-01', file: 'old.md',
      },
    },
    retry: {}, abandoned: {}, aliases: { '1': '1' },
  };
  const report = buildCandidateReport([
    { ...publishedGame, title: 'Published Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
    { ...freshGame, title: 'Fresh Game', confirmed3A: true, detail: { releaseText: '1 января 2020' } },
  ]);
  const writes = [];
  const result = await runDaily(report, [publishedGame, freshGame], state, { confirmed: {}, pending: {} }, {
    limit: 1,
    resolveGame: async (entry) => entry,
    fetchImages: async (_game, slug) => galleryImages(slug),
    writeArticle: async (slug) => { writes.push(slug); return `${slug}.md`; },
    sleep: async () => {},
  });
  assert.equal(result.added, 1);
  assert.equal(result.updated, 0);
  assert.deepEqual(writes, ['game-fresh-game']);
});
