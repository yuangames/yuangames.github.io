import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dedupeBackfillEntries, parseLegacyArticle, requiredGameReasons, runBackfill, sha256Text, validateBackfillTranslation } from '../src/backfill.js';
import { resolveGame, publish, gameReviewReasons } from '../src/index.js';
import { config } from '../src/config.js';

const source = {
  slug: 'game-example',
  appid: '123',
  sourceUrl: 'https://byrutgame.org/1-example.html',
  paragraphs: ['Исходный абзац.'],
};

const translation = {
  slug: source.slug,
  appid: source.appid,
  sourceUrl: source.sourceUrl,
  sourceParagraphCount: 1,
  sourceSha256: '6e5f44c95ffabe24398d92513f523b0a21646f8b09e394e3bbd625a4e222ecf9',
  paragraphs: ['这是对应的中文翻译。'],
  translatedAt: '2026-11-29',
  translationMethod: 'assistant-ru-zh-full',
};

test('回填发布保留输入 slug 与首次日期，并让游戏页通用正文为空', async () => {
  const game = {
    appid: '123', sourceId: '1', nameCn: '既有中文名', nameEn: 'Example', nameSource: 'existing-article',
    descriptionStatus: 'ready', descriptionParagraphs: translation.paragraphs,
    coverAlt: '既有中文名封面', deckLine: '测试导语', developer: 'Studio', publisher: 'Studio',
    releaseDate: '2020-01-01', genres: ['独立'], platforms: ['PC'], url: source.sourceUrl,
    sourceUrl: source.sourceUrl, descriptionSourceUrl: source.sourceUrl,
    sourceVersion: 'v1', sourceUpdatedAt: '2026-11-29', storeUrl: 'https://store.steampowered.com/app/123/',
    steamRating: 90, steamReviewCount: 100,
    languages: { interface: ['简体中文'], audio: [], subtitles: ['简体中文'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' },
    pcMinimum: { os: 'Windows 10', processor: 'CPU', memory: '4 GB', graphics: 'GPU', storage: '1 GB', source: 'steam' },
    pcRecommended: { os: 'Windows 10', processor: 'CPU', memory: '8 GB', graphics: 'GPU', storage: '2 GB', source: 'steam' },
  };
  const images = ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'].map((role) => ({
    role, source: 'byrutgame', url: `https://img.byrutgame.org/${role}.webp`,
    file: `${config.paths.assets}/game-original/${role}.webp`,
  }));
  const state = { games: {}, aliases: {}, retry: {}, abandoned: {} };
  let written;
  const published = await publish(game, state, new Set(), false, { confirmed: {}, pending: {} }, {
    slug: 'game-original', postedAt: '2026-11-28', body: '', today: () => '2026-11-29',
    fetchImages: async () => images,
    writeArticle: async (slug, markdown) => { written = { slug, markdown }; return `${slug}.md`; },
    writeBody: async () => { throw new Error('游戏页不得生成通用正文'); },
  });
  assert.equal(published, true);
  assert.equal(written.slug, 'game-original');
  assert.match(written.markdown, /^date: '2026-11-28'$/m);
  assert.match(written.markdown, /^descriptionParagraphs: /m);
  assert.doesNotMatch(written.markdown, /一句话概览|这是什么游戏|配置需求/);
  assert.deepEqual(state.games['123'], {
    slug: 'game-original', hash: state.games['123'].hash, postedAt: '2026-11-28', updatedAt: '2026-11-29',
    file: 'game-original.md', sourceId: '1',
  });
});

test('旧条目解析只读取身份字段，兼容单引号数组等无关 frontmatter', () => {
  const article = parseLegacyArticle('game-example.md', `---
title: "既有中文名"
subtitle: 'Example'
byline: ['yuangames-games']
genres: ['独立', '模拟']
date: '2026-11-28'
sourceUrl: "${source.sourceUrl}"
storeLinks: [{"label":"Steam 商店页","href":"https://store.steampowered.com/app/123/?l=schinese"}]
---
旧正文`);
  assert.deepEqual(article, {
    slug: 'game-example', appid: '123', title: '既有中文名', subtitle: 'Example', date: '2026-11-28',
    sourceUrl: source.sourceUrl, storeUrl: 'https://store.steampowered.com/app/123/?l=schinese',
  });
});

