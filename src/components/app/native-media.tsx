import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { useEffect, useId, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type ReactNode } from "react";

type NativeMediaEvent = {
  id: string;
  event: "ready" | "ended" | "replay" | "timeUpdate" | "error";
  currentTime?: number;
  duration?: number;
  playbackRate?: number;
  intrinsicWidth?: number;
  intrinsicHeight?: number;
  message?: string;
};

type NativeMediaPlugin = {
  attach(options: {
    id: string; src: string; mime: string; kind: "video" | "image" | "gif" | "svga";
    loop: boolean; controls: boolean; muted: boolean; playbackRate: number;
    introSkipSeconds: number; repeatCount: number; transparentColor: string; colorTolerance: number; scaleMode: "contain" | "cover" | "fill"; clipShape: "none" | "circle" | "roundRect"; cornerRadius: number; saturation: number; zIndex: number;
    x: number; y: number; width: number; height: number; visible: boolean;
  }): Promise<void>;
  syncBounds(options: { items: Array<{
    id: string; x: number; y: number; width: number; height: number; visible: boolean;
    clipLeft: number; clipTop: number; clipRight: number; clipBottom: number; alpha: number; zIndex: number;
  }> }): Promise<void>;
  setPlayback(options: { id: string; action: "play" | "pause" | "stop" }): Promise<void>;
  seek(options: { id: string; seconds: number }): Promise<void>;
  setRate(options: { id: string; rate: number }): Promise<void>;
  detach(options: { id: string }): Promise<void>;
  addListener(eventName: "mediaEvent", listener: (event: NativeMediaEvent) => void): Promise<PluginListenerHandle>;
};

const NativeMedia = registerPlugin<NativeMediaPlugin>("NativeMedia");
const activeTargets = new Map<string, HTMLElement>();
const lastBoundsKeys = new Map<string, string>();
let syncFrame = 0;
let lastSync = 0;
let syncPending = false;

