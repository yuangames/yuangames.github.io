// 中文维基百科检索：只为拿中文游戏名，取条目标题或重定向结果。
import { fetchJson } from './http.js';

const endpoint = (lang) => `https://${lang}.wikipedia.org/w/api.php`;

/** 从检索结果里挑最像条目名的候选（排除消歧义与帮助页）。 */
function pickTitle(results) {
  return results.find((item) => !/消歧义|消歧義|Help:|Special:/i.test(item)) ?? results[0];
}

/**
 * 查中文维基的条目名。先按英文原名检索，再尝试 opensearch 直接命中。
 * 任一步失败都返回空串，交给下一层兜底。
 */
export async function lookupWikiName(nameEn) {
  const clean = String(nameEn).replace(/\s*[:\-–—]\s*.+$/, '').trim();
  try {
    const url = new URL(endpoint('zh'));
    url.search = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: `${clean} video game`,
      format: 'json',
      utf8: '1',
      origin: '*',
      srlimit: '5',
    }).toString();
    const data = await fetchJson(url.href);
    const hit = pickTitle(data?.query?.search?.map((item) => item.title) ?? []);
    return hit ? stripDisambiguation(hit) : '';
  } catch (error) {
    console.warn(`[wiki] 中文检索失败：${error.message}`);
    return '';
  }
}

/** 条目名常带后缀，如「X (游戏)」，去掉括号说明只留主名。 */
function stripDisambiguation(title) {
  return title.replace(/[（(][^)）]*[)）]\s*$/, '').trim();
}

export { stripDisambiguation as stripDisambiguationForTest };
