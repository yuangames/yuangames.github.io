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

async function rawFetch(url, { headers = {}, timeoutMs = 30_000, redirect = 'follow' } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8', ...headers },
      redirect,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** 带指数退避的重试。网络抖动在采集场景里是常态，不是例外。 */
export async function fetchText(url, options = {}, retries = 3) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await rawFetch(url, options);
      if (!res.ok) throw new HttpError(`HTTP ${res.status} for ${url}`, res.status);
      return await res.text();
    } catch (error) {
      lastError = error;
      // 429 与 5xx 都是暂时性的，值得重试；404/403 这类定性错误直接抛。
      const retryable = !(error instanceof HttpError) || error.status === 429 || error.status >= 500;
      if (!retryable) throw error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt));
      }
    }
  }
  throw lastError;
}

export async function fetchJson(url, options = {}, retries = 3) {
  const text = await fetchText(
    url,
    { ...options, headers: { Accept: 'application/json', ...options.headers } },
    retries,
  );
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(`返回内容不是 JSON：${url}`, 0);
  }
}

const IMAGE_HOSTS = [
  'byrutgame.org',
  'img.byrutgame.org',
  'steamstatic.com',
  'steamcdn-a.akamaihd.net',
  'shared.fastly.steamstatic.com',
  'cdn.cloudflare.steamstatic.com',
];

const allowedImageUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && IMAGE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch { return false; }
};

const imageUrlError = (url, kind) => new HttpError(`图片${kind}不在允许列表：${url}`, 0);

/** 图片二进制下载：初始 URL 与每一跳重定向都必须是 HTTPS 官方 CDN。 */
export async function downloadBuffer(url, options = {}, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      let current = url;
      for (let redirects = 0; redirects <= 5; redirects += 1) {
        if (!allowedImageUrl(current)) throw imageUrlError(current, redirects ? '重定向域名' : '域名');
        const res = await rawFetch(current, { ...options, redirect: 'manual' });
        if ([301, 302, 303, 307, 308].includes(res.status)) {
          const location = res.headers.get('location');
          if (!location) throw new HttpError(`图片重定向缺少 Location：${current}`, res.status);
          current = new URL(location, current).href;
          continue;
        }
        if (!res.ok) throw new HttpError(`HTTP ${res.status} for ${current}`, res.status);
        return Buffer.from(await res.arrayBuffer());
      }
      throw new HttpError(`图片重定向次数过多：${url}`, 0);
    } catch (error) {
      lastError = error;
      if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** attempt));
    }
  }
  throw lastError;
}
