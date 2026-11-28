import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, repoRoot } from './config.js';
import { hasForbiddenDescriptionContent } from './description.js';
import { sourceIdFromUrl, fetchDetail as defaultFetchDetail } from './source.js';
import { gameReviewReasons, publish as defaultPublish, resolveGame as defaultResolveGame } from './index.js';
import { fetchImages as defaultFetchImages } from './images.js';
import { resolve as resolveSteam } from './steam.js';
import { writeArticle as defaultWriteArticle } from './article.js';
import { hashGame, loadState, saveState as defaultSaveState } from './state.js';
import { loadNameMap, saveNameMap as defaultSaveNameMap } from './namemap.js';
import { hasRequirements, parseRequirements } from './requirements.js';

export const sha256Text = (text) =>
  crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

const translationError = (code, message) => Object.assign(new Error(message), { code });

const CANONICAL_DUPLICATE_SLUGS = new Map([
  ['game-oxygen-not-included-2', 'game-oxygen-not-included'],
]);

/** appid 是主键；同 appid 且同来源页的旧重复条目合并到 canonical slug。 */
export function dedupeBackfillEntries(inputs) {
  const byAppid = new Map();
  const duplicates = [];
  for (const input of inputs) {
    const appid = String(input.appid ?? '');
    if (!/^\d+$/.test(appid)) throw translationError('backfill-appid-missing', `${input.slug} 缺少有效 Steam appid`);
    const canonicalSlug = CANONICAL_DUPLICATE_SLUGS.get(input.slug) ?? input.slug;
    const normalized = { ...input, appid, canonicalSlug };
    const previous = byAppid.get(appid);
    if (!previous) {
      byAppid.set(appid, normalized);
      continue;
    }
    const legacySteamSource = (value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.hostname === 'store.steampowered.com'
          && url.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1] === appid;
      } catch { return false; }
    };
    if (previous.sourceUrl !== input.sourceUrl
      && !legacySteamSource(previous.sourceUrl) && !legacySteamSource(input.sourceUrl)) {
      throw translationError('duplicate-source-conflict', `appid ${appid} 的重复条目来源页不一致`);
    }
    const earliestDate = [previous.date, input.date].sort()[0];
    const keep = input.slug === canonicalSlug
      ? { ...normalized, date: earliestDate }
      : { ...previous, date: earliestDate };
    const drop = input.slug === canonicalSlug ? previous : normalized;
    byAppid.set(appid, keep);
    duplicates.push({
      appid,
      sourceUrl: keep.sourceUrl,
      inputSlug: drop.slug,
      canonicalSlug: keep.canonicalSlug,
      date: keep.date,
    });
  }
  const entries = [...byAppid.values()].map(({ canonicalSlug, ...entry }) => ({ ...entry, slug: canonicalSlug }));
  return { entries, duplicates, inputCount: inputs.length, uniqueCount: entries.length };
}

