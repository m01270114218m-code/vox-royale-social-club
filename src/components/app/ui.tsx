import { useEffect, useRef, useState, type ReactNode } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { X } from "lucide-react";
import { frames, roleImg, icons, images, avatarAt, sidTone, type FrameKey } from "./data";
import { useCloudStateSlice } from './cloud-state';
import type { Role } from "./permissions";
import { pushBack } from './back';
import { bundledMediaAsset, signedMediaAsset } from './cloud';

type NativeMediaPlugin = {
  showImage(options: { id: string; url: string; x: number; y: number; width: number; height: number; fit?: string }): Promise<void>;
  showVideo(options: { id: string; url: string; x: number; y: number; width: number; height: number; muted?: boolean; loop?: boolean; playbackRate?: number }): Promise<void>;
  showSvga(options: { id: string; url: string; x: number; y: number; width: number; height: number; loop: boolean }): Promise<{ duration?: number }>;
  updatePosition(options: { id: string; x: number; y: number; width: number; height: number }): Promise<void>;
  hide(options: { id: string }): Promise<void>;
  playAudio(options: { id: string; url: string; volume?: number; playbackRate?: number }): Promise<void>;
  stopAudio(options: { id: string }): Promise<void>;
  addListener(eventName: string, listener: (event: { id?: string; message?: string }) => void): Promise<{ remove: () => Promise<void> }>;
};
const NativeMediaBridge = registerPlugin<NativeMediaPlugin>("NativeMedia");
const isPackagedAsset = (src: string) => src.startsWith('/') || src.startsWith('data:');

function nativeImageBounds(element: HTMLElement) {
  const r=element.getBoundingClientRect();
  return {x:r.left,y:r.top,width:r.width,height:r.height};
}

