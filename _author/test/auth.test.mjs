import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createApp } from '../src/worker.mjs';

const origin = 'https://author.example';
const sessionName = '__Host-blog_author';
const oauthName = '__Host-blog_oauth';

function fixture({ id = 240416179, fail = false, contentFetch } = {}) {
  let time = 100000;
  const upstream = [];
  const assets = [];
  const env = {
    PUBLIC_URL: origin, BLOG_URL: 'https://linqopsx.github.io', AUTHOR_ID: '240416179',
    GITHUB_CLIENT_ID: 'test-client', GITHUB_CLIENT_SECRET: 'test-client-secret',
    SESSION_SECRET: 'this-is-a-test-signing-key-with-at-least-32-bytes',
    ASSETS: { async fetch(request) {
      assets.push(request.url);
      return new Response('protected dashboard', { headers: { 'Cache-Control': 'public, max-age=3600' } });
    } }
  };
  const app = createApp({ now: () => time, fetchImpl: async (url, init) => {
    upstream.push({ url: String(url), init });
    if (fail) throw new Error('test network failure');
    if (String(url) === 'https://github.com/login/oauth/access_token') return Response.json({ access_token: 'test-oauth-token' });
    if (String(url) === 'https://api.github.com/user') return Response.json({ id, login: 'linqopsx' });
    if (contentFetch) return contentFetch(String(url));
    return new Response('public stylesheet', { headers: { 'Content-Type': 'text/css' } });
  } });
  const send = (path, options) => app.fetch(new Request(origin + path, options), env);
  return { app, env, send, upstream, assets, advance: seconds => { time += seconds; } };
}

test('downloads stream release ranges with only allowlisted headers', async () => {
  const source = new Response('zip', { status: 206, headers: {
    'Content-Length': '3', 'Content-Range': 'bytes 0-2/10', 'Accept-Ranges': 'bytes',
    'Content-Type': 'application/zip', 'Set-Cookie': 'untrusted=1'
  } });
  const site = fixture({ contentFetch: () => source });
  const response = await site.send('/dl/Typora_1.3.8.zip?ignored=1', { headers: {
    Cookie: `${sessionName}=private`, Authorization: 'Bearer private', Range: 'bytes=0-2', 'If-Range': '"v1"'
  } });
  const { url, init } = site.upstream[0];
  assert.equal(url, 'https://github.com/linqopsx/linqopsx.github.io/releases/download/blog-downloads/Typora_1.3.8.zip');
  assert.equal(init.method, 'GET');
  assert.equal(init.redirect, 'follow');
  assert.deepEqual(Object.fromEntries(new Headers(init.headers)), {
    range: 'bytes=0-2', 'if-range': '"v1"', 'user-agent': 'Theodore-Blog-Download-Proxy/1.0'
  });
  assert.equal(response.status, 206);
  assert.equal(response.body, source.body);
  assert.equal(await response.text(), 'zip');
  assert.match(response.headers.get('Cache-Control'), /^(public, max-age=300, no-transform|no-store)$/);
  assert.equal(response.headers.get('Set-Cookie'), null);
  for (const [key, value] of Object.entries({
    'Content-Length': '3', 'Content-Range': 'bytes 0-2/10', 'Accept-Ranges': 'bytes',
    'Content-Disposition': 'attachment; filename="Typora_1.3.8.zip"',
    'Content-Type': 'application/octet-stream', 'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
    'Access-Control-Allow-Origin': site.env.BLOG_URL,
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges'
  })) assert.equal(response.headers.get(key), value, key);
});

test('invalid download paths are rejected before fetching', async () => {
  const site = fixture();
  // Request normalizes literal dot segments, so also exercise raw runtime URLs separately.
  for (const path of ['/dl/../secret', '/dl/.', '/dl/..']) {
    const request = { url: origin + path, method: 'GET', headers: new Headers() };
    assert.equal((await site.app.fetch(request, site.env)).status, 400, path);
  }
  for (const path of ['/dl/', '/dl/..%2fsecret', '/dl/%2e%2e%2fsecret', '/dl/a/b.zip', '/dl/a%2Fb.zip',
    '/dl/a%5cb.zip', '/dl/bad%20name.zip', '/dl/a..zip', '/dl/%zz', '/dl/' + 'a'.repeat(161)]) {
    const response = await site.send(path);
    assert.equal(response.status, 400, path);
    assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8');
    assert.equal(await response.text(), 'Bad Request');
  }
  assert.equal((await site.send('/dl/a.zip', { method: 'POST' })).status, 405);
  assert.equal(site.upstream.length, 0);
  assert.equal(site.assets.length, 0);
});

