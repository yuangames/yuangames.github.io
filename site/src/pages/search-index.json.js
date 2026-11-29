// 全站搜索索引：每个已发布条目一条，供导航栏的 Ctrl+K 搜索框在浏览器端过滤。
// 只在构建时生成一次，落在 /search-index.json。
import { getCollection } from 'astro:content';

export async function GET() {
  const [articles, desks] = await Promise.all([getCollection('articles'), getCollection('desks')]);
  const deskName = new Map(desks.map((desk) => [desk.id, desk.data.name]));
  const items = articles
    .filter((article) => !article.data.draft)
    .map((article) => {
      const desk = article.data.desk.id;
      const name = deskName.get(desk) ?? desk;
      const series = article.data.series;
      const href = series
        ? `/${desk}/${series}${(article.data.page ?? 1) > 1 ? `/${article.data.page}` : ''}`
        : `/${desk}/${article.id}`;
      return {
        title: article.data.title,
        deck: article.data.deck,
        desk: name,
        kicker: article.data.kicker ?? name,
        tags: article.data.tags ?? [],
        href,
        body: (article.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 600),
      };
    })
    .sort((a, b) => a.href.localeCompare(b.href));
  return new Response(JSON.stringify(items), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