// Remote native images can be numerous in a room. Share one scroll/resize
// listener and cap overlay position updates instead of running a full DOM
// occlusion scan from every image listener on every scroll event.
const nativeGlideUpdaters = new Set<(checkVisibility: boolean) => void>();
let nativeGlideFrame = 0;
let nativeGlideTimer = 0;
let nativeGlideLastRun = 0;
const flushNativeGlideUpdates = () => {
  const wait = 50 - (performance.now() - nativeGlideLastRun);
  if (wait > 0) {
    nativeGlideTimer = window.setTimeout(() => {
      nativeGlideTimer = 0;
      flushNativeGlideUpdates();
    }, wait);
    return;
  }
  nativeGlideLastRun = performance.now();
  for (const update of [...nativeGlideUpdaters]) update(false);
};
const scheduleNativeGlideUpdates = () => {
  if (nativeGlideFrame || nativeGlideTimer || !nativeGlideUpdaters.size) return;
  nativeGlideFrame = window.requestAnimationFrame(() => {
    nativeGlideFrame = 0;
    flushNativeGlideUpdates();
  });
};
function registerNativeGlideUpdater(update: (checkVisibility: boolean) => void) {
  nativeGlideUpdaters.add(update);
  if (nativeGlideUpdaters.size === 1) {
    window.addEventListener("scroll", scheduleNativeGlideUpdates, true);
    window.addEventListener("resize", scheduleNativeGlideUpdates);
  }
  return () => {
    nativeGlideUpdaters.delete(update);
    if (!nativeGlideUpdaters.size) {
      window.removeEventListener("scroll", scheduleNativeGlideUpdates, true);
      window.removeEventListener("resize", scheduleNativeGlideUpdates);
      if (nativeGlideFrame) window.cancelAnimationFrame(nativeGlideFrame);
      if (nativeGlideTimer) window.clearTimeout(nativeGlideTimer);
      nativeGlideFrame = 0;
      nativeGlideTimer = 0;
    }
  };
}
function nativeImageIsInViewport(element: HTMLElement) {
  const r = element.getBoundingClientRect();
  return r.width >= 2 && r.height >= 2 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
}
function nativeImageCenterIsUncovered(element: HTMLElement) {
  const r = element.getBoundingClientRect();
  const left = Math.max(0, r.left), right = Math.min(window.innerWidth, r.right);
  const top = Math.max(0, r.top), bottom = Math.min(window.innerHeight, r.bottom);
  if (right - left < 2 || bottom - top < 2) return false;
  const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  return !!hit && (hit === element || element.contains(hit));
}
function nativeImageIsUncovered(element: HTMLElement) {
  const r=element.getBoundingClientRect();
  if(r.width<2||r.height<2||!nativeImageIsInViewport(element))return false;
  const style=getComputedStyle(element);
  if(style.opacity!=="1"||style.transform!=="none"||style.filter!=="none"||style.clipPath!=="none"||style.borderRadius!=="0px")return false;
  for(let parent=element.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
    const p=getComputedStyle(parent);
    if(p.transform!=="none"||p.perspective!=="none"||p.filter!=="none")return false;
    if(["hidden","clip","auto","scroll"].includes(p.overflowX)||["hidden","clip","auto","scroll"].includes(p.overflowY))return false;
  }
  const points=[[.15,.15],[.5,.15],[.85,.15],[.15,.5],[.5,.5],[.85,.5],[.15,.85],[.5,.85],[.85,.85]];
  return points.every(([x,y])=>{
    const top=document.elementFromPoint(r.left+r.width*x!,r.top+r.height*y!);
    return !top||top===element||element.contains(top);
  });
}
function useNativeGlideImage(src:string,className:string) {
  const ref=useRef<HTMLImageElement>(null);
  useEffect(()=>{
    if(Capacitor.getPlatform()!=="android"||!/^https?:\/\//i.test(src)||! /\.(?:png|jpe?g|webp|gif|bmp|avif)(?:[?#]|$)/i.test(src))return;
    const element=ref.current;if(!element)return;
    const id="glide-"+Math.random().toString(36).slice(2);
    const originalVisibility=element.style.visibility;
    let mounted=true,shown=false,requested=false,running=false,rerun=false;
    const update=async(checkVisibility=true)=>{
      if(!mounted)return;
      if(running){rerun=true;return;}
      running=true;
      try{
        const bounds=nativeImageBounds(element);
        // While scrolling, a shown native overlay only needs new coordinates.
        // Expensive style/occlusion checks are reserved for first show and resize.
        if(shown&&!checkVisibility){
          // Android overlay views sit above the WebView. Hide them when their
          // DOM image scrolls off-screen or a dialog/menu covers its center.
          if(!nativeImageIsInViewport(element)||!nativeImageCenterIsUncovered(element)){
            shown=false;
            element.style.visibility=originalVisibility;
            await NativeMediaBridge.hide({id}).catch(()=>undefined);
            return;
          }
          await NativeMediaBridge.updatePosition({id,...bounds}).catch(()=>undefined);
          return;
        }
        if(shown)element.style.visibility=originalVisibility;
        if(!nativeImageIsUncovered(element)){
          if(shown){shown=false;await NativeMediaBridge.hide({id}).catch(()=>undefined);}
          return;
        }
        if(!shown){
          requested=true;
          await NativeMediaBridge.showImage({id,url:src,...bounds,fit:className.includes("object-cover")?"cover":"contain"});
          if(mounted){shown=true;element.style.visibility="hidden";await NativeMediaBridge.updatePosition({id,...nativeImageBounds(element)}).catch(()=>undefined);}
          else await NativeMediaBridge.hide({id}).catch(()=>undefined);
        }else{
          element.style.visibility="hidden";
          await NativeMediaBridge.updatePosition({id,...bounds});
        }
      }catch(error){
        if(requested){shown=false;element.style.visibility=originalVisibility;await NativeMediaBridge.hide({id}).catch(()=>undefined);}
        console.warn("[native-media] Glide fallback to WebView image:",error);
      }finally{
        running=false;
        if(rerun){rerun=false;scheduleNativeGlideUpdates();}
      }
    };
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(()=>{void update(true);}):null;
    observer?.observe(element);
    const unregister=registerNativeGlideUpdater(()=>{void update(false);});
    void update(true);
    return()=>{
      mounted=false;observer?.disconnect();unregister();
      element.style.visibility=originalVisibility;
      if(shown||requested)void NativeMediaBridge.hide({id}).catch(()=>undefined);
    };
  },[src,className]);
  return ref;
}

/** Persistent media cache: download each uploaded asset once into IndexedDB,
 * then serve it from a stable local Blob URL on every later visit. The original
 * Supabase path is the cache key, so expiring signed URLs never invalidate it.
 */
type CachedMediaRow = { key: string; blob: Blob; mime: string; savedAt: number };
const mediaObjectUrls = new Map<string, string>();
const mediaPendingLoads = new Map<string, Promise<string>>();
let mediaDbPromise: Promise<IDBDatabase | null> | null = null;

function mediaCacheKey(value: string): string {
  const raw = String(value ?? '').trim();
  if (raw.startsWith('media:')) return `supabase-media:${raw.slice(6).replace(/^\/+/, '')}`;
  try {
    const parsed = new URL(raw);
    const marker = '/storage/v1/object/';
    const index = parsed.pathname.indexOf(marker);
    if (index >= 0) {
      const parts = parsed.pathname.slice(index + marker.length).split('/');
      if (['sign','public','authenticated'].includes(parts[0] ?? '')) parts.shift();
      const bucket = parts.shift();
      if (bucket) return `supabase-media:${bucket}:${decodeURIComponent(parts.join('/'))}`;
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return `remote-media:${parsed.origin}${parsed.pathname}`;
  } catch { /* data/blob/local assets are not persisted here */ }
  return '';
}

function openMediaCacheDb(): Promise<IDBDatabase | null> {
  if (mediaDbPromise) return mediaDbPromise;
  mediaDbPromise = new Promise(resolve => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    try {
      const request = indexedDB.open('vox-royale-media-cache', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return mediaDbPromise;
}

async function readCachedMedia(key: string): Promise<Blob | null> {
  const db = await openMediaCacheDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const request = db.transaction('assets', 'readonly').objectStore('assets').get(key);
      request.onsuccess = () => resolve(request.result?.blob instanceof Blob ? request.result.blob : null);
      request.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function writeCachedMedia(key: string, blob: Blob): Promise<void> {
  // Keep oversized videos out of the persistent cache; normal images, GIFs,
  // audio and SVGA files remain available offline after their first load.
  if (blob.size > 48 * 1024 * 1024) return;
  const db = await openMediaCacheDb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction('assets', 'readwrite');
      tx.objectStore('assets').put({ key, blob, mime: blob.type || 'application/octet-stream', savedAt: Date.now() } satisfies CachedMediaRow);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch { resolve(); }
  });
}

function stableObjectUrl(key: string, blob: Blob): string {
  const current = mediaObjectUrls.get(key);
  if (current) return current;
  const url = URL.createObjectURL(blob);
  mediaObjectUrls.set(key, url);
  return url;
}

async function persistentMediaSource(value: string): Promise<string> {
  const packaged = bundledMediaAsset(value);
  if (packaged) return packaged;
  if (!value || value.startsWith('data:') || value.startsWith('blob:') || value.startsWith('/')) return value;
  const key = mediaCacheKey(value);
  if (!key) return value;
  const current = mediaObjectUrls.get(key);
  if (current) return current;
  const pending = mediaPendingLoads.get(key);
  if (pending) return pending;
  const task = (async () => {
    const cached = await readCachedMedia(key);
    if (cached) return stableObjectUrl(key, cached);

    // Private Supabase assets need a fresh signed URL only on the first
    // download. Once cached, subsequent sessions never depend on that URL.
    const needsSigning = value.startsWith('media:') ||
      value.includes('/storage/v1/object/sign/media/') ||
      value.includes('/storage/v1/object/authenticated/media/');
    const remote = needsSigning ? await signedMediaAsset(value) : value;
    if (!remote) return '';
    const response = await fetch(remote);
    if (!response.ok) throw new Error(`Asset download failed (${response.status})`);
    const blob = await response.blob();
    if (!blob.size) throw new Error('Downloaded asset is empty');
    await writeCachedMedia(key, blob);
    return stableObjectUrl(key, blob);
  })().finally(() => mediaPendingLoads.delete(key));
  mediaPendingLoads.set(key, task);
  return task;
}

/** Resolve media from persistent local storage before showing the remote source. */
function useResolvedMediaSource(src: string) {
  const packaged = bundledMediaAsset(src);
  const [resolved, setResolved] = useState(() => packaged || (src && !src.startsWith('media:') ? src : ''));
  useEffect(() => {
    let active = true;
    if (!src) { setResolved(''); return () => { active = false; }; }
    const local = bundledMediaAsset(src);
    if (local) { setResolved(local); return () => { active = false; }; }
    void persistentMediaSource(src).then(url => {
      if (active && url) setResolved(url);
    }).catch(error => {
      console.warn('[assets] persistent media cache miss; using remote source:', error);
      if (active && !src.startsWith('media:')) setResolved(src);
    });
    return () => { active = false; };
  }, [src]);
  return packaged || resolved;
}

/** Avatar with an optional decorative frame drawn around it. */
export function Avatar({ img, frame, size, className = "", ring = "" }: { img: string; frame?: FrameKey | null; size: number; className?: string; ring?: string }) {
  const catalog = useCloudStateSlice('catalog');
  const assets = useCloudStateSlice('assets');
  const settings = useCloudStateSlice('settings');
  const isAssetFrame = typeof frame === "string" && frame.startsWith("asset-");
  const isCloudFrame = typeof frame === "string" && frame.startsWith("cloud-");
  const directFrameAsset = isAssetFrame
    ? assets.find(asset => asset.id === frame.slice(6) || asset.asset_key === frame.slice(6))
    : undefined;
  const cloudFrame = isCloudFrame ? catalog.find(c => c.id === frame.slice(6) && c.kind === "frame") : undefined;
  // Resolve VIP's direct uploaded asset before the equipped catalog frame.
  // This lets admins replace avatar frames without first creating a catalog item.
  const linkedFrameAsset = directFrameAsset ?? (cloudFrame?.asset_id
    ? assets.find(asset => asset.id === cloudFrame.asset_id || asset.asset_key === cloudFrame.asset_id)
    : undefined);
  const frameImage = isAssetFrame
    ? (directFrameAsset?.url || null)
    : isCloudFrame
      ? (cloudFrame?.url || linkedFrameAsset?.url || null)
      : (frame ? frames[frame]?.img : null);
  const frameMime = isAssetFrame || isCloudFrame
    ? (directFrameAsset?.mime || cloudFrame?.mime || linkedFrameAsset?.mime || '')
    : '';
  const framePresentation = linkedFrameAsset?.presentation as Record<string, unknown> | undefined;
  const frameAssetScale = Math.max(0.1, Math.min(10, Number(framePresentation?.['frame_size'] ?? framePresentation?.['display_scale'] ?? 1) || 1));
  const framePlaybackRate = Math.max(0.1, Math.min(10, Number(framePresentation?.['animation_speed'] ?? 1) || 1));
  const display = settings.find(s => s.key === 'gift_display')?.value ?? {};
  const displaySettings = display && typeof display === 'object' && !Array.isArray(display) ? display as Record<string, unknown> : {};
  const avatarScale = Math.max(.7, Math.min(1.5, Number(displaySettings['user_avatar_scale'] ?? 1) || 1));
  const frameScale = Math.max(.7, Math.min(1.6, Number(displaySettings['user_frame_scale'] ?? 1) || 1));
  const actualSize = size * avatarScale;
  // Keep the circular frame centered on the avatar instead of oversizing it by a fixed 42%.
  const fs = Math.round(actualSize * frameScale * frameAssetScale);
  const avatarSrc = useResolvedMediaSource(img || avatarAt(0));
  const avatarIsPackaged = isPackagedAsset(avatarSrc);
  return (
    <span className={`relative inline-grid shrink-0 place-items-center overflow-visible ${className}`} style={{ width: actualSize, height: actualSize }}>
      <span className="absolute inset-0 z-10 block overflow-hidden rounded-full" style={{ clipPath: "circle(50% at 50% 50%)" }}>
        <img src={avatarSrc || avatarAt(0)} alt="" loading="lazy" fetchPriority="auto" decoding="async" className={`h-full w-full rounded-full object-cover ${ring}`} onError={(e) => { if (e.currentTarget.dataset['fallback'] !== "1") { e.currentTarget.dataset['fallback'] = "1"; e.currentTarget.src = avatarAt(0); } }} />
      </span>
      {frameImage && <span key={frameImage} className="pointer-events-none absolute z-20 max-w-none" style={{ width: fs, height: fs, aspectRatio: "1 / 1", left: (actualSize - fs) / 2, top: (actualSize - fs) / 2 }}>
        <Media src={frameImage} mime={frameMime} alt="" className="h-full w-full object-contain" loop playbackRate={framePlaybackRate} priority />
      </span>}
    </span>
  );
}

/** Detect how an uploaded asset should be shown. */
export function mediaKind(src:string,mime?:string|null):'video'|'audio'|'svga'|'pdf'|'image'|'file'{
  const m=(mime??'').trim().toLowerCase();
  let path=src.split(/[?#]/,1)[0]??src;
  try { path=decodeURIComponent(path); } catch { /* retain the original URL path */ }
  const ext=(path.split('/').pop()?.split('.').pop()??'').toLowerCase();
  if(m.includes('svga')||ext==='svga')return 'svga';
  if(m.includes('pdf')||ext==='pdf')return 'pdf';
  if(m.startsWith('video')||['mp4','webm','mov','m4v','ogv','mkv','avi','mpeg','mpg','3gp','flv','ts'].includes(ext))return 'video';
  if(m.startsWith('audio')||['mp3','wav','ogg','m4a','aac','flac','opus','wma','aiff','aif','amr','mid','midi','caf','ac3'].includes(ext))return 'audio';
  if(m.startsWith('image')||['png','jpg','jpeg','gif','webp','svg','avif','apng','bmp','tif','tiff','heic','heif'].includes(ext)||src.startsWith('data:image'))return 'image';
  if(!m||['application/octet-stream','binary/octet-stream','application/x-download'].includes(m))return 'file';
  return 'file';
}
/** SVGA animation using the full audio-capable SVGAPlayer-Web engine.
 * The lightweight "svga" package is intentionally not used because it cannot
 * decode/play embedded SVGA audio tracks.
 */
function Svga({src,className,loop,onEnded,onReady}:{src:string;className:string;loop:boolean;onEnded?:(()=>void)|undefined;onReady?:(()=>void)|undefined}){
  const ref=useRef<HTMLCanvasElement>(null);
  const ended=useRef(onEnded); ended.current=onEnded;
  const ready=useRef(onReady); ready.current=onReady;
  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    let dead=false;
    let parser:any;
    let player:any;
    let readySent=false;
    const notifyReady=()=>{if(!readySent){readySent=true;ready.current?.();}};
    void (async()=>{
      try{
        // SVGAPlayer-Web 2.3.2 requires Howler globals for embedded audio.
        const {Howl,Howler}=await import('howler');
        const browserWindow=window as any;
        browserWindow.Howl=Howl;
        browserWindow.Howler=Howler;
        const module=await import('svgaplayerweb');
        const SVGA=browserWindow.SVGA??(module as any).default??module;
        if(!SVGA?.Parser||!SVGA?.Player)throw new Error('SVGAPlayer-Web audio engine is unavailable');
        parser=new SVGA.Parser(element);
        player=new SVGA.Player(element);
        player.loops=loop?0:1;
        player.clearsAfterStop=true;
        player.onFinished(()=>{if(!loop)ended.current?.();});
        parser.load(src,(videoItem:any)=>{
          if(dead){try{player?.stopAnimation(true);player?.clear();}catch{};return;}
          try{
            player.setVideoItem(videoItem);
            player.startAnimation();
            notifyReady();
          }catch(error){
            console.error('[assets] SVGA playback failed:',error);
            notifyReady();
          }
        },(error:any)=>{
          if(dead)return;
          console.error('[assets] SVGA audio-capable player could not parse this file:',error);
          notifyReady();
        });
      }catch(error){
        if(dead)return;
        console.error('[assets] SVGA audio-capable player failed to initialize:',error);
        notifyReady();
      }
    })();
    return()=>{
      dead=true;
      try{player?.stopAnimation(true);}catch{}
      try{player?.clearDynamicObjects?.();}catch{}
      try{player?.clear();}catch{}
      try{parser?.destroy?.();}catch{}
    };
  },[src,loop]);
  return <canvas ref={ref} className={`block object-contain ${className}`}/>;
}
/** Removes a selected solid color from static raster assets without changing the uploaded original. */
function ChromaImage({src,alt,className,color,tolerance,onReady}:{src:string;alt:string;className:string;color:string;tolerance:number;onReady?:(()=>void)|undefined}){
  const [processed,setProcessed]=useState<string | null>(null);
  useEffect(()=>{
    let dead=false;
    const img=new Image();
    img.crossOrigin='anonymous';
    img.onload=()=>{
      if(dead)return;
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth; canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx){setProcessed(null);return;}
      ctx.drawImage(img,0,0);
      const hex=color.replace('#','');
      const cr=parseInt(hex.slice(0,2),16), cg=parseInt(hex.slice(2,4),16), cb=parseInt(hex.slice(4,6),16);
      const data=ctx.getImageData(0,0,canvas.width,canvas.height);
      const px=data.data; const limit=Math.max(0,tolerance)*Math.max(0,tolerance);
      for(let i=0;i<px.length;i+=4){
        const dr=px[i]! - cr, dg=px[i+1]! - cg, db=px[i+2]! - cb;
        if(dr*dr+dg*dg+db*db<=limit) px[i+3]=0;
      }
      ctx.putImageData(data,0,0);
      if(!dead)setProcessed(canvas.toDataURL('image/png'));
    };
    img.onerror=()=>{if(!dead)setProcessed(null);};
    img.src=src;
    return ()=>{dead=true;};
  },[src,color,tolerance]);
  return <img src={processed || src} alt={alt} loading="eager" decoding="async" className={`object-contain ${className}`} onLoad={onReady} />;
}

/** Share small animation downloads between the central gift and recipient copies. */
const mediaBytesCache = new Map<string, Promise<ArrayBuffer>>();
function fetchMediaBytes(src: string): Promise<ArrayBuffer> {
  let pending = mediaBytesCache.get(src);
  if (pending) return pending;
  pending = fetch(src).then(async response => {
    if (!response.ok) throw new Error("asset media download failed");
    return response.arrayBuffer();
  }).then(buffer => {
    // Avoid retaining large videos in memory on low-end phones.
    if (buffer.byteLength > 4 * 1024 * 1024) mediaBytesCache.delete(src);
    return buffer;
  }).catch(error => {
    mediaBytesCache.delete(src);
    throw error;
  });
  mediaBytesCache.set(src, pending);
  while (mediaBytesCache.size > 2) {
    const oldest = mediaBytesCache.keys().next().value;
    if (!oldest || oldest === src) break;
    mediaBytesCache.delete(oldest);
  }
  return pending;
}

/** Remove GIF application loop extensions so a gift plays exactly one complete source cycle. */
function withoutGifLoopExtension(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  const loopIds = ["NETSCAPE2.0", "ANIMEXTS1.0"];
  for (let i = 0; i < bytes.length;) {
    let matched = false;
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xff && bytes[i + 2] === 0x0b) {
      const app = String.fromCharCode(...bytes.slice(i + 3, i + 14));
      if (loopIds.includes(app)) {
        let cursor = i + 14;
        while (cursor < bytes.length) {
          const blockSize = bytes[cursor++] ?? 0;
          if (blockSize === 0) break;
          cursor += blockSize;
        }
        i = Math.min(cursor, bytes.length);
        matched = true;
      }
    }
    if (!matched) out.push(bytes[i++]!);
  }
  return new Uint8Array(out);
}

/** Plays one complete GIF cycle; it never substitutes an arbitrary timeout for a failed inspection. */
function GifMedia({ src, alt, className, onEnded, playbackRate = 1, loop = false, onReady }: { src: string; alt: string; className: string; onEnded?: (() => void) | undefined; playbackRate?: number; loop?: boolean; onReady?: (() => void) | undefined }) {
  const ended = useRef(onEnded);
  const ready = useRef(onReady);
  const visibleAt = useRef<number | null>(null);
  const totalDuration = useRef(0);
  const inspectionDone = useRef(false);
  const finalSrc = useRef<string | null>(null);
  const endTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [renderSrc, setRenderSrc] = useState("");
  ended.current = onEnded;
  ready.current = onReady;
  const scheduleEnd = () => {
    if (loop || visibleAt.current === null || totalDuration.current <= 0) return;
    if (endTimer.current) clearTimeout(endTimer.current);
    const remaining = Math.max(0, totalDuration.current - (Date.now() - visibleAt.current));
    endTimer.current = setTimeout(() => ended.current?.(), remaining);
  };
  useEffect(() => {
    let dead = false;
    let objectUrl: string | undefined;
    visibleAt.current = null;
    totalDuration.current = 0;
    inspectionDone.current = false;
    finalSrc.current = null;
    if (endTimer.current) clearTimeout(endTimer.current);
    endTimer.current = undefined;
    const rate = Math.max(.1, Math.min(10, Number(playbackRate) || 1));
    setRenderSrc(src);
    void fetchMediaBytes(src).then(buffer => {
      if (dead) return;
      let bytes = new Uint8Array(buffer);
      let totalMs = 0;
      for (let i = 0; i + 7 < bytes.length; i++) {
        if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
          const originalDelay = bytes[i + 4]! | (bytes[i + 5]! << 8);
          const adjustedDelay = Math.max(2, Math.min(65535, Math.round(Math.max(2, originalDelay) / rate)));
          if (rate !== 1) {
            bytes[i + 4] = adjustedDelay & 0xff;
            bytes[i + 5] = (adjustedDelay >> 8) & 0xff;
          }
          totalMs += adjustedDelay * 10;
          i += 7;
        }
      }
      if (!loop) bytes = withoutGifLoopExtension(bytes);
      if (dead) return;
      totalDuration.current = totalMs;
      inspectionDone.current = true;
      // Always use the inspected copy for a one-shot gift. Keeping the source
      // loop extension was why GIF gifts restarted at their first few seconds.
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/gif' }));
      finalSrc.current = objectUrl;
      setRenderSrc(objectUrl);
    }).catch(() => {
      if (dead) return;
      inspectionDone.current = true;
      // If the original duration cannot be verified, keep the source visible
      // and do not claim it ended. This deliberately prevents early shrinking.
      if (visibleAt.current === null) {
        visibleAt.current = Date.now();
        ready.current?.();
      }
    });
    return () => {
      dead = true;
      if (endTimer.current) clearTimeout(endTimer.current);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, playbackRate, loop]);
  return renderSrc ? <img src={renderSrc} alt={alt} loading="eager" fetchPriority="high" decoding="async" className={`object-contain ${className}`} onLoad={event => {
    if (!loop && finalSrc.current && event.currentTarget.src !== finalSrc.current) return;
    if (loop) {
      if (visibleAt.current === null) { visibleAt.current = Date.now(); ready.current?.(); }
      return;
    }
    if (!inspectionDone.current) return;
    if (visibleAt.current === null) { visibleAt.current = Date.now(); ready.current?.(); }
    scheduleEnd();
  }} onError={() => {
    // A broken/blocked GIF is not a completed animation.
    console.warn('[assets] GIF preview failed; retaining its lifecycle without a false end event');
  }} /> : <span aria-hidden="true" className={`block ${className}`} />;
}

/** Renders any uploaded asset (image, GIF, WebP, SVG, SVGA, video, song, sound). */
function LoadedAssetAudio({ src, className, onEnded, autoPlay = false, onReady }: { src: string; className: string; onEnded?: (() => void) | undefined; autoPlay?: boolean; onReady?: (() => void) | undefined }) {
  const id = useRef("audio-" + Math.random().toString(36).slice(2));
  const [nativeFallback, setNativeFallback] = useState(false);
  const ended = useRef(onEnded); ended.current = onEnded;
  const ready = useRef(onReady); ready.current = onReady;
  const useNative = autoPlay && Capacitor.getPlatform() === "android" && !src.startsWith("/bundled-storage/");
  useEffect(() => {
    if (!useNative) return;
    let active = true;
    let readyHandle: { remove: () => Promise<void> } | undefined;
    let endedHandle: { remove: () => Promise<void> } | undefined;
    let errorHandle: { remove: () => Promise<void> } | undefined;
    setNativeFallback(false);
    void (async () => {
      try {
        readyHandle = await NativeMediaBridge.addListener("audioReady", event => { if (event.id === id.current) ready.current?.(); });
        endedHandle = await NativeMediaBridge.addListener("audioEnded", event => { if (event.id === id.current) ended.current?.(); });
        errorHandle = await NativeMediaBridge.addListener("audioError", event => {
          if (event.id === id.current && active) {
            console.warn("[native-media] Media3 audio failed; falling back to WebView audio:", event.message);
            setNativeFallback(true);
          }
        });
        await NativeMediaBridge.playAudio({ id: id.current, url: src });
      } catch (error) {
        if (active) {
          console.warn("[native-media] Media3 unavailable; falling back to WebView audio:", error);
          setNativeFallback(true);
        }
      }
    })();
    return () => {
      active = false;
      void NativeMediaBridge.stopAudio({ id: id.current }).catch(() => undefined);
      void readyHandle?.remove(); void endedHandle?.remove(); void errorHandle?.remove();
    };
  }, [src, useNative]);
  if (useNative && !nativeFallback) return <span className={className} aria-hidden="true" />;
  return <audio src={src} controls={!autoPlay} autoPlay={autoPlay} preload="metadata" className={className} onCanPlay={() => ready.current?.()} onEnded={() => ended.current?.()} />;
}

function LoadedAssetImage({ src, alt, className, onReady, priority = false }: { src: string; alt: string; className: string; onReady?: (() => void) | undefined; priority?: boolean }) {
  const isPackaged = isPackagedAsset(src);
  const nativeRef=useNativeGlideImage(isPackaged?'':src,className);
  return <img
    ref={nativeRef}
    src={src}
    alt={alt}
    loading={priority ? "eager" : "lazy"}
    fetchPriority={priority ? "high" : "auto"}
    decoding={priority ? "sync" : "async"}
    className={`object-contain ${className}`}
    onLoad={onReady}
    onError={() => {
      console.warn(isPackaged ? '[assets] packaged image path missing from APK:' : '[assets] remote image unavailable:', src);
    }}
  />;
}
function LoadedAssetVideo({ src, className, muted, loop, controls, onEnded, onReplay, repeatCount = 1, playbackRate, introSkipSeconds, priority = false, onReady, naturalSize = false }: { src: string; className: string; muted?: boolean | undefined; loop: boolean; controls: boolean; onEnded?: (() => void) | undefined; onReplay?: (() => void) | undefined; repeatCount?: number; playbackRate: number; introSkipSeconds: number; priority?: boolean; onReady?: ((video?: HTMLVideoElement) => void) | undefined; naturalSize?: boolean }) {
  const [started, setStarted] = useState(false);
  const [intrinsicSize, setIntrinsicSize] = useState<{ width: number; height: number } | null>(null);
  const [endedFrame, setEndedFrame] = useState<string | null>(null);
  const [nativeVideoActive, setNativeVideoActive] = useState(false);
  const [nativeVideoFailed, setNativeVideoFailed] = useState(false);
  const nativeVideoRef = useRef<HTMLVideoElement>(null);
  const nativeVideoId = useRef("media3-video-" + Math.random().toString(36).slice(2));
  const nativeVideoEligible = Capacitor.getPlatform() === "android" && !src.startsWith("/bundled-storage/") && !controls && !onReady && introSkipSeconds <= 0 && repeatCount <= 1;
  const ready = useRef(onReady);
  const endedCallback = useRef(onEnded);
  const seekReady = useRef(false);
  const dataReady = useRef(false);
  const startedRef = useRef(false);
  const endedRef = useRef(false);
  const replayCallback = useRef(onReplay);
  const repeatsRemaining = useRef(Math.max(0, Math.floor(Number(repeatCount) || 1) - 1));
  ready.current = onReady;
  replayCallback.current = onReplay;
  endedCallback.current = onEnded;
  useEffect(() => {
    setStarted(false);
    setEndedFrame(null);
    setNativeVideoActive(false);
    setNativeVideoFailed(false);
    seekReady.current = false;
    dataReady.current = false;
    startedRef.current = false;
    endedRef.current = false;
    repeatsRemaining.current = Math.max(0, Math.floor(Number(repeatCount) || 1) - 1);
  }, [src, repeatCount]);
  const finishStart = (el: HTMLVideoElement) => {
    if (nativeVideoEligible && !nativeVideoFailed) return;
    if (!seekReady.current || !dataReady.current || startedRef.current) return;
    startedRef.current = true;
    setStarted(true);
    // Start the video first. Notify the gift controller only after the browser
    // confirms playback, so its companion audio can align to this exact media time.
    void el.play().then(() => ready.current?.(el)).catch(async () => {
      // Some WebViews reject an unmuted remote gift even when app-level autoplay
      // is enabled. Retry the exact source muted; if playback still cannot start,
      // release the gift lifecycle instead of leaving an invisible overlay forever.
      let resumed = false;
      try {
        if (!el.muted) el.muted = true;
        await el.play();
        resumed = true;
      } catch {
        // Playback failure is not a natural end. Keep the full-size media layer
        // mounted and do not notify the gift controller to shrink it early.
        setStarted(true);
      }
      if (resumed) ready.current?.(el);
    });
  };
  const notifyEndedOnce = () => {
    if (endedRef.current) return;
    endedRef.current = true;
    endedCallback.current?.();
  };
  useEffect(() => {
    if (!nativeVideoEligible || nativeVideoFailed) return;
    const element = nativeVideoRef.current;
    if (!element) return;
    const id = nativeVideoId.current;
    let active = true, shown = false, requested = false;
    let readyHandle: { remove: () => Promise<void> } | undefined;
    let endedHandle: { remove: () => Promise<void> } | undefined;
    let errorHandle: { remove: () => Promise<void> } | undefined;
    const bounds = () => {
      const r = element.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    };
    const originalVisibility = element.style.visibility;
    element.style.visibility = "visible";
    const clear = nativeImageIsUncovered(element);
    element.style.visibility = originalVisibility;
    if (!clear) { setNativeVideoFailed(true); return; }
    const update = () => {
      if (shown && active) void NativeMediaBridge.updatePosition({ id, ...bounds() }).catch(() => undefined);
    };
    void (async () => {
      try {
        readyHandle = await NativeMediaBridge.addListener("videoReady", event => {
          if (event.id === id && active) {
            shown = true;
            setNativeVideoActive(true);
            setStarted(true);
          }
        });
        endedHandle = await NativeMediaBridge.addListener("videoEnded", event => {
          if (event.id === id && active) notifyEndedOnce();
        });
        errorHandle = await NativeMediaBridge.addListener("videoError", event => {
          if (event.id === id && active) {
            console.warn("[native-media] Media3 video failed; falling back to WebView:", event.message);
            setNativeVideoFailed(true);
            setNativeVideoActive(false);
            if (seekReady.current && dataReady.current) finishStart(element);
          }
        });
        requested = true;
        await NativeMediaBridge.showVideo({
          id, url: src, ...bounds(),
          muted: muted ?? true, loop,
          playbackRate: Math.max(.25, Math.min(3, playbackRate))
        });
      } catch (error) {
        if (active) {
          console.warn("[native-media] Media3 video unavailable; falling back to WebView:", error);
          setNativeVideoFailed(true);
        }
      }
    })();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(element);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      element.style.visibility = originalVisibility;
      if (shown || requested) void NativeMediaBridge.hide({ id }).catch(() => undefined);
      void readyHandle?.remove(); void endedHandle?.remove(); void errorHandle?.remove();
    };
  }, [src, nativeVideoEligible, nativeVideoFailed, loop, muted, playbackRate]);

  // Some Android WebViews dispatch "ended" with a stale currentTime before the
  // final segment has played. Treat that as an interrupted playback and resume;
  // never let an early native event release the room gift.
  const handleNativeEnded = (el: HTMLVideoElement) => {
    if (loop) return;
    const duration = el.duration;
    const remaining = duration - el.currentTime;
    if (Number.isFinite(duration) && duration > 0.05 && remaining > Math.max(0.12, duration * 0.005)) {
      // Android WebView can dispatch ended while currentTime is still behind
      // the real end, including on short clips. Resume from the last decoded
      // position and do not release the gift until the final segment completes.
      const resumeAt = Math.max(0, Math.min(el.currentTime, duration - 0.05));
      try { el.currentTime = resumeAt; } catch { /* retry playback at its current position */ }
      void el.play().catch(() => { /* keep the gift visible; do not signal completion */ });
      return;
    }
    if (repeatsRemaining.current > 0) {
      repeatsRemaining.current -= 1;
      try { el.currentTime = 0; } catch { /* the native ended event already reset playback */ }
      void el.play().then(() => replayCallback.current?.()).catch(() => {
        // Do not claim completion if Android refuses a requested replay.
      });
      return;
    }
    // Freeze the real final frame in the native decoder before notifying the
    // gift controller. Android WebView can clear its video surface at "ended";
    // seeking back by one frame and pausing keeps the final image rendered while
    // the configured display duration and companion audio finish.
    try {
      const frameBackstep = 0.04;
      const holdAt = Number.isFinite(duration) && duration > 0
        ? Math.max(0, duration - frameBackstep)
        : Math.max(0, el.currentTime - frameBackstep);
      el.currentTime = holdAt;
      el.pause();
    } catch {
      try { el.pause(); } catch { /* keep the native surface mounted */ }
    }
    // A same-origin/CORS-enabled snapshot is an extra fallback; the native
    // paused frame remains the primary display for cross-origin storage URLs.
    try {
      if (el.videoWidth > 0 && el.videoHeight > 0) {
        const canvas = document.createElement("canvas");
        canvas.width = el.videoWidth;
        canvas.height = el.videoHeight;
        const context = canvas.getContext("2d");
        if (context) {
          context.drawImage(el, 0, 0, canvas.width, canvas.height);
          setEndedFrame(canvas.toDataURL("image/png"));
        }
      }
    } catch {
      // Cross-origin media prevents snapshots; the paused native frame is retained.
    }
    notifyEndedOnce();
  };
  const startAfterIntro = (el: HTMLVideoElement) => {
    if (nativeVideoEligible && !nativeVideoFailed) return;
    if (seekReady.current || startedRef.current) return;
    const duration = Number.isFinite(el.duration) ? el.duration : 0;
    const skipTo = duration > Math.max(0, introSkipSeconds) + 1 ? Math.max(0, introSkipSeconds) : 0;
    if (skipTo > 0.05 && el.currentTime < skipTo) {
      el.addEventListener('seeked', () => {
        seekReady.current = true;
        finishStart(el);
      }, { once: true });
      el.currentTime = skipTo;
    } else {
      seekReady.current = true;
      finishStart(el);
    }
  };
  // Keep the native player mounted for the entire gift lifecycle. If WebView
  // drops its decoded surface after a real end, the captured final frame stays
  // visible until the parent completes the synchronized audio/display sequence.
  // Preserve an explicit caller position (especially absolute room-card
  // backgrounds). For ordinary media, keep the wrapper positioned for its video.
  const hasPosition = /(?:^|\\s)(?:absolute|fixed|relative|sticky|static)(?:\\s|$)/.test(className);
  const naturalSizeStyle = naturalSize
    ? intrinsicSize
      ? { width: `min(90vw, ${intrinsicSize.width}px, calc(75vh * ${intrinsicSize.width / intrinsicSize.height}))`, aspectRatio: `${intrinsicSize.width} / ${intrinsicSize.height}`, maxWidth: "90vw", maxHeight: "75vh" }
      : { width: "min(90vw, 320px)", aspectRatio: "1 / 1", maxHeight: "75vh" }
    : undefined;
  return <span className={`${hasPosition ? '' : 'relative'} block ${className}`} style={naturalSizeStyle}>
    <video src={src} className="absolute inset-0 h-full w-full object-contain" autoPlay={false} muted={muted ?? !controls} loop={loop} playsInline controls={controls} onLoadedMetadata={e => { const video = e.currentTarget; if (naturalSize && video.videoWidth > 0 && video.videoHeight > 0) setIntrinsicSize({ width: video.videoWidth, height: video.videoHeight }); startAfterIntro(video); }} onLoadedData={e => { dataReady.current = true; finishStart(e.currentTarget); }} onCanPlay={e => { dataReady.current = true; finishStart(e.currentTarget); }} onEnded={e => handleNativeEnded(e.currentTarget)} onError={() => {
      // A decode/network error is not playback completion. Keep the media
      // at full size and wait for a real ended event or a successful retry;
      // never start the shrink timer from an error callback.
      setStarted(true);
    }} style={{ visibility: nativeVideoActive ? 'hidden' : started && !endedFrame ? 'visible' : 'hidden' }} preload={nativeVideoEligible && !nativeVideoFailed ? "none" : priority ? "auto" : "metadata"} fetchPriority={priority ? "high" : "auto"} ref={el => { nativeVideoRef.current = el; if (el) el.playbackRate = Math.max(0.25, Math.min(3, playbackRate)); }} />
    {endedFrame && <img src={endedFrame} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
  </span>;
}
export function Media({src,mime,alt='',className='',controls=false,muted,loop=true,onEnded,onReplay,repeatCount=1,playbackRate=1,transparentColor,colorTolerance=18,introSkipSeconds=0,autoPlay=false,preview=false,priority=false,onReady,naturalSize=false}:{src:string;mime?:string|null|undefined;alt?:string;className?:string;controls?:boolean;muted?:boolean|undefined;loop?:boolean;onEnded?:(()=>void)|undefined;onReplay?:(()=>void)|undefined;repeatCount?:number;playbackRate?:number;transparentColor?:string|null;colorTolerance?:number;introSkipSeconds?:number;autoPlay?:boolean;preview?:boolean;priority?:boolean;onReady?:((video?:HTMLVideoElement)=>void)|undefined;naturalSize?:boolean}){
  const resolvedSrc = useResolvedMediaSource(src);
  if(!resolvedSrc)return null;
  const k=mediaKind(resolvedSrc,mime);
  if(k==='video' && preview) return <video src={resolvedSrc} className={`object-contain ${className}`} muted playsInline controls={false} preload="metadata" onLoadedData={e=>{e.currentTarget.pause();try{e.currentTarget.currentTime=0;}catch{}}} />;
  if(k==='svga')return <Svga src={resolvedSrc} className={className} loop={loop} onEnded={onEnded} onReady={onReady}/>;
  if(k==='pdf')return <iframe src={resolvedSrc} title={alt || 'PDF'} className={`h-full min-h-24 w-full border-0 ${className}`} loading="lazy" onLoad={() => onReady?.()}/>;
  if(k==='video')return <LoadedAssetVideo src={resolvedSrc} className={className} muted={muted} loop={loop} controls={controls} onEnded={onEnded} onReplay={onReplay} repeatCount={repeatCount} playbackRate={playbackRate} introSkipSeconds={introSkipSeconds} priority={priority} onReady={onReady} naturalSize={naturalSize}/>
  if(k==='audio')return controls||autoPlay?<LoadedAssetAudio src={resolvedSrc} className={`w-full ${className}`} onEnded={onEnded} autoPlay={autoPlay} onReady={onReady}/>:<span className={`grid place-items-center rounded-xl bg-primary/10 text-primary ${className}`}><svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>;
  if(k==='file')return <span className={`grid place-items-center rounded-xl bg-muted text-[10px] font-bold text-muted-foreground ${className}`} dir="ltr">{(resolvedSrc.split('?')[0]?.split('.').at(-1)??'file').toUpperCase()}</span>;
  const ext=(resolvedSrc.split('?')[0]?.split('.').at(-1)??'').toLowerCase();
  const chroma=transparentColor && /^#[0-9a-fA-F]{6}$/.test(transparentColor) && !['gif','apng','webp'].includes(ext);
  if(chroma) return <ChromaImage src={resolvedSrc} alt={alt} className={className} color={transparentColor!} tolerance={Math.max(0,Math.min(255,Number(colorTolerance)||18))} onReady={onReady}/>;
  if ((ext === 'gif' || (mime ?? '').toLowerCase().includes('gif')) && (onEnded || playbackRate !== 1 || !loop)) return <GifMedia src={resolvedSrc} alt={alt} className={className} onEnded={onEnded} playbackRate={playbackRate} loop={loop} onReady={onReady}/>;
  return <LoadedAssetImage src={resolvedSrc} alt={alt} className={className} onReady={onReady} priority={priority} />;
}

/** Color the admin set for a user's ID / name. */
export function useUserColors(uid:string){
  const profiles=useCloudStateSlice('profiles');
  const profile=useCloudStateSlice('profile');
  const row=uid==='me'?profile:profiles.find(p=>String(p.uid)===uid||p.id===uid||p.special_id===uid);
  return {name:row?.name_color??null,id:row?.id_color??null};
}
/** User name painted with the admin-selected color. */
export function UserName({uid,name,className=''}:{uid:string;name:string;className?:string}){
  const c=useUserColors(uid);
  const profiles=useCloudStateSlice('profiles');
  const settings=useCloudStateSlice('settings');
  const currentProfile=useCloudStateSlice('profile');
  const profile=uid==='me'?currentProfile:profiles.find(row=>String(row.uid)===uid||row.id===uid||row.special_id===uid);
  const vipLevel=Math.max(0,Number(profile?.vip??0));
  const vipActive=!!profile&&vipLevel>0&&(!profile.vip_until||Date.parse(profile.vip_until)>Date.now());
  const rootRaw=settings.find(row=>row.key==='vip_tiers')?.value;
  const root=rootRaw&&typeof rootRaw==='object'&&!Array.isArray(rootRaw)?rootRaw as Record<string,unknown>:{};
  const tiers=root['tiers']&&typeof root['tiers']==='object'&&!Array.isArray(root['tiers'])?root['tiers'] as Record<string,unknown>:{};
  const tierRaw=tiers[String(vipLevel)];
  const tier=tierRaw&&typeof tierRaw==='object'&&!Array.isArray(tierRaw)?tierRaw as Record<string,unknown>:{};
  const vipColor=vipActive&&typeof tier['vip_name_color']==='string'?tier['vip_name_color'] as string:'';
  const color=vipColor||c.name||'';
  return <span className={`${color?'name-tinted':''} ${className}`} style={color?{['--nc' as string]:color,color}:undefined}>{name}</span>;
}

/** User ID; transparent glass chip tinted with the admin color, special IDs animated. */
export function SpecialId({ uid, sid, className = "" }: { uid: string; sid: string | null; className?: string }) {
  const colors=useUserColors(uid);
  const settings=useCloudStateSlice('settings');
  const assets=useCloudStateSlice('assets');
  const profiles=useCloudStateSlice('profiles');
  const catalog=useCloudStateSlice('catalog');
  const currentProfile=useCloudStateSlice('profile');
  const row = uid === 'me' ? currentProfile : profiles.find(p => String(p.uid) === uid || p.id === uid || p.special_id === uid);
  const vipCfgRaw = settings.find(s => s.key === 'vip_protection')?.value;
  const vipCfg = vipCfgRaw && typeof vipCfgRaw === 'object' && !Array.isArray(vipCfgRaw) ? vipCfgRaw as Record<string, unknown> : {};
  const minVip = Math.max(1, Number(vipCfg['min_vip'] ?? 10) || 10);
  const tiersRaw = settings.find(s => s.key === 'vip_tiers')?.value;
  const tiersRoot = tiersRaw && typeof tiersRaw === 'object' && !Array.isArray(tiersRaw) ? tiersRaw as Record<string, unknown> : {};
  const tiers = tiersRoot['tiers'] && typeof tiersRoot['tiers'] === 'object' && !Array.isArray(tiersRoot['tiers']) ? tiersRoot['tiers'] as Record<string, unknown> : {};
  const tier = Math.max(0, Number(row?.vip ?? 0));
  const tierCfg = tiers[String(tier)] && typeof tiers[String(tier)] === 'object' && !Array.isArray(tiers[String(tier)]) ? tiers[String(tier)] as Record<string, unknown> : {};
  const vipActive = !!row && tier > 0 && (!row.vip_until || Date.parse(row.vip_until) > Date.now());
  const tierHasIdAsset = !!(tierCfg['vip_id_frame_asset_id'] || tierCfg['vip_id_color'] || tierCfg['vip_name_color'] || tierCfg['sid_catalog_id']);
  const vipIdEnabled = tierCfg['force_special_id'] === undefined
    ? (tier >= minVip || tierHasIdAsset) && vipCfg['force_special_id'] !== false
    : tierCfg['force_special_id'] !== false;
  const vipIdColor = tierCfg['vip_id_color'] ?? tierCfg['vip_name_color'] ?? vipCfg['vip_id_color'];
  const styleColor = vipActive && vipIdEnabled && typeof vipIdColor === 'string' ? String(vipIdColor) : colors.id;
  const style=styleColor?{['--idc' as string]:styleColor}:undefined;
  const value = sid || uid;
  const frameSetting = settings.find(s => s.key === 'special_id_frame')?.value;
  const configuredVipFrame = tierCfg['vip_id_frame_asset_id'] ?? vipCfg['vip_id_frame_asset_id'];
  const frameAssetId = vipActive && vipIdEnabled && configuredVipFrame
    ? String(configuredVipFrame)
    : frameSetting && typeof frameSetting === 'object' && !Array.isArray(frameSetting)
      ? String((frameSetting as Record<string, unknown>)['asset_id'] ?? '') : '';
  const frameAsset = assets.find(a => a.id === frameAssetId || a.asset_key === frameAssetId);
  const vipSidId = vipActive && vipIdEnabled ? String(tierCfg['sid_catalog_id'] ?? '') : '';
  const vipSidAsset = vipSidId ? catalog.find(item => item.id === vipSidId && item.kind === 'sid' && item.enabled && item.url) : undefined;
  const globalBadgeSetting = settings.find(s => s.key === 'special_id_badge')?.value;
  const globalBadgeObj = globalBadgeSetting && typeof globalBadgeSetting === 'object' && !Array.isArray(globalBadgeSetting)
    ? globalBadgeSetting as Record<string, unknown> : {};
  const globalBadgeId = String(globalBadgeObj['asset_id'] ?? '');
  const globalBadgeUrl = typeof globalBadgeObj['url'] === 'string' ? String(globalBadgeObj['url']) : '';
  const globalBadgeMime = typeof globalBadgeObj['mime'] === 'string' ? String(globalBadgeObj['mime']) : '';
  const globalIdBadge = globalBadgeId
    ? assets.find(a => (a.id === globalBadgeId || a.asset_key === globalBadgeId) && a.url)
    : undefined;
  const resolvedGlobalBadgeUrl = globalIdBadge?.url || globalBadgeUrl;
  return (
    <span className="inline-flex max-w-full items-center gap-1" dir="ltr">
      {resolvedGlobalBadgeUrl
        ? <img src={resolvedGlobalBadgeUrl} alt="شارة ID العامة" title="شارة ID العامة" className="h-[22px] w-[22px] shrink-0 object-contain" data-id-badge="global" />
        : vipSidAsset?.url && <img src={vipSidAsset.url} alt="شارة ID المميز" title="شارة ID المميز" className="h-[22px] w-[22px] shrink-0 object-contain" data-id-badge="vip" />}
      <span className={`id-glass relative isolate inline-flex h-[22px] items-center gap-1 overflow-hidden rounded-full pe-2 ps-1 text-[11px] font-black leading-none tracking-wide ${sid ? `sid-${sidTone(sid) || 'blue'}` : ''} ${frameAsset?.url ? 'id-with-frame' : ''} ${className}`} style={style} title={sid ? "ID مميز" : "ID"}>
        {frameAsset?.url && <Media src={frameAsset.url} mime={frameAsset.mime ?? ''} alt="" className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover opacity-90" />}
        <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,.9)]">{value}</span>
      </span>
    </span>
  );
}

export function RoleBadge({ role, className = "h-4 w-4" }: { role: Role; className?: string }) {
  if (role === "member") return null;
  return <img src={roleImg[role]} loading="lazy" fetchPriority="auto" decoding="async" alt={role === "owner" ? "مالك" : "مشرف"} className={className} onError={(e)=>{const el=e.currentTarget;if(el.dataset['fallback']!=="1"){el.dataset['fallback']="1";el.src=icons.badge;}else{el.style.visibility="hidden";}}} />;
}

/** Level badge — restore the original individual artwork for every level number. */
export function LevelChip({ level }: { level: number }) {
  const catalog=useCloudStateSlice('catalog');
  const assets=useCloudStateSlice('assets');
  const settings=useCloudStateSlice('settings');
  const lv=Math.min(100,Math.max(1,level));
  const custom=catalog.find(c=>c.kind==='level'&&c.rank===lv&&c.enabled);
  const levelArtRaw=settings.find(s=>s.key==='level_art')?.value;
  const levelArt=levelArtRaw&&typeof levelArtRaw==='object'&&!Array.isArray(levelArtRaw)?levelArtRaw as Record<string,unknown>:{};
  const selectedId=String(levelArt[String(lv)]??'');
  const selected=selectedId?assets.find(a=>a.id===selectedId&&a.url):undefined;
  const original=assets.find(a=>a.asset_key===`project/roles/levels/${lv}.webp`)?.url;
  const tier=Math.min(5,Math.floor((lv-1)/20));
  return <span className={`rank-pill lv-t${tier} inline-flex h-[18px] shrink-0 items-center ps-[22px] pe-1.5`} dir="ltr" title={`المستوى ${lv}`}>
    <img src={selected?.url || custom?.url || original || icons.level} loading="eager" fetchPriority="high" decoding="sync" alt={`المستوى ${lv}`} className="rank-pill-icon" onError={e=>{const el=e.currentTarget;if(el.dataset['fallback']!=='1'){el.dataset['fallback']='1';el.src=icons.level;}else{el.style.visibility='hidden';}}}/>
    <b className="text-[10px] font-black leading-none">Lv.{lv}</b>
  </span>;
}
/** VIP badge — restore the original numbered VIP artwork and color tiers. */
/** Active VIP membership badge using the newly isolated VIP artwork and admin-selected tier asset. */
export function VipChip({ vip, uid }: { vip: number; uid?: string }) {
  const profiles=useCloudStateSlice('profiles');
  const currentProfile=useCloudStateSlice('profile');
  // Daily rewards pass an explicit tier; never substitute the signed-in user's VIP.
  const profile = uid === 'me' ? currentProfile : uid ? profiles.find(row => String(row.uid) === uid || row.id === uid || row.special_id === uid) : undefined;
  const level = Math.min(6,Math.max(0,Number(profile ? profile.vip : vip)));
  if (level <= 0) return null;
  const active = profile ? (!profile.vip_until || Date.parse(profile.vip_until) > Date.now()) : true;
  if (!active) return null;
  // Use the numbered artwork for this exact tier. Admin tier overrides were
  // pointing multiple tiers at the VIP6 image, so do not reuse that shared asset.
  const titleUrl = `/vip-new/vip${level}/title.webp`;
  return <span title={`VIP ${level}`} aria-label={`VIP ${level}`} dir="ltr" className="inline-flex h-[20px] max-w-[76px] shrink-0 items-center">
    <Media src={titleUrl} alt={`لقب VIP ${level}`} className="h-[20px] max-w-[76px] object-contain" />
  </span>;
}
/** Badges the user owns (bought or sent by the administration), shown in one tidy row under the ID. */
export function UserBadges({userId,align='center',size=26,nowrap=false}:{userId:string;align?:'center'|'start';size?:number;nowrap?:boolean}) {
  const catalog=useCloudStateSlice('catalog');
  const items=useCloudStateSlice('items');
  const owned=new Set(items.filter(i=>i.user_id===userId).map(i=>i.catalog_id));
  const list=catalog.filter(c=>c.kind==='badge'&&c.enabled&&c.url&&owned.has(c.id));
  if(!userId||!list.length)return null;
  return <div className={`mt-1.5 flex max-w-full items-center gap-1.5 ${nowrap?'w-max flex-nowrap': 'flex-wrap'} ${align==='center'?'justify-center':'justify-start'}`}>{list.map(c=><span key={c.id} title={c.name} className="grid shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-950/60 bg-white/95 px-1 shadow-[0_1px_5px_rgba(0,0,0,.55)]" style={{height:size+6,['--bh' as string]:`${size}px`}}><Media src={c.url} mime={c.mime} alt={c.name} className="h-[var(--bh)] w-auto max-w-[76px] object-contain"/></span>)}</div>;
}
export function GenderChip({ g }: { g: "m" | "f" }) {
  return <span className={`rounded-full px-1.5 text-[9.5px] font-bold leading-4 ${g === "m" ? "bg-primary text-primary-foreground" : "bg-badge text-primary-foreground"}`}>{g === "m" ? "♂" : "♀"}</span>;
}

/** Android bottom sheet. */
export function Sheet({ open, onClose, children, dark, title, transparent = false }: { open: boolean; onClose: () => void; children: ReactNode; dark?: boolean; title?: string; transparent?: boolean }) {
  const close=useRef(onClose); close.current=onClose;
  useEffect(()=>open?pushBack(()=>close.current()):undefined,[open]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-[60] mx-auto flex max-w-[440px] flex-col justify-end ${transparent ? "bg-transparent" : "sheet-backdrop"}`} onClick={onClose}>
      <div className={`sheet-up max-h-[85%] overflow-y-auto rounded-t-[20px] ${transparent ? "bg-transparent pb-0 text-night-foreground shadow-none backdrop-blur-0" : `pb-4 ${dark ? "sheet-dark text-night-foreground" : "bg-popover text-foreground"}`}`} onClick={(e) => e.stopPropagation()}>
        {!transparent && <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-muted-foreground/30" />}
        {title && (
          <div className="flex items-center justify-between px-4 pb-1 pt-2">
            <p className="text-[14px] font-extrabold">{title}</p>
            <button onClick={onClose} aria-label="إغلاق" className="grid h-7 w-7 place-items-center rounded-full opacity-60"><X className="h-4 w-4" /></button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Android-style action list inside a sheet. */
export function ActionList({ items, onClose }: { items: { label: string; danger?: boolean; onClick: () => void }[]; onClose: () => void }) {
  return (
    <div className="px-3 pt-2">
      <div className="overflow-hidden rounded-2xl bg-secondary">
        {items.map((it) => (
          <button key={it.label} onClick={() => { it.onClick(); onClose(); }} className={`press block w-full border-b border-border/60 py-3 text-center text-[14px] font-bold last:border-0 ${it.danger ? "text-destructive" : "text-navy"}`}>{it.label}</button>
        ))}
      </div>
      <button onClick={onClose} className="press mt-2 block w-full rounded-2xl bg-secondary py-3 text-center text-[14px] font-bold text-muted-foreground">إلغاء</button>
    </div>
  );
}
