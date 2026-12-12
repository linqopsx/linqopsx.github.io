import { mkdir, writeFile } from 'node:fs/promises';
import { loadAssets } from '../assets/js/downloads-core.mjs';

const token = process.env.GITHUB_TOKEN;
let assets;
try {
  if (!token) throw new Error('Missing GITHUB_TOKEN');
  assets = await loadAssets((url, options) => fetch(url, {
    ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` }
  }));
} catch (error) {
  console.warn(`::warning::GitHub Releases catalog unavailable (${error.message}). Keeping any existing snapshot; otherwise the browser will retry GitHub.`);
  process.exit(0);
}
const directory = new URL('../assets/data/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('downloads.json', directory), JSON.stringify({
  generatedAt: new Date().toISOString(), assets
}));
console.log(`Software catalog updated: ${assets.length} files.`);
