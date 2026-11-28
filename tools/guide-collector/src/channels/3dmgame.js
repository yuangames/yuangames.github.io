// 3DMGAME：攻略正文在 .news_info / .detail，分页常见 `.pagelist` 的 `_N.html` 链接。
export default {
  id: '3dmgame',
  label: '3DMGAME',
  hosts: ['3dmgame.com'],
  pageSelectors: ['.pagelist a', '.pagination a', '.page_num a'],
  contentSelectors: ['.news_info', '.detail', '.content', '#content'],
  titleSelectors: ['.news_title', '.title h1', '.detail-title', 'h1'],
};
