// 构建期包装：从 articles collection 读取四个栏目并生成当前文章的同游戏导航大纲。
import { articleHref, getArticles, seriesHref, type Article } from './content';
import {
  NAV_DESKS,
  buildGameNavIndex,
  getGameNav as getFromIndex,
  type GameNav,
  type GameNavIndex,
  type NavArticle,
  type NavDesk,
} from './game-nav-core';

export type { GameNav, NavGroup, NavItem, NavDesk } from './game-nav-core';

const isNavDesk = (desk: string): desk is NavDesk => NAV_DESKS.includes(desk as NavDesk);

const toNavArticle = (article: Article): NavArticle => ({
  id: article.id,
  desk: article.data.desk.id as NavDesk,
  title: article.data.title,
  subtitle: article.data.subtitle,
  game: article.data.game,
  steamAppid: article.data.steamAppid,
  storeLinks: article.data.storeLinks,
  series: article.data.series,
  page: article.data.page,
  date: article.data.date.getTime(),
  href: article.data.series ? seriesHref(article, 1) : articleHref(article),
});

let indexPromise: Promise<GameNavIndex> | null = null;

const loadIndex = (): Promise<GameNavIndex> => {
  indexPromise ??= getArticles((article) => isNavDesk(article.data.desk.id)).then((articles) =>
    buildGameNavIndex(articles.map(toNavArticle)),
  );
  return indexPromise;
};

/** 非四栏目或解析不出游戏身份时返回 null，页面据此不渲染大纲。 */
export const getGameNav = async (article: Article): Promise<GameNav | null> => {
  if (!isNavDesk(article.data.desk.id)) return null;
  return getFromIndex(await loadIndex(), toNavArticle(article));
};