test('downloads ignore multiple or malformed ranges and orphaned If-Range', async () => {
  for (const range of ['bytes=0-1,3-4', 'bytes=-', 'items=0-2', '']) {
    const site = fixture({ contentFetch: () => new Response('whole') });
    const headers = new Headers({ 'If-Range': '"v1"', 'If-None-Match': '"v0"' });
    if (range) headers.set('Range', range);
    const response = await site.send('/dl/a.zip', { headers });
    const sent = site.upstream[0].init.headers;
    assert.equal(sent.get('Range'), null);
    assert.equal(sent.get('If-Range'), null);
    assert.equal(sent.get('If-None-Match'), '"v0"');
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'whole');
  }
});

test('416 responses expose only valid unsatisfied ranges', async () => {
  for (const range of ['bytes */10', 'bytes 0-2/10', 'bytes */bad']) {
    const site = fixture({ contentFetch: () => new Response('private', {
      status: 416, headers: { 'Content-Range': range, 'Set-Cookie': 'untrusted=1' }
    }) });
    const response = await site.send('/dl/a.zip', { headers: { Range: 'bytes=10-' } });
    assert.equal(site.upstream[0].init.headers.get('Range'), 'bytes=10-');
    assert.equal(response.status, 416);
    assert.equal(response.headers.get('Content-Range'), range === 'bytes */10' ? range : null);
    assert.equal(response.headers.get('Content-Security-Policy'), 'sandbox');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), site.env.BLOG_URL);
    assert.match(response.headers.get('Access-Control-Expose-Headers'), /Content-Range/i);
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.doesNotMatch(await response.text(), /private/);
  }
});

test('downloads reject HTML and invalid partial responses', async () => {
  for (const [status, headers] of [
    [200, { 'Content-Type': 'Text/HTML; charset=utf-8' }],
    [206, { 'Content-Type': 'text/html', 'Content-Range': 'bytes 0-2/10' }],
    [206, {}], [206, { 'Content-Range': 'bytes */10' }],
    [206, { 'Content-Range': 'bytes 5-3/10' }], [206, { 'Content-Range': 'bytes 0-10/10' }]
  ]) {
    const site = fixture({ contentFetch: () => new Response('bad', { status, headers }) });
    const response = await site.send('/dl/a.zip', { headers: { Range: 'bytes=-3' } });
    assert.equal(site.upstream[0].init.headers.get('Range'), 'bytes=-3');
    assert.equal(response.status, 502, JSON.stringify(headers));
    assert.equal(await response.text(), 'Bad Gateway');
  }
});

test('downloads hide unexpected upstream statuses and network failures', async () => {
  for (const status of [204, 302, 404, 403, 500, null]) {
    const site = fixture({ fail: status === null, contentFetch: () => new Response(status === 204 ? null : 'private', { status }) });
    const response = await site.send('/dl/a.zip');
    assert.equal(response.status, status === 404 ? 404 : 502);
    assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8');
    assert.equal(response.headers.get('Content-Security-Policy'), 'sandbox');
    assert.equal(await response.text(), status === 404 ? 'Not Found' : 'Bad Gateway');
  }
});

test('anonymous downloads bypass author configuration and assets', async () => {
  const site = fixture({ contentFetch: () => new Response('file') });
  delete site.env.SESSION_SECRET;
  delete site.env.BLOG_URL;
  const response = await site.send('/dl/a.zip');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal(await response.text(), 'file');
  for (const key of ['Set-Cookie', 'Vary', 'Access-Control-Allow-Origin']) assert.equal(response.headers.get(key), null);
  assert.equal(site.assets.length, 0);
  assert.equal(site.upstream.length, 1);
});

