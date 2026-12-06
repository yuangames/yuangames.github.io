// 中文译名的机器翻译兜底层：大模型多候选择优，或公共翻译接口免密钥兜底。
// 这一层的产物只进待核对区，不直接当作可信来源。
import { config } from './config.js';
import { hasForbiddenDescriptionContent } from './description.js';
import { sanitizeText } from './sanitize.js';

const SYSTEM = [
  '你是游戏资料编辑，负责把英文游戏名译成简体中文。',
  '要求：只输出译名本身；用简体中文；不含 emoji、书名号与引号；不要加说明文字。',
].join('');

/** 大模型通道是否可用。 */
export function llmNameAvailable() {
  return Boolean(config.llm.baseUrl && config.llm.apiKey && config.llm.model);
}

/** 公共翻译通道是否已配置地址。 */
export function translatorUrl() {
  return (process.env.COLLECTOR_TRANSLATOR_URL ?? '').trim();
}

async function post(url, body, headers = {}, form = false) {
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: form ? new URLSearchParams(body) : JSON.stringify(body),
    signal: AbortSignal.timeout(config.llm.timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 从大模型拿 3 个候选译名，返回数组。失败返回空数组，由调用方继续降级。
 */
export async function candidatesFromLlm(nameEn) {
  if (!llmNameAvailable()) return [];
  try {
    const data = await post(
      `${config.llm.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        model: config.llm.model,
        temperature: 0.2,
        max_tokens: 160,
        messages: [
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content:
              `请给出《${nameEn}》的三个简体中文译名候选，每行一个，按推荐程度排序，` +
              '只写译名本身。',
          },
        ],
      },
      { 'Content-Type': 'application/json', Authorization: `Bearer ${config.llm.apiKey}` },
    );
    const text = data?.choices?.[0]?.message?.content ?? '';
    return String(text)
      .split('\n')
      .map((line) => line.replace(/^\s*\d+[\.、)]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 3);
  } catch (error) {
    console.warn(`[translate] 大模型取候选失败：${error.message}`);
    return [];
  }
}

/**
 * 公共翻译接口通道。两种形态依次尝试：表单式（MyMemory 等）与 JSON 式（LibreTranslate 等）。
 */
export async function translateFromService(nameEn) {
  const url = translatorUrl();
  if (!url) return null;
  const targets = [
    () =>
      post(
        url,
        { q: nameEn, langpair: 'en|zh-CN' },
        { 'Content-Type': 'application/x-www-form-urlencoded' },
        true,
      ).then((data) => ({
        text: data?.responseData?.translatedText ?? data?.translatedText ?? '',
        matches: data?.responseData?.matches?.map((m) => m.translation) ?? [],
      })),
    () =>
      post(
        url,
        { q: nameEn, source: 'en', target: 'zh' },
        { 'Content-Type': 'application/json' },
      ).then((data) => ({ text: data?.translatedText ?? '', matches: [] })),
  ];

  for (const attempt of targets) {
    try {
      const result = await attempt();
      const values = [result.text, ...result.matches].filter(Boolean);
      if (values.length) return values[0];
    } catch (error) {
      console.warn(`[translate] 接口调用失败：${error.message}`);
    }
  }
  return null;
}

const DESCRIPTION_SYSTEM = [
  '你是游戏资料翻译编辑。把用户给定的俄文游戏简介完整翻译成简体中文。',
  '不得摘要、改写、合并或省略段落；只清理广告、按钮和下载引导，不添加解释。',
  '只输出合法 JSON 数组，每个来源段落对应一个字符串，顺序与数量必须完全一致。',
  '不得输出下载、磁力、网盘、破解、激活或其他来源站正文。',
].join('\n');

const translationError = (code, message) => Object.assign(new Error(message), { code });

// 401/402/403 是账号、余额或权限问题，重试与降级都不会自愈，必须显式失败而不是静默待审。
const FATAL_PROVIDER_STATUS = new Set([401, 402, 403]);

/** 按段落切块，单段异常超长进入待审；多段长文分块翻译，不设总字数硬上限。 */
export function chunkDescriptionParagraphs(paragraphs, maxChunkChars = 6000) {
  if (!Number.isInteger(maxChunkChars) || maxChunkChars <= 0) {
    throw translationError('invalid-chunk-size', '简介分块大小无效');
  }
  const chunks = [];
  let current = [];
  let size = 0;
  for (const paragraph of paragraphs) {
    if (paragraph.length > maxChunkChars) {
      throw translationError('paragraph-too-long', '简介单段异常超长，需人工复核');
    }
    const nextSize = size + paragraph.length + (current.length ? 2 : 0);
    if (current.length && nextSize > maxChunkChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(paragraph);
    size += paragraph.length + (current.length > 1 ? 2 : 0);
  }
  if (current.length) chunks.push(current);
  return chunks;
}

function parseTranslation(data, sourceParagraphs) {
  const choice = data?.choices?.[0];
  if (choice?.finish_reason === 'length') {
    throw translationError('translation-truncated', '翻译结果被模型截断');
  }
  if (choice?.message?.refusal) {
    throw translationError('translation-refused', '模型拒绝翻译简介');
  }
  const content = choice?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw translationError('translation-empty', '翻译结果为空');
  }
  let parsed;
  try {
    parsed = JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    throw translationError('translation-format', '翻译结果不是合法 JSON 数组');
  }
  if (!Array.isArray(parsed) || parsed.length !== sourceParagraphs.length) {
    throw translationError('paragraph-count-mismatch', '翻译段落数量与原文不一致');
  }
  if (parsed.some((paragraph) => typeof paragraph !== 'string')) {
    throw translationError('translation-format', '翻译结果包含非文本段落');
  }
  const paragraphs = parsed.map((paragraph) => sanitizeText(paragraph));
  if (paragraphs.some((paragraph) => !paragraph.trim())) {
    throw translationError('translation-empty-paragraph', '翻译结果包含空段落');
  }
  if (paragraphs.some((paragraph) => /[А-Яа-яЁё]/u.test(paragraph))) {
    throw translationError('untranslated-content', '翻译结果仍包含俄文');
  }
  if (!paragraphs.some((paragraph) => /[\u3400-\u9fff]/u.test(paragraph))) {
    throw translationError('untranslated-content', '翻译结果未包含中文');
  }
  if (paragraphs.some(hasForbiddenDescriptionContent)) {
    throw translationError('forbidden-content', '翻译结果包含禁止内容');
  }
  return paragraphs;
}

/** 完整翻译 .game_desc 段落；任何缺失、截断或残缺都抛错，由采集器转入待审。 */
export async function translateDescriptionParagraphs(sourceParagraphs, options = {}) {
  if (!Array.isArray(sourceParagraphs) || sourceParagraphs.length === 0) {
    throw translationError('missing-description', '缺少 .game_desc 简介');
  }
  if (sourceParagraphs.some((paragraph) => typeof paragraph !== 'string' || !paragraph.trim())) {
    throw translationError('empty-source-paragraph', '来源简介包含空段落');
  }
  const llm = options.llm ?? config.llm;
  if (!llm.baseUrl || !llm.apiKey || !llm.model) {
    throw translationError('translation-unavailable', '未配置简介翻译模型');
  }

  const source = sourceParagraphs.map((paragraph) => paragraph.trim());
  const chunks = chunkDescriptionParagraphs(source, options.maxChunkChars ?? 6000);
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = `${llm.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const translated = [];
  for (const chunk of chunks) {
    let data;
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${llm.apiKey}`,
        },
        body: JSON.stringify({
          model: llm.model,
          temperature: 0,
          max_tokens: 8000,
          messages: [
            { role: 'system', content: DESCRIPTION_SYSTEM },
            { role: 'user', content: JSON.stringify(chunk) },
          ],
        }),
        signal: AbortSignal.timeout(config.llm.timeoutMs),
      });
      if (!response.ok) {
        if (FATAL_PROVIDER_STATUS.has(response.status)) {
          throw translationError(
            'translation-provider-unavailable',
            `简介翻译接口不可用（HTTP ${response.status}）：请检查 COLLECTOR_LLM_BASE_URL / COLLECTOR_LLM_API_KEY 的余额与权限`,
          );
        }
        throw new Error(`HTTP ${response.status}`);
      }
      data = await response.json();
    } catch (error) {
      if (error.code === 'translation-provider-unavailable') throw error;
      throw translationError('translation-request-failed', `简介翻译请求失败：${error.message}`);
    }
    translated.push(...parseTranslation(data, chunk));
  }
  return { paragraphs: translated, sourceParagraphs: source, chunks: chunks.length };
}
