// 17173：攻略正文在 .item-content / .article-content，分页常见 `.pagination`、`.paging` 的 `_N.shtml` 链接。
export default {
  id: '17173',
  label: '17173',
  hosts: ['17173.com'],
  pageSelectors: ['.pagination a', '.paging a', '.detail-page a'],
  contentSelectors: ['.item-content', '.article-content', '.content', '#content'],
  titleSelectors: ['.article-title', '.title h1', 'h1'],
};