test('HEAD and conditional downloads retain validators without a body', async () => {
  const date = 'Wed, 21 Oct 2015 07:28:00 GMT';
  for (const [method, status] of [['HEAD', 200], ['GET', 304]]) {
    const headers = { ETag: '"v1"', 'Last-Modified': date, 'Content-Length': '123' };
    const site = fixture({ contentFetch: () => new Response(null, { status, headers }) });
    const response = await site.send('/dl/a.zip', { method, headers: { 'If-None-Match': '"v1"', 'If-Modified-Since': date } });
    const { init } = site.upstream[0];
    assert.equal(init.method, method);
    assert.equal(init.headers.get('If-None-Match'), '"v1"');
    assert.equal(init.headers.get('If-Modified-Since'), date);
    assert.equal(response.status, status);
    assert.equal(response.body, null);
    if (method === 'HEAD') assert.equal(response.headers.get('Content-Length'), '123');
    assert.equal(response.headers.get('ETag'), '"v1"');
    assert.equal(response.headers.get('Last-Modified'), date);
  }
});

function getCookie(response, name) {
  return response.headers.getSetCookie().find(value => value.startsWith(name + '='))?.split(';')[0];
}

async function startLogin(site, next = '/admin/downloads/') {
  const response = await site.send('/auth/login?next=' + encodeURIComponent(next));
  const location = new URL(response.headers.get('Location'));
  return { response, location, cookie: getCookie(response, oauthName), state: location.searchParams.get('state') };
}

async function finishLogin(site, login) {
  return site.send('/auth/callback?code=test-code&state=' + login.state, { headers: { Cookie: login.cookie } });
}

test('anonymous visitors cannot read any protected management document or asset', async () => {
  const site = fixture();
  for (const path of ['/admin', '/admin/', '/admin/index.html', '/admin/downloads/', '/admin/config.json', '/admin/private/config.json', '/admin/vendor/sveltia-cms.js']) {
    const response = await site.send(path);
    assert.equal(response.status, 401, path);
    assert.match(await response.text(), /作者登录/);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  assert.equal(site.assets.length, 0);
});

test('GitHub login uses state, PKCE and no repository or email scopes', async () => {
  const site = fixture();
  const login = await startLogin(site);
  assert.equal(login.response.status, 303);
  assert.equal(login.location.origin, 'https://github.com');
  assert.equal(login.location.pathname, '/login/oauth/authorize');
  assert.equal(login.location.searchParams.get('scope'), '');
  assert.equal(login.location.searchParams.get('redirect_uri'), origin + '/auth/callback');
  assert.equal(login.location.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(login.location.searchParams.get('code_challenge').length, 43);
  const header = login.response.headers.get('Set-Cookie');
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=600']) assert.ok(header.includes(flag));
});

test('only the fixed numeric author identity can obtain a session', async () => {
  const site = fixture();
  const login = await startLogin(site);
  const callback = await finishLogin(site, login);
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('Location'), '/admin/downloads/');
  const session = getCookie(callback, sessionName);
  assert.ok(session);
  assert.match(callback.headers.get('Set-Cookie'), /Max-Age=28800/);
  assert.match(callback.headers.get('Set-Cookie'), /__Host-blog_oauth=; Max-Age=0/);
  for (const path of ['/admin/', '/admin/config.json', '/admin/private/']) {
    const response = await site.send(path, { headers: { Cookie: session } });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'protected dashboard');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('Vary'), 'Cookie');
  }
  const exchange = site.upstream[0].init.body;
  assert.equal(exchange.get('redirect_uri'), origin + '/auth/callback');
  assert.equal(exchange.get('code_verifier').length, 43);
  assert.equal(site.upstream[1].init.headers.Authorization, 'Bearer test-oauth-token');
});

test('a different account is denied even when its login name matches the author', async () => {
  const site = fixture({ id: 9999 });
  const callback = await finishLogin(site, await startLogin(site));
  assert.equal(callback.status, 403);
  assert.equal(getCookie(callback, sessionName), sessionName + '=');
  const text = await callback.text();
  assert.match(text, /没有写作后台权限/);
  assert.ok(!text.includes('test-oauth-token'));
  assert.equal(site.assets.length, 0);
});

