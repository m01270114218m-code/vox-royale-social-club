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

async function request(url, init = {}) {
  const response = await fetch(url, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  if (!response.ok) throw new Error(`Supabase request failed (${response.status}) for ${url}`);
  return response;
}

// Capture the database's authoritative asset classification. A file extension
// is never used to decide whether an asset is a frame, entry effect, gift, etc.
const catalogResponse = await request(`${base}/rest/v1/app_assets?select=id,asset_key,category,path,mime_type,metadata,is_active,updated_at&limit=2000`);
const catalogRows = await catalogResponse.json();
for (const row of catalogRows) if (row.path) catalogByPath.set(String(row.path), row);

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
      storage_metadata: entry.metadata || {}
    });
    console.log(`Bundled ${bucket}/${objectKey} (${bytes.length} bytes)`);
  }
}

await fs.rm(outRoot, { recursive: true, force: true });
await fs.mkdir(outRoot, { recursive: true });
for (const bucket of buckets) await walk(bucket);
records.sort((a, b) => a.bucket.localeCompare(b.bucket) || a.key.localeCompare(b.key));
await fs.writeFile(path.join(outRoot, 'manifest.json'), JSON.stringify({
  schema: 1, generated_at: new Date().toISOString(), project: 'pkqcxcfuelubonlkjgoq',
  buckets, count: records.length,
  total_bytes: records.reduce((n, r) => n + r.size, 0),
  assets: records
}, null, 2));
console.log(`Bundled ${records.length} Storage objects (${records.reduce((n, r) => n + r.size, 0)} bytes).`);
