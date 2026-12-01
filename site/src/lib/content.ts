// Collection queries the pages share. Drafts are filtered here, once, so no page can forget
// to. Everything that turns an entry into something printable lives here too, so a card and a
// cover line agree on what a byline or a date looks like.
import { getImage } from 'astro:assets';
import { getCollection, getEntries, getEntry, type CollectionEntry } from 'astro:content';
import type { ImageMetadata } from 'astro';
import { blog, site } from '../config';
import { t } from '../i18n';

export type Article = CollectionEntry<'articles'>;
export type Desk = CollectionEntry<'desks'>;
export type Author = CollectionEntry<'authors'>;

/** Newest first. The only door to the articles collection; `draft` is dropped behind it. */
export const getArticles = async (filter?: (article: Article) => boolean) =>
  (await getCollection('articles', (e) => !e.data.draft && (filter ? filter(e) : true))).sort(
    (a, b) => b.data.date.getTime() - a.data.date.getTime(),
  );

/** Navigation order, which is also the order desks print in down the home page. */
export const getDesks = async () =>
  (await getCollection('desks')).sort((a, b) => a.data.order - b.data.order);

export const deskHref = (desk: string) => `/${desk}/`;
/** A desk id is the route segment and a filename is the slug, so the path needs no third field. */
export const articleHref = (article: Article) => `/${article.data.desk.id}/${article.id}/`;
/**
 * Page one of a series opens at /<desk>/<series> and its continuations hang a page number off
 * it. Only page one may omit the number, or two routes would claim the same URL.
 */
export const seriesHref = (article: Article, page?: number) =>
  `/${article.data.desk.id}/${article.data.series}${page && page > 1 ? `/${page}` : ''}/`;

/**
 * Every page of the series an article belongs to, in reading order. The collection is read
 * directly rather than through getArticles so the desk is matched explicitly: a series id is
 * unique within its desk, not necessarily across the whole site.
 */
export const getSeriesPages = async (article: Article): Promise<Article[]> =>
  (
    article.data.series
      ? await getCollection(
          'articles',
          (e) =>
            !e.data.draft &&
            e.data.desk.id === article.data.desk.id &&
            e.data.series === article.data.series,
        )
      : []
  ).sort((a, b) => (a.data.page ?? 1) - (b.data.page ?? 1));

export const getAuthors = (article: Article) => getEntries(article.data.byline);

const listFormats = new Map<string, Intl.ListFormat>();
const names = (locale: string) =>
  listFormats.get(locale) ??
  listFormats
    .set(locale, new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }))
    .get(locale)!;

// Dates are parsed as UTC midnight; formatting in the local zone would shift a day westward.
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const dates = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const key = locale + JSON.stringify(options);
  return (
    dateFormats.get(key) ??
    dateFormats.set(key, new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })).get(key)!
  );
};
export const formatDate = (date: Date, locale: string = site.locale) =>
  dates(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
/** The month alone, for a list already grouped under the year it belongs to. */
export const formatMonth = (date: Date, locale: string = site.locale) =>
  dates(locale, { month: 'long' }).format(date);

// Computed, never a field. The raw markdown is close enough to the rendered word count.
// Korean, Japanese and Chinese are not spaced into words, so their characters are counted
// instead, at 500 a minute against 200 words. Both rates are editorial guesses worth tuning.
const cjk = /[\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;
export const readingTime = (article: Article) => {
  const body = article.body?.trim() ?? '';
  const characters = body.match(cjk)?.length ?? 0;
  const words = body.replace(cjk, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200 + characters / 500));
};

/**
 * An article with everything a card, a cover line or a plate prints already resolved: the desk
 * it belongs to, the label box text, the byline as prose, the date and the reading time. Pages
 * compose from these rather than awaiting references component by component.
 */
export const present = async (article: Article, locale: string = site.locale) => {
  const desk = (await getEntry(article.data.desk))!;
  return {
    id: article.id,
    data: article.data,
    desk,
    // A series opens at its series route, so every card and byline points there first.
    href: article.data.series ? seriesHref(article, article.data.page ?? 1) : articleHref(article),
    // An article without its own kicker is labelled by the desk that filed it.
    kicker: article.data.kicker ?? desk.data.name,
    byline: names(locale).format((await getAuthors(article)).map((a) => a.data.name)),
    date: formatDate(article.data.date, locale),
    minutes: readingTime(article),
  };
};
/** `seriesPages` rides along once a list has folded a series into one card. */
export type Item = Awaited<ReturnType<typeof present>> & { seriesPages?: number };
export const presentAll = (articles: Article[], locale: string = site.locale) =>
  Promise.all(articles.map((article) => present(article, locale)));

/**
 * One series is one entry in any list, represented by its first page and carrying the page
 * count for the folio. Single-page pieces keep their place untouched, so a desk with no
 * series reads exactly as it did before the fold existed.
 */
export const collapseSeries = (items: Item[]): Item[] => {
  // The key carries the desk: two desks may file a series of the same name.
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    if (!item.data.series) continue;
    const key = `${item.desk.id}/${item.data.series}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const seen = new Set<string>();
  return items.flatMap((item) => {
    const series = item.data.series;
    if (!series) return [item];
    const key = `${item.desk.id}/${series}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const pages = groups.get(key)!;
    const lead = pages.reduce((min, page) =>
      (page.data.page ?? 1) < (min.data.page ?? 1) ? page : min,
    );
    return [{ ...lead, seriesPages: pages.length }];
  });
};