test('missing, mismatched and expired OAuth states do not contact GitHub', async () => {
  const site = fixture();
  const login = await startLogin(site);
  const missing = await site.send('/auth/callback?code=test-code&state=' + login.state);
  assert.equal(missing.status, 400);
  const mismatch = await site.send('/auth/callback?code=test-code&state=wrong', { headers: { Cookie: login.cookie } });
  assert.equal(mismatch.status, 400);
  site.advance(601);
  assert.equal((await finishLogin(site, login)).status, 400);
  assert.equal(site.upstream.length, 0);
});

test('forged, expired, and OAuth cookies cannot be used as author sessions', async () => {
  const site = fixture();
  const login = await startLogin(site);
  const session = getCookie(await finishLogin(site, login), sessionName);
  const [name, value] = session.split('=');
  const [body, signature] = value.split('.');
  const changed = (signature[0] === 'a' ? 'b' : 'a') + signature.slice(1);
  for (const cookie of [name + '=' + body + '.' + changed, sessionName + '=bad-cookie', sessionName + '=' + login.cookie.split('=')[1]]) {
    assert.equal((await site.send('/admin/', { headers: { Cookie: cookie } })).status, 401);
  }
  site.advance(28800);
  assert.equal((await site.send('/admin/', { headers: { Cookie: session } })).status, 401);
  assert.equal(site.assets.length, 0);
});

test('logout requires a same-origin POST and clears both authentication cookies', async () => {
  const site = fixture();
  const crossOrigin = await site.send('/auth/logout', { method: 'POST', headers: { Origin: 'https://other.example' } });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.headers.get('Set-Cookie'), null);
  const response = await site.send('/auth/logout', { method: 'POST', headers: { Origin: origin } });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/');
  assert.equal(response.headers.getSetCookie().length, 2);
  for (const item of response.headers.getSetCookie()) assert.ok(item.includes('Max-Age=0'));
  assert.equal((await site.send('/auth/logout')).headers.get('Set-Cookie'), null);
});

test('untrusted return URLs never redirect outside the author site', async () => {
  for (const path of ['https://other.example/admin/', '//other.example/admin/', '/downloads/', '/admin/../../public', 'https://[']) {
    const site = fixture();
    const callback = await finishLogin(site, await startLogin(site, path));
    assert.equal(callback.headers.get('Location'), '/admin/');
  }
});

test('missing secrets and GitHub failures fail closed without leaking credentials', async () => {
  const missing = fixture();
  delete missing.env.SESSION_SECRET;
  assert.equal((await missing.send('/admin/')).status, 503);
  assert.equal(missing.assets.length, 0);
  const failed = fixture({ fail: true });
  const response = await finishLogin(failed, await startLogin(failed));
  assert.equal(response.status, 502);
  const text = await response.text();
  for (const value of ['test-client-secret', 'test-code', 'test-oauth-token']) assert.ok(!text.includes(value));
});

test('public styling never forwards browser credentials, and static assets cannot bypass the Worker', async () => {
  const site = fixture();
  const response = await site.send('/assets/css/morning.css', { headers: { Cookie: 'a=private', Authorization: 'Bearer private' } });
  assert.equal(response.headers.get('Content-Type'), 'text/css');
  assert.equal(site.upstream[0].url, 'https://linqopsx.github.io/assets/css/morning.css');
  assert.equal(site.upstream[0].init.headers, undefined);
  const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.preview_urls, false);
});


