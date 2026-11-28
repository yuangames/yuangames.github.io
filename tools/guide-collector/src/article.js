// frontmatter 与正文组装。文件名规则与 01 的路由对齐：
//   第 1 页 <series>.md          → /guides/<series>
//   续页    <series>-<n>.md      → /guides/<series>/<n>
// 落盘走 writePages：全部门禁通过后才能调用；中途失败会回滚已写页面。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { sanitizeTitle } from './filters.js';
import { GuideWriteError } from './errors.js';

const SERIES_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const scalar = (value) => JSON.stringify(String(value));
const list = (values) =>
  Array.isArray(values) && values.length > 0 ? `[${values.map(scalar).join(', ')}]` : null;

export const pageSlug = (series, page) => (page <= 1 ? series : `${series}-${page}`);

/** 文章目录到图片文件的相对引用（Markdown 与 Astro image() 都认这个路径）。 */
export function relativeFromArticles(file, base = config.paths.articles) {
  return path
    .relative(base, file)
    .split(path.sep)
    .join('/');
}

/** frontmatter 的 schema 替身：字段齐备、类型正确、slug 合法。返回问题列表，空数组即通过。 */
export function validateFrontmatter(fm) {
  const issues = [];
  const need = (ok, message) => {
    if (!ok) issues.push(message);
  };
  need(typeof fm.title === 'string' && fm.title.trim(), 'title 缺失');
  need(typeof fm.deck === 'string' && fm.deck.trim(), 'deck 缺失');
  need(fm.desk === 'guides', 'desk 必须是 guides');
  need(Array.isArray(fm.byline) && fm.byline.length > 0, 'byline 不能为空');
  need(!Number.isNaN(Date.parse(fm.date)), `date 无法解析：${String(fm.date)}`);
  // 真正的图片解析由 Astro 的 image() 在构建时兜底；这里只挡明显错误（空值、外链）。
  need(
    typeof fm.hero === 'string' && fm.hero.trim() && !/^https?:\/\//i.test(fm.hero),
    'hero 必须是仓库内图片路径',
  );
  need(typeof fm.heroAlt === 'string' && fm.heroAlt.trim(), 'heroAlt 缺失');
  need(typeof fm.heroCredit === 'string' && fm.heroCredit.trim(), 'heroCredit 缺失');
  need(['report', 'photoessay', 'brief'].includes(fm.format), `format 非法：${String(fm.format)}`);
  need(typeof fm.series === 'string' && SERIES_PATTERN.test(fm.series), `series 不是合法 slug：${String(fm.series)}`);
  need(Number.isInteger(fm.page) && fm.page > 0, `page 必须是正整数：${String(fm.page)}`);
  need(
    typeof fm.sourceLine === 'string' && fm.sourceLine.trim() && !/https?:\/\//.test(fm.sourceLine),
    'sourceLine 必须是纯文本',
  );
  for (const field of ['developer', 'publisher', 'subtitle']) {
    if (fm[field] !== undefined) need(typeof fm[field] === 'string' && fm[field].trim(), `${field} 必须是字符串`);
  }
  if (fm.releaseDate !== undefined) {
    need(typeof fm.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fm.releaseDate), 'releaseDate 必须是 YYYY-MM-DD');
  }
  for (const field of ['genres', 'platforms', 'tags']) {
    if (fm[field] !== undefined) {
      need(Array.isArray(fm[field]) && fm[field].every((item) => typeof item === 'string'), `${field} 必须是字符串数组`);
    }
  }
  if (fm.storeLinks !== undefined) {
    need(Array.isArray(fm.storeLinks) && fm.storeLinks.every((l) => l && /^https?:\/\//i.test(l.href)), 'storeLinks 必须是合法的链接数组');
  }
  return issues;
}

function insertImages(markdown, images, base, altText) {
  if (!images.length) return markdown;
  const lines = markdown.split('\n');
  const anchors = [];
  lines.forEach((line, index) => {
    if (/^#{2,6}\s+\S/.test(line)) anchors.push(index);
  });
  if (anchors.length === 0) {
    const first = lines.findIndex((line) => line.trim());
    if (first >= 0) anchors.push(first);
  }
  if (anchors.length === 0) return `${markdown}\n\n${images.map((img) => `![${altText}](${relativeFromArticles(img.file, base)})`).join('\n')}`;

  const buckets = new Map();
  images.forEach((image, index) => {
    const anchor = anchors[index % anchors.length];
    const block = ['', `![${altText}](${relativeFromArticles(image.file, base)})`];
    buckets.set(anchor, [...(buckets.get(anchor) ?? []), ...block]);
  });
  const out = [];
  lines.forEach((line, index) => {
    out.push(line);
    if (buckets.has(index)) out.push(...buckets.get(index));
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * 把清洗后的分页材料组装成可发布的多页稿件。
 *
 * @param {object} params
 * @param {object} params.pick picks.json 条目（title/series/steamAppid/gameSlug）
 * @param {string} params.channelLabel 渠道展示名，如「游民星空」
 * @param {Array} params.cleaned [{page,title,markdown,textLength,headingCount}]
 * @param {Array} params.images [{role,file}] 本系列全部图（含封面）
 * @param {object} [params.meta] GameMeta 回填字段
 * @param {object} [params.content] LLM 元数据 {deck,tags,heroAlt,headings}
 * @param {string} [params.date] 发布日期 YYYY-MM-DD
 */
export function assembleSeries({
  pick,
  channelLabel,
  cleaned = [],
  images = [],
  meta = {},
  content = {},
  date = new Date().toISOString().slice(0, 10),
}) {
  if (!pick?.series) throw new Error('assembleSeries 需要 pick.series');
  const title = sanitizeTitle(pick.title || '攻略') || '攻略';
  const baseTitle = `${title}全流程攻略`;
  const deck =
    content.deck?.trim() ||
    `${baseTitle}：按关卡顺序整理的路线、解谜与 Build 要点，配图为 Steam 官方实机素材。`;
  const tags = [
    ...new Set([...(content.tags ?? []).filter(Boolean), ...(meta.genres ?? []).slice(0, 3), '攻略']),
  ].slice(0, 8);
  const heroImage = images.find((image) => image.role === 'cover');
  if (!heroImage) throw new Error('assembleSeries 缺少封面，无法成稿');
  const heroAlt = content.heroAlt?.trim() || `${title} Steam 官方封面素材`;

  const shotsByPage = new Map();
  for (const image of images) {
    if (image.role === 'cover') continue;
    const page = image.page ?? 1;
    shotsByPage.set(page, [...(shotsByPage.get(page) ?? []), image]);
  }

  const storeLinks =
    Array.isArray(meta.storeLinks) && meta.storeLinks.length
      ? meta.storeLinks
      : pick.steamAppid
        ? [{ label: 'Steam 商店页', href: `https://store.steampowered.com/app/${pick.steamAppid}/?l=schinese` }]
        : [];

  const usedTitles = new Set();
  const pages = cleaned.map((block, index) => {
    const page = block.page ?? index + 1;
    const slug = pageSlug(pick.series, page);
    let pageTitle = block.title ? sanitizeTitle(block.title) : '';
    if (!pageTitle || pageTitle === baseTitle || usedTitles.has(pageTitle)) {
      pageTitle = `${baseTitle}（第 ${page} 页）`;
    }
    usedTitles.add(pageTitle);

    // 分节标题规范化：仅在数量一致时逐条替换，绝不改写正文句子。
    let markdown = block.markdown;
    const normalized = content.headingsByPage?.[page] ?? content.headings ?? [];
    if (normalized.length && normalized.length === block.headingCount) {
      let cursor = 0;
      markdown = markdown.replace(/^##(?!#)\s+\S.*$/gm, (line) => {
        const next = normalized[cursor] ?? line;
        cursor += 1;
        return `## ${String(next).trim()}`;
      });
    }

    markdown = insertImages(markdown, shotsByPage.get(page) ?? [], config.paths.articles, '实机画面');
    const sourceLine = `资料来源：${channelLabel}`;
    markdown = `${markdown.replace(/\n+$/, '')}\n\n${sourceLine}\n`;

    const frontmatter = {
      title: pageTitle,
      deck,
      desk: 'guides',
      kicker: '攻略',
      byline: ['yuangames-games'],
      date,
      hero: relativeFromArticles(heroImage.file),
      heroAlt,
      heroCredit: '实机画面 · 本站整理',
      heroFocus: 'center',
      format: 'report',
      featured: false,
      series: pick.series,
      page,
      sourceLine,
      ...(meta.nameEn ? { subtitle: meta.nameEn } : {}),
      ...(meta.developer ? { developer: meta.developer } : {}),
      ...(meta.publisher ? { publisher: meta.publisher } : {}),
      ...(meta.releaseDate ? { releaseDate: meta.releaseDate } : {}),
      ...(meta.genres?.length ? { genres: meta.genres } : {}),
      ...(meta.platforms?.length ? { platforms: meta.platforms } : {}),
      ...(storeLinks.length ? { storeLinks } : {}),
      ...(tags.length ? { tags } : {}),
    };

    return {
      slug,
      page,
      frontmatter,
      markdown,
      file: `${slug}.md`,
      output: renderPageMarkdown({ frontmatter, markdown }),
    };
  });

  return { pages, title: baseTitle, deck, heroAlt, tags };
}

/** frontmatter 对象 → Markdown 全文。JSON 标量是 YAML 1.2 的子集，不引第三方依赖。 */
export function renderPageMarkdown({ frontmatter, markdown }) {
  const lines = ['---'];
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined || value === null) continue;
    lines.push(`${key}: ${JSON.stringify(value)}`);
  }
  lines.push('---', '', String(markdown).replace(/\n{3,}/g, '\n\n').trim(), '');
  return lines.join('\n');
}

/** 先确认全部门禁通过再调用：顺序写盘，任一失败回滚已写页面。 */
export async function writePages(pages, { dir = config.paths.articles } = {}) {
  await fs.mkdir(dir, { recursive: true });
  const written = [];
  try {
    for (const page of pages) {
      const file = path.join(dir, `${page.slug}.md`);
      await fs.writeFile(file, page.output ?? page.markdown, 'utf8');
      written.push(file);
    }
    return written;
  } catch (error) {
    await Promise.allSettled(written.map((file) => fs.rm(file, { force: true })));
    throw new GuideWriteError(`写盘失败，已回滚 ${written.length} 页：${error.message}`, { cause: error });
  }
}