/** 回填只接受与当前 .game_desc 逐段一致且哈希未过期的既有翻译。 */
export function validateBackfillTranslation(translation, source) {
  if (!source || !Array.isArray(source.paragraphs) || source.paragraphs.length === 0
    || source.paragraphs.some((paragraph) => typeof paragraph !== 'string' || !paragraph.trim())) {
    throw translationError('missing-description', '当前 game_desc 缺少有效来源段落');
  }
  if (!translation || typeof translation !== 'object') {
    throw translationError('translation-schema', '翻译 JSON 必须是对象');
  }
  if (translation.slug !== source.slug) {
    throw translationError('translation-slug-mismatch', '翻译 slug 与基线条目不一致');
  }
  if (String(translation.appid ?? '') !== String(source.appid ?? '') || !/^\d+$/.test(String(translation.appid ?? ''))) {
    throw translationError('translation-appid-mismatch', '翻译 appid 与基线条目不一致');
  }
  if (translation.sourceUrl !== source.sourceUrl) {
    throw translationError('translation-source-url-mismatch', '翻译来源 URL 与基线条目不一致');
  }
  let host = '';
  try { host = new URL(source.sourceUrl).hostname.toLowerCase(); } catch { /* 由 schema 拒绝 */ }
  if (host !== 'byrutgame.org' && !host.endsWith('.byrutgame.org')) {
    throw translationError('translation-source-url-mismatch', '翻译来源不是当前 byrutgame 详情页');
  }
  if (!Number.isInteger(translation.sourceParagraphCount)
    || typeof translation.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(translation.sourceSha256)
    || !Array.isArray(translation.paragraphs)
    || typeof translation.translatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(translation.translatedAt)
    || Number.isNaN(Date.parse(translation.translatedAt))
    || typeof translation.translationMethod !== 'string' || !translation.translationMethod.trim()) {
    throw translationError('translation-schema', '翻译 JSON 字段或类型不符合固定 schema');
  }
  if (translation.paragraphs.length !== source.paragraphs.length) {
    throw translationError('translation-paragraph-count-mismatch', '译文段数与当前 game_desc 不一致');
  }
  if (translation.paragraphs.some((paragraph) => typeof paragraph !== 'string')) {
    throw translationError('translation-format', '译文包含非文本段落');
  }
  if (translation.paragraphs.some((paragraph) => !paragraph.trim())) {
    throw translationError('translation-empty-paragraph', '译文包含空段落');
  }
  if (translation.paragraphs.some((paragraph) => /[А-Яа-яЁё]/u.test(paragraph))
    || !translation.paragraphs.some((paragraph) => /[\u3400-\u9fff]/u.test(paragraph))) {
    throw translationError('untranslated-content', '译文必须含中文且不得残留俄文');
  }
  if (translation.paragraphs.some(hasForbiddenDescriptionContent)) {
    throw translationError('forbidden-content', '译文包含下载、磁力、网盘、破解或激活内容');
  }
  if (translation.sourceParagraphCount !== source.paragraphs.length) {
    throw translationError('translation-source-count-mismatch', '翻译记录的来源段数与当前 game_desc 不一致');
  }
  const sourceSha256 = sha256Text(JSON.stringify(source.paragraphs));
  if (translation.sourceSha256 !== sourceSha256) {
    throw translationError('translation-source-hash-mismatch', '翻译记录的来源哈希与当前 game_desc 不一致');
  }
  return { sourceSha256, paragraphCount: source.paragraphs.length };
}

