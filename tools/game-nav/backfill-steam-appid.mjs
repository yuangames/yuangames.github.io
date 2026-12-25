// 一次性回刷：给四个栏目的文章补 steamAppid（以及可解析的 game 游戏条目 slug）。
// 用法：node tools/game-nav/backfill-steam-appid.mjs [--dry-run]
// 只改 frontmatter，不改正文；重复执行无新增改动。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const articlesDir = path.join(root, 'site/src/content/articles');
const picksFile = path.join(root, 'tools/guide-collector/data/picks.json');
const gameListFile = path.join(root, 'tools/game-collector/data/game-list.json');
const dryRun = process.argv.includes('--dry-run');

const normalizeName = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .toLowerCase();

const unquote = (raw) => {
  const value = String(raw ?? '').trim();
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  return value;
};

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return {};
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line);
    if (field) fields[field[1]] = unquote(field[2]);
  }
  return fields;
}

function editFrontmatter(text, edit) {
  const match = /^---(\r?\n)([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return text;
  const eol = match[1] === '\r\n' ? '\r\n' : '\n';
  const lines = edit(match[2].split(/\r?\n/));
  return `---${eol}${lines.join(eol)}${eol}---${text.slice(match[0].length)}`;
}

function setField(lines, key, value, afterKeys = []) {
  const index = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (index >= 0) {
    lines[index] = `${key}: ${value}`;
    return lines;
  }
  let insertAfter = -1;
  for (const candidate of afterKeys) {
    const found = lines.findIndex((line) => line.startsWith(`${candidate}:`));
    if (found > insertAfter) insertAfter = found;
  }
  lines.splice(insertAfter >= 0 ? insertAfter + 1 : lines.length, 0, `${key}: ${value}`);
  return lines;
}

const appidFromArticle = (fields) => {
  if (/^\d+$/.test(String(fields.steamAppid ?? ''))) return String(fields.steamAppid);
  const match = /store\.steampowered\.com\/app\/(\d+)/.exec(String(fields.storeLinks ?? ''));
  return match?.[1] ?? '';
};

const files = (await fs.readdir(articlesDir)).filter((name) => name.endsWith('.md')).sort();
const texts = new Map();
const fieldsBySlug = new Map();
for (const file of files) {
  const slug = file.slice(0, -3);
  const text = await fs.readFile(path.join(articlesDir, file), 'utf8');
  texts.set(slug, text);
  fieldsBySlug.set(slug, parseFrontmatter(text));
}

// 1. 站内游戏库索引：slug 与标题/英文名/中文名，供跨栏目解析。
const gameBySlug = new Map();
const gameSlugByAppid = new Map();
const gameNameIndex = new Map();
for (const [slug, fields] of fieldsBySlug) {
  if (fields.desk !== 'games') continue;
  const appid = appidFromArticle(fields);
  gameBySlug.set(slug, { appid, title: fields.title ?? '', subtitle: fields.subtitle ?? '' });
  if (appid) gameSlugByAppid.set(appid, slug);
  for (const name of [fields.title, fields.subtitle]) {
    const key = normalizeName(name);
    if (!key) continue;
    if (!gameNameIndex.has(key)) gameNameIndex.set(key, new Set());
    gameNameIndex.get(key).add(slug);
  }
}

// 2. 基础映射索引：只对唯一命中的展示名补 appid，不猜。
let gameList = [];
try {
  const parsed = JSON.parse(await fs.readFile(gameListFile, 'utf8'));
  gameList = Array.isArray(parsed.games) ? parsed.games : [];
} catch {
  gameList = [];
}
const mappingNameIndex = new Map();
for (const entry of gameList) {
  if (entry?.appid == null || entry.delisted === true) continue;
  for (const name of [entry.nameEn, entry.nameCn]) {
    const key = normalizeName(name);
    if (!key) continue;
    if (!mappingNameIndex.has(key)) mappingNameIndex.set(key, new Set());
    mappingNameIndex.get(key).add(String(entry.appid));
  }
}

// 3. 攻略 picks：series -> steamAppid/gameSlug。
const picksBySeries = new Map();
try {
  const picks = JSON.parse(await fs.readFile(picksFile, 'utf8'));
  for (const pick of Array.isArray(picks) ? picks : []) {
    if (pick?.series) picksBySeries.set(pick.series, pick);
  }
} catch {
  // picks 缺失时不回刷攻略，不影响其他栏目。
}

const changed = [];
const counts = { games: 0, mods: 0, guides: 0, trainers: 0, trainersNameOnly: 0, trainersSkipped: 0 };
const updates = new Map();

for (const [slug, text] of texts) {
  const fields = fieldsBySlug.get(slug);
  const desk = fields.desk;
  let next = text;

  if (desk === 'games') {
    const appid = appidFromArticle(fields);
    if (appid && String(fields.steamAppid ?? '') !== appid) {
      next = editFrontmatter(text, (lines) =>
        setField(lines, 'steamAppid', appid, ['platforms', 'isConfirmed3A', 'releaseDate', 'genres']),
      );
      counts.games += 1;
    }
  } else if (desk === 'mods') {
    const appid = gameBySlug.get(fields.game)?.appid ?? '';
    if (appid && String(fields.steamAppid ?? '') !== appid) {
      next = editFrontmatter(text, (lines) => setField(lines, 'steamAppid', appid, ['game']));
      counts.mods += 1;
    }
  } else if (desk === 'guides') {
    const pick = picksBySeries.get(fields.series);
    const appid = /^\d+$/.test(String(pick?.steamAppid ?? '')) ? String(pick.steamAppid) : '';
    // 1. picks 显式写了 gameSlug 优先；2. 没写时按 appid 反查站内游戏条目，查不到则留空。
    const gameSlug = pick?.gameSlug && gameBySlug.has(pick.gameSlug)
      ? pick.gameSlug
      : gameSlugByAppid.get(appid) ?? '';
    const needsGame = gameSlug && fields.game !== gameSlug;
    const needsAppid = appid && String(fields.steamAppid ?? '') !== appid;
    if (needsGame || needsAppid) {
      next = editFrontmatter(text, (lines) => {
        if (needsGame) setField(lines, 'game', JSON.stringify(gameSlug), ['page', 'series']);
        if (needsAppid) setField(lines, 'steamAppid', appid, ['game', 'page', 'series']);
        return lines;
      });
      counts.guides += 1;
    }
  } else if (desk === 'trainers') {
    const direct = gameBySlug.get(fields.game);
    const gameName = fields.game ?? '';
    const matchedSlugs = gameNameIndex.get(normalizeName(gameName));
    const matchedSlug = matchedSlugs?.size === 1 ? [...matchedSlugs][0] : '';
    const game = direct ?? (matchedSlug ? gameBySlug.get(matchedSlug) : undefined);
    let appid = game?.appid ?? '';
    let nextGameSlug = matchedSlug;
    if (!appid) {
      const mapped = mappingNameIndex.get(normalizeName(gameName));
      if (mapped?.size === 1) appid = [...mapped][0];
    }
    if (appid) {
      const needsAppid = String(fields.steamAppid ?? '') !== appid;
      const needsGame = nextGameSlug && fields.game !== nextGameSlug;
      if (needsAppid || needsGame) {
        next = editFrontmatter(text, (lines) => {
          if (needsGame) setField(lines, 'game', JSON.stringify(nextGameSlug), ['kicker', 'format']);
          if (needsAppid) setField(lines, 'steamAppid', appid, ['game']);
          return lines;
        });
        counts.trainers += 1;
        if (!nextGameSlug && !game) counts.trainersNameOnly += 1;
      }
    } else if (String(fields.steamAppid ?? '') === '') {
      counts.trainersSkipped += 1;
    }
  }

  if (next !== text) {
    changed.push({ file: `${slug}.md`, text: next });
    updates.set(`${slug}.md`, next);
  }
}

if (!dryRun) {
  for (const [file, content] of updates) {
    await fs.writeFile(path.join(articlesDir, file), content, 'utf8');
  }
}

console.log(
  JSON.stringify(
    {
      dryRun,
      totalFiles: files.length,
      changedFiles: changed.length,
      counts,
      sample: changed.slice(0, 8).map((entry) => entry.file),
    },
    null,
    2,
  ),
);