/** The feed folds the same way, straight from the collection: one entry per series. */
export const collapseArticles = (articles: Article[]): Article[] => {
  const groups = new Map<string, Article[]>();
  for (const article of articles) {
    if (!article.data.series) continue;
    const key = `${article.data.desk.id}/${article.data.series}`;
    groups.set(key, [...(groups.get(key) ?? []), article]);
  }
  const seen = new Set<string>();
  return articles.flatMap((article) => {
    const series = article.data.series;
    if (!series) return [article];
    const key = `${article.data.desk.id}/${series}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const pages = groups.get(key)!;
    return [
      pages.reduce((min, page) => ((page.data.page ?? 1) < (min.data.page ?? 1) ? page : min)),
    ];
  });
};

/**
 * A folio: how much is filed here, over what stretch. Articles arrive newest first, so the
 * span runs from the last entry to the first. One piece prints one month. The counting itself
 * is left to the language, which is the only place that knows its own plural rule.
 */
export const deskSpan = (articles: { data: { date: Date } }[], locale: string = site.locale) => {
  if (articles.length === 0) return '';
  const firstDate = articles[articles.length - 1].data.date;
  const lastDate = articles[0].data.date;
  const month = dates(locale, { month: 'long' });
  // 跨年栏目（如修改器按来源发布日期补库）要把年份印出来，否则 “August – December” 会丢上下文。
  const formatter =
    firstDate.getUTCFullYear() === lastDate.getUTCFullYear()
      ? month
      : dates(locale, { year: 'numeric', month: 'long' });
  const first = formatter.format(firstDate);
  const last = formatter.format(lastDate);
  return `${t(locale).stories(articles.length)} · ${first === last ? last : `${first} – ${last}`}`;
};

/**
 * What to read next. Shared tags weigh double a shared desk, and the pool arrives newest
 * first, so pieces that tie on score stay in date order. Pass a pool with the current
 * article -- and anything already printed on the page -- taken out of it.
 */
export const related = (item: Item, pool: Item[], limit: number = blog.relatedPosts) => {
  const tags = new Set(item.data.tags ?? []);
  return pool
    .map((other) => ({
      other,
      score:
        (other.data.tags ?? []).filter((tag) => tags.has(tag)).length * 2 +
        (other.desk.id === item.desk.id ? 1 : 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ other }) => other);
};

/** The dimensions every scraper expects of a share card. */
export const cardSize = { width: 1200, height: 630 };

/**
 * The share card. AVIF is what the photographs ship as and what the pages serve, but the
 * scrapers that read og:image still want a JPEG at the standard size, so it is baked here --
 * once, for the meta tags and the structured data both.
 */
export const shareCard = async (image: ImageMetadata) =>
  (await getImage({ src: image, format: 'jpeg', ...cardSize, fit: 'cover' })).src;
