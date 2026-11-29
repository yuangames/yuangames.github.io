// 游民星空（gamersky）：攻略正文在 #bodyMsg / .Mid2L_con，分页在 .pagecss / .page_css；
// 小节标题是 div.GsWeTxt1/2/3（页标题/子节/次级），不是 h2/h3，清洗时需提升为 h2。
export default {
  id: 'gamersky',
  label: '游民星空',
  hosts: ['gamersky.com'],
  pageSelectors: [
    '.pagecss a',
    '.page_css a',
    '#pe100_page_contentpage a',
    '.page-detail a',
    '.Mid2L_con .page a',
    '.pageBar a',
  ],
  contentSelectors: ['#bodyMsg', '.Mid2L_con', '.detail', '.content', '#content'],
  titleSelectors: ['.Mid2L_tit h1', '.detail-title', 'h1'],
  headingSelectors: ['div.GsWeTxt1', 'div.GsWeTxt2', 'div.GsWeTxt3'],
};
