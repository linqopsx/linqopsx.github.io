import { REPO } from './github.mjs';

const RELEASE_TAG = 'blog-downloads';
const SAFE_FILENAME_RE = /^[A-Za-z0-9._-]{1,160}$/;
const PASS_RESPONSE_HEADERS = ['Content-Length', 'Accept-Ranges', 'ETag', 'Last-Modified'];

function validPartialRange(value) {
  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(value);
  if (!match) return false;
  const [, start, end, size] = match;
  return BigInt(start) <= BigInt(end) && (size === '*' || BigInt(end) < BigInt(size));
}

function plainError(status, message, corsOrigin) {
  const headers = new Headers({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': 'sandbox'
  });
  if (corsOrigin) {
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  }
  return new Response(message, { status, headers });
}

function parseFilename(pathname) {
  const raw = pathname.slice('/dl/'.length);
  if (!raw || raw.includes('/') || raw.includes('\\') || /%2f|%5c/i.test(raw)) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!SAFE_FILENAME_RE.test(decoded) || decoded === '.' || decoded === '..' || decoded.includes('..')) {
    return null;
  }
  return decoded;
}

export async function handleDownload(request, url, env, fetchImpl) {
  let corsOrigin = '';
  if (env?.BLOG_URL) {
    try { corsOrigin = new URL(env.BLOG_URL).origin; } catch {}
  }

  if (!['GET', 'HEAD'].includes(request.method)) {
    return plainError(405, 'Method not allowed', corsOrigin);
  }

  const filename = parseFilename(url.pathname);
  if (!filename) {
    return plainError(400, request.method === 'HEAD' ? null : 'Bad Request', corsOrigin);
  }

  const upstreamUrl = `https://github.com/${REPO}/releases/download/${RELEASE_TAG}/${encodeURIComponent(filename)}`;
  const upstreamHeaders = new Headers({
    'User-Agent': 'Theodore-Blog-Download-Proxy/1.0'
  });
  const range = request.headers.get('Range');
  if (/^bytes=(\d+-\d*|-\d+)$/i.test(range)) {
    upstreamHeaders.set('Range', range);
    const ifRange = request.headers.get('If-Range');
    if (ifRange) upstreamHeaders.set('If-Range', ifRange);
  }
  for (const name of ['If-None-Match', 'If-Modified-Since']) {
    const val = request.headers.get(name);
    if (val) upstreamHeaders.set(name, val);
  }

  const error = (status, message) => plainError(status, request.method === 'HEAD' ? null : message, corsOrigin);
  let upstream;
  try {
    upstream = await fetchImpl(upstreamUrl, {
      method: request.method,
      headers: upstreamHeaders,
      redirect: 'follow'
    });
  } catch {
    return error(502, 'Bad Gateway');
  }

  const { status } = upstream;
  const contentRange = upstream.headers.get('Content-Range');
  if (status === 404) return error(404, 'Not Found');
  if (status === 416) {
    const response = error(416, 'Range Not Satisfiable');
    if (/^bytes \*\/\d+$/i.test(contentRange)) response.headers.set('Content-Range', contentRange);
    return response;
  }
  if (![200, 206, 304].includes(status) ||
      (status !== 304 && /^text\/html/i.test(upstream.headers.get('Content-Type'))) ||
      (status === 206 && !validPartialRange(contentRange))) {
    return error(502, 'Bad Gateway');
  }

  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': status === 206 ? 'public, max-age=300, no-transform' : 'public, max-age=3600'
  });
  if (status === 206) headers.set('Content-Range', contentRange);
  if (corsOrigin) {
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  }
  for (const name of PASS_RESPONSE_HEADERS) {
    const val = upstream.headers.get(name);
    if (val) headers.set(name, val);
  }

  const body = request.method === 'HEAD' || upstream.status === 304 ? null : upstream.body;
  return new Response(body, { status: upstream.status, headers });
}
