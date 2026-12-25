// 同游戏导航大纲的纯逻辑：不读 astro:content，供构建期包装与 node 测试共用。
// 1. 游戏身份以 steamAppid 为主键；MOD 缺字段时经 game 条目反查；2. 解析不出 appid 的修改器用归一化展示名兜底。
export const NAV_DESKS = ['games', 'guides', 'mods', 'trainers'] as const;
export type NavDesk = (typeof NAV_DESKS)[number];

export const FEEDBACK_TYPE_BY_DESK: Record<NavDesk, string> = {
  games: '游戏资料',
  guides: '攻略',
  mods: '模组',
  trainers: '修改器',
};

export interface NavArticle {
  id: string;
  desk: NavDesk;
  title: string;
  subtitle?: string | null;
  game?: string | null;
  steamAppid?: number | null;
  storeLinks?: { href: string }[] | null;
  series?: string | null;
  page?: number | null;
  date: number;
  href: string;
}

export interface NavItem {
  title: string;
  href: string;
}

interface StoredNavItem extends NavItem {
  date: number;
  page: number;
}

export interface NavGroup {
  desk: NavDesk;
  active: boolean;
  count: number;
  items: NavItem[];
}

export interface NavFeedback {
  game: string;
  appid: string;
  slug: string;
  nameEn: string;
}

export interface GameNav {
  gameName: string;
  identity: string;
  groups: NavGroup[];
  feedback: NavFeedback;
}

interface GameMeta {
  slug: string;
  appid: string;
  nameCn: string;
  nameEn: string;
}

interface Bucket {
  meta: { appid: string; slug: string; nameCn: string; nameEn: string };
  groups: Record<NavDesk, Map<string, StoredNavItem>>;
}

export interface GameNavIndex {
  gameBySlug: Map<string, GameMeta>;
  identities: Map<string, Bucket>;
}

export const normalizeGameName = (value: string | null | undefined): string =>
  String(value ?? '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .toLowerCase();

export const gameDisplayLabel = (nameEn: string, nameCn: string): string => {
  const en = nameEn.trim();
  const cn = nameCn.trim();
  if (en && cn && normalizeGameName(en) !== normalizeGameName(cn)) return `${en}（${cn}）`;
  return cn || en;
};

const validAppid = (value: number | string | null | undefined): string => {
  if (value == null) return '';
  const text = String(value);
  return /^\d+$/.test(text) && Number(text) > 0 ? text : '';
};

const appidFromStoreLinks = (links: NavArticle['storeLinks']): string => {
  for (const link of links ?? []) {
    const match = /store\.steampowered\.com\/app\/(\d+)/.exec(link?.href ?? '');
    if (match) return match[1];
  }
  return '';
};

const emptyGroups = (): Record<NavDesk, Map<string, StoredNavItem>> => ({
  games: new Map(),
  guides: new Map(),
  mods: new Map(),
  trainers: new Map(),
});

const resolveAppid = (entry: NavArticle, gameBySlug: Map<string, GameMeta>): string => {
  const direct = validAppid(entry.steamAppid);
  if (direct) return direct;
  if (entry.desk === 'mods' && entry.game) return gameBySlug.get(entry.game)?.appid ?? '';
  return appidFromStoreLinks(entry.storeLinks);
};

/** 构建同游戏索引：跨四个栏目按 appid 归组，攻略系列在组内折叠为首项。 */
export function buildGameNavIndex(entries: NavArticle[]): GameNavIndex {
  const relevant = entries.filter((entry) => NAV_DESKS.includes(entry.desk));
  const gameBySlug = new Map<string, GameMeta>();
  const gameByAppid = new Map<string, GameMeta>();

  for (const entry of relevant) {
    if (entry.desk !== 'games') continue;
    const appid = resolveAppid(entry, new Map());
    if (!appid) continue;
    const meta: GameMeta = {
      slug: entry.id,
      appid,
      nameCn: entry.title,
      nameEn: entry.subtitle ?? '',
    };
    gameBySlug.set(entry.id, meta);
    if (!gameByAppid.has(appid)) gameByAppid.set(appid, meta);
  }

  const identities = new Map<string, Bucket>();
  for (const entry of relevant) {
    const appid = resolveAppid(entry, gameBySlug);
    let identity = '';
    let meta: Bucket['meta'] = { appid: '', slug: '', nameCn: '', nameEn: '' };

    if (appid) {
      identity = `appid:${appid}`;
      const gameMeta = gameByAppid.get(appid);
      if (gameMeta) {
        meta = {
          appid,
          slug: gameMeta.slug,
          nameCn: gameMeta.nameCn,
          nameEn: gameMeta.nameEn,
        };
      } else {
        meta = {
          appid,
          slug: '',
          nameCn: entry.desk === 'guides' ? entry.subtitle || entry.game || '' : entry.game || entry.subtitle || '',
          nameEn: '',
        };
      }
    } else if (entry.desk === 'trainers' && normalizeGameName(entry.game)) {
      identity = `name:${normalizeGameName(entry.game)}`;
      meta = { appid: '', slug: '', nameCn: entry.game ?? '', nameEn: '' };
    } else {
      continue;
    }

    if (!identities.has(identity)) identities.set(identity, { meta, groups: emptyGroups() });
    const bucket = identities.get(identity)!;
    if (!bucket.meta.nameCn && meta.nameCn) bucket.meta.nameCn = meta.nameCn;

    const group = bucket.groups[entry.desk];
    const page = entry.page ?? 1;
    const itemKey = entry.desk === 'guides' && entry.series
      ? `series:${entry.series}`
      : `article:${entry.id}`;
    const item: StoredNavItem = {
      title: entry.title,
      href: entry.href,
      date: entry.date,
      page,
    };
    const existing = group.get(itemKey);
    if (!existing || page < existing.page) group.set(itemKey, item);
  }

  return { gameBySlug, identities };
}

/** 当前文章在同游戏索引里的身份；没有身份（非四栏目、无 appid、无展示名）返回 null。 */
export function identityOf(entry: NavArticle, gameBySlug: Map<string, GameMeta>): string {
  if (!NAV_DESKS.includes(entry.desk)) return '';
  const appid = resolveAppid(entry, gameBySlug);
  if (appid) return `appid:${appid}`;
  if (entry.desk === 'trainers' && normalizeGameName(entry.game)) {
    return `name:${normalizeGameName(entry.game)}`;
  }
  return '';
}

/** 取当前文章的大纲；四个栏目固定成组，空组 count 为 0，当前栏目 active 为 true。 */
export function getGameNav(index: GameNavIndex, current: NavArticle): GameNav | null {
  const identity = identityOf(current, index.gameBySlug);
  if (!identity) return null;
  const bucket = index.identities.get(identity);
  if (!bucket) return null;

  const groups: NavGroup[] = NAV_DESKS.map((desk) => {
    const items = [...bucket.groups[desk].values()]
      .sort((left, right) => right.date - left.date || left.title.localeCompare(right.title))
      .map(({ title, href }) => ({ title, href }));
    return {
      desk,
      active: desk === current.desk,
      count: items.length,
      items,
    };
  });

  return {
    gameName: bucket.meta.nameCn || bucket.meta.nameEn,
    identity,
    groups,
    feedback: {
      game: gameDisplayLabel(bucket.meta.nameEn, bucket.meta.nameCn),
      appid: bucket.meta.appid,
      slug: bucket.meta.slug,
      nameEn: bucket.meta.nameEn,
    },
  };
}