// 界面文案，简体中文。结构与 en.ts / ko.ts 一致：键必须齐全，插值项写成函数，
// 复数与语序交给对应语言自己决定。
export default {
  // Layout
  skip: '跳转到正文',
  desks: '栏目',

  themeSystem: '跟随系统',
  themeLight: '浅色模式',
  themeDark: '深色模式',

  emptyDesk: '本栏目持续更新中，敬请期待。',

  gameInfo: '游戏资料',
  originalName: '原名',
  developer: '开发商',
  publisher: '发行商',
  releaseDate: '发售日',
  genres: '类型',
  platforms: '平台',
  classification: '分类',
  sourceVersion: '来源站版本',
  sourceUpdatedAt: '版本更新时间',
  sourceUrl: '来源地址',
  sourceSiteFallback: '来源站兜底',
  minimumSpecs: '最低配置',
  recommendedSpecs: '推荐配置',
  whereToBuy: '获取途径',
  source: '资料来源',

  // Counts and datelines. `stories` 是版次统计用的量词。
  by: '作者',
  minutes: (n: number) => `${n} 分钟`,
  stories: (n: number) => `${n} 篇内容`,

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

  // 攻略系列的页间导航：续页上下相衔，第 1 页给出全系列目录。
  prevPage: '← 上一页',
  nextPage: '下一页 →',
  seriesToc: '本系列目录',
  pageLabel: (n: number) => `第 ${n} 页`,
  totalPages: (n: number) => `共 ${n} 页`,

  // 404
  notFound: '页面不存在',
  notFoundLine: '你访问的页面不在这里。',
  backHome: '返回首页',
};
