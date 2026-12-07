const CACHE_NAME = "vox-royale-assets-v1";
const STORAGE_PREFIX = "/__vox_asset_cache__/";

function assetInfo(input) {
  try {
    const url = new URL(typeof input === "string" ? input : input.url);
    const marker = "/storage/v1/object/";
    const at = url.pathname.indexOf(marker);
    if (at < 0) return null;
    const tail = url.pathname.slice(at + marker.length);
    const match = tail.match(/^(?:sign|public|authenticated)\/([^/]+)\/(.+)$/);
    if (!match) return null;
    const bucket = decodeURIComponent(match[1]);
    const objectPath = decodeURIComponent(match[2]);
    const version = url.searchParams.get("voxv") || "1";
    return {
      bucket, objectPath,
      local: "/vox-bundled-assets/" + encodeURIComponent(bucket) + "/" + objectPath.split("/").map(encodeURIComponent).join("/"),
      key: new URL(STORAGE_PREFIX + encodeURIComponent(bucket + "/" + objectPath) + "?v=" + encodeURIComponent(version), self.location.origin).href
    };
  } catch (_) { return null; }
}

function isStreamMedia(request) {
  return /\.(?:mp4|m4v|mov|webm|ogv|mkv|avi|3gp|mpeg|mpg|flv|ts)$/i.test(new URL(request.url).pathname);
}

async function cachedResponse(request, cache) {
  if (isStreamMedia(request)) return null;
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
  if (start > end || start >= blob.size) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + blob.size } });
  const part = blob.slice(start, end + 1, blob.type);
  const headers = new Headers(response.headers);
  headers.delete("Content-Encoding");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", "bytes " + start + "-" + end + "/" + blob.size);
  headers.set("Content-Length", String(part.size));
  return new Response(part, { status: 206, statusText: "Partial Content", headers });
}

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const info = assetInfo(event.request);
  if (!info) return;

  // The APK snapshot is the first paint source. Never make the user wait for
  // Supabase or a signed-URL round trip before showing an already bundled asset.
  // Refresh the same versioned cache key in the background so the next render
  // can use a newer online copy without delaying this render.
  const refreshRemote = async cache => {
    if (isStreamMedia(event.request)) return;
    try {
      const response = await fetch(event.request, { cache: "no-store" });
      if (response.status === 200 && response.type !== "opaque") {
        await cache.put(info.key, response.clone());
      }
    } catch (_) { /* The bundled snapshot remains the reliable offline source. */ }
  };

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (!isStreamMedia(event.request)) {
      const hit = await cache.match(info.key);
      if (hit) {
        event.waitUntil(refreshRemote(cache));
        return hit;
      }
    }

    try {
      const bundled = await fetch(info.local, { cache: "force-cache" });
      if (bundled.ok) {
        if (!isStreamMedia(event.request)) {
          event.waitUntil((async () => {
            await cache.put(info.key, bundled.clone());
            await refreshRemote(cache);
          })());
        }
        return bundled;
      }
    } catch (_) { /* Continue to the online source if this file is not in the snapshot. */ }

    // Some assets may be uploaded after this APK was built. Fetch those only
    // when no local snapshot exists; cache successful non-streaming responses.
    try {
      const response = await fetch(event.request);
      if (response.status === 200 && response.type !== "opaque" && !isStreamMedia(event.request)) {
        await cache.put(info.key, response.clone());
      }
      return response;
    } catch (_) {
      return new Response("Asset unavailable in Storage and bundled APK snapshot.", { status: 503 });
    }
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "VOX_SYNC_ASSETS") return;
  const urls = Array.isArray(event.data.urls) ? [...new Set(event.data.urls.filter(x => typeof x === "string"))] : [];
  const authoritative = event.data.authoritative !== false;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const wanted = new Set();
    let failed = false, cursor = 0, downloaded = 0, reused = 0;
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
            await cache.put(info.key, response);
            downloaded++;
            stored = true;
          } catch (_) { if (attempt === 2) failed = true; }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, Math.max(1, urls.length)) }, worker));
    const complete = authoritative && !failed;
    if (complete) {
      for (const request of await cache.keys()) {
        if (request.url.startsWith(self.location.origin + STORAGE_PREFIX) && !wanted.has(request.url)) await cache.delete(request);
      }
    }
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "VOX_ASSETS_SYNCED", total: wanted.size, downloaded, reused, failed: failed || !authoritative, complete });
  })());
});
