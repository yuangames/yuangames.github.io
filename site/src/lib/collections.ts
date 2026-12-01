/** Pure list helpers shared by the pages. No content, config or i18n imports: unit-testable. */
export type CollectionItem = {
  href: string;
  desk: { id: string };
  data: {
    series?: string | null;
    page?: number | null;
    tags?: string[] | null;
    date: Date;
  };
};

/**
 * One series is one entry in any list, represented by its first page and carrying the page
 * count for the folio. Single-page pieces keep their place untouched.
 */
export const collapseSeries = <T extends CollectionItem>(
  items: T[],
): (T & { seriesPages?: number })[] => {
  // The key carries the desk: two desks may file a series of the same name.
  const groups = new Map<string, T[]>();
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

/**
 * What to read next. Shared tags weigh double a shared desk, and the pool arrives newest
 * first, so pieces that tie on score stay in date order.
 */
export const related = <T extends CollectionItem>(
  item: T,
  pool: T[],
  limit: number,
): T[] => {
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
