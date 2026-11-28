// 统一的 HTTP 出口：UA、超时、重试都在这里，采集逻辑不各自为政。模式与游戏库采集器一致，
// 额外带 Referer，便于源站把分页请求识别为站内导航。
import { sleep } from './util.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

export class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

async function rawFetch(url, { headers = {}, timeoutMs = 30_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        ...headers,
      },
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** 带超时的 HTML 抓取；429/5xx 指数退避重试，404/403 直接抛。 */
export async function httpText(url, { referer = '', timeoutMs = 30_000, retries = 2 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await rawFetch(url, {
        timeoutMs,
        headers: referer ? { Referer: referer } : {},
      });
      if (!res.ok) throw new HttpError(`HTTP ${res.status} for ${url}`, res.status);
      return await res.text();
    } catch (error) {
      lastError = error;
      const retryable = !(error instanceof HttpError) || error.status === 429 || error.status >= 500;
      if (!retryable) throw error;
      if (attempt < retries) await sleep(800 * 2 ** attempt);
    }
  }
  throw lastError;
}
