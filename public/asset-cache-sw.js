const CACHE_NAME = "vox-royale-assets-v1";
const STORAGE_PREFIX = "/__vox_asset_cache__/";
const MEDIA_REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;

function assetInfo(input) {
  try {
    const url = new URL(typeof input === "string" ? input : input.url);
    const marker = "/storage/v1/object/";
    const at = url.pathname.indexOf(marker);
    if (at < 0) return null;
    const tail = url.pathname.slice(at + marker.length);
    const match = tail.match(/^(?:sign|public|authenticated)\/(app-assets|sada-app-assets|media|imchat-avatars)\/(.+)$/);
    if (!match) return null;
    const bucket = match[1];
    const objectPath = decodeURIComponent(match[2]);
    const version = url.searchParams.get("voxv") || "1";
    return {
      bucket,
      key: new URL(STORAGE_PREFIX + encodeURIComponent(bucket + "/" + objectPath) + "?v=" + encodeURIComponent(version), self.location.origin).href
    };
  } catch (_) {
    return null;
  }
}

function stampedResponse(response) {
  const headers = new Headers(response.headers);
  headers.set("X-VOX-Cached-At", String(Date.now()));
  return new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function cachedResponse(request, cache) {
  const info = assetInfo(request);
  if (!info) return null;
  const response = await cache.match(info.key);
  if (!response) return null;
  const range = request.headers.get("range");
  if (!range) return response;
  const match = range.match(/bytes=(\d*)-(\d*)/);
  if (!match) return response;
  const blob = await response.blob();
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2] || 0));
  const end = match[2] && match[1] ? Math.min(blob.size - 1, Number(match[2])) : blob.size - 1;
  if (start > end || start >= blob.size) {
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + blob.size } });
  }
  const part = blob.slice(start, end + 1, blob.type);
  const headers = new Headers(response.headers);
  headers.delete("Content-Encoding");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", "bytes " + start + "-" + end + "/" + blob.size);
  headers.set("Content-Length", String(part.size));
  return new Response(part, { status: 206, statusText: "Partial Content", headers });
}

async function refreshCachedAsset(request, cache, info) {
  const networkRequest = new Request(request);
  networkRequest.headers.delete("range");
  const response = await fetch(networkRequest);
  if (response.status === 200 && response.type !== "opaque") {
    await cache.put(info.key, stampedResponse(response));
  }
}

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const info = assetInfo(event.request);
  if (!info) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cachedResponse(event.request, cache);
    if (hit) {
      // Private profile media has no app_assets.updated_at column to version
      // its cache key. Serve the local copy immediately, then refresh it in the
      // background at a bounded interval so server-side replacements propagate.
      if (info.bucket === "media") {
        const cachedAt = Number(hit.headers.get("X-VOX-Cached-At") || 0);
        if (!cachedAt || Date.now() - cachedAt > MEDIA_REFRESH_AFTER_MS) {
          event.waitUntil(refreshCachedAsset(event.request, cache, info).catch(() => undefined));
        }
      }
      return hit;
    }

    // Cache the complete object even when a native media decoder asks for a byte
    // range. Future range requests are served from the same local cached file.
    const networkRequest = new Request(event.request);
    const requestedRange = networkRequest.headers.get("range");
    if (requestedRange) networkRequest.headers.delete("range");
    const response = await fetch(networkRequest);
    if (response.status === 200 && response.type !== "opaque") {
      await cache.put(info.key, stampedResponse(response));
      if (requestedRange) {
        const local = await cachedResponse(event.request, cache);
        if (local) return local;
      }
    }
    return response;
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "VOX_SYNC_ASSETS") return;
  const urls = Array.isArray(event.data.urls) ? [...new Set(event.data.urls.filter(x => typeof x === "string"))] : [];
  const authoritative = event.data.authoritative !== false;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const wanted = new Set();
    let failed = false;
    let cursor = 0;
    let downloaded = 0;
    let reused = 0;
    const worker = async () => {
      while (cursor < urls.length) {
        const url = urls[cursor++];
        const info = assetInfo(url);
        if (!info) { failed = true; continue; }
        wanted.add(info.key);
        if (await cache.match(info.key)) { reused++; continue; }
        let stored = false;
        for (let attempt = 0; attempt < 3 && !stored; attempt++) {
          try {
            const response = await fetch(url, { credentials: "omit", cache: "no-store" });
            if (response.status !== 200 || response.type === "opaque") throw new Error("Asset download failed");
            await cache.put(info.key, stampedResponse(response));
            downloaded++;
            stored = true;
          } catch (_) {
            if (attempt === 2) failed = true;
          }
        }
      }
    };
    // Limit parallel downloads for mobile devices; cache.put stores complete
    // responses atomically, leaving the previous version available until ready.
    await Promise.all(Array.from({ length: Math.min(6, Math.max(1, urls.length)) }, worker));
    const complete = authoritative && !failed;
    if (complete) {
      for (const request of await cache.keys()) {
        if (request.url.startsWith(self.location.origin + STORAGE_PREFIX) && !wanted.has(request.url)) {
          await cache.delete(request);
        }
      }
    }
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({ type: "VOX_ASSETS_SYNCED", total: wanted.size, downloaded, reused, failed: failed || !authoritative, complete });
    }
  })());
});
