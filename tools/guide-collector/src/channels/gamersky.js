// 游民星空（gamersky）：攻略正文在 #bodyMsg / .Mid2L_con，分页常见 `.page-detail` 的 `_N.shtml` 链接。
export default {
  id: 'gamersky',
  label: '游民星空',
  hosts: ['gamersky.com'],
  pageSelectors: ['.page-detail a', '.Mid2L_con .page a', '.pageBar a'],
  contentSelectors: ['#bodyMsg', '.Mid2L_con', '.detail', '.content', '#content'],
  titleSelectors: ['.Mid2L_tit h1', '.detail-title', 'h1'],
};
