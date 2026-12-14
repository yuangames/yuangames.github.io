// 中文译名与简介翻译：只使用免费的公共翻译接口（COLLECTOR_TRANSLATOR_URL），不依赖大模型。
// 简介翻译失败时整体进入待审，绝不回退俄文或原创模板正文。
import { hasForbiddenDescriptionContent } from './description.js';
import { sanitizeText } from './sanitize.js';

const TIMEOUT_MS = 30_000;
// 429 属瞬时限流，等待后重试可自愈；重试次数与基时延控制请求放大。
const RATE_LIMIT_MAX_RETRIES = 3;
const RATE_LIMIT_BASE_MS = 1_000;
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// MyMemory 单次查询上限 500 字符，留出余量；其它公共接口同样安全。
const MAX_QUERY_CHARS = 480;
// 单段超过此长度视为源站异常，转人工复核，避免一次简介拆出上百个请求。
const MAX_PARAGRAPH_CHARS = 6000;
// 401/402/403 是密钥、余额或权限问题，重试不会自愈，必须显式失败而不是静默待审。
const FATAL_STATUS = new Set([401, 402, 403]);

const translationError = (code, message) => Object.assign(new Error(message), { code });

/**
 * 对 429 做指数退避重试；其它状态原样返回，由调用方判定。
 * 重试次数用尽后返回最后一次响应，避免静默把限流当成失败。
 */
async function fetchWithBackoff(url, init, fetchImpl, sleep = defaultSleep) {
  let attempt = 0;
  for (;;) {
    const response = await fetchImpl(url, init);
    if (response.status !== 429 || attempt >= RATE_LIMIT_MAX_RETRIES) return response;
    await sleep(RATE_LIMIT_BASE_MS * 2 ** attempt);
    attempt += 1;
  }
}

/** 公共翻译通道是否已配置地址。 */
export function translatorUrl() {
  return (process.env.COLLECTOR_TRANSLATOR_URL ?? '').trim();
}

export function translatorAvailable() {
  return Boolean(translatorUrl());
}

