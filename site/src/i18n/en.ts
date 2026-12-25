// The chrome, in English. These are the words the theme puts on a page that the writing did
// not: labels, counts, navigation. The standing prose on the colophon, the archive and the
// other index pages is not here on purpose -- that copy is yours to rewrite in the page it
// belongs to, and a magazine's about-page voice does not belong in a string table.
//
// Interpolated strings are functions so a translation can put the number where its own
// grammar wants it, and so plural rules stay with the language that has them.
export default {
  // Layout
  skip: 'Skip to content',
  desks: 'Desks', // the header nav, named for what is in it

  // The theme switch is an icon, so these words are read out rather than printed.
  themeSystem: 'System',
  themeLight: 'Light',
  themeDark: 'Dark',

  // A desk front with nothing filed to it yet.
  emptyDesk: 'Nothing filed here yet.',

  // The fact sheet on a collected game entry.
  gameInfo: 'Game details',
  gameScreenshots: 'Game screenshots',
  modScreenshots: 'Mod screenshots',
  originalName: 'Original title',
  developer: 'Developer',
  publisher: 'Publisher',
  releaseDate: 'Release date',
  genres: 'Genres',
  platforms: 'Platforms',
  classification: 'Classification',
  metacritic: 'Metacritic critic score',
  steamRating: 'Steam player rating',
  steamReviewCount: 'Steam review count',
  reviews: (n: number) => `${n.toLocaleString('en-US')} reviews`,
  unavailable: 'Not available',
  languageSupport: 'Language support',
  interfaceLanguage: 'Interface',
  audioLanguage: 'Audio',
  noAudio: 'No audio',
  subtitlesLanguage: 'Subtitles',
  sourceEditionLanguages: 'Source-site edition languages',
  sourceSiteSpecs: 'Source-site specs',
  specOs: 'OS',
  specProcessor: 'Processor',
  specMemory: 'Memory',
  specGraphics: 'Graphics',
  specStorage: 'Storage',
  specDirectx: 'DirectX',
  specNotes: 'Notes',
  sourceVersion: 'Source-site version',
  sourceUpdatedAt: 'Version updated',
  sourceUrl: 'Source address',
  gameDescription: 'Description',
  descriptionTranslationNotice:
    'Description translated from byrutgame; Chinese is machine-translated.',
  sourceSiteFallback: 'Source-site fallback',
  minimumSpecs: 'Minimum specs',
  recommendedSpecs: 'Recommended specs',
  whereToBuy: 'Where to buy',
  source: 'Source',

  // The fact sheet on a mod entry. Downloads are grouped by the kind of entry they are.
  modInfo: 'Mod details',
  modGame: 'Game',
  modAuthor: 'Author',
  modSource: 'Source site',
  modVersion: 'Version',
  modUpdatedAt: 'Updated',
  modDownloads: 'Downloads',
  modDownloadNetdisk: 'Netdisk',
  modDownloadPage: 'Page',
  modDownloadAfdian: 'Support',
  modCode: 'Code',
  modDescription: 'Description',
  trainerInfo: 'Trainer details',
  trainerGame: 'Game',
  trainerAuthor: 'Author',
  trainerSource: 'Source site',
  trainerVersion: 'Version',
  trainerUpdatedAt: 'Updated',
  trainerDownloads: 'Downloads',

  // Counts and datelines. `stories` is what a folio counts.
  by: 'By',
  minutes: (n: number) => `${n} min`,
  part: (n: number) => `Part ${n}`,
  editedBy: (name: string) => `Edited by ${name}.`,
  stories: (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`,

  // The article and its rail
  figures: 'By the numbers',
  moreFrom: (desk: string) => `More from ${desk}`,
  filedTo: 'Filed to',
  relatedReading: 'Related reading',
  backToTop: 'Back to top',

  // Fronts and paging
  photoEssay: 'Photo essay',
  pagination: 'Pagination',
  newer: '← Newer',
  older: 'Older →',
  pageOf: (n: number, total: number) => `Page ${n} of ${total}`,
  firstPage: 'First',
  lastPage: 'Last',

  // A guide series runs page to page; every page carries its contents, current one marked.
  prevPage: '← Previous',
  nextPage: 'Next →',
  seriesToc: 'In this series',
  pageLabel: (n: number) => `Page ${n}`,
  totalPages: (n: number) => `${n === 1 ? '1 page' : `${n} pages`}`,

  // Footer site stats: cumulative totals from the third-party Busuanzi service.
  statsPv: 'Page views',
  statsUv: 'Visitors',

  // 首页底部的关于栏
  aboutKicker: 'About',
  aboutTitle: '关于本站',
  aboutLink: '了解更多',

  // Site search
  search: 'Search',
  searchPlaceholder: 'Search the site…',
  searchHint: 'Ctrl K',
  searchOpen: 'Open search',
  searchResults: (n: number) => `${n} ${n === 1 ? 'result' : 'results'}`,
  searchEmpty: 'No results.',

  // The feedback list: reader submissions read from GitHub at build time.
  feedbackKicker: 'Feedback',
  feedbackListTitle: 'Feedback',
  feedbackLede:
    'Suggestions and corrections from readers, and where they stand. Every entry is a GitHub issue; the feedback result is written back here.',
  feedbackEmpty: 'No feedback yet.',
  feedbackListLoadFailed: 'The feedback list is unavailable right now. Please try again later.',
  feedbackCount: (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`,
  feedbackStatusProcessing: 'Processing',
  feedbackStatusDone: 'Done',
  feedbackStatusFailed: 'Failed',
  feedbackStatusSkipped: 'Skipped',
  feedbackStatusPending: 'Pending',
  feedbackViewIssue: 'View issue',

  // 404
  notFound: 'Page not found',
  notFoundLine: 'The page you asked for is not here.',
  backHome: 'Back to the home page',

  // Site feedback entry
  feedbackOpen: 'Open feedback',
  feedbackLabel: 'Feedback',
  feedbackTitle: 'Send feedback',
  feedbackPublicNotice: 'Your feedback will be public on GitHub Issues and this site.',
  feedbackGame: 'Game',
  feedbackGamePlaceholder: 'Search or type a game name / appid…',
  feedbackLoading: 'Loading the game list…',
  feedbackLoadFailed: 'Could not load the game list; type a game name or appid instead.',
  feedbackNoMatches: 'No matching games.',
  feedbackHasPage: 'Has page',
  feedbackNoPage: 'No page',
  feedbackType: 'Feedback type',
  feedbackTypePlaceholder: 'Choose a feedback type',
  feedbackTypeGame: 'Game data',
  feedbackTypeMod: 'Mod',
  feedbackTypeTrainer: 'Trainer',
  feedbackTypeGuide: 'Guide',
  feedbackTypeSite: 'Site issue',
  feedbackTypeOther: 'Other',
  feedbackSuggestedNameCn: 'Suggested Chinese name',
  feedbackSuggestedNameEn: 'Suggested English name',
  feedbackContent: 'Feedback',
  feedbackContentPlaceholder: 'Describe the problem or suggestion…',
  feedbackSubmit: 'Submit on GitHub',
  feedbackClose: 'Close feedback',
  feedbackEsc: 'Esc',

  // Game nav outline (ADR-0013)
  gameNavTitle: 'Game nav',
  gameNavGameDetail: 'Game details',
  gameNavGuideDetail: 'Guide details',
  gameNavModDetail: 'MOD details',
  gameNavTrainerDetail: 'Trainer details',
  gameNavCurrent: 'Current page',
  gameNavEmpty: 'Nothing yet, send feedback',
  gameNavMore: (count: number) => `Show all ${count}`,
  gameNavFeedbackGame: (game: string) => `No game entry for ${game} yet; please add the game details.`,
  gameNavFeedbackGuide: (game: string) => `No guide for ${game} yet; please add a guide.`,
  gameNavFeedbackMod: (game: string) => `No MOD for ${game} yet; please add a MOD.`,
  gameNavFeedbackTrainer: (game: string) => `No trainer for ${game} yet; please add a trainer.`,

  // Article comments: giscus on GitHub Discussions; a GitHub account is required.
  commentsTitle: 'Comments',
  commentsNotice: 'Comments are hosted on GitHub Discussions and require a GitHub account.',
  commentsLoad: 'Load comments',
  commentsLoading: 'Loading comments…',
  commentsLoadFailed: 'Comments could not load. Check your connection and try again.',
};
