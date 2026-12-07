#!/usr/bin/env node
/**
 * Snapshot all current objects from the three app Storage buckets into public/
 * so Vite packages them into the Android WebView assets. Keep original bucket
 * and object keys. The service-role key is build-only and never serialized.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const base = (process.env.VITE_SUPABASE_URL || 'https://pkqcxcfuelubonlkjgoq.supabase.co').replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required to snapshot private Storage objects.');
const buckets = (process.env.VOX_ASSET_BUCKETS || 'app-assets,imchat-avatars,sada-app-assets').split(',').map(x => x.trim()).filter(Boolean);
const outRoot = path.resolve('public/vox-bundled-assets');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const records = [];
const catalogByPath = new Map();
const catalogById = new Map();

async function request(url, init = {}) {
  const response = await fetch(url, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  if (!response.ok) throw new Error(`Supabase request failed (${response.status}) for ${url}`);
  return response;
}

// Capture the database's authoritative asset classification. A file extension
// is never used to decide whether an asset is a frame, entry effect, gift, etc.
const catalogResponse = await request(`${base}/rest/v1/app_assets?select=id,asset_key,category,path,storage_path,mime_type,mime,metadata,is_active,updated_at&limit=2000`);
const catalogRows = await catalogResponse.json();
for (const row of catalogRows) {
  catalogById.set(String(row.id), row);
  if (row.path) catalogByPath.set(String(row.path), row);
  if (row.storage_path) catalogByPath.set(String(row.storage_path), row);
}
const appCatalogResponse = await request(`${base}/rest/v1/app_catalog?select=id,asset_id,kind,name,description,price,duration_days,enabled,in_store,home,position,rank,metadata,link,publish_until&limit=2000`);
const appCatalogRows = await appCatalogResponse.json();
const catalogItemsByAsset = new Map();
for (const item of appCatalogRows) {
  if (!item.asset_id) continue;
  const list = catalogItemsByAsset.get(String(item.asset_id)) || [];
  list.push(item);
  catalogItemsByAsset.set(String(item.asset_id), list);
}

const encodeKey = value => value.split('/').map(encodeURIComponent).join('/');

async function listFolder(bucket, prefix) {
  const entries = [];
  for (let offset = 0; ; offset += 100) {
    const response = await request(`${base}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: 'POST',
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: 'name', order: 'asc' } })
    });
    const page = await response.json();
    entries.push(...page);
    if (page.length < 100) break;
  }
  return entries;
}

async function walk(bucket, prefix = '') {
  const entries = await listFolder(bucket, prefix);
  for (const entry of entries) {
    const name = String(entry.name || '');
    if (!name || name === '.' || name === '..') continue;
    const objectKey = prefix ? `${prefix}/${name}` : name;
    if (entry.id == null && !entry.metadata) {
      await walk(bucket, objectKey);
      continue;
    }
    const target = path.join(outRoot, bucket, ...objectKey.split('/'));
    await fs.mkdir(path.dirname(target), { recursive: true });
    const url = `${base}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodeKey(objectKey)}`;
    const response = await request(url);
    const bytes = Buffer.from(await response.arrayBuffer());
    await fs.writeFile(target, bytes);
    const catalog = bucket === 'app-assets' ? (catalogByPath.get(objectKey) || null) : null;
    const catalogItems = catalog ? (catalogItemsByAsset.get(String(catalog.id)) || []) : [];
    records.push({
      bucket, key: objectKey,
      local: `/vox-bundled-assets/${encodeURIComponent(bucket)}/${encodeKey(objectKey)}`,
      size: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      mime: catalog?.mime_type || entry.metadata?.mimetype || entry.metadata?.contentType || 'application/octet-stream',
      updated_at: catalog?.updated_at || entry.updated_at || entry.created_at || null,
      // Keep the DB role/category and asset key intact so a frame remains a
      // frame and an entry effect remains an entry effect after local fallback.
      catalog,
      catalog_items: catalogItems,
      storage_metadata: entry.metadata || {}
    });
    console.log(`Bundled ${bucket}/${objectKey} (${bytes.length} bytes)`);
  }
}

await fs.rm(outRoot, { recursive: true, force: true });
await fs.mkdir(outRoot, { recursive: true });
// Include the complete checked-in asset tree too, preserving relative paths.
const localSource = path.resolve('src/assets');
const localTarget = path.join(outRoot, 'local-src');
await fs.cp(localSource, localTarget, { recursive: true });
async function recordLocal(dir, prefix = '') {
  for (const item of await fs.readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + '/' + item.name : item.name;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) await recordLocal(full, rel);
    else {
      const bytes = await fs.readFile(full);
      records.push({ bucket: 'local-src', key: rel,
        local: '/vox-bundled-assets/local-src/' + rel.split('/').map(encodeURIComponent).join('/'),
        size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
        mime: 'application/octet-stream', catalog: null });
    }
  }
}
await recordLocal(localSource);
for (const bucket of buckets) await walk(bucket);
records.sort((a, b) => a.bucket.localeCompare(b.bucket) || a.key.localeCompare(b.key));
await fs.writeFile(path.join(outRoot, 'manifest.json'), JSON.stringify({
  schema: 1, generated_at: new Date().toISOString(), project: 'pkqcxcfuelubonlkjgoq',
  buckets, count: records.length, catalog_items: appCatalogRows,
  total_bytes: records.reduce((n, r) => n + r.size, 0),
  assets: records
}, null, 2));
console.log(`Bundled ${records.length} Storage objects (${records.reduce((n, r) => n + r.size, 0)} bytes).`);