test('回填沿用基线中文名作为证据，但 Steam 官方中文名仍优先', async () => {
  const entry = {
    appid: '123', sourceId: '1', title: 'Example',
    detail: {
      url: source.sourceUrl,
      descriptionParagraphs: source.paragraphs,
      sourceVersion: 'v1', sourceUpdatedAt: '2026-11-29',
    },
  };
  const raw = {
    appid: '123', nameCn: 'Example', nameEn: 'Example', developer: 'Studio', publisher: 'Studio',
    releaseDate: '2020-01-01', releaseText: '2020-01-01', genres: ['Indie'], platforms: ['Windows'],
    languages: { interface: ['简体中文'], audio: ['英语'], subtitles: ['简体中文'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' },
    pcMinimum: { os: 'Windows 10', processor: 'CPU', memory: '4 GB', graphics: 'GPU', storage: '1 GB' },
    pcRecommended: { os: 'Windows 11', processor: 'CPU', memory: '8 GB', graphics: 'GPU', storage: '2 GB' },
  };
  const options = {
    resolveSteam: async () => raw,
    translateDescription: async () => ({ paragraphs: translation.paragraphs }),
    existingNameCn: '既有中文名',
  };
  const existing = await resolveGame(entry, { example: '词表中文名' }, options);
  assert.equal(existing.nameCn, '既有中文名');
  assert.equal(existing.nameSource, 'existing-article');

  const official = await resolveGame(entry, { example: '词表中文名' }, {
    ...options, resolveSteam: async () => ({ ...raw, nameCn: 'Steam 官方中文名' }),
  });
  assert.equal(official.nameCn, 'Steam 官方中文名');
  assert.equal(official.nameSource, 'steam');
});

async function backfillFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'game-backfill-'));
  const inputArticlesDir = path.join(root, 'input-articles');
  const translationsDir = path.join(root, 'translations');
  const articlesDir = path.join(root, 'articles');
  const assetsDir = path.join(root, 'assets');
  const stateFile = path.join(root, 'state.json');
  const manifestFile = path.join(root, 'audit', 'manifest.json');
  const reviewFile = path.join(root, 'audit', 'review.md');
  await Promise.all([inputArticlesDir, translationsDir, articlesDir, assetsDir].map((dir) => fs.mkdir(dir, { recursive: true })));
  const legacy = (slug) => `---\ntitle: "既有中文名"\nsubtitle: "Example"\ndate: '2026-11-28'\nsourceUrl: "${source.sourceUrl}"\nstoreLinks: [{"label":"Steam 商店页","href":"https://store.steampowered.com/app/123/"}]\n---\n\n## 旧正文\n`;
  await fs.writeFile(path.join(inputArticlesDir, 'game-example.md'), legacy('game-example'));
  await fs.writeFile(path.join(inputArticlesDir, 'game-example-2.md'), legacy('game-example-2'));
  await fs.writeFile(path.join(translationsDir, 'game-example.translation.json'), JSON.stringify(translation, null, 2));
  await fs.writeFile(stateFile, JSON.stringify({ version: 2, games: {}, aliases: {}, retry: {}, abandoned: {}, pool: [] }, null, 2));
  const detail = {
    url: source.sourceUrl, title: 'Example', descriptionParagraphs: source.paragraphs, descriptionError: '',
    sourceVersion: 'v1', sourceUpdatedAt: '2026-11-29', cover: '', screenshots: [], logo: '',
  };
  const game = {
    appid: '123', sourceId: '1', nameCn: '既有中文名', nameEn: 'Example', nameSource: 'existing-article',
    descriptionStatus: 'ready', descriptionParagraphs: translation.paragraphs, descriptionSourceUrl: source.sourceUrl,
    coverAlt: '既有中文名封面', deckLine: '测试导语', developer: 'Studio', publisher: 'Studio',
    releaseDate: '2020-01-01', genres: ['独立'], platforms: ['PC'], url: source.sourceUrl, sourceUrl: source.sourceUrl,
    sourceVersion: 'v1', sourceUpdatedAt: '2026-11-29', storeUrl: 'https://store.steampowered.com/app/123/',
    steamRating: 90, steamReviewCount: 100,
    languages: { interface: ['简体中文'], audio: [], subtitles: ['简体中文'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' },
    pcMinimum: ['操作系统: Windows 10', '处理器: CPU', '内存: 4 GB', '显卡: GPU', '存储空间: 1 GB'],
    pcRecommended: ['操作系统: Windows 11', '处理器: CPU', '内存: 8 GB', '显卡: GPU', '存储空间: 2 GB'],
  };
  const dependencies = {
    inputArticlesDir, translationsDir, articlesDir, assetsDir, stateFile, manifestFile, reviewFile,
    expectedInputCount: 2, expectedUniqueCount: 1, today: () => '2026-11-29',
    fetchDetail: async () => detail,
    resolveGame: async () => game,
  };
  return { root, dependencies, game, detail };
}

async function treeHashes(root) {
  const result = {};
  const visit = async (dir) => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(file);
      else result[path.relative(root, file)] = sha256Text(await fs.readFile(file));
    }
  };
  await visit(root);
  return result;
}