function decodeEntities(text) {
  return String(text)
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

async function post(url, body, headers, form, fetchImpl, sleep = defaultSleep) {
  const response = await fetchWithBackoff(url, {
    method: 'POST',
    headers,
    body: form ? new URLSearchParams(body) : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }, fetchImpl, sleep);
  if (!response.ok) {
    if (FATAL_STATUS.has(response.status)) {
      throw translationError(
        'translation-provider-unavailable',
        `免费翻译接口不可用（HTTP ${response.status}）：请检查 COLLECTOR_TRANSLATOR_URL 的额度与权限`,
      );
    }
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

/** MyMemory 文档要求 GET；部分镜像/代理会丢弃 POST 表单体并报 NO QUERY SPECIFIED。 */
async function get(url, text, source, target, fetchImpl, sleep = defaultSleep) {
  const endpoint = new URL(url);
  endpoint.searchParams.set('q', text);
  endpoint.searchParams.set('langpair', `${source}|${target}`);
  const response = await fetchWithBackoff(endpoint.toString(), {
    method: 'GET',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }, fetchImpl, sleep);
  if (!response.ok) {
    if (FATAL_STATUS.has(response.status)) {
      throw translationError(
        'translation-provider-unavailable',
        `免费翻译接口不可用（HTTP ${response.status}）：请检查 COLLECTOR_TRANSLATOR_URL 的额度与权限`,
      );
    }
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

/** 解析公共接口响应；MyMemory 用 responseStatus 表达额度与长度错误，HTTP 仍为 200。 */
function readTranslatedText(data) {
  if (!data || typeof data !== 'object') throw new Error('返回内容不是 JSON 对象');
  if (data.quotaFinished === true) {
    throw translationError('translation-quota-exhausted', '免费翻译接口当日额度已用尽');
  }
  const status = Number(data.responseStatus);
  if (Number.isFinite(status) && status >= 400) {
    const detail = String(data.responseDetails ?? '');
    if (/ALL AVAILABLE FREE TRANSLATIONS|DAILY LIMIT|QUOTA/i.test(detail)) {
      throw translationError('translation-quota-exhausted', `免费翻译接口额度已用尽：${detail.slice(0, 100)}`);
    }
    throw new Error(detail || `responseStatus ${status}`);
  }
  const translated = data?.responseData?.translatedText ?? data?.translatedText;
  if (typeof translated !== 'string' || !translated.trim()) throw new Error('翻译结果为空');
  return decodeEntities(translated).trim();
}

/**
 * 调用免费公共翻译接口。两种形态依次尝试：表单式（MyMemory 等）与 JSON 式（LibreTranslate 等）。
 */
/** Google 免费翻译端点：公共接口在部分 CI IP 段会被拒绝时的兜底。 */
async function googleTranslate(text, source, target, fetchImpl, sleep = defaultSleep) {
  const endpoint = new URL('https://translate.googleapis.com/translate_a/single');
  endpoint.searchParams.set('client', 'gtx');
  endpoint.searchParams.set('sl', source);
  endpoint.searchParams.set('tl', target);
  endpoint.searchParams.set('dt', 't');
  endpoint.searchParams.set('q', text);
  const response = await fetchWithBackoff(endpoint.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) }, fetchImpl, sleep);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const translated = Array.isArray(data?.[0]) ? data[0].map((part) => part?.[0] ?? '').join('') : '';
  if (!translated.trim()) throw new Error('翻译结果为空');
  return decodeEntities(translated).trim();
}

async function requestTranslation(text, {
  source, target, url = translatorUrl(), fetchImpl = fetch, accept, sleep = defaultSleep,
} = {}) {
  if (!url) throw translationError('translation-unavailable', '未配置 COLLECTOR_TRANSLATOR_URL');
  const attempts = [
    ['GET', () => get(url, text, source, target, fetchImpl, sleep).then(readTranslatedText)],
    ['POST 表单', () =>
      post(
        url,
        { q: text, langpair: `${source}|${target}` },
        { 'Content-Type': 'application/x-www-form-urlencoded' },
        true,
        fetchImpl,
        sleep,
      ).then(readTranslatedText)],
    ['POST JSON', () =>
      post(
        url,
        { q: text, source, target: target.split('-')[0] },
        { 'Content-Type': 'application/json' },
        false,
        fetchImpl,
        sleep,
      ).then(readTranslatedText)],
  ];
  if (!url.includes('translate.googleapis.com') && !url.includes('translate.google.com')) {
    attempts.push(['Google 免费接口', () => googleTranslate(text, source, target, fetchImpl, sleep)]);
  }

  const failures = [];
  let rejected = 0;
  let hadError = false;
  for (const [label, attempt] of attempts) {
    try {
      const translated = await attempt();
      // 免费接口常把原文原样返回；未通过校验时继续尝试下一通道，而不是当作成功。
      if (accept && !accept(translated)) {
        rejected += 1;
        failures.push(`${label}：翻译结果未通过校验`);
        continue;
      }
      return translated;
    } catch (error) {
      if (error.code === 'translation-provider-unavailable' || error.code === 'translation-quota-exhausted') throw error;
      hadError = true;
      failures.push(`${label}：${error.message}`);
    }
  }
  if (rejected > 0 && !hadError) {
    throw translationError('untranslated-content', `翻译结果未通过校验：${failures.join('；')}`);
  }
  throw translationError('translation-request-failed', `翻译请求失败：${failures.join('；') || '未知错误'}`);
}

/** 免费接口译名通道。失败返回 null，由上层继续其它译名来源。 */
export async function translateFromService(nameEn, options = {}) {
  const url = options.translatorUrl ?? translatorUrl();
  if (!url) return null;
  try {
    const translated = await requestTranslation(nameEn, {
      source: 'en',
      target: 'zh-CN',
      url,
      fetchImpl: options.fetchImpl,
      sleep: options.sleep,
      accept: (value) => /[\u3400-\u9fff]/u.test(value),
    });
    return sanitizeText(translated) || null;
  } catch (error) {
    console.warn(`[translate] 译名接口调用失败：${error.message}`);
    return null;
  }
}

function splitLongSentence(sentence, maxChars) {
  const pieces = [];
  let rest = sentence.trim();
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars);
    if (cut <= 0) cut = maxChars;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** 把单个段落按句末标点切成不超过免费接口上限的请求块；超长句再按空格硬切。 */
export function splitTranslationChunks(text, maxChars = MAX_QUERY_CHARS) {
  if (!Number.isInteger(maxChars) || maxChars <= 0) {
    throw translationError('invalid-chunk-size', '简介分块大小无效');
  }
  const value = String(text ?? '').trim();
  if (!value) return [];
  if (value.length <= maxChars) return [value];
  const sentences = value.match(/[^.!?…]+(?:[.!?…]+|$)\s*/g) ?? [value];
  const chunks = [];
  let current = '';
  for (const sentence of sentences) {
    if (!sentence.trim()) continue;
    if (sentence.length > maxChars) {
      if (current.trim()) chunks.push(current.trim());
      current = '';
      chunks.push(...splitLongSentence(sentence, maxChars));
      continue;
    }
    if ((current + sentence).length > maxChars) {
      if (current.trim()) chunks.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

const LENGTH_REJECT_PATTERN = /NO QUERY SPECIFIED|QUERY LENGTH LIMIT|URI Too Long|414/i;

/**
 * 翻译单块文本；公共接口/代理对长文本可能直接丢弃参数并返回 NO QUERY SPECIFIED，
 * 此时按语义边界对半拆分重试，直到成功或拆到无法再分。
 */
async function translateChunk(text, options) {
  try {
    return await requestTranslation(text, options);
  } catch (error) {
    if (!LENGTH_REJECT_PATTERN.test(String(error.message ?? '')) || text.length <= 120) throw error;
    console.warn(`[translate] 免费接口拒绝长文本（${text.length} 字符），拆分后重试`);
    const middle = Math.ceil(text.length / 2);
    const space = text.lastIndexOf(' ', middle);
    const cut = space > 60 ? space : middle;
    const left = await translateChunk(text.slice(0, cut).trim(), options);
    const right = await translateChunk(text.slice(cut).trim(), options);
    return left + right;
  }
}

/** 完整翻译 .game_desc 段落；任何缺失、空段或残留俄文都抛错，由采集器转入待审。 */
export async function translateDescriptionParagraphs(sourceParagraphs, options = {}) {
  if (!Array.isArray(sourceParagraphs) || sourceParagraphs.length === 0) {
    throw translationError('missing-description', '缺少 .game_desc 简介');
  }
  if (sourceParagraphs.some((paragraph) => typeof paragraph !== 'string' || !paragraph.trim())) {
    throw translationError('empty-source-paragraph', '来源简介包含空段落');
  }
  const url = options.translatorUrl ?? translatorUrl();
  if (!url) throw translationError('translation-unavailable', '未配置 COLLECTOR_TRANSLATOR_URL');

  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const maxQueryChars = options.maxQueryChars ?? MAX_QUERY_CHARS;
  const source = sourceParagraphs.map((paragraph) => paragraph.trim());
  const paragraphs = [];
  let chunkCount = 0;
  for (const paragraph of source) {
    if (paragraph.length > MAX_PARAGRAPH_CHARS) {
      throw translationError('paragraph-too-long', '简介单段异常超长，需人工复核');
    }
    const pieces = [];
    for (const chunk of splitTranslationChunks(paragraph, maxQueryChars)) {
      chunkCount += 1;
      pieces.push(await translateChunk(chunk, {
        source: 'ru',
        target: 'zh-CN',
        url,
        fetchImpl,
        sleep,
        accept: (value) => !/[А-Яа-яЁё]/u.test(value),
      }));
    }
    const merged = sanitizeText(pieces.join(''));
    if (!merged.trim()) throw translationError('translation-empty-paragraph', '翻译结果包含空段落');
    if (/[А-Яа-яЁё]/u.test(merged)) throw translationError('untranslated-content', '翻译结果仍包含俄文');
    if (hasForbiddenDescriptionContent(merged)) throw translationError('forbidden-content', '翻译结果包含禁止内容');
    paragraphs.push(merged);
  }
  if (!paragraphs.some((paragraph) => /[\u3400-\u9fff]/u.test(paragraph))) {
    throw translationError('untranslated-content', '翻译结果未包含中文');
  }
  return { paragraphs, sourceParagraphs: source, chunks: chunkCount };
}
