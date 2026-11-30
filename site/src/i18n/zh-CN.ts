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
  gameScreenshots: '游戏截图',
  modScreenshots: '模组截图',
  originalName: '原名',
  developer: '开发商',
  publisher: '发行商',
  releaseDate: '发售日',
  genres: '类型',
  platforms: '平台',
  classification: '分类',
  metacritic: 'Metacritic 专业评分',
  steamRating: 'Steam 玩家好评率',
  steamReviewCount: 'Steam 评价数量',
  reviews: (n: number) => `${n.toLocaleString('zh-CN')} 条评价`,
  unavailable: '暂无',
  languageSupport: '语言支持',
  interfaceLanguage: '界面语言',
  audioLanguage: '配音语言',
  noAudio: '无配音',
  subtitlesLanguage: '字幕语言',
  sourceEditionLanguages: '来源站发行版语言',
  sourceSiteSpecs: '来源站配置',
  specOs: '操作系统',
  specProcessor: '处理器',
  specMemory: '内存',
  specGraphics: '显卡',
  specStorage: '存储空间',
  specDirectx: 'DirectX',
  specNotes: '附注事项',
  sourceVersion: '来源站版本',
  sourceUpdatedAt: '版本更新时间',
  sourceUrl: '来源地址',
  gameDescription: '游戏简介',
  descriptionTranslationNotice: '简介译自 byrutgame，中文为自动翻译',
  sourceSiteFallback: '来源站兜底',
  minimumSpecs: '最低配置',
  recommendedSpecs: '推荐配置',
  whereToBuy: '获取途径',
  source: '资料来源',

  // 模组资料区：下载信息按入口类型分组。
  modInfo: 'MOD 资料',
  modGame: '所属游戏',
  modAuthor: '作者',
  modSource: '来源站',
  modVersion: '版本',
  modUpdatedAt: '更新时间',
  modDownloads: '下载信息',
  modDownloadNetdisk: '网盘',
  modDownloadPage: '页面',
  modDownloadAfdian: '赞助',
  modCode: '提取码',
  modDescription: '模组简介',
  trainerInfo: '修改器资料',
  trainerGame: '所属游戏',
  trainerAuthor: '作者',
  trainerSource: '来源站',
  trainerVersion: '版本',
  trainerUpdatedAt: '更新时间',
  trainerDownloads: '下载信息',

  // Counts and datelines. `stories` 是版次统计用的量词。
  by: '作者',
  minutes: (n: number) => `${n} 分钟`,
  stories: (n: number) => `${n} 篇内容`,

  // The article and its rail
  figures: '关键数据',
  moreFrom: (desk: string) => `更多${desk}`,
  filedTo: '归档于',
  relatedReading: '相关阅读',
  backToTop: '返回顶部',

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

  // 首页底部的关于栏
  aboutKicker: '关于',
  aboutTitle: '关于本站',
  aboutLink: '了解更多',

  // 全站搜索
  search: '搜索',
  searchPlaceholder: '搜索全站…',
  searchHint: 'Ctrl K',
  searchOpen: '打开搜索',
  searchResults: (n: number) => `${n} 条结果`,
  searchEmpty: '没有匹配的结果。',

  // 反馈列表：构建期从 GitHub 读取的读者反馈。
  feedbackKicker: '反馈',
  feedbackTitle: '反馈列表',
  feedbackLede:
    '读者通过反馈入口提交的建议与更正，以及处理进展。每条反馈都是一条 GitHub Issue，处理结果会回写到这里。',
  feedbackEmpty: '还没有反馈。',
  feedbackLoadFailed: '暂时读取不到反馈列表，请稍后再试。',
  feedbackCount: (n: number) => `${n} 条反馈`,
  feedbackStatusProcessing: '处理中',
  feedbackStatusDone: '已完成',
  feedbackStatusFailed: '失败',
  feedbackStatusSkipped: '已跳过',
  feedbackStatusPending: '待处理',
  feedbackViewIssue: '查看 Issue',

  // 404
  notFound: '页面不存在',
  notFoundLine: '你访问的页面不在这里。',
  backHome: '返回首页',
};