function intersect(a: DOMRect, b: DOMRect) {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function collectBounds(id: string, element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  let clip = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
  let alpha = 1;
  let zIndex = 0;
  let hasZIndex = false;
  let ancestor: HTMLElement | null = element;
  let visible = element.isConnected && rect.width > 0.5 && rect.height > 0.5;
  while (ancestor && visible) {
    const style = getComputedStyle(ancestor);
    if (style.display === "none" || style.visibility === "hidden") visible = false;
    const ownZ = style.zIndex === "auto" ? 0 : Number(style.zIndex);
    if (!hasZIndex && style.zIndex !== "auto" && Number.isFinite(ownZ)) { zIndex = ownZ; hasZIndex = true; }
    const opacity = Number(style.opacity);
    if (Number.isFinite(opacity)) alpha *= opacity;
    if (ancestor !== element && /(hidden|clip|scroll|auto)/.test(style.overflow + style.overflowX + style.overflowY)) {
      const parentRect = ancestor.getBoundingClientRect();
      clip = intersect(clip as DOMRect, parentRect);
    }
    ancestor = ancestor.parentElement;
  }
  const viewport = window.visualViewport;
  const viewportRect = new DOMRect(
    viewport?.offsetLeft ?? 0,
    viewport?.offsetTop ?? 0,
    viewport?.width ?? window.innerWidth,
    viewport?.height ?? window.innerHeight,
  );
  clip = intersect(clip as DOMRect, viewportRect);
  const visibleRect = clip.width > 0.5 && clip.height > 0.5;
  visible = visible && visibleRect && alpha > 0.001;
  return {
    id, x: rect.left, y: rect.top, width: rect.width, height: rect.height, visible,
    clipLeft: Math.max(0, clip.left - rect.left),
    clipTop: Math.max(0, clip.top - rect.top),
    clipRight: Math.max(0, rect.right - clip.right),
    clipBottom: Math.max(0, rect.bottom - clip.bottom),
    alpha: Math.max(0, Math.min(1, alpha)),
    zIndex,
  };
}


function inferAncestorClip(element: HTMLElement) {
  let ancestor = element.parentElement;
  while (ancestor) {
    const style = getComputedStyle(ancestor);
    if (/(hidden|clip)/.test(style.overflow + style.overflowX + style.overflowY)) {
      const radiusText = style.borderTopLeftRadius;
      const radius = Number.parseFloat(radiusText) || 0;
      if (radiusText.includes("%") && radius >= 40) return { shape: "circle" as const, radius: 0 };
      if (radius > 0) return { shape: "roundRect" as const, radius };
    }
    ancestor = ancestor.parentElement;
  }
  return { shape: "none" as const, radius: 0 };
}

function hasHigherOverlappingSibling(element: HTMLElement) {
  const mediaRect = element.getBoundingClientRect();
  let node: HTMLElement | null = element;
  while (node?.parentElement) {
    const ownStyle = getComputedStyle(node);
    const ownZ = ownStyle.zIndex === "auto" ? 0 : Number(ownStyle.zIndex) || 0;
    const siblings: Element[] = Array.from(node.parentElement.children);
    const nodeIndex = siblings.indexOf(node);
    for (const sibling of siblings) {
      if (!(sibling instanceof HTMLElement) || sibling === node) continue;
      if (sibling.querySelector("[data-native-media-kind]")) continue;
      const style = getComputedStyle(sibling);
      const z = style.zIndex === "auto" ? 0 : Number(style.zIndex) || 0;
      const siblingIndex = siblings.indexOf(sibling);
      const paintsAbove = z > ownZ || (z === ownZ && siblingIndex > nodeIndex);
      if (!paintsAbove || style.display === "none" || style.visibility === "hidden" || Number(style.opacity) <= 0) continue;
      const rect = sibling.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 &&
          rect.left < mediaRect.right && rect.right > mediaRect.left &&
          rect.top < mediaRect.bottom && rect.bottom > mediaRect.top) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function syncLoop(now: number) {
  if (now - lastSync >= 33 && !syncPending && activeTargets.size) {
    lastSync = now;
    const items = Array.from(activeTargets, ([id, element]) => collectBounds(id, element)).filter(item => {
      const key = [item.x, item.y, item.width, item.height, item.visible, item.clipLeft, item.clipTop, item.clipRight, item.clipBottom, item.alpha, item.zIndex].map(value => typeof value === "number" ? Math.round(value * 2) / 2 : value).join("|");
      if (lastBoundsKeys.get(item.id) === key) return false;
      lastBoundsKeys.set(item.id, key);
      return true;
    });
    if (!items.length) {
      if (activeTargets.size) syncFrame = requestAnimationFrame(syncLoop);
      else syncFrame = 0;
      return;
    }
    syncPending = true;
    void NativeMedia.syncBounds({ items }).catch(error => {
      console.warn("[native-media] bounds sync failed", error);
    }).finally(() => { syncPending = false; });
  }
  if (activeTargets.size) syncFrame = requestAnimationFrame(syncLoop);
  else syncFrame = 0;
}

function registerTarget(id: string, element: HTMLElement) {
  activeTargets.set(id, element);
  lastBoundsKeys.delete(id);
  if (!syncFrame) syncFrame = requestAnimationFrame(syncLoop);
  return () => {
    activeTargets.delete(id);
    lastBoundsKeys.delete(id);
    if (!activeTargets.size && syncFrame) {
      cancelAnimationFrame(syncFrame);
      syncFrame = 0;
    }
  };
}

export type NativeVideoClock = HTMLVideoElement;

/** A native Android media surface aligned to the existing DOM layout box. */
export function NativeMediaLayer({
  src, mime = "", kind, className, loop, controls, muted, playbackRate, introSkipSeconds, repeatCount,
  onEnded, onReplay, onReady, fallback, transparentColor, colorTolerance, clipShape = "none", cornerRadius, lazy = false, style, alt, title,
}: {
  src: string;
  mime?: string | null | undefined;
  kind: "video" | "image" | "gif" | "svga";
  className: string;
  loop: boolean;
  controls: boolean;
  muted: boolean;
  playbackRate: number;
  introSkipSeconds: number;
  repeatCount: number;
  onEnded?: (() => void) | undefined;
  onReplay?: (() => void) | undefined;
  onReady?: ((video?: HTMLVideoElement) => void) | undefined;
  fallback: ReactNode;
  transparentColor?: string | null | undefined;
  colorTolerance: number;
  clipShape?: "none" | "circle" | "roundRect" | undefined;
  cornerRadius?: number | undefined;
  lazy?: boolean;
  style?: CSSProperties | undefined;
  alt?: string | undefined;
  title?: string | undefined;
}) {
  const [nativeFailed, setNativeFailed] = useState(false);
  const inferredClipShape = clipShape !== "none" ? clipShape : className.includes("rounded-full") ? "circle" : /(?:^|\s)rounded-(?:sm|md|lg|xl|2xl|3xl|4xl|\[\d+px\])(?:\s|$)/.test(className) ? "roundRect" : "none";
  const roundedMatch = /rounded-\[(\d+)px\]/.exec(className);
  const grayscaleMatch = /grayscale-\[(\d+)%\]/.exec(className);
  const saturation = grayscaleMatch ? Math.max(0, 1 - Number(grayscaleMatch[1]) / 100) : /(?:^|\s)grayscale(?:\s|$)/.test(className) ? 0 : 1;
  const inferredCornerRadius = cornerRadius ?? (roundedMatch ? Number(roundedMatch[1]) : className.includes("rounded-4xl") ? 32 : className.includes("rounded-3xl") ? 24 : className.includes("rounded-2xl") ? 16 : className.includes("rounded-xl") ? 12 : className.includes("rounded-lg") ? 8 : className.includes("rounded-md") ? 6 : className.includes("rounded-sm") ? 2 : className.includes("rounded") ? 4 : 0);

  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const readySent = useRef(false);
  const generatedId = useId();
  const id = useRef("vox-native-" + generatedId.replace(/[^a-zA-Z0-9_-]/g, ""));
  const elementRef = useRef<HTMLSpanElement>(null);
  const callbackRef = useRef({ onEnded, onReplay, onReady });
  const clockRef = useRef({ currentTime: 0, duration: 0, playbackRate });
  callbackRef.current = { onEnded, onReplay, onReady };
  clockRef.current.playbackRate = playbackRate;

  useEffect(() => {
    if (!lazy) {
      setShouldLoad(true);
      return;
    }
    const element = elementRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }
    setShouldLoad(false);
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setShouldLoad(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [lazy, src]);

  useEffect(() => {
    if (Capacitor.getPlatform() !== "android" || nativeFailed || !shouldLoad) return;
    const element = elementRef.current;
    if (!element) return;
    let alive = true;
    readySent.current = false;
    setNativeFailed(false);
    element.style.removeProperty("aspect-ratio");
    element.style.removeProperty("width");
    element.style.removeProperty("height");
    let listener: PluginListenerHandle | undefined;
    let removeTarget: (() => void) | undefined;
    const nativeId = id.current;
    if (hasHigherOverlappingSibling(element)) {
      setNativeFailed(true);
      return;
    }
    const clock = Object.defineProperties({}, {
      currentTime: { enumerable: true, get: () => clockRef.current.currentTime },
      duration: { enumerable: true, get: () => clockRef.current.duration },
      playbackRate: { enumerable: true, get: () => clockRef.current.playbackRate },
      paused: { enumerable: true, get: () => false },
    }) as HTMLVideoElement;

    void (async () => {
      try {
        listener = await NativeMedia.addListener("mediaEvent", event => {
          if (!alive || event.id !== nativeId) return;
          if (typeof event.currentTime === "number") clockRef.current.currentTime = event.currentTime;
          if (typeof event.duration === "number") clockRef.current.duration = event.duration;
          if (typeof event.playbackRate === "number") clockRef.current.playbackRate = event.playbackRate;
          if (event.event === "ready") {
            readySent.current = true;
            // A native span has no intrinsic dimensions like the original img/video.
            // Recreate only the browser's natural-size behavior when CSS leaves
            // both dimensions automatic; never override explicit layout dimensions.
            if ((event.intrinsicWidth ?? 0) > 0 && (event.intrinsicHeight ?? 0) > 0) {
              const computed = getComputedStyle(element);
              const widthAuto = computed.width === "0px" || computed.width === "auto";
              const heightAuto = computed.height === "0px" || computed.height === "auto";
              if (widthAuto && heightAuto) {
                element.style.width = String(event.intrinsicWidth) + "px";
                element.style.height = String(event.intrinsicHeight) + "px";
              } else if (widthAuto || heightAuto) {
                element.style.aspectRatio = String(event.intrinsicWidth) + " / " + String(event.intrinsicHeight);
              }
            }
            callbackRef.current.onReady?.(kind === "video" ? clock : undefined);
          }
          else if (event.event === "ended") callbackRef.current.onEnded?.();
          else if (event.event === "replay") callbackRef.current.onReplay?.();
          else if (event.event === "error") { console.error("[native-media] renderer error:", event.message); if (!readySent.current) setNativeFailed(true); }
        });
        const bounds = collectBounds(nativeId, element);
        if (bounds.zIndex < 0) { setNativeFailed(true); return; }
        const ancestorClip = inferAncestorClip(element);
        const finalClipShape = inferredClipShape !== "none" ? inferredClipShape : ancestorClip.shape;
        const finalCornerRadius = inferredCornerRadius > 0 ? inferredCornerRadius : ancestorClip.radius;
        await NativeMedia.attach({
          id: nativeId, src, mime: mime ?? "", kind, loop, controls, muted, playbackRate, introSkipSeconds, repeatCount,
          x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, visible: bounds.visible,
          transparentColor: transparentColor ?? "", colorTolerance,
          scaleMode: className.includes("object-cover") ? "cover" : className.includes("object-fill") ? "fill" : "contain",
          clipShape: finalClipShape,
          cornerRadius: finalCornerRadius,
          saturation,
          zIndex: bounds.zIndex,
        });
        if (!alive) {
          await NativeMedia.detach({ id: nativeId });
          return;
        }
        removeTarget = registerTarget(nativeId, element);
      } catch (error) {
        console.error("[native-media] native renderer unavailable; using the compatible fallback", error);
        if (alive) setNativeFailed(true);
      }
    })();

    return () => {
      alive = false;
      removeTarget?.();
      void listener?.remove();
      void NativeMedia.detach({ id: nativeId });
    };
  }, [src, kind, loop, controls, muted, playbackRate, introSkipSeconds, repeatCount, transparentColor, colorTolerance, clipShape, cornerRadius, className, nativeFailed, shouldLoad]);

  if (Capacitor.getPlatform() !== "android" || nativeFailed) return <>{fallback}</>;
  return (
    <span
      ref={elementRef}
      className={kind === "video"
        ? `${/(?:^|\\s)(?:absolute|fixed|relative|sticky|static)(?:\\s|$)/.test(className) ? "" : "relative"} block ${className}`
        : `block ${className}`}
      style={style}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      title={title}
      data-native-media-kind={kind}
    />
  );
}


export type NativeImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  mime?: string | null;
  clipShape?: "none" | "circle" | "roundRect";
  cornerRadius?: number;
};

export function NativeImage({
  src, mime: _mime, alt = "", className = "", style, loading = "eager", onError, title, width, height, ...rest
}: NativeImageProps) {
  return <img src={src} alt={alt} className={className} style={{
    ...style,
    ...(width !== undefined && style?.width === undefined ? { width } : {}),
    ...(height !== undefined && style?.height === undefined ? { height } : {}),
  }} loading={loading} decoding="async" onError={onError} title={title} width={width} height={height} {...rest} />;
}: NativeImageProps) {
  const nativeStyle: CSSProperties = {
    ...style,
    ...(width !== undefined && style?.width === undefined ? { width } : {}),
    ...(height !== undefined && style?.height === undefined ? { height } : {}),
  };
  const fallback = <img src={src} alt={alt} className={className} style={nativeStyle} loading={loading} onError={onError} title={title} width={width} height={height} {...rest} />;
  return (
    <NativeMediaLayer
      src={src}
      mime={mime}
      kind={(mime ?? "").toLowerCase().includes("gif") || (src.split("?")[0]?.toLowerCase().endsWith(".gif") ?? false) ? "gif" : "image"}
      className={className}
      style={nativeStyle}
      alt={alt}
      title={title}
      loop={true}
      controls={false}
      muted={true}
      playbackRate={1}
      introSkipSeconds={0}
      repeatCount={1}
      colorTolerance={18}
      clipShape={clipShape}
      cornerRadius={cornerRadius}
      lazy={loading === "lazy"}
      fallback={fallback}
    />
  );
}