const readIfExists = async (file) => {
  try { return await fs.readFile(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
};

const auditPath = (file) => {
  const relative = path.relative(repoRoot, file);
  return relative && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
    ? relative.split(path.sep).join('/') : file;
};

function parseScalar(value) {
  if (value.startsWith('"') || value.startsWith('[') || value.startsWith('{')) return JSON.parse(value);
  if (value.startsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  return value;
}

/** 旧模板只需读取身份字段；正文与其来源资料不作为新正文复用。 */
export function parseLegacyArticle(filename, markdown) {
  const match = String(markdown).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw translationError('legacy-frontmatter-missing', `${filename} 缺少 frontmatter`);
  const fields = {};
  const identityFields = new Set(['title', 'subtitle', 'date', 'sourceUrl', 'storeLinks']);
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (field && identityFields.has(field[1])) fields[field[1]] = parseScalar(field[2]);
  }
  const slug = filename.replace(/\.md$/i, '');
  const steamLink = (fields.storeLinks ?? []).find((link) => /store\.steampowered\.com\/app\/(\d+)/i.test(link.href ?? ''));
  const appid = steamLink?.href?.match(/store\.steampowered\.com\/app\/(\d+)/i)?.[1];
  if (!appid) throw translationError('legacy-appid-missing', `${slug} 缺少 Steam appid`);
  if (!fields.title || !/^\d{4}-\d{2}-\d{2}$/.test(String(fields.date ?? ''))) {
    throw translationError('legacy-identity-missing', `${slug} 缺少基线标题或首次发布日期`);
  }
  return { slug, appid, title: fields.title, subtitle: fields.subtitle ?? '', date: fields.date, sourceUrl: fields.sourceUrl ?? '', storeUrl: steamLink.href };
}

async function discoverInputs(options) {
  const inputArticlesDir = options.inputArticlesDir ?? config.paths.backfillInputArticles;
  const translationsDir = options.translationsDir ?? config.paths.backfillTranslations;
  const articleFiles = (await fs.readdir(inputArticlesDir)).filter((name) => name.endsWith('.md')).sort();
  const translationFiles = (await fs.readdir(translationsDir)).filter((name) => name.endsWith('.translation.json')).sort();
  const translations = new Map();
  for (const filename of translationFiles) {
    const file = path.join(translationsDir, filename);
    const text = await fs.readFile(file, 'utf8');
    const translation = JSON.parse(text);
    const expectedSlug = filename.replace(/\.translation\.json$/i, '');
    if (translation.slug !== expectedSlug) throw translationError('translation-slug-filename-mismatch', `${filename} 的 slug 与文件名不一致`);
    translations.set(translation.slug, { translation, file, text, sha256: sha256Text(text) });
  }
  const inputs = [];
  for (const filename of articleFiles) {
    const article = parseLegacyArticle(filename, await fs.readFile(path.join(inputArticlesDir, filename), 'utf8'));
    const translation = translations.get(article.slug)?.translation;
    const legacySourceUrl = article.sourceUrl;
    const sourceUrl = translation?.sourceUrl ?? legacySourceUrl;
    if (translation && /^https:\/\/byrutgame\.org\//i.test(legacySourceUrl) && legacySourceUrl !== sourceUrl) {
      throw translationError('translation-source-url-mismatch', `${article.slug} 的旧 byrutgame 来源与翻译记录不一致`);
    }
    inputs.push({ ...article, legacySourceUrl, sourceUrl });
  }
  const deduped = dedupeBackfillEntries(inputs);
  if (deduped.inputCount !== (options.expectedInputCount ?? 12)
    || deduped.uniqueCount !== (options.expectedUniqueCount ?? 11)) {
    throw translationError('backfill-input-count-mismatch', `回填输入应为 ${options.expectedInputCount ?? 12} 篇、${options.expectedUniqueCount ?? 11} 款，实际为 ${deduped.inputCount} 篇、${deduped.uniqueCount} 款`);
  }
  const duplicateBySlug = new Map(deduped.duplicates.map((duplicate) => [duplicate.inputSlug, duplicate.canonicalSlug]));
  const inputRecords = inputs.map((input) => ({
    ...input,
    duplicateOf: duplicateBySlug.get(input.slug) ?? null,
    translationFile: translations.get(input.slug) ? auditPath(translations.get(input.slug).file) : null,
  }));
  const entries = deduped.entries.map((entry) => ({
    ...entry,
    translation: translations.get(entry.slug) ?? null,
  }));
  return { inputs: inputRecords, entries, duplicates: deduped.duplicates, translationCount: translations.size };
}

export function requiredGameReasons(game) {
  const reasons = gameReviewReasons(game);
  for (const [field, value] of Object.entries({
    nameCn: game.nameCn, nameEn: game.nameEn, deckLine: game.deckLine, coverAlt: game.coverAlt,
    developer: game.developer, publisher: game.publisher,
    releaseDate: game.releaseDate, sourceVersion: game.sourceVersion, sourceUpdatedAt: game.sourceUpdatedAt,
    sourceUrl: game.sourceUrl ?? game.url,
  })) {
    if (!String(value ?? '').trim()) reasons.push(field);
  }
  if (!/[一-鿿]/.test(game.nameCn ?? '')) reasons.push('name-cn');
  if (!/[一-鿿]/.test(game.coverAlt ?? '')) reasons.push('cover-alt');
  if (!game.genres?.length) reasons.push('genres');
  if (game.genres?.some((genre) => /抢先体验|early access/i.test(genre))) reasons.push('early-access');
  if (!game.platforms?.includes('PC')) reasons.push('platforms');
  const completeRequirements = (group) => {
    const parsed = Array.isArray(group) ? parseRequirements(group.join('\n')) : group;
    return hasRequirements(parsed);
  };
  if (!completeRequirements(game.pcMinimum)) reasons.push('pc-minimum');
  if (!completeRequirements(game.pcRecommended)) reasons.push('pc-recommended');
  if (game.descriptionStatus !== 'ready' || !game.descriptionParagraphs?.length
    || game.descriptionSourceUrl !== (game.sourceUrl ?? game.url)) reasons.push('description');
  try {
    const source = new URL(game.sourceUrl ?? game.url);
    if (source.protocol !== 'https:' || !(source.hostname === 'byrutgame.org' || source.hostname.endsWith('.byrutgame.org'))
      || !/^\/\d+-[^/]+\.html$/.test(source.pathname)) reasons.push('source-url');
  } catch {
    reasons.push('source-url');
  }
  try {
    const store = new URL(game.storeUrl);
    const match = store.pathname.match(/^\/app\/(\d+)(?:\/|$)/);
    if (store.protocol !== 'https:' || store.hostname !== 'store.steampowered.com' || !match) {
      reasons.push('steam-store-url');
    } else if (match[1] !== String(game.appid)) {
      reasons.push('steam-store-appid');
    }
  } catch {
    reasons.push('steam-store-url');
  }
  return [...new Set(reasons)];
}

const GALLERY_ROLES = ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'];

async function auditExistingImages(slug, assetsDir) {
  const images = await Promise.all(GALLERY_ROLES.map(async (role) => {
    const file = auditPath(path.join(assetsDir, slug, `${role}.webp`));
    try {
      const bytes = await fs.readFile(path.join(assetsDir, slug, `${role}.webp`));
      return { role, file, status: bytes.length ? 'verified' : 'empty', sha256: bytes.length ? sha256Text(bytes) : null };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return { role, file, status: 'missing', sha256: null };
    }
  }));
  return { images, complete: images.every((image) => image.status === 'verified') };
}

function renderReview(manifest) {
  const lines = [
    '# 工单 20 存量游戏回填审查记录', '',
    '审查方式：代理抽查，供维护者合并前复核。本记录不是人工验收结论。', '',
    `- 输入条目：${manifest.summary.inputCount} 篇`,
    `- 唯一游戏：${manifest.summary.uniqueCount} 款`,
    `- 重复合并：${manifest.summary.duplicateCount} 项`,
    `- 已应用：${manifest.summary.applied} 款；保持不变：${manifest.summary.unchanged} 款；阻塞：${manifest.summary.blocked} 款；失败：${manifest.summary.failed} 款`, '',
    '## 逐篇代理抽查', '',
    '| slug | appid | 原日期 | 来源 | 翻译/段落哈希 | 六图 | 结果 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const game of manifest.games) {
    const freshness = game.validations.sourceSha256 ? '通过' : '未通过';
    const images = game.validations.sixLocalWebp ? '6/6 本地 WebP' : '未齐或未应用';
    const result = game.error ? `${game.status}: ${game.error.code} ${game.error.message}` : game.status;
    lines.push(`| ${game.slug} | ${game.appid} | ${game.originalDate} | ${game.sourceUrl} | ${freshness} | ${images} | ${result} |`);
  }
  if (manifest.duplicates.length) {
    lines.push('', '## 重复合并', '');
    for (const duplicate of manifest.duplicates) {
      lines.push(`- ${duplicate.inputSlug} → ${duplicate.canonicalSlug}（appid ${duplicate.appid}，同来源页）`);
    }
  }
  lines.push('', '详细文件哈希、图片角色与自动校验见同目录 `manifest.json`。', '');
  return lines.join('\n');
}

/** 独立一次性回填：预检全部翻译与身份，非 apply 模式只返回清单。 */
export async function runBackfill(options = {}) {
  const mode = options.mode ?? 'plan';
  if (!['plan', 'manifest-only', 'dry-run', 'apply'].includes(mode)) {
    throw translationError('backfill-mode-invalid', `未知回填模式：${mode}`);
  }
  const discovered = await discoverInputs(options);
  const articlesDir = options.articlesDir ?? config.paths.articles;
  const assetsDir = options.assetsDir ?? config.paths.assets;
  const state = await (options.loadState ?? loadState)({ file: options.stateFile ?? config.paths.stateFile });
  const today = options.today ?? (() => new Date().toISOString().slice(0, 10));
  const games = [];
  for (const entry of discovered.entries) {
    const beforeFile = path.join(articlesDir, `${entry.slug}.md`);
    const before = await readIfExists(beforeFile);
    const record = {
      slug: entry.slug, appid: entry.appid, sourceId: sourceIdFromUrl(entry.sourceUrl),
      sourceUrl: entry.sourceUrl, originalDate: entry.date, postedAt: state.games[entry.appid]?.postedAt ?? entry.date,
      baselineTitle: entry.title, translationFile: entry.translation ? auditPath(entry.translation.file) : null,
      translationSha256: entry.translation?.sha256 ?? null, sourceSha256: null, sourceParagraphCount: null,
      status: 'blocked', beforeArticleSha256: before ? sha256Text(before) : null,
      afterArticleSha256: null, file: auditPath(beforeFile), images: [], validations: {}, error: null,
    };
    try {
      if (!entry.translation) throw translationError('translation-missing', '缺少既有翻译 JSON，保留旧内容');
      const translation = entry.translation.translation;
      const detail = await (options.fetchDetail ?? defaultFetchDetail)(entry.sourceUrl);
      if (detail.descriptionError) throw translationError(detail.descriptionError, `当前 game_desc 不可用：${detail.descriptionError}`);
      if (detail.url !== entry.sourceUrl) throw translationError('source-url-mismatch', '当前详情页 canonical URL 与旧条目不一致');
      const freshness = validateBackfillTranslation(translation, {
        slug: entry.slug, appid: entry.appid, sourceUrl: entry.sourceUrl, paragraphs: detail.descriptionParagraphs,
      });
      record.sourceSha256 = freshness.sourceSha256;
      record.sourceParagraphCount = freshness.paragraphCount;
      const sourceId = sourceIdFromUrl(translation.sourceUrl);
      const resolved = await (options.resolveGame ?? defaultResolveGame)({
        ...entry, title: entry.subtitle || entry.title, sourceId, detail,
      }, options.nameTable?.confirmed ?? {}, {
        existingNameCn: entry.title,
        resolveSteam: options.resolveSteam ?? ((candidate) => resolveSteam(candidate, { strictAppid: true })),
        translateDescription: async () => ({ paragraphs: translation.paragraphs }),
      });
      if (!resolved) throw translationError('steam-resolution-failed', 'Steam 资料解析失败');
      if (String(resolved.appid) !== entry.appid) throw translationError('resolved-appid-mismatch', 'Steam 返回 appid 与基线不一致');
      if ((resolved.sourceUrl ?? resolved.url) !== entry.sourceUrl) throw translationError('resolved-source-url-mismatch', '解析结果来源 URL 与旧条目不一致');
      if (JSON.stringify(resolved.descriptionParagraphs) !== JSON.stringify(translation.paragraphs)) {
        throw translationError('resolved-translation-mismatch', '解析结果未使用已验证的既有译文');
      }
      const reviewReasons = requiredGameReasons(resolved);
      if (resolved.descriptionStatus !== 'ready' || reviewReasons.length) {
        throw translationError('publication-fields-missing', `发布硬必填项缺失：${reviewReasons.join(',') || resolved.descriptionReviewReason || 'description'}`);
      }
      const previous = state.games[entry.appid];
      if (previous && previous.slug !== entry.slug) throw translationError('existing-slug-conflict', 'state 中已有 slug 与基线不一致');
      record.validations = {
        url: true, appid: true, sourceParagraphCount: true, sourceSha256: true,
        translatedParagraphCount: true, nonempty: true, chinese: true, noCyrillic: true,
        noForbiddenContent: true, requiredFields: true,
      };
      record.hash = hashGame(resolved);
      const existingImages = await auditExistingImages(entry.slug, assetsDir);
      const contentUnchanged = previous?.hash === record.hash && before !== null;
      record.status = contentUnchanged && existingImages.complete ? 'unchanged' : 'would-update';
      record.validations.sixLocalWebp = existingImages.complete;
      record.game = resolved;
      record.images = existingImages.images;
      if (record.status === 'unchanged') record.afterArticleSha256 = record.beforeArticleSha256;
    } catch (error) {
      record.status = 'blocked';
      record.error = { code: error.code ?? 'backfill-preflight-failed', message: error.message };
    }
    games.push(record);
  }
  const count = (status) => games.filter((game) => game.status === status).length;
  const manifest = {
    schemaVersion: 1,
    mode,
    generatedAt: new Date().toISOString(),
    summary: {
      inputCount: discovered.inputs.length, uniqueCount: discovered.entries.length,
      duplicateCount: discovered.duplicates.length, translationCount: discovered.translationCount,
      wouldUpdate: count('would-update'), unchanged: count('unchanged'), blocked: count('blocked'), failed: 0, applied: 0,
    },
    inputs: discovered.inputs,
    duplicates: discovered.duplicates,
    games,
  };
  if (mode === 'apply') {
    const taken = new Set([
      ...(await fs.readdir(articlesDir).catch(() => [])).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3)),
      ...Object.values(state.games).map((game) => game.slug),
    ]);
    const fetched = new Map();
    const nameTable = options.nameTable ?? { confirmed: {}, pending: {} };
    for (const record of games) {
      if (record.status !== 'would-update') continue;
      try {
        const duplicateCandidates = discovered.duplicates
          .filter((item) => item.appid === record.appid)
          .flatMap((item) => [
            path.join(articlesDir, `${item.inputSlug}.md`),
            path.join(assetsDir, item.inputSlug),
          ]);
        const duplicateTargets = [];
        for (const target of duplicateCandidates) {
          try { await fs.access(target); duplicateTargets.push(target); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
        const written = await (options.publish ?? defaultPublish)(record.game, state, taken, false, nameTable, {
          ...options,
          slug: record.slug,
          articleFile: path.join(articlesDir, `${record.slug}.md`),
          postedAt: record.postedAt,
          body: '',
          today,
          removeAfterWrite: duplicateTargets,
          fetchImages: async (game, slug, publishOptions) => {
            const prepared = await (options.fetchImages ?? defaultFetchImages)(game, slug, publishOptions);
            fetched.set(slug, Array.isArray(prepared) ? prepared : prepared.images);
            return prepared;
          },
          writeArticle: options.writeArticle ?? defaultWriteArticle,
        });
        if (!written) throw translationError('publication-failed', '发布质量门未通过，旧文章保持不变');
        const file = state.games[record.appid].file;
        const markdown = await fs.readFile(file, 'utf8');
        record.status = 'applied';
        record.file = auditPath(file);
        record.afterArticleSha256 = sha256Text(markdown);
        record.hash = state.games[record.appid].hash;
        record.images = await Promise.all(fetched.get(record.slug).map(async (image) => ({
          role: image.role, file: auditPath(image.file), source: image.source, url: image.url,
          sha256: sha256Text(await fs.readFile(image.file)),
        })));
        record.validations.sixLocalWebp = record.images.length === 6
          && record.images.every((image) => image.file.endsWith('.webp'));
        record.duplicatesRemoved = duplicateTargets.map(auditPath);
      } catch (error) {
        record.status = 'failed';
        record.error = { code: error.code ?? 'backfill-apply-failed', message: error.message };
      }
    }
    if (count('applied')) {
      await (options.saveNameMap ?? defaultSaveNameMap)(nameTable);
      await (options.saveState ?? defaultSaveState)(state);
    }
    manifest.summary = {
      ...manifest.summary,
      wouldUpdate: count('would-update'), unchanged: count('unchanged'), blocked: count('blocked'),
      failed: count('failed'), applied: count('applied'),
    };
    const manifestFile = options.manifestFile ?? config.paths.backfillManifest;
    const reviewFile = options.reviewFile ?? config.paths.backfillReview;
    await fs.mkdir(path.dirname(manifestFile), { recursive: true });
    await fs.mkdir(path.dirname(reviewFile), { recursive: true });
    await fs.writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    await fs.writeFile(reviewFile, renderReview(manifest));
  }
  return manifest;
}

async function main() {
  const flags = process.argv.slice(2);
  const known = new Set(['--manifest-only', '--dry-run', '--apply']);
  const unknown = flags.filter((flag) => !known.has(flag));
  const selected = flags.filter((flag) => known.has(flag));
  if (unknown.length || selected.length > 1) {
    throw new Error('用法：pnpm backfill [--manifest-only | --dry-run | --apply]');
  }
  const mode = selected[0] === '--apply' ? 'apply'
    : selected[0] === '--dry-run' ? 'dry-run'
      : selected[0] === '--manifest-only' ? 'manifest-only' : 'plan';
  const manifest = await runBackfill({ mode, nameTable: await loadNameMap() });
  if (mode === 'manifest-only') {
    console.log(JSON.stringify(manifest, null, 2));
    return;
  }
  console.log(`[backfill] 输入 ${manifest.summary.inputCount} 篇 → ${manifest.summary.uniqueCount} 款，重复合并 ${manifest.summary.duplicateCount} 项`);
  for (const game of manifest.games) {
    console.log(`[backfill] ${game.slug} appid=${game.appid} ${game.status}${game.error ? `：${game.error.code} ${game.error.message}` : ''}`);
  }
  console.log(`[backfill] ${JSON.stringify(manifest.summary)}${mode === 'apply' ? '（已落盘）' : '（未落盘）'}`);
  if (mode === 'apply' && (manifest.summary.blocked || manifest.summary.failed)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
