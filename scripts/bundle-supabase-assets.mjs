#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';

const supabaseUrl = (process.env.VITE_SUPABASE_URL || 'https://pkqcxcfuelubonlkjgoq.supabase.co').replace(/\/$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required to bundle Supabase app assets.');

const buckets = (process.env.VOX_BUNDLE_BUCKETS || 'app-assets,sada-app-assets')
  .split(',').map(x => x.trim()).filter(Boolean);
const root = path.resolve('public/bundled-storage');
const manifestPath = path.resolve('src/generated/bundled-assets.json');
const indexPath = path.resolve('src/generated/bundled-assets-index.json');
const manifest = {};
const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

async function api(url, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: options.signal || AbortSignal.timeout(90_000),
        headers: { ...headers, ...(options.headers || {}) },
      });
      if (response.ok) return response;
      const retryable = [408, 425, 429, 500, 502, 503, 504].includes(response.status);
      const error = new Error(`Supabase Storage request failed (${response.status}): ${url}`);
      if (!retryable) {
        error.permanentStorageError = true;
        throw error;
      }
      lastError = error;
    } catch (error) {
      if (error?.permanentStorageError) throw error;
      lastError = error;
    }
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)));
  }
  throw lastError || new Error(`Supabase Storage request failed: ${url}`);
}
async function walk(bucket, prefix = '') {
  const entries = [];
  for (let offset = 0; ; offset += 1000) {
    const response = await api(`${supabaseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    const page = await response.json();
    entries.push(...page);
    if (page.length < 1000) break;
  }
  const files = [];
  for (const entry of entries) {
    const name = String(entry.name || '');
    if (!name || name === '.' || name === '..') continue;
    const key = prefix ? `${prefix}/${name}` : name;
    if (entry.id == null && !entry.metadata) files.push(...await walk(bucket, key));
    else files.push({ key, metadata: entry.metadata || {} });
  }
  return files;
}
function encodedPath(value) {
  return value.split('/').map(segment => encodeURIComponent(segment)).join('/');
}
await fs.rm(root, { recursive: true, force: true });
await fs.mkdir(root, { recursive: true });
for (const bucket of buckets) {
  const files = await walk(bucket);
  console.log(`[bundle] ${bucket}: ${files.length} objects`);
  for (const file of files) {
    const relative = path.join(bucket, ...file.key.split('/'));
    const destination = path.join(root, relative);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const response = await api(`${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath(file.key)}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    await fs.writeFile(destination, bytes);
    manifest[`${bucket}:${file.key}`] = `/bundled-storage/${bucket}/${file.key.split('/').map(encodeURIComponent).join('/')}`;
  }
}
// Build a compact metadata index alongside the file map. The app imports this
// index at module startup, so packaged assets can be resolved before Supabase
// catalog/settings queries finish or even when the device is offline.
const tableResponse = await api(
  `${supabaseUrl}/rest/v1/app_assets?select=id,asset_key,path,storage_path,mime_type,mime,updated_at,name,title,category,section,is_active,metadata&order=updated_at.desc&limit=1000`
);
const rows = await tableResponse.json();
if (!Array.isArray(rows)) throw new Error('Supabase app_assets metadata response was not an array.');
const assetIndex = [];
for (const row of rows) {
  const candidates = [row.path, row.storage_path].filter(value => typeof value === 'string' && value);
  let localUrl = '';
  for (const candidate of candidates) {
    for (const bucket of buckets) {
      const found = manifest[`${bucket}:${candidate}`];
      if (found) { localUrl = found; break; }
    }
    if (localUrl) break;
  }
  if (!localUrl) continue;
  assetIndex.push({
    id: String(row.id),
    asset_key: String(row.asset_key || ''),
    path: String(row.path || row.storage_path || ''),
    storage_path: String(row.storage_path || row.path || ''),
    url: localUrl,
    mime_type: row.mime_type || row.mime || null,
    mime: row.mime || row.mime_type || null,
    updated_at: row.updated_at || null,
    name: row.name || row.title || '',
    title: row.title || row.name || '',
    category: row.category || '',
    section: row.section || '',
    is_active: row.is_active !== false,
    metadata: row.metadata || {},
  });
}
await fs.mkdir(path.dirname(manifestPath), { recursive: true });
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
await fs.writeFile(indexPath, JSON.stringify(assetIndex) + '\n');
const total = Object.keys(manifest).length;
if (!total) throw new Error('No Supabase app assets were bundled.');
console.log(`[bundle] Bundled ${total} storage objects and indexed ${assetIndex.length} app_assets rows`);
if (!assetIndex.length || assetIndex.length !== rows.length) {
  throw new Error(`Offline asset index is incomplete: indexed ${assetIndex.length} of ${rows.length} app_assets rows.`);
}
for (const asset of assetIndex) {
  const relative = asset.url.replace(/^\\/+/, '').split('/').map(segment => decodeURIComponent(segment));
  const localFile = path.resolve('public', ...relative);
  const stat = await fs.stat(localFile).catch(() => null);
  if (!stat?.isFile()) throw new Error(`Packaged asset is missing from APK input: ${asset.id} (${asset.path})`);
}
