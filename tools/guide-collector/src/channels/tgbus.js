// 电玩巴士（tgbus）：攻略正文在 .article-content / .news-content，分页常见 `.pagination`、`.pager`
// 的 `_N.html` 或 `?page=N` 链接。
export default {
  id: 'tgbus',
  label: '电玩巴士',
  hosts: ['tgbus.com'],
  pageSelectors: ['.pagination a', '.pager a', '.article-page a'],
  contentSelectors: ['.article-content', '.news-content', '.content', '#content'],
  titleSelectors: ['.article-title', '.title h1', 'h1'],
};
