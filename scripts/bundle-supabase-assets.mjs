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
function encodedPath(value) {
  return value.split('/').map(segment => encodeURIComponent(segment)).join('/');
}

// Package only the newly uploaded library assets requested for this APK build.
// Static assets already shipped in the app remain in src/assets and are never
// copied or downloaded again. This keeps the APK from absorbing the entire
// 279 MB Storage library on every build.
const since = process.env.VOX_BUNDLE_SINCE || '2026-12-08T00:00:00Z';
const tableUrl = new URL(`${supabaseUrl}/rest/v1/app_assets`);
tableUrl.searchParams.set('select', 'id,asset_key,path,storage_path,mime_type,mime,updated_at,created_at,name,title,category,section,is_active,metadata');
tableUrl.searchParams.set('created_at', `gte.${since}`);
tableUrl.searchParams.set('is_active', 'eq.true');
tableUrl.searchParams.set('order', 'created_at.asc');
tableUrl.searchParams.set('limit', '1000');
const tableResponse = await api(tableUrl.toString());
const rows = await tableResponse.json();
if (!Array.isArray(rows)) throw new Error('Supabase app_assets metadata response was not an array.');

await fs.rm(root, { recursive: true, force: true });
await fs.mkdir(root, { recursive: true });
const assetIndex = [];
let totalBytes = 0;
for (const row of rows) {
  const candidates = [...new Set([row.path, row.storage_path].filter(value => typeof value === 'string' && value))];
  let packaged = null;
  for (const candidate of candidates) {
    for (const bucket of buckets) {
      const key = `${bucket}:${candidate}`;
      const relative = path.join(bucket, ...candidate.split('/'));
      const destination = path.join(root, relative);
      try {
        await fs.mkdir(path.dirname(destination), { recursive: true });
        const response = await api(`${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath(candidate)}`);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length) throw new Error(`Empty storage object: ${key}`);
        await fs.writeFile(destination, bytes);
        manifest[key] = `/bundled-storage/${bucket}/${candidate.split('/').map(encodeURIComponent).join('/')}`;
        totalBytes += bytes.length;
        packaged = { url: manifest[key], bucket, candidate };
        console.log(`[bundle] ${key}: ${(bytes.length / 1024 / 1024).toFixed(2)} MiB`);
        break;
      } catch (error) {
        if (error?.permanentStorageError && !String(error.message).includes('(404)')) throw error;
        await fs.rm(destination, { force: true }).catch(() => undefined);
      }
    }
    if (packaged) break;
  }
  if (!packaged) {
    throw new Error(`New app asset is not present in configured buckets: ${row.id} (${candidates.join(', ')})`);
  }
  assetIndex.push({
    id: String(row.id),
    asset_key: String(row.asset_key || ''),
    path: String(row.path || row.storage_path || ''),
    storage_path: String(row.storage_path || row.path || ''),
    url: packaged.url,
    mime_type: row.mime_type || row.mime || null,
    mime: row.mime || row.mime_type || null,
    updated_at: row.updated_at || row.created_at || null,
    name: row.name || row.title || '',
    title: row.title || row.name || '',
    category: row.category || '',
    section: row.section || '',
    is_active: true,
    metadata: row.metadata || {},
  });
}
await fs.mkdir(path.dirname(manifestPath), { recursive: true });
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
await fs.writeFile(indexPath, JSON.stringify(assetIndex) + '\n');
const total = Object.keys(manifest).length;
if (!total) throw new Error('No new Supabase app assets were bundled for VOX_BUNDLE_SINCE.');
console.log(`[bundle] Packaged ${total} new assets (${(totalBytes / 1024 / 1024).toFixed(2)} MiB); indexed ${assetIndex.length} rows since ${since}`);
if (!assetIndex.length || assetIndex.length !== rows.length) {
  throw new Error(`Offline asset index is incomplete: indexed ${assetIndex.length} of ${rows.length} app_assets rows.`);
}
for (const asset of assetIndex) {
  const relative = asset.url.replace(/^\/+/, '').split('/').map(segment => decodeURIComponent(segment));
  const localFile = path.resolve('public', ...relative);
  const stat = await fs.stat(localFile).catch(() => null);
  if (!stat?.isFile()) throw new Error(`Packaged asset is missing from APK input: ${asset.id} (${asset.path})`);
}