test('官方语言表明确无配音时允许空配音数组，但缺少语言来源仍待审', () => {
  const game = {
    steamRating: 90,
    steamReviewCount: 100,
    languages: { interface: ['英语'], audio: [], subtitles: ['英语'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' },
    pcMinimum: { os: 'Windows 10', processor: 'CPU', memory: '4 GB', graphics: 'GPU', storage: '1 GB', source: 'steam' },
    pcRecommended: { os: 'Windows 10', processor: 'CPU', memory: '8 GB', graphics: 'GPU', storage: '2 GB', source: 'steam' },
  };
  assert.deepEqual(gameReviewReasons(game), []);
  assert.deepEqual(gameReviewReasons({ ...game, languages: { ...game.languages, audio: undefined } }), ['language-audio']);
  assert.deepEqual(gameReviewReasons({ ...game, languages: { ...game.languages, interface: [] } }), ['language-interface']);
});

test('翻译过期或六图失败时 apply 不覆盖旧文章与旧素材', async () => {
  for (const failure of ['translation', 'images']) {
    const fixture = await backfillFixture();
    try {
      const oldFile = path.join(fixture.dependencies.articlesDir, 'game-example.md');
      const oldAssetDir = path.join(fixture.dependencies.assetsDir, 'game-example');
      const oldAsset = path.join(oldAssetDir, 'cover.webp');
      await fs.writeFile(oldFile, '旧文章必须保留。');
      await fs.mkdir(oldAssetDir, { recursive: true });
      await fs.writeFile(oldAsset, '旧封面必须保留。');
      let writes = 0;
      let imageCalls = 0;
      const manifest = await runBackfill({
        ...fixture.dependencies,
        mode: 'apply',
        fetchDetail: async () => failure === 'translation'
          ? { ...fixture.detail, descriptionParagraphs: ['Источник изменился.'] }
          : fixture.detail,
        fetchImages: async () => { imageCalls += 1; throw Object.assign(new Error('缺图'), { code: 'missing-image' }); },
        writeArticle: async () => { writes += 1; throw new Error('不得写文章'); },
        saveState: async () => {},
      });
      assert.equal(writes, 0);
      assert.equal(await fs.readFile(oldFile, 'utf8'), '旧文章必须保留。');
      assert.equal(await fs.readFile(oldAsset, 'utf8'), '旧封面必须保留。');
      assert.equal(manifest.games[0].status, failure === 'translation' ? 'blocked' : 'failed');
      assert.equal(manifest.games[0].afterArticleSha256, null);
      assert.equal(imageCalls, failure === 'translation' ? 0 : 1);
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true });
    }
  }
});

