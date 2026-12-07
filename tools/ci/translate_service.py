#!/usr/bin/env python3
"""本地翻译 HTTP 服务：供 Node 采集器通过 COLLECTOR_TRANSLATOR_URL 调用。

优先级（成功即返回，不再尝试后续通道）：
  1. translators 库（google / bing / baidu / 阿里 / 腾讯 / 有道 等多引擎，零密钥）
  2. MyMemory 公共接口（GET）
  3. LibreTranslate 公共接口（POST）

兼容 Node translate.js 的请求形态：
  GET  /translate?q=<text>&langpair=<source>|<target>
  POST /translate  JSON {"q":..., "source":..., "target":...}
  POST /translate  表单 q=<text>&langpair=<source>|<target>
响应统一为 JSON：{"translatedText": "..."}。
"""
import argparse
import json
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import translators as ts
except ImportError:  # 未安装时退化为仅用公共 URL
    ts = None

DEFAULT_MYMEMORY_URL = 'https://api.mymemory.translated.net/get'
DEFAULT_LIBRETRANSLATE_URL = 'https://libretranslate.com/translate'
DEFAULT_ENGINES = ['google', 'bing', 'baidu', 'alibaba', 'tencent', 'youdao', 'deepl', 'iciba']
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36'
TIMEOUT = 30


def normalize_lang(code):
    """translators 库使用 'zh' 之类的短代码；Node 可能传 'zh-CN'。"""
    return (code or '').split('-')[0].strip().lower()


def translate_with_library(text, source, target, engines):
    if ts is None:
        raise RuntimeError('translators 库未安装')
    last = None
    for engine in engines:
        try:
            result = ts.translate_text(
                text, translator=engine, from_language=source, to_language=target,
            )
            if result and str(result).strip():
                return str(result).strip()
        except Exception as error:  # 单个引擎失败即换下一个
            last = error
    raise last or RuntimeError('translators 所有引擎均失败')


def translate_with_mymemory(text, source, target, url):
    query = urllib.parse.urlencode({'q': text, 'langpair': f'{source}|{target}'})
    request = urllib.request.Request(f'{url}?{query}', headers={'User-Agent': UA})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        data = json.loads(response.read().decode('utf-8') or '{}')
    if data.get('quotaFinished') is True:
        raise RuntimeError('MyMemory 当日额度已用尽')
    status = data.get('responseStatus')
    if isinstance(status, (int, float)) and status >= 400:
        raise RuntimeError(str(data.get('responseDetails') or f'responseStatus {status}'))
    translated = (data.get('responseData') or {}).get('translatedText') or data.get('translatedText')
    if not translated or not str(translated).strip():
        raise RuntimeError('MyMemory 返回为空')
    return str(translated).strip()


def translate_with_libretranslate(text, source, target, url):
    body = json.dumps({'q': text, 'source': source, 'target': target, 'format': 'text'}).encode('utf-8')
    request = urllib.request.Request(
        url, data=body, headers={'User-Agent': UA, 'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        data = json.loads(response.read().decode('utf-8') or '{}')
    translated = data.get('translatedText')
    if not translated or not str(translated).strip():
        raise RuntimeError('LibreTranslate 返回为空')
    return str(translated).strip()


class Config:
    def __init__(self, args):
        self.use_library = not args.no_library
        self.engines = [item.strip() for item in args.engines.split(',') if item.strip()]
        self.mymemory_url = args.mymemory_url
        self.libretranslate_url = args.libretranslate_url


def translate(text, source, target, config):
    source = normalize_lang(source) or 'auto'
    target = normalize_lang(target) or 'zh'
    errors = []
    if config.use_library:
        try:
            return translate_with_library(text, source, target, config.engines)
        except Exception as error:
            errors.append(f'translators: {error}')
    try:
        return translate_with_mymemory(text, source, target, config.mymemory_url)
    except Exception as error:
        errors.append(f'mymemory: {error}')
    try:
        return translate_with_libretranslate(text, source, target, config.libretranslate_url)
    except Exception as error:
        errors.append(f'libretranslate: {error}')
    raise RuntimeError('; '.join(errors))


class Handler(BaseHTTPRequestHandler):
    server_version = 'CollectorTranslate/1.0'

    def log_message(self, fmt, *args):  # 静默访问日志，避免刷屏
        pass

    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _dispatch(self, text, source, target):
        if not text or not text.strip():
            return self._send(400, {'error': 'empty text'})
        try:
            translated = translate(text, source, target, self.server.config)
            return self._send(200, {'translatedText': translated})
        except Exception as error:
            return self._send(502, {'error': str(error)})

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != '/translate':
            return self._send(404, {'error': 'not found'})
        query = urllib.parse.parse_qs(parsed.query)
        text = (query.get('q') or [''])[0]
        source, _, target = (query.get('langpair') or ['en|zh'])[0].partition('|')
        return self._dispatch(text, source or 'en', target or 'zh')

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != '/translate':
            return self._send(404, {'error': 'not found'})
        length = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(length).decode('utf-8') if length else ''
        if 'application/json' in (self.headers.get('Content-Type') or ''):
            data = json.loads(raw or '{}')
            text = data.get('q') or data.get('text') or ''
            source = data.get('source') or 'en'
            target = data.get('target') or 'zh'
        else:
            form = urllib.parse.parse_qs(raw)
            text = (form.get('q') or [''])[0]
            source, _, target = (form.get('langpair') or ['en|zh'])[0].partition('|')
        return self._dispatch(text, source or 'en', target or 'zh')


def main():
    parser = argparse.ArgumentParser(description='本地翻译 HTTP 服务')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--mymemory-url', default=DEFAULT_MYMEMORY_URL)
    parser.add_argument('--libretranslate-url', default=DEFAULT_LIBRETRANSLATE_URL)
    parser.add_argument('--engines', default=','.join(DEFAULT_ENGINES))
    parser.add_argument('--no-library', action='store_true', help='只用公共 URL，不加载 translators 库')
    args = parser.parse_args()

    config = Config(args)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.config = config
    library = 'off' if args.no_library or ts is None else f'on ({",".join(config.engines)})'
    print(f'[translate] 服务已启动 http://{args.host}:{args.port}/translate，translators={library}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
