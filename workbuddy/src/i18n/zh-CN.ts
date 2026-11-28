// 界面文案，简体中文。结构与 en.ts / ko.ts 一致：键必须齐全，插值项写成函数，
// 复数与语序交给对应语言自己决定。
export default {
  // Layout
  skip: '跳转到正文',
  desks: '栏目',

  // Counts and datelines. `stories` 是版次统计用的量词。
  by: '作者',
  minutes: (n: number) => `${n} 分钟`,
  stories: (n: number) => `${n} 篇报道`,

  // The article and its rail
  figures: '关键数据',
  moreFrom: (desk: string) => `更多${desk}`,
  filedTo: '归档于',
  relatedReading: '相关阅读',

  // Fronts and paging
  photoEssay: '图集',
  pagination: '分页',
  newer: '← 更新',
  older: '更早 →',
  pageOf: (n: number, total: number) => `第 ${n} 页，共 ${total} 页`,

  // 404
  notFound: '页面不存在',
  notFoundLine: '你访问的页面不在这里。',
  backHome: '返回首页',
};
