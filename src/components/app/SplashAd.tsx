import { useEffect, useState } from "react";
import { useCloud } from "./cloud";
import { Media, mediaKind } from "./ui";
import { pushBack } from "./back";
import { SPLASH_SECONDS, SPLASH_PRELOAD_SECONDS, SPLASH_DISPLAY_SECONDS, splashAd } from "./splash";

let shownThisLaunch = false;

function openingAssetCacheKey(url: string): URL | null {
  try {
    const parsed = new URL(url);
    const marker = "/storage/v1/object/";
    const at = parsed.pathname.indexOf(marker);
    if (at < 0) return null;
    const tail = parsed.pathname.slice(at + marker.length);
    const prefixes = ["sign/app-assets/", "public/app-assets/", "authenticated/app-assets/"];
    const prefix = prefixes.find(value => tail.startsWith(value));
    if (!prefix || !tail.slice(prefix.length)) return null;
    const version = parsed.searchParams.get("voxv") || "1";
    return new URL("/__vox_asset_cache__/" + encodeURIComponent(decodeURIComponent(tail.slice(prefix.length))) + "?v=" + encodeURIComponent(version), window.location.origin);
  } catch {
    return null;
  }
}

async function loadOpeningAsset(url: string): Promise<Response> {
  const key = openingAssetCacheKey(url);
  if (typeof caches !== "undefined" && key) {
    try {
      const cache = await caches.open("vox-royale-assets-v1");
      const cached = await cache.match(key);
      if (cached) return cached;
      const response = await fetch(url);
      if (response.ok) {
        try { await cache.put(key, response.clone()); }
        catch (error) { console.warn("[SplashAd] cache write unavailable:", error); }
      }
      return response;
    } catch (error) {
      console.warn("[SplashAd] cache read unavailable; using network:", error);
    }
  }
  return fetch(url);
}

/** Preload the opening ad silently for five seconds, then show the ready asset for five seconds. */
export function SplashAd() {
  const { data } = useCloud();
  const ad = data ? splashAd(data.settings, data.assets) : null;
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(SPLASH_SECONDS);
  const [showAd, setShowAd] = useState(false);
  const [assetReady, setAssetReady] = useState(false);
  const [preparedSrc, setPreparedSrc] = useState<string | null>(null);
  const [preloadWindowEnded, setPreloadWindowEnded] = useState(false);
  const has = !!ad;

  useEffect(() => {
    if (!has || shownThisLaunch) return;
    shownThisLaunch = true;
    setOpen(true);
  }, [has]);

  // Download and decode the complete asset invisibly during the first three seconds.
  // Images and videos are both prepared off-screen; nothing is displayed while loading.
  useEffect(() => {
    if (!open || !ad) return;
    let alive = true;
    const prepare = async () => {
      const kind = mediaKind(ad.url, ad.mime);
      if (kind === "video") {
        const response = await loadOpeningAsset(ad.url);
        if (!response.ok) throw new Error("Splash video download failed");
        const blob = await response.blob();
        const video = document.createElement("video");
        video.muted = true;
        video.preload = "auto";
        const objectUrl = URL.createObjectURL(blob);
        video.src = objectUrl;
        await new Promise<void>((resolve, reject) => {
          if (video.readyState >= 2) return resolve();
          video.addEventListener("loadeddata", () => resolve(), { once: true });
          video.addEventListener("error", () => reject(new Error("Splash video decode failed")), { once: true });
          video.load();
        });
        video.pause();
        video.removeAttribute("src");
        video.load();
        if (alive) setPreparedSrc(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      } else {
        const response = await loadOpeningAsset(ad.url);
        if (!response.ok) throw new Error("Splash image download failed");
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const image = new Image();
        image.decoding = "async";
        image.src = objectUrl;
        if (typeof image.decode === "function") await image.decode();
        else await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("Splash image failed")); });
        if (alive) setPreparedSrc(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      }
      if (alive) setAssetReady(true);
    };
    setAssetReady(false);
    setPreparedSrc(null);
    void prepare().catch(error => {
      console.warn("[SplashAd] preload failed; skipping unavailable ad:", error);
      if (alive) setOpen(false);
    });
    return () => { alive = false; };
  }, [open, ad?.url, ad?.mime]);

  useEffect(() => () => {
    if (preparedSrc) URL.revokeObjectURL(preparedSrc);
  }, [preparedSrc]);

  useEffect(() => {
    if (!open) return;
    setShowAd(false);
    setPreloadWindowEnded(false);
    setLeft(SPLASH_SECONDS);
    const off = pushBack(() => setOpen(false));
    setLeft(SPLASH_PRELOAD_SECONDS);
    const preloadTimer = window.setTimeout(() => setPreloadWindowEnded(true), SPLASH_PRELOAD_SECONDS * 1000);
    return () => {
      window.clearTimeout(preloadTimer);
      off();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !preloadWindowEnded || !assetReady) return;
    setShowAd(true);
    setLeft(SPLASH_DISPLAY_SECONDS);
    const tick = window.setInterval(() => setLeft(n => Math.max(0, n - 1)), 1000);
    const closeTimer = window.setTimeout(() => setOpen(false), SPLASH_DISPLAY_SECONDS * 1000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(closeTimer);
    };
  }, [open, preloadWindowEnded, assetReady]);

  // Do not hold the app behind a blank screen while settings are loading.
  // Once settings arrive, show the ad only if the admin enabled it.
  // Block login and rooms while the selected opening asset is being prepared.
  if (ad && !shownThisLaunch && !open) return <div className="fixed inset-0 z-[100] h-[100dvh] w-screen bg-night" aria-hidden="true" />;
  if (!open || !ad) return null;
  if (!showAd) return <div className="fixed inset-0 z-[100] h-[100dvh] w-screen bg-night" aria-hidden="true" />;
  return (
    <div className="fixed inset-0 z-[100] h-[100dvh] w-screen bg-night text-night-foreground" role="dialog" aria-label="إعلان">
      <Media src={preparedSrc ?? ad.url} mime={ad.mime} alt="إعلان" className="absolute inset-0 h-full w-full !object-cover" loop={false} introSkipSeconds={2} />
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-[max(12px,env(safe-area-inset-top))]">
        <button type="button" onClick={() => setOpen(false)} className="press night-glass inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-black ring-1 ring-night-foreground/25">تخطي<span className="grid h-5 w-5 place-items-center rounded-full gold-bg text-[11px] text-navy" dir="ltr">{left}</span></button>
        <span className="night-glass rounded-full px-2.5 py-1 text-[10.5px] font-bold opacity-85">إعلان</span>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-1 bg-night-foreground/15"><div className="splash-bar h-full gold-bg" style={{ animationDuration: `${SPLASH_DISPLAY_SECONDS}s` }} /></div>
    </div>
  );
}
