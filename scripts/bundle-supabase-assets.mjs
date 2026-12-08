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
const manifest = {};
const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

async function api(url, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90_000);
      let response;
      try {
        response = await fetch(url, {
          ...options,
          signal: options.signal || controller.signal,
          headers: { ...headers, ...(options.headers || {}) },
        });
      } finally {
        clearTimeout(timeout);
      }
      if (response.ok) return response;
      const retryable = [408, 425, 429, 500, 502, 503, 504].includes(response.status);
      const error = new Error(`Supabase Storage request failed (${response.status}): ${url}`);
      if (!retryable || attempt === 4) throw error;
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)));
    } catch (error) {
      lastError = error;
      if (attempt === 4) break;
      // Abort/network failures and transient Storage gateway failures are retried.
      await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)));
    }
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
await fs.mkdir(path.dirname(manifestPath), { recursive: true });
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
const total = Object.keys(manifest).length;
if (!total) throw new Error('No Supabase app assets were bundled.');
console.log(`[bundle] Bundled ${total} app assets into public/bundled-storage`);
