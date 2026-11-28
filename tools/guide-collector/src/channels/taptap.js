// TapTap 社区：图文帖正文在 .review-content / .post-content，分页常见 `.review-pagination`
// 或 `.community-pagination` 的 `?page=N` 链接；部分页面为 JS 渲染，真实抓取需在 CI 复核选择器。
export default {
  id: 'taptap',
  label: 'TapTap 社区',
  hosts: ['taptap.cn', 'taptap.com'],
  pageSelectors: ['.review-pagination a', '.community-pagination a', '.page-item a'],
  contentSelectors: ['.review-content', '.post-content', '.community-content', '.content', '#content'],
  titleSelectors: ['.review-title', '.post-title', '.title h1', 'h1'],
};
