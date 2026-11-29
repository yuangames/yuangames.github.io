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

async function rawFetch(url, { headers = {}, timeoutMs = 30_000, method, body, redirect = 'follow' } = {}) {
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
      redirect,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** 带指数退避的重试。429 与 5xx 重试，404/403 这类定性错误直接抛。 */
async function fetchWithRetry(url, options = {}, retries = 2) {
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
      return res;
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

export async function fetchJson(url, options = {}, retries = 2) {
  return (await fetchWithRetry(url, options, retries)).json();
}

/** 详情页等 HTML 出口：与 JSON 共用 UA、超时与重试口径。 */
export async function fetchText(url, options = {}, retries = 2) {
  const htmlOptions = {
    headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    ...options,
  };
  return (await fetchWithRetry(url, htmlOptions, retries)).text();
}

/**
 * 只解析跳转链，不下载响应体：用于骑砍中文站的 mod=down 入口
 * （可能是网盘、直链或 thunder://，后者按 ADR-0006 直接丢弃）。
 * 返回最终 URL；非 http(s) 协议（thunder/magnet）原样返回，交给调用方判定。
 */
export async function resolveRedirect(url, options = {}, maxHops = 5) {
  let current = url;
  for (let hop = 0; hop <= maxHops; hop += 1) {
    const res = await rawFetch(current, { ...options, redirect: 'manual' });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      if (!location) return current;
      const next = new URL(location, current).href;
      if (!/^https?:\/\//i.test(next)) return next;
      current = next;
      continue;
    }
    return current;
  }
  return current;
}

// 图床只认来源站自有域名：3DM（mod/assets-mod/dmod.3dmgame.com）、游侠（imgs/img1.ali213.net）、
// 游民星空（imgs/img1/imgf.gamersky.com）、玩家动力（pic.wanjiadongli.com）、
// 踩蘑菇（img.caimogu.cc）、骑砍中文站（bbs/images.mountblade.com.cn、images.mountblade.top）、
// 爱发电（pic1/static.afdiancdn.com）。
const IMAGE_HOST_SUFFIXES = [
  '3dmgame.com',
  'ali213.net',
  'gamersky.com',
  'wanjiadongli.com',
  'caimogu.cc',
  'mountblade.com.cn',
  'mountblade.top',
  'afdiancdn.com',
];

const allowedImageUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && IMAGE_HOST_SUFFIXES.some((suffix) => url.hostname === suffix || url.hostname.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
};

/** 图片二进制下载：初始 URL 与每一跳重定向都必须是 3DM 图床。 */
export async function downloadBuffer(url, options = {}, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      let current = url;
      for (let redirects = 0; redirects <= 5; redirects += 1) {
        if (!allowedImageUrl(current)) throw new HttpError(`图片域名不在允许列表：${current}`, 0);
        const res = await rawFetch(current, { ...options, headers: {}, redirect: 'manual' });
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