test('content API requires author session, same-origin on writes, and strict path allowlist', async () => {
  const site = fixture();
  site.env.GITHUB_CONTENT_TOKEN = 'test-content-pat';
  // Unauthenticated blocked
  assert.equal((await site.send('/api/status')).status, 401);
  assert.equal((await site.send('/api/list?collection=posts')).status, 401);

  const login = await startLogin(site);
  const session = getCookie(await finishLogin(site, login), sessionName);

  // Status works when signed in
  const statusRes = await site.send('/api/status', { headers: { Cookie: session } });
  assert.equal(statusRes.status, 200);
  assert.equal((await statusRes.json()).contentTokenConfigured, true);

  // Cross-origin write rejected
  const crossPut = await site.send('/api/file', {
    method: 'PUT',
    headers: { Cookie: session, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: '_posts/test.md', content: 'hi' })
  });
  assert.equal(crossPut.status, 403);

  // Disallowed path rejected (path traversal & config files)
  for (const badPath of ['../_config.yml', '_config.yml', '_author/src/worker.mjs', '_posts/../secret.md']) {
    const res = await site.send('/api/file', {
      method: 'PUT',
      headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: badPath, content: 'hi' })
    });
    assert.equal(res.status, 400, badPath);
  }

  // Deleting _tabs/about.md is rejected
  const delAbout = await site.send('/api/file', {
    method: 'DELETE',
    headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: '_tabs/about.md', sha: 'abc' })
  });
  assert.equal(delAbout.status, 400);
});


test('stats API requires author session and returns unconfigured cleanly without token', async () => {
  const site = fixture();
  assert.equal((await site.send('/api/stats')).status, 401);
  const login = await startLogin(site);
  const session = getCookie(await finishLogin(site, login), sessionName);
  const res = await site.send('/api/stats?days=7', { headers: { Cookie: session } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).configured, false);
});

const searchUrl = 'https://linqopsx.github.io/assets/js/data/search.json';
const directoryUrl = 'https://api.github.com/repos/linqopsx/linqopsx.github.io/contents/_posts?ref=main';

async function listFixture(count, index) {
  const items = Array.from({ length: count }, (_, i) => {
    const name = '2026-10-25-post-' + i + '.md';
    return { type: 'file', name, path: '_posts/' + name, sha: 'sha-' + i, size: 50 };
  });
  const site = fixture({ contentFetch(url) {
    if (url === searchUrl) return index();
    if (url === directoryUrl) return Response.json(items);
    const item = items.find(f => url.endsWith('/' + f.path + '?ref=main'));
    const content = Buffer.from('---\ntitle: "文章 ' + item.sha + '"\n---').toString('base64');
    return Response.json({ content, sha: item.sha });
  } });
  site.env.GITHUB_CONTENT_TOKEN = 'test-content-pat';
  const session = getCookie(await finishLogin(site, await startLogin(site)), sessionName);
  async function list() {
    site.upstream.length = 0;
    const response = await site.send('/api/list?collection=posts', { headers: { Cookie: session } });
    assert.equal(response.status, 200);
    return (await response.json()).files;
  }
  return { items, list, calls: site.upstream };
}

test('indexed posts need only one directory request and one public index request', async () => {
  const { list, calls } = await listFixture(60, () => Response.json(
    Array.from({ length: 60 }, (_, i) => ({ url: '/posts/post-' + i + '/', title: 'Title ' + i }))
  ));
  const files = await list();
  assert.equal(files.length, 60);
  for (const file of files) assert.equal(file.title, 'Title ' + file.sha.slice(4));
  assert.deepEqual(calls.map(c => c.url).sort(), [directoryUrl, searchUrl].sort());
  const { init } = calls.find(c => c.url === searchUrl);
  assert.equal(init.headers, undefined);
  assert.ok(init.signal instanceof AbortSignal);
});

test('index failure limits fallback to eight reads and preserves every row', async () => {
  const { list, calls } = await listFixture(20, () => { throw new Error('timeout'); });
  const files = await list();
  assert.equal(calls.length, 10);
  assert.equal(files.length, 20);
  for (const [i, file] of files.entries()) {
    assert.equal(file.title, i < 8 ? '文章 ' + file.sha : '');
  }
});

test('unindexed titles follow blob SHA across renames and refresh on edits', async () => {
  const { items, list, calls } = await listFixture(1, () => Response.json([]));
  assert.equal((await list())[0].title, '文章 sha-0');
  assert.equal(calls.length, 3);
  Object.assign(items[0], { name: 'renamed.md', path: '_posts/renamed.md' });
  assert.equal((await list())[0].title, '文章 sha-0');
  assert.equal(calls.length, 2);
  items[0].sha = 'changed';
  assert.equal((await list())[0].title, '文章 changed');
  assert.equal(calls.length, 3);
});