test('重复条目清理失败时 publish 事务保留新旧文章、资产和 state', async () => {
  const fixture = await backfillFixture();
  try {
    const canonical = path.join(fixture.dependencies.articlesDir, 'game-example.md');
    const duplicate = path.join(fixture.dependencies.articlesDir, 'game-example-2.md');
    const oldAssets = path.join(fixture.dependencies.assetsDir, 'game-example');
    const duplicateAssets = path.join(fixture.dependencies.assetsDir, 'game-example-2');
    await fs.mkdir(oldAssets, { recursive: true });
    await fs.mkdir(duplicateAssets, { recursive: true });
    await fs.writeFile(canonical, '旧 canonical 文章');
    await fs.writeFile(duplicate, '旧 duplicate 文章');
    await fs.writeFile(path.join(oldAssets, 'cover.webp'), '旧 canonical 图');
    await fs.writeFile(path.join(duplicateAssets, 'cover.webp'), '旧 duplicate 图');
    const stateText = await fs.readFile(fixture.dependencies.stateFile, 'utf8');
    const manifest = await runBackfill({
      ...fixture.dependencies,
      mode: 'apply',
      fetchImages: async (game, slug) => ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'].map((role) => ({
        role, source: 'byrutgame', url: `https://img.byrutgame.org/${role}.webp`,
        file: path.join(fixture.dependencies.assetsDir, slug, `${role}.webp`),
      })),
      writeArticle: async (slug, markdown) => {
        const file = path.join(fixture.dependencies.articlesDir, `${slug}.md`);
        await fs.writeFile(file, markdown);
        return file;
      },
      rename: async (from, to) => {
        if (from === duplicate || from === duplicateAssets) throw Object.assign(new Error('disk busy'), { code: 'EBUSY' });
        return fs.rename(from, to);
      },
      saveState: async () => {},
      saveNameMap: async () => {},
    });
    assert.equal(manifest.games[0].status, 'failed');
    assert.equal(await fs.readFile(canonical, 'utf8'), '旧 canonical 文章');
    assert.equal(await fs.readFile(duplicate, 'utf8'), '旧 duplicate 文章');
    assert.equal(await fs.readFile(path.join(oldAssets, 'cover.webp'), 'utf8'), '旧 canonical 图');
    assert.equal(await fs.readFile(path.join(duplicateAssets, 'cover.webp'), 'utf8'), '旧 duplicate 图');
    assert.equal(await fs.readFile(fixture.dependencies.stateFile, 'utf8'), stateText);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('apply 生成一篇新模板、六张本地图与完整 state，第二次 dry-run 无变更', async () => {
  const fixture = await backfillFixture();
  try {
    const oldFile = path.join(fixture.dependencies.articlesDir, 'game-example.md');
    await fs.writeFile(oldFile, '---\ndate: 2026-11-28\n---\n\n## 旧通用正文\n');
    const imageCalls = [];
    const nameMapWrites = [];
    const nameTable = { confirmed: {}, pending: {} };
    const dependencies = {
      ...fixture.dependencies,
      mode: 'apply',
      fetchImages: async (game, slug, publishOptions) => {
        imageCalls.push({ slug, deferCommit: publishOptions.deferCommit });
        const dir = path.join(fixture.dependencies.assetsDir, slug);
        await fs.mkdir(dir, { recursive: true });
        return Promise.all(['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'].map(async (role) => {
          const file = path.join(dir, `${role}.webp`);
          await fs.writeFile(file, `webp:${role}`);
          return { role, file, source: 'byrutgame', url: `https://img.byrutgame.org/${role}.webp` };
        }));
      },
      writeArticle: async (slug, markdown) => {
        const file = path.join(fixture.dependencies.articlesDir, `${slug}.md`);
        await fs.writeFile(file, markdown);
        return file;
      },
      saveState: async (state) => fs.writeFile(fixture.dependencies.stateFile, `${JSON.stringify(state, null, 2)}\n`),
      saveNameMap: async (map) => { nameMapWrites.push(structuredClone(map)); },
      nameTable,
    };
    const manifest = await runBackfill(dependencies);
    assert.equal(manifest.summary.applied, 1, JSON.stringify(manifest.games[0].error));
    assert.equal(manifest.games[0].status, 'applied');
    assert.deepEqual(imageCalls, [{ slug: 'game-example', deferCommit: true }]);
    assert.deepEqual((await fs.readdir(fixture.dependencies.articlesDir)).sort(), ['game-example.md']);
    assert.deepEqual((await fs.readdir(path.join(fixture.dependencies.assetsDir, 'game-example'))).sort(), [
      'cover.webp', 'logo.webp', 'shot-1.webp', 'shot-2.webp', 'shot-3.webp', 'shot-4.webp',
    ]);
    const article = await fs.readFile(oldFile, 'utf8');
    assert.match(article, /^date: '2026-11-28'$/m);
    assert.match(article, /^descriptionParagraphs: /m);
    assert.doesNotMatch(article, /旧通用正文|一句话概览|这是什么游戏/);
    const state = JSON.parse(await fs.readFile(fixture.dependencies.stateFile, 'utf8'));
    assert.equal(state.games['123'].slug, 'game-example');
    assert.equal(state.games['123'].sourceId, '1');
    assert.equal(state.games['123'].postedAt, '2026-11-28');
    assert.equal(state.games['123'].updatedAt, '2026-11-29');
    assert.equal(state.games['123'].file, oldFile);
    assert.equal(nameMapWrites.length, 1);
    assert.equal(nameMapWrites[0].confirmed.example, '既有中文名');
    assert.equal(nameMapWrites[0].pending.example, undefined);
    assert.match(state.games['123'].hash, /^[a-f0-9]{64}$/);
    assert.equal(manifest.games[0].images.length, 6);
    assert.ok(manifest.games[0].images.every((image) => /^[a-f0-9]{64}$/.test(image.sha256)));
    const review = await fs.readFile(fixture.dependencies.reviewFile, 'utf8');
    assert.match(review, /代理抽查，供维护者合并前复核/);
    assert.doesNotMatch(review, /人类审查/);

    const before = await treeHashes(fixture.root);
    const second = await runBackfill({ ...dependencies, mode: 'dry-run' });
    assert.equal(second.games[0].status, 'unchanged', JSON.stringify(second.games[0].error));
    assert.equal(second.summary.wouldUpdate, 0);
    assert.equal(second.games[0].validations.sixLocalWebp, true);
    assert.ok(second.games[0].images.every((image) => /^[a-f0-9]{64}$/.test(image.sha256)));
    assert.deepEqual(await treeHashes(fixture.root), before);

    await fs.rm(path.join(fixture.dependencies.assetsDir, 'game-example', 'logo.webp'));
    const repaired = await runBackfill(dependencies);
    assert.equal(repaired.games[0].status, 'applied', JSON.stringify(repaired.games[0].error));
    assert.equal(repaired.games[0].validations.sixLocalWebp, true);
    assert.equal(repaired.games[0].images.length, 6);
    assert.ok(repaired.games[0].images.every((image) => /^[a-f0-9]{64}$/.test(image.sha256)));
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('回填解析以旧英文副标题作为 Steam 名称输入，同时保留基线中文名证据', async () => {
  const fixture = await backfillFixture();
  try {
    let resolverEntry;
    let resolverOptions;
    await runBackfill({
      ...fixture.dependencies,
      mode: 'dry-run',
      resolveGame: async (entry, nameTable, options) => {
        resolverEntry = entry;
        resolverOptions = options;
        return fixture.game;
      },
    });
    assert.equal(resolverEntry.title, 'Example');
    assert.equal(resolverOptions.existingNameCn, '既有中文名');
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('翻译来源 URL 与旧条目不一致时阻塞且不得静默改写 URL', async () => {
  const fixture = await backfillFixture();
  try {
    const input = path.join(fixture.dependencies.inputArticlesDir, 'game-example.md');
    const duplicate = path.join(fixture.dependencies.inputArticlesDir, 'game-example-2.md');
    const markdown = await fs.readFile(input, 'utf8');
    await fs.writeFile(input, markdown.replace(source.sourceUrl, 'https://byrutgame.org/2-other.html'));
    await fs.writeFile(duplicate, markdown.replace(source.sourceUrl, 'https://byrutgame.org/2-other.html'));
    await assert.rejects(
      runBackfill({
        ...fixture.dependencies,
        mode: 'dry-run',
        fetchDetail: async () => ({ ...fixture.detail, url: 'https://byrutgame.org/2-other.html' }),
      }),
      (error) => error.code === 'translation-source-url-mismatch',
    );
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('旧条目 Steam 来源 URL 允许迁移到翻译记录的 byrutgame 详情页', async () => {
  const fixture = await backfillFixture();
  try {
    for (const slug of ['game-example', 'game-example-2']) {
      const input = path.join(fixture.dependencies.inputArticlesDir, `${slug}.md`);
      const markdown = await fs.readFile(input, 'utf8');
      await fs.writeFile(input, markdown.replace(source.sourceUrl, 'https://store.steampowered.com/app/123/'));
    }
    const manifest = await runBackfill({ ...fixture.dependencies, mode: 'dry-run' });
    assert.equal(manifest.games[0].status, 'would-update', JSON.stringify(manifest.games[0].error));
    assert.equal(manifest.games[0].sourceUrl, source.sourceUrl);
    assert.equal(manifest.inputs[0].legacySourceUrl, 'https://store.steampowered.com/app/123/');
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('manifest-only、dry-run 与默认清单模式均不写文章、图片、state 或审查文件', async () => {
  for (const mode of ['manifest-only', 'dry-run', 'plan']) {
    const fixture = await backfillFixture();
    try {
      const before = await treeHashes(fixture.root);
      const manifest = await runBackfill({ ...fixture.dependencies, mode });
      assert.equal(manifest.summary.inputCount, 2);
      assert.equal(manifest.summary.uniqueCount, 1);
      assert.equal(manifest.summary.duplicateCount, 1);
      assert.equal(manifest.games[0].status, 'would-update', JSON.stringify(manifest.games[0].error));
      assert.equal(manifest.games[0].slug, 'game-example');
      assert.equal(manifest.games[0].postedAt, '2026-11-28');
      assert.deepEqual(await treeHashes(fixture.root), before);
      await assert.rejects(fs.access(fixture.dependencies.manifestFile), (error) => error.code === 'ENOENT');
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true });
    }
  }
});

test('12 篇输入按 appid 与来源页合并为 11 款，缺氧只保留 canonical slug 和原日期', () => {
  const slugs = [
    'game-baldis-basics-plus', 'game-factorio', 'game-grim-dawn', 'game-kingdoms-and-castles',
    'game-mindustry', 'game-no-mans-sky', 'game-oxygen-not-included',
    'game-pillars-of-eternity-2-deadfire', 'game-pixark', 'game-rimworld',
    'game-the-witcher-3-wild-hunt-remastered',
  ];
  const inputs = slugs.map((slug, index) => ({
    slug, appid: String(index + 1), sourceUrl: `https://byrutgame.org/${index + 1}-game.html`, date: '2026-11-28',
  }));
  inputs.push({ ...inputs[6], slug: 'game-oxygen-not-included-2', date: '2026-11-27' });
  const result = dedupeBackfillEntries(inputs);
  assert.equal(result.inputCount, 12);
  assert.equal(result.uniqueCount, 11);
  assert.equal(result.entries.length, 11);
  assert.deepEqual(result.duplicates, [{
    appid: '7', sourceUrl: inputs[6].sourceUrl, inputSlug: 'game-oxygen-not-included-2',
    canonicalSlug: 'game-oxygen-not-included', date: '2026-11-27',
  }]);
  assert.equal(result.entries[6].slug, 'game-oxygen-not-included');
  assert.equal(result.entries[6].date, '2026-11-27');
});

test('回填翻译拒绝身份漂移、空段落、非中文、残留俄文和禁忌内容', () => {
  const cases = [
    [{ ...translation, slug: 'game-other' }, 'translation-slug-mismatch'],
    [{ ...translation, appid: '999' }, 'translation-appid-mismatch'],
    [{ ...translation, sourceUrl: 'https://example.com/1-example.html' }, 'translation-source-url-mismatch'],
    [{ ...translation, paragraphs: ['第一段。', '第二段。'] }, 'translation-paragraph-count-mismatch'],
    [{ ...translation, paragraphs: ['   '] }, 'translation-empty-paragraph'],
    [{ ...translation, paragraphs: [123] }, 'translation-format'],
    [{ ...translation, paragraphs: ['English only.'] }, 'untranslated-content'],
    [{ ...translation, paragraphs: ['这里仍残留俄文 Осталось。'] }, 'untranslated-content'],
    [{ ...translation, paragraphs: ['请下载种子并激活游戏。'] }, 'forbidden-content'],
    [{ ...translation, translatedAt: 'not-a-date' }, 'translation-schema'],
    [{ ...translation, translationMethod: '' }, 'translation-schema'],
  ];
  for (const [candidate, code] of cases) {
    assert.throws(() => validateBackfillTranslation(candidate, source), (error) => error.code === code);
  }
  assert.throws(
    () => validateBackfillTranslation(translation, { ...source, paragraphs: [] }),
    (error) => error.code === 'missing-description',
  );
});

test('回填硬字段拒绝缺失 Steam URL、占位评分、残缺配置和无效来源 URL', () => {
  const complete = {
    nameCn: '中文名', nameEn: 'Example', appid: '123', sourceId: '1', deckLine: '中文导语', coverAlt: '中文封面',
    developer: 'Studio', publisher: 'Studio',
    releaseDate: '2020-01-01', sourceVersion: 'v1', sourceUpdatedAt: '2026-11-29',
    sourceUrl: source.sourceUrl, storeUrl: 'https://store.steampowered.com/app/123/',
    genres: ['独立'], platforms: ['PC'], steamRating: 90, steamReviewCount: 100,
    languages: { interface: ['简体中文'], audio: ['英语'], subtitles: ['简体中文'], interfaceSource: 'steam', audioSource: 'steam', subtitlesSource: 'steam' },
    pcMinimum: ['OS: Windows 10', 'Processor: CPU', 'Memory: 4 GB', 'Graphics: GPU', 'Storage: 1 GB'],
    pcRecommended: ['OS: Windows 11', 'Processor: CPU', 'Memory: 8 GB', 'Graphics: GPU', 'Storage: 2 GB'],
    descriptionStatus: 'ready', descriptionParagraphs: ['中文简介。'], descriptionSourceUrl: source.sourceUrl,
  };
  assert.deepEqual(requiredGameReasons(complete), []);
  const cases = [
    [{ storeUrl: '' }, 'steam-store-url'],
    [{ storeUrl: 'https://store.steampowered.com/app/999/' }, 'steam-store-appid'],
    [{ sourceUrl: 'https://example.com/1-example.html' }, 'source-url'],
    [{ steamRating: 0 }, 'steam-rating'],
    [{ steamReviewCount: 0 }, 'steam-review-count'],
    [{ languages: { interface: [], audio: [], subtitles: [] } }, 'language-interface'],
    [{ pcMinimum: ['未知'] }, 'pc-minimum'],
    [{ pcRecommended: ['未知'] }, 'pc-recommended'],
    [{ descriptionParagraphs: [] }, 'description'],
    [{ genres: ['抢先体验'] }, 'early-access'],
  ];
  for (const [patch, reason] of cases) {
    assert.ok(requiredGameReasons({ ...complete, ...patch }).includes(reason), reason);
  }
});

test('全部游戏阻塞时 apply 不改写 state 或 name-map', async () => {
  const fixture = await backfillFixture();
  try {
    const stateText = await fs.readFile(fixture.dependencies.stateFile, 'utf8');
    let stateWrites = 0;
    let nameWrites = 0;
    const manifest = await runBackfill({
      ...fixture.dependencies,
      mode: 'apply',
      resolveGame: async () => null,
      saveState: async () => { stateWrites += 1; },
      saveNameMap: async () => { nameWrites += 1; },
    });
    assert.equal(manifest.games[0].status, 'blocked');
    assert.equal(stateWrites, 0);
    assert.equal(nameWrites, 0);
    assert.equal(await fs.readFile(fixture.dependencies.stateFile, 'utf8'), stateText);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
});

test('回填翻译必须与当前 game_desc 的段落数和 UTF-8 JSON 哈希完全一致', () => {
  assert.deepEqual(validateBackfillTranslation(translation, source), {
    sourceSha256: translation.sourceSha256,
    paragraphCount: 1,
  });
  assert.throws(
    () => validateBackfillTranslation({ ...translation, sourceSha256: '0'.repeat(64) }, source),
    (error) => error.code === 'translation-source-hash-mismatch',
  );
  assert.throws(
    () => validateBackfillTranslation({ ...translation, sourceParagraphCount: 2 }, source),
    (error) => error.code === 'translation-source-count-mismatch',
  );
});
