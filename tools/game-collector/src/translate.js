// 中文译名的机器翻译兜底层：大模型多候选择优，或公共翻译接口免密钥兜底。
// 这一层的产物只进待核对区，不直接当作可信来源。
import { config } from './config.js';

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
