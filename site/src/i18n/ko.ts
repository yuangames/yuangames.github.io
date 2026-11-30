import type { Strings } from './index';

// The chrome, in Korean. A second language is here so the shape of a translation is settled
// before anyone needs one: the type below fails the build the moment en.ts grows a key this
// file has not answered.
//
// Korean has no plural agreement, so the count strings read the same at one and at many.
const ko: Strings = {
  skip: '본문으로 건너뛰기',
  desks: '부서',

  themeSystem: '시스템',
  themeLight: '밝은 화면',
  themeDark: '어두운 화면',

  emptyDesk: '아직 게재된 기사가 없습니다.',

  gameInfo: '게임 정보',
  gameScreenshots: '게임 스크린샷',
  modScreenshots: '모드 스크린샷',
  originalName: '원제',
  developer: '개발사',
  publisher: '배급사',
  releaseDate: '출시일',
  genres: '장르',
  platforms: '플랫폼',
  classification: '분류',
  metacritic: 'Metacritic 전문가 평점',
  steamRating: 'Steam 플레이어 평가율',
  steamReviewCount: 'Steam 평가 수',
  reviews: (n) => `리뷰 ${n.toLocaleString('ko-KR')}개`,
  unavailable: '없음',
  languageSupport: '언어 지원',
  interfaceLanguage: '인터페이스',
  audioLanguage: '음성',
  noAudio: '음성 없음',
  subtitlesLanguage: '자막',
  sourceEditionLanguages: '출처 사이트 에디션 언어',
  sourceSiteSpecs: '출처 사이트 사양',
  specOs: '운영체제',
  specProcessor: '프로세서',
  specMemory: '메모리',
  specGraphics: '그래픽',
  specStorage: '저장 공간',
  specDirectx: 'DirectX',
  specNotes: '참고 사항',
  sourceVersion: '출처 사이트 버전',
  sourceUpdatedAt: '버전 업데이트',
  sourceUrl: '출처 주소',
  gameDescription: '게임 소개',
  descriptionTranslationNotice: '소개는 byrutgame에서 번역되었으며, 중국어는 자동 번역입니다.',
  sourceSiteFallback: '출처 사이트 대체 정보',
  minimumSpecs: '최소 사양',
  recommendedSpecs: '권장 사양',
  whereToBuy: '구매처',
  source: '출처',

  modInfo: 'MOD 정보',
  modGame: '해당 게임',
  modAuthor: '제작자',
  modSource: '출처 사이트',
  modVersion: '버전',
  modUpdatedAt: '업데이트',
  modDownloads: '다운로드 정보',
  modDownloadNetdisk: '넷디스크',
  modDownloadPage: '페이지',
  modDownloadAfdian: '후원',
  modCode: '추출 코드',
  modDescription: '모드 소개',
  trainerInfo: '트레이너 정보',
  trainerGame: '해당 게임',
  trainerAuthor: '제작자',
  trainerSource: '출처 사이트',
  trainerVersion: '버전',
  trainerUpdatedAt: '업데이트',
  trainerDownloads: '다운로드 정보',

  by: '글',
  minutes: (n) => `${n}분`,
  stories: (n) => `콘텐츠 ${n}건`,

  figures: '숫자로 보기',
  moreFrom: (desk) => `${desk} 더 보기`,
  filedTo: '분류',
  relatedReading: '함께 읽기',
  backToTop: '맨 위로',

  photoEssay: '포토 에세이',
  pagination: '쪽 이동',
  newer: '← 최신',
  older: '이전 →',
  pageOf: (n, total) => `${total}쪽 중 ${n}쪽`,

  prevPage: '← 이전',
  nextPage: '다음 →',
  seriesToc: '이 시리즈 목차',
  pageLabel: (n) => `${n}쪽`,
  totalPages: (n) => `총 ${n}쪽`,

  // 홈 하단 소개 영역
  aboutKicker: '소개',
  aboutTitle: '사이트 소개',
  aboutLink: '더 보기',

  // 사이트 검색
  search: '검색',
  searchPlaceholder: '사이트 검색…',
  searchHint: 'Ctrl K',
  searchOpen: '검색 열기',
  searchResults: (n) => `${n}개 결과`,
  searchEmpty: '결과가 없습니다.',

  // 피드백 목록: 빌드 시 GitHub에서 읽어 온 독자 피드백.
  feedbackKicker: '피드백',
  feedbackTitle: '피드백',
  feedbackLede:
    '독자가 피드백 입구에서 보낸 제안과 정오표, 그리고 처리 현황입니다. 각 항목은 GitHub 이슈이며 결과는 이 페이지에 반영됩니다.',
  feedbackEmpty: '아직 피드백이 없습니다.',
  feedbackLoadFailed: '지금은 피드백 목록을 읽을 수 없습니다. 나중에 다시 확인해 주세요.',
  feedbackCount: (n) => `피드백 ${n}건`,
  feedbackStatusProcessing: '처리 중',
  feedbackStatusDone: '완료',
  feedbackStatusFailed: '실패',
  feedbackStatusSkipped: '건너뜀',
  feedbackStatusPending: '대기',
  feedbackViewIssue: '이슈 보기',

  notFound: '페이지를 찾을 수 없습니다',
  notFoundLine: '찾으시는 페이지가 여기에 없습니다.',
  backHome: '첫 화면으로',
};
export default ko;
