export const REPO = 'linqopsx/linqopsx.github.io';
export const BRANCH = 'main';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function isAllowedContentPath(path, allowDelete = false) {
  if (typeof path !== 'string' || !path || path.length > 240 || path.includes('..') || path.includes('\\')) return false;
  if (/^_(posts|updates)\/[^/]+\.md$/.test(path)) return true;
  if (!allowDelete && path === '_tabs/about.md') return true;
  return false;
}

function encodeGitHubPath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function toBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64Utf8(base64) {
  const binary = atob((base64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function sanitizeImageName(raw) {
  const base = String(raw || 'image.png').split(/[\\/]/).pop().toLowerCase();
  const match = /^([a-z0-9._-]{1,80})\.(png|jpe?g|webp|gif|svg)$/i.exec(base.replace(/[^a-z0-9._-]+/g, '-'));
  const ext = match ? match[2].toLowerCase() : 'png';
  const stem = (match ? match[1] : 'image').replace(/^-+|-+$/g, '').slice(0, 40) || 'image';
  return `${stem}.${ext}`;
}

async function searchTitles(fetchImpl) {
  const titles = new Map();
  try {
    const response = await fetchImpl('https://linqopsx.github.io/assets/js/data/search.json', {
      signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) return titles;
    const entries = await response.json();
    if (!Array.isArray(entries)) return titles;
    for (const entry of entries) {
      if (typeof entry?.url !== 'string' || typeof entry.title !== 'string') continue;
      const match = /\/posts\/([^/?#]+)\/?$/.exec(entry.url);
      if (match && entry.title.trim()) titles.set(decodeURIComponent(match[1]), entry.title);
    }
  } catch {
    // The public index may be unavailable during a rebuild.
  }
  return titles;
}

async function fillTitle(file, gh, cache) {
  try {
    const response = await gh('contents/' + encodeGitHubPath(file.path) + '?ref=' + BRANCH);
    if (!response.ok) return;
    const data = await response.json();
    const text = fromBase64Utf8(data.content);
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    const match = fm && /^title:[ \t]*(.+)$/m.exec(fm[1]);
    if (match) file.title = match[1].trim().replace(/^["']|["']$/g, '');
    if (file.sha && data.content) cache.set(data.sha || file.sha, file.title);
  } catch {
    // Leave the title empty so the editor displays the filename.
  }
}

async function listFiles(url, gh, fetchImpl, cache) {
  const col = url.searchParams.get('collection');
  const dir = col === 'updates' ? '_updates' : col === 'posts' ? '_posts' : null;
  if (!dir) return Response.json({ error: '无效集合' }, { status: 400 });
  const res = await gh(`contents/${dir}?ref=${BRANCH}`);
  if (!res.ok) return Response.json({ error: `读取列表失败 (${res.status})` }, { status: res.status });
  const items = await res.json();
  const mdItems = (Array.isArray(items) ? items : [])
    .filter(item => item.type === 'file' && item.name.endsWith('.md'))
    .sort((a, b) => b.name.localeCompare(a.name));
  const titles = col === 'posts' ? await searchTitles(fetchImpl) : new Map();
  const files = mdItems.map(({ name, path, sha, size }) => {
    const slug = name.replace(/^\d{4}-\d{2}-\d{2}-/, '').slice(0, -3);
    const title = titles.get(slug) ?? titles.get(name) ?? cache.get(sha) ?? '';
    return { name, path, sha, size, title };
  });
  const missing = files.filter(file => !file.title && !cache.has(file.sha)).slice(0, 8);
  await Promise.all(missing.map(file => fillTitle(file, gh, cache)));
  return Response.json({ files });
}

export async function contentApi(request, url, env, fetchImpl, now, cache) {
  if (!env.GITHUB_CONTENT_TOKEN) {
    return Response.json({ error: '尚未配置 GITHUB_CONTENT_TOKEN，请先在 Cloudflare Secrets 中添加单仓库写入令牌。' }, { status: 503 });
  }
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${env.GITHUB_CONTENT_TOKEN}`,
    'User-Agent': 'Theodore-Blog-Author',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const gh = (apiPath, init = {}) => fetchImpl(`https://api.github.com/repos/${REPO}/${apiPath}`, {
    ...init,
    headers: { ...ghHeaders, ...(init.headers || {}) },
    signal: AbortSignal.timeout(20000)
  });

  if (url.pathname === '/api/list' && request.method === 'GET') {
    return listFiles(url, gh, fetchImpl, cache);
  }

  if (url.pathname === '/api/file' && request.method === 'GET') {
    const filePath = url.searchParams.get('path');
    if (!isAllowedContentPath(filePath)) return Response.json({ error: '路径不在允许范围内' }, { status: 400 });
    const res = await gh(`contents/${encodeGitHubPath(filePath)}?ref=${BRANCH}`);
    if (!res.ok) return Response.json({ error: `读取文件失败 (${res.status})` }, { status: res.status });
    const data = await res.json();
    return Response.json({ path: data.path, name: data.name, sha: data.sha, content: fromBase64Utf8(data.content) });
  }

  if (url.pathname === '/api/file' && request.method === 'PUT') {
    const body = await request.json();
    if (!isAllowedContentPath(body?.path) || typeof body?.content !== 'string') {
      return Response.json({ error: '无效的文件路径或内容' }, { status: 400 });
    }
    const payload = {
      message: String(body.message || `Update ${body.path}`).slice(0, 120),
      content: toBase64Utf8(body.content),
      branch: BRANCH
    };
    if (typeof body.sha === 'string' && body.sha) payload.sha = body.sha;
    const res = await gh(`contents/${encodeGitHubPath(body.path)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return Response.json({ error: data.message || `保存失败 (${res.status})` }, { status: res.status });
    return Response.json({ ok: true, path: data.content?.path || body.path, sha: data.content?.sha, commit: data.commit?.sha });
  }

  if (url.pathname === '/api/file' && request.method === 'DELETE') {
    const body = await request.json();
    if (!isAllowedContentPath(body?.path, true) || typeof body?.sha !== 'string' || !body.sha) {
      return Response.json({ error: '无效的删除请求' }, { status: 400 });
    }
    const res = await gh(`contents/${encodeGitHubPath(body.path)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: String(body.message || `Delete ${body.path}`).slice(0, 120),
        sha: body.sha,
        branch: BRANCH
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return Response.json({ error: data.message || `删除失败 (${res.status})` }, { status: res.status });
    return Response.json({ ok: true });
  }

  if (url.pathname === '/api/upload' && request.method === 'POST') {
    const body = await request.json();
    const b64 = typeof body?.base64 === 'string' ? body.base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '') : '';
    if (!b64 || b64.length > Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 64) {
      return Response.json({ error: '图片无效或超过 5MB 限制' }, { status: 400 });
    }
    const safeName = sanitizeImageName(body?.filename);
    const stamped = `${now()}-${safeName}`;
    const targetPath = `assets/img/uploads/${stamped}`;
    const res = await gh(`contents/${encodeGitHubPath(targetPath)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: `Upload image ${stamped}`, content: b64, branch: BRANCH })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return Response.json({ error: data.message || `图片上传失败 (${res.status})` }, { status: res.status });
    return Response.json({ ok: true, path: targetPath, url: `/${targetPath}` });
  }

  return Response.json({ error: '接口不存在' }, { status: 404 });
}
