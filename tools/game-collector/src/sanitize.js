// 发布内容的符号规范：emoji 与中文书名号不得进入仓库与线上页面。
// 判定与替换用两个正则，避免带 /g 的正则在重复 test() 之间共享 lastIndex。
const TARGET =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{FE0F}\u{FE0E}\u{200D}\u{3008}\u{3009}\u{300A}\u{300B}\u{300C}\u{300D}\u{300E}\u{300F}]/gu;
const DETECT =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{FE0F}\u{FE0E}\u{200D}\u{3008}\u{3009}\u{300A}\u{300B}\u{300C}\u{300D}\u{300E}\u{300F}]/u;

export function hasForbidden(text) {
  return DETECT.test(String(text ?? ''));
}

/** 剥离禁用符号并收拢因剥离产生的多余空白（只处理空格与制表符，保留换行）。 */
export function sanitizeText(text) {
  return String(text ?? '')
    .replace(TARGET, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
