// 游侠网（ali213）：攻略正文在 .con / .article-content，分页常见 `.pagelist`、`.page-url` 的 `_N.html` 链接。
export default {
  id: 'ali213',
  label: '游侠网',
  hosts: ['ali213.net', 'gl.ali213.net'],
  pageSelectors: ['.pagelist a', '.page-url a', '.page_list a'],
  contentSelectors: ['.con', '.article-content', '.content', '#content'],
  titleSelectors: ['.article-title', '.title h1', 'h1'],
};
