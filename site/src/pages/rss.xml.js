// RSS 2.0：只列每篇内容的首个入口（攻略系列折叠为第 1 页），读者拿到的是一条可读的更新流。
import rss from '@astrojs/rss';
import { site } from '../config';
import { articleHref, getArticles, seriesHref } from '../lib/content';

export async function GET(context) {
  const articles = (await getArticles())
    .filter((article) => !(article.data.series && (article.data.page ?? 1) > 1))
    .slice(0, 50);
  return rss({
    title: site.name,
    description: site.description,
    site: context.site,
    items: articles.map((article) => ({
      title: article.data.title,
      description: article.data.deck,
      pubDate: article.data.date,
      link: article.data.series ? seriesHref(article, 1) : articleHref(article),
    })),
    customData: '<language>zh-cn</language>',
  });
}
