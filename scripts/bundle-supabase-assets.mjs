#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';

const supabaseUrl = (process.env.VITE_SUPABASE_URL || 'https://pkqcxcfuelubonlkjgoq.supabase.co').replace(/\/$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required to bundle Supabase app assets.');

const buckets = new Set((process.env.VOX_BUNDLE_BUCKETS || 'app-assets,sada-app-assets,imchat-avatars,media')
  .split(',').map(x => x.trim()).filter(Boolean));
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
        signal: options.signal || AbortSignal.timeout(120_000),
        headers: { ...headers, ...(options.headers || {}) },
      });
      if (response.ok) return response;
      const retryable = [408, 425, 429, 500, 502, 503, 504].includes(response.status);
      const error = new Error(`Supabase request failed (${response.status}): ${url}`);
      if (!retryable) {
        error.permanentStorageError = true;
        throw error;
      }
      lastError = error;
    } catch (error) {
      if (error?.permanentStorageError) throw error;
      lastError = error;
    }
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 700 * (2 ** attempt)));
  }
  throw lastError || new Error(`Supabase request failed: ${url}`);
}

function encodedPath(value) {
  return value.split('/').map(segment => encodeURIComponent(segment)).join('/');
}
function safeObjectPath(value) {
  if (typeof value !== 'string' || !value || value.startsWith('/') ||
      value.split('/').some(part => !part || part === '.' || part === '..' || part.includes(String.fromCharCode(0)))) {
    throw new Error(`Unsafe Supabase Storage object path: ${String(value)}`);
  }
  return value;
}
function publicPath(bucket, objectPath) {
  return `/bundled-storage/${encodeURIComponent(bucket)}/${encodedPath(objectPath)}`;
}

// Read the complete active app asset catalog, not just objects created on the
// current day. The UUID is the stable identity; paths are deduplicated separately.
const tableUrl = new URL(`${supabaseUrl}/rest/v1/app_assets`);
tableUrl.searchParams.set('select', 'id,asset_key,path,storage_path,mime_type,mime,updated_at,created_at,name,title,category,section,is_active,metadata');
// Read every row, including inactive assets still referenced by owned items.
// The runtime decides which rows are active; inactive-but-equipped assets must
// still have a stable ID -> bundled-file mapping.
tableUrl.searchParams.set('order', 'id.asc');
tableUrl.searchParams.set('limit', '1000');
const rows = [];
for (let offset = 0; ; offset += 1000) {
  const pageUrl = new URL(tableUrl);
  pageUrl.searchParams.set('offset', String(offset));
  const page = await (await api(pageUrl.toString())).json();
  if (!Array.isArray(page)) throw new Error('Supabase app_assets returned an invalid page.');
  rows.push(...page);
  if (page.length < 1000) break;
}
if (!rows.length) throw new Error('Supabase app_assets returned no asset rows.');

const objectRows = [];
for (const bucket of buckets) {
  const pendingPrefixes = [''];
  const visitedPrefixes = new Set();
  while (pendingPrefixes.length) {
    const prefix = pendingPrefixes.shift();
    if (visitedPrefixes.has(prefix)) continue;
    visitedPrefixes.add(prefix);
    for (let offset = 0; ; offset += 1000) {
      const listUrl = `${supabaseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`;
      const response = await api(listUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error(`Storage listing for ${bucket}/${prefix} was not an array.`);
      for (const entry of page) {
        if (!entry || typeof entry.name !== 'string' || !entry.name) continue;
        const objectPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.id || entry.metadata) {
          objectRows.push({ bucket_id: bucket, name: objectPath, metadata: entry.metadata || {} });
        } else {
          pendingPrefixes.push(objectPath);
        }
      }
      if (page.length < 1000) break;
    }
  }
}
if (!objectRows.length) throw new Error('No Storage objects found in the configured asset buckets.');

