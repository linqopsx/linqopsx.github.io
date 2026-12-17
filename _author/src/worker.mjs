import { authorPage, isAuthor, logout, renderLoginPage } from './auth.mjs';
import { BRANCH, REPO, contentApi } from './github.mjs';
import { stats } from './analytics.mjs';
import { handleDownload } from './download.mjs';

function secure(response) {
  const result = new Response(response.body, response);
  result.headers.set('Cache-Control', 'private, no-store');
  result.headers.set('Vary', 'Cookie');
  result.headers.set('Referrer-Policy', 'no-referrer');
  result.headers.set('X-Content-Type-Options', 'nosniff');
  result.headers.set('X-Frame-Options', 'DENY');
  result.headers.set('X-Robots-Tag', 'noindex, nofollow');
  result.headers.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  return result;
}

export function createApp({ fetchImpl = fetch, now = () => Math.floor(Date.now() / 1000) } = {}) {
  const titleCache = new Map();

  return {
    async fetch(request, env) {
      // Preserve dot segments if the runtime exposes them before URL normalization.
      const rawPath = request.url.match(/^https?:\/\/[^/?#]+(\/dl\/[^?#]*)/)?.[1];
      const url = new URL(request.url);
      if (rawPath || url.pathname.startsWith('/dl/')) {
        return handleDownload(request, { pathname: rawPath ?? url.pathname }, env, fetchImpl);
      }
      try {
        return secure(await route(request, url, env));
      } catch {
        // Do not log OAuth codes, cookies, client secrets, or upstream response bodies.
        return secure(renderLoginPage(env, { status: 502, title: '登录暂时未完成', message: '连接 GitHub 时遇到问题，请重新登录。' }));
      }
    }
  };

  async function route(request, url, env) {
    const origin = new URL(env.PUBLIC_URL).origin;
    const configured = Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET);

    if (url.pathname === '/health' && request.method === 'GET') {
      return Response.json({
        ok: true,
        configured,
        editorConfigured: Boolean(env.GITHUB_CONTENT_TOKEN),
        statsConfigured: Boolean(env.CF_ANALYTICS_TOKEN)
      });
    }
    if (['/auth/logout', '/logout'].includes(url.pathname) && request.method === 'POST') {
      return logout(request, origin);
    }

    // Authenticated Author Content API (strictly scoped to blog repository allowlist)
    if (url.pathname.startsWith('/api/')) {
      if (!configured) return Response.json({ error: '服务未完成配置' }, { status: 503 });
      if (!await isAuthor(request, env, now())) return Response.json({ error: '需要作者登录' }, { status: 401 });
      if (request.method !== 'GET' && request.headers.get('Origin') !== origin) {
        return Response.json({ error: '非法来源请求' }, { status: 403 });
      }
      if (url.pathname === '/api/status' && request.method === 'GET') {
        return Response.json({
          ok: true,
          contentTokenConfigured: Boolean(env.GITHUB_CONTENT_TOKEN),
          statsTokenConfigured: Boolean(env.CF_ANALYTICS_TOKEN),
          repo: REPO,
          branch: BRANCH
        });
      }

      if (url.pathname === '/api/stats' && request.method === 'GET') {
        return stats(url, env, fetchImpl, now);
      }
      return contentApi(request, url, env, fetchImpl, now, titleCache);
    }

    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405 });

    // These files are public blog styling only. Never forward the author's cookies to the blog.
    if (url.pathname.startsWith('/assets/')) {
      const upstream = await fetchImpl(new URL(url.pathname + url.search, env.BLOG_URL), { method: request.method, redirect: 'manual' });
      const headers = new Headers({ 'Content-Type': upstream.headers.get('Content-Type') || 'application/octet-stream' });
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    if (url.pathname === '/sw.min.js') {
      return new Response("self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));", { headers: { 'Content-Type': 'text/javascript' } });
    }
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n');

    if (!configured) return renderLoginPage(env, { status: 503, title: '作者登录准备中', message: '后台正在完成登录配置，请稍后再试。' });
    return authorPage(request, url, origin, env, fetchImpl, now());
  }
}

export default createApp();
