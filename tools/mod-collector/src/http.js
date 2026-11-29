// 统一的 HTTP 出口：UA、超时、重试都在这里，采集脚本不各自为政。
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

export class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

async function rawFetch(url, { headers = {}, timeoutMs = 30_000, method, body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        ...headers,
      },
      method,
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** 带指数退避的重试。429 与 5xx 重试，404/403 这类定性错误直接抛。 */
export async function fetchJson(url, options = {}, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const { body, ...rest } = options;
      const jsonBody = body && typeof body === 'object' ? JSON.stringify(body) : body;
      const res = await rawFetch(url, {
        ...rest,
        body: jsonBody,
        headers: body && typeof body === 'object' ? { 'Content-Type': 'application/json' } : {},
      });
      if (!res.ok) throw new HttpError(`HTTP ${res.status} for ${url}`, res.status);
      return await res.json();
    } catch (error) {
      lastError = error;
      const retryable = !(error instanceof HttpError) || error.status === 429 || error.status >= 500;
      if (!retryable) throw error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt));
      }
    }
  }
  throw lastError;
}