await fs.rm(root, { recursive: true, force: true });
await fs.mkdir(root, { recursive: true });
// Keep empty configured buckets explicit too; CI can verify that every
// requested storage family was considered even when it currently has no files.
await Promise.all([...buckets].map(bucket =>
  fs.mkdir(path.join(root, bucket), { recursive: true })
));
const objectByKey = new Map();
for (const object of objectRows) {
  const objectPath = safeObjectPath(object.name);
  const key = `${object.bucket_id}:${objectPath}`;
  if (objectByKey.has(key)) throw new Error(`Duplicate Storage object metadata: ${key}`);
  objectByKey.set(key, { ...object, path: objectPath, key });
}

let totalBytes = 0;
let completed = 0;
let cursor = 0;
const objects = [...objectByKey.values()];
const worker = async () => {
  while (cursor < objects.length) {
    const object = objects[cursor++];
    const destination = path.resolve(root, object.bucket_id, ...object.path.split('/'));
    if (!destination.startsWith(root + path.sep)) throw new Error(`Storage path escaped bundle root: ${object.key}`);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const url = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(object.bucket_id)}/${encodedPath(object.path)}`;
    const response = await api(url);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length) throw new Error(`Empty Storage object: ${object.key}`);
    const expected = Number(object.metadata?.size ?? 0);
    if (expected > 0 && bytes.length !== expected) {
      throw new Error(`Incomplete Storage object ${object.key}: expected ${expected}, received ${bytes.length}`);
    }
    await fs.writeFile(destination, bytes);
    const localUrl = publicPath(object.bucket_id, object.path);
    manifest[object.key] = localUrl;
    totalBytes += bytes.length;
    completed++;
    console.log(`[bundle] ${completed}/${objects.length} ${object.key}: ${(bytes.length / 1024 / 1024).toFixed(2)} MiB`);
  }
};
await Promise.all(Array.from({ length: Math.min(4, objects.length) }, worker));

// Add stable ID and asset_key aliases. The runtime can now resolve a Supabase
// UUID directly without signing, checking or downloading the object.
const assetIndex = [];
for (const row of rows) {
  const candidates = [...new Set([row.storage_path, row.path].filter(value => typeof value === 'string' && value))];
  let localUrl = '';
  for (const candidate of candidates) {
    safeObjectPath(candidate);
    for (const bucket of buckets) {
      const found = manifest[`${bucket}:${candidate}`];
      if (found) { localUrl = found; break; }
    }
    if (localUrl) break;
  }
  if (!localUrl) throw new Error(`Active app asset is missing from APK bundle: ${row.id} (${candidates.join(', ')})`);
  manifest[`id:${row.id}`] = localUrl;
  if (row.asset_key) manifest[`asset-key:${row.asset_key}`] = localUrl;
  assetIndex.push({
    id: String(row.id),
    asset_key: String(row.asset_key || ''),
    path: String(row.path || row.storage_path || ''),
    storage_path: String(row.storage_path || row.path || ''),
    url: localUrl,
    mime_type: row.mime_type || row.mime || null,
    mime: row.mime || row.mime_type || null,
    updated_at: row.updated_at || row.created_at || null,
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

for (const object of objects) {
  const localFile = path.resolve(root, object.bucket_id, ...object.path.split('/'));
  const stat = await fs.stat(localFile).catch(() => null);
  const expected = Number(object.metadata?.size ?? 0);
  if (!stat?.isFile() || stat.size === 0 || (expected > 0 && stat.size !== expected)) {
    throw new Error(`APK asset verification failed: ${object.key}`);
  }
}
for (const asset of assetIndex) {
  if (!manifest[`id:${asset.id}`] || !manifest[`asset-key:${asset.asset_key}`]) {
    if (asset.asset_key) throw new Error(`Asset ID/key mapping is incomplete: ${asset.id}`);
  }
}
console.log(`[bundle] Verified ${objects.length} Storage objects and ${assetIndex.length} active app_assets rows; ${(totalBytes / 1024 / 1024).toFixed(2)} MiB total from ${[...buckets].join(', ')}.`);
