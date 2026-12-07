import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { VipChip } from "./ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Search, AudioLines, X, Activity, Wifi } from "lucide-react";
import { images, roomById, roomExists, ui, appName, type Room } from "./data";
import { RoomView } from "./RoomView";
import { setActiveRoom, useActiveRoom, useAuth } from "./session";
import { addStat, profileAvatar, useProfile } from "./profile";
import { useCloud, cloudAction } from './cloud';
import { requiresUpdate } from './control-rules';
import { Button } from '@/components/ui/button';
import { DailyCard } from './DailyCard';
import { SplashAd } from './SplashAd';
import { backStep, hasBack, popBack } from './back';
import { unreadByKind, useInboxRead } from './inbox';
import { toast } from './toast';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

function PerformanceHud() {
  const [fps, setFps] = useState(0);
  const [network, setNetwork] = useState<{ type: string; downlink: number | null; rtt: number | null }>({ type: '', downlink: null, rtt: null });
  const [compact, setCompact] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const collapse = window.setTimeout(() => setCompact(true), 3000);
    return () => window.clearTimeout(collapse);
  }, []);
  useEffect(() => {
    type ConnectionInfo = EventTarget & { effectiveType?: string; downlink?: number; rtt?: number };
    const connection = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
    const readNetwork = () => setNetwork({
      type: String(connection?.effectiveType ?? ''),
      downlink: Number.isFinite(connection?.downlink) ? Number(connection?.downlink) : null,
      rtt: Number.isFinite(connection?.rtt) ? Number(connection?.rtt) : null,
    });
    readNetwork();
    connection?.addEventListener?.('change', readNetwork);
    let count = 0, last = 0, raf = 0, active = true;
    const tick = (now: number) => {
      if (!active) return;
      count++;
      if (!last) last = now;
      if (now - last >= 1000) {
        setFps(Math.max(0, Math.min(240, Math.round(count * 1000 / (now - last)))));
        count = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (raf) cancelAnimationFrame(raf); count = 0; last = 0; raf = requestAnimationFrame(tick); };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') start();
      else { cancelAnimationFrame(raf); raf = 0; }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false; cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      connection?.removeEventListener?.('change', readNetwork);
    };
  }, []);
  const networkLabel = network.downlink !== null
    ? network.downlink.toLocaleString('en', { maximumFractionDigits: 1 }) + ' Mbps'
    : network.type ? network.type.toUpperCase() : '--';
  const details = expanded || !compact;
  return (
    <div dir="ltr" className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+5px)] z-[95] -translate-x-1/2">
      {details ? (
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#101a35]/90 px-3 py-1.5 text-[10px] font-black text-white shadow-lg backdrop-blur-md">
          <span className="flex items-center gap-1"><Activity className="h-3.5 w-3.5 text-emerald-300" /><span className="text-white/65">FPS</span><b className={fps < 30 ? 'text-amber-300' : 'text-emerald-300'}>{fps}</b></span>
          <span className="h-3 w-px bg-white/20" />
          <span className="flex items-center gap-1"><Wifi className="h-3.5 w-3.5 text-sky-300" /><span className="text-white/65">NET</span><b>{networkLabel}</b></span>
          <span className="h-3 w-px bg-white/20" />
          <span className="text-white/75">RTT <b className="text-white">{network.rtt === null ? '--' : network.rtt + ' ms'}</b></span>
          {compact && <button type="button" onClick={() => setExpanded(false)} aria-label="تصغير مؤشر الأداء" className="ml-1 grid h-5 w-5 place-items-center rounded-full bg-white/10 text-white">×</button>}
        </div>
      ) : (
        <button type="button" onClick={() => setExpanded(true)} aria-label="فتح بيانات الأداء" title="فتح بيانات الأداء"
          className="pointer-events-auto grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-[#101a35]/90 text-[10px] font-black text-emerald-300 shadow-lg backdrop-blur-md">
          {fps}<span className="sr-only"> FPS</span>
        </button>
      )}
    </div>
  );
}

export function IceHeader({ children, tall = false }: { children: ReactNode; tall?: boolean }) {
  return (
    <div className="relative">
      <img src={images.ice} alt="" className={`absolute inset-x-0 top-0 -z-10 w-full object-cover object-top ${tall ? "h-52" : "h-36"}`} />
      <div className={`absolute inset-x-0 top-0 -z-10 bg-gradient-to-b from-transparent via-background/10 to-background ${tall ? "h-52" : "h-36"}`} />
      <div className="relative px-3.5 pt-4">{children}</div>
    </div>
  );
}

export function SubHeader({ title, dark = false, transparent = false, right }: { title: string; dark?: boolean; transparent?: boolean; right?: ReactNode }) {
  const r = useRouter();
  const nav = useNavigate();
  const goBack = () => {
    if (r.history.canGoBack()) r.history.back();
    else void nav({ to: "/", replace: true });
  };
  return (
    <div className={`sticky top-0 z-30 flex h-12 items-center gap-1 px-2 ${transparent ? "bg-transparent text-navy" : dark ? "bg-night/70 text-night-foreground backdrop-blur-md" : "bg-background/85 text-navy backdrop-blur-md"}`}>
      <button type="button" onClick={goBack} aria-label="رجوع" className="press grid h-9 w-9 place-items-center rounded-full"><ChevronRight className="h-6 w-6" /></button>
      <h1 className="flex-1 text-[17px] font-extrabold">{title}</h1>
      {right}
    </div>
  );
}

export function Badge({ n, className = "" }: { n: number; className?: string }) {
  return <span className={`absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-secondary bg-badge px-1 text-[10px] font-bold leading-none text-primary-foreground ${className}`}>{n}</span>;
}

export function Coin({ n, gem = false, className = "" }: { n: number | string; gem?: boolean; className?: string }) {
  return <span className={`inline-flex items-center gap-1 font-bold ${className}`}><img src={gem ? ui.gem : ui.coin} alt="" className="h-4 w-4" />{typeof n === "number" ? n.toLocaleString("en") : n}</span>;
}

const MAIN = ["/", "/mine", "/events", "/messages", "/me"];

export function AppShell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [installedAppVersion, setInstalledAppVersion] = useState<string | null>(Capacitor.isNativePlatform() ? null : "3.0.4");
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    void CapacitorApp.getInfo()
      .then(info => { if (active && info.version) setInstalledAppVersion(info.version); })
      .catch(() => { if (active) setInstalledAppVersion('0'); });
    return () => { active = false; };
  }, []);
  const nav = useNavigate();
  const auth = useAuth();
  const profile = useProfile();
  const {data:cloud}=useCloud();
  useEffect(() => {
    const row = cloud?.settings?.find((item: { key?: string }) => item.key === 'app_typography');
    const cfg = row?.value && typeof row.value === 'object' && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    const fontId = typeof cfg['font_asset_id'] === 'string' ? cfg['font_asset_id'] : '';
    const fontAsset = fontId ? cloud?.assets?.find((asset: { id: string; url?: string; mime?: string | null }) => asset.id === fontId) : undefined;
    const root = document.documentElement;
    const body = document.body;
    const size = Math.max(12, Math.min(18, Number(cfg['font_size'] ?? 13.5) || 13.5));
    const weight = Math.max(400, Math.min(900, Number(cfg['font_weight'] ?? 600) || 600));
    const style = cfg['font_style'] === 'italic' ? 'italic' : 'normal';
    const decoration = String(cfg['decoration'] ?? 'soft');
    root.style.setProperty('--font-sans', fontAsset?.url ? '"VoxAdminFont", "Cairo", system-ui, sans-serif' : '"Cairo", system-ui, sans-serif');
    body.style.fontSize = size + 'px';
    body.style.fontWeight = String(weight);
    body.style.fontStyle = style;
    body.style.textShadow = decoration === 'glow' ? '0 0 3px currentColor' : decoration === 'soft' ? '0 1px 0 rgba(0,0,0,.08)' : 'none';
    let styleTag = document.getElementById('vox-admin-font') as HTMLStyleElement | null;
    if (fontAsset?.url) {
      if (!styleTag) { styleTag = document.createElement('style'); styleTag.id = 'vox-admin-font'; document.head.appendChild(styleTag); }
      const mime = String(fontAsset.mime ?? '');
      const format = mime.includes('woff2') ? 'woff2' : mime.includes('woff') ? 'woff' : mime.includes('opentype') || mime.includes('otf') ? 'opentype' : 'truetype';
      styleTag.textContent = "@font-face{font-family:'VoxAdminFont';src:url('" + fontAsset.url.replace(/'/g, '%27') + "') format('" + format + "');font-display:swap}";
    } else if (styleTag) styleTag.remove();
    return () => {
      root.style.setProperty('--font-sans', '"Cairo", system-ui, sans-serif');
      body.style.fontSize = '';
      body.style.fontWeight = '';
      body.style.fontStyle = '';
      body.style.textShadow = '';
    };
  }, [cloud?.settings, cloud?.assets]);
  const isLogin = path === "/login";
  const isPublic=isLogin;
  const router = useRouter();
  const seen = useInboxRead();
  const routeRoom = /^\/room\/([^/]+)\/?$/.exec(path)?.[1] ?? null;
  const session = useActiveRoom();
  const activeRoom = routeRoom ?? session;
  // Public room links use numeric room_uid; room_controls is keyed by rooms.id (UUID).
  const activeRoomDbId = activeRoom ? roomById(activeRoom)?.dbId : undefined;

  // Block Android/WebView long-press menus, link dragging and accidental copying
  // across the app while keeping editable fields fully usable.
  useEffect(() => {
    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable="true"], .selectable, .copyable');
    const block = (event: Event) => {
      if (!isEditable(event.target)) event.preventDefault();
    };
    document.addEventListener("contextmenu", block, true);
    document.addEventListener("dragstart", block, true);
    document.addEventListener("selectstart", block, true);
    document.addEventListener("copy", block, true);
    return () => {
      document.removeEventListener("contextmenu", block, true);
      document.removeEventListener("dragstart", block, true);
      document.removeEventListener("selectstart", block, true);
      document.removeEventListener("copy", block, true);
    };
  }, []);
  useEffect(() => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wakeLock) lock = await wakeLock.request("screen");
      } catch { /* unsupported WebView: keep normal app behavior */ }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
      else { void lock?.release().catch(() => {}); lock = null; }
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void lock?.release().catch(() => {});
    };
  }, [auth]);
  useEffect(() => { if (routeRoom) setActiveRoom(routeRoom); }, [routeRoom]);
  // device-only sign-in gate (auth is undefined until hydrated)
  useEffect(() => { if (auth === null && !isPublic) void nav({ to: "/login", replace: true }); }, [auth, isPublic, nav]);
  // Keep an authenticated account on its current session: opening the login route must not offer an accidental account switch. Sign out explicitly first.
  useEffect(() => { if (auth && isLogin) void nav({ to: "/", replace: true }); }, [auth, isLogin, nav]);
  // in-app activity time for the host center
  useEffect(() => {
    if (!auth) return;
    void cloudAction('activity',{kind:'app'}).catch(()=>{});
    const t = setInterval(() => { if (document.visibilityState === "visible") {addStat("app", 15);void cloudAction('activity',{kind:'app'}).catch(()=>{});} }, 15000);
    return () => clearInterval(t);
  }, [auth]);
  // Android phone back button: close an open sheet, else go back one page; exit only from home on a second press
  const pathRef = useRef(path); pathRef.current = path;
  useEffect(() => {
    let dead = false; let remove: (() => void) | undefined; let last = 0;
    void (async () => {
      if (!Capacitor.isNativePlatform()) return;
      const handle = await CapacitorApp.addListener("backButton", () => {
        const step = backStep({ hasSheet: hasBack(), path: pathRef.current, canGoBack: router.history.canGoBack(), pressedRecently: Date.now() - last < 2000 });
        if (step === "close") popBack();
        else if (step === "back") router.history.back();
        else if (step === "home") void nav({ to: "/", replace: true });
        else if (step === "exit-hint") { last = Date.now(); toast("اضغط رجوع مرة أخرى للخروج"); }
        else void CapacitorApp.exitApp();
      });
      if (dead) void handle.remove(); else remove = () => void handle.remove();
    })().catch(() => {});
    return () => { dead = true; remove?.(); };
  }, [nav, router]);

  // a room link that points nowhere returns home instead of showing an empty screen
  const missingRoom = !!routeRoom && !!cloud && !roomExists(routeRoom);
  useEffect(() => { if (missingRoom) { setActiveRoom(null); toast("الغرفة غير موجودة"); void nav({ to: "/", replace: true }); } }, [missingRoom, nav]);

  const maintenance=cloud?.settings.find(s=>s.key==='maintenance')?.value;
  const update=cloud?.settings.find(s=>s.key==='update')?.value;
  const m=maintenance&&typeof maintenance==='object'&&!Array.isArray(maintenance)?maintenance:{};
  const u=update&&typeof update==='object'&&!Array.isArray(update)?update:{};
  const updateRequired = installedAppVersion !== null && requiresUpdate(installedAppVersion, String(u['minimum'] ?? '1'), u['forced'] === true);
  const isAdmin = cloud?.roles.includes('admin') === true;
  const blocked=cloud?.profile?.banned||m['enabled']===true||updateRequired;
  // Forced updates must also cover the login route. Previously `!isPublic`
  // let outdated installs bypass the gate by staying on /login.
  const mustUpdate = updateRequired && !isAdmin;
  if(mustUpdate || (blocked&&!isPublic&&!isAdmin))return <div dir="rtl" className="mx-auto flex min-h-screen max-w-[440px] flex-col items-center justify-center gap-4 bg-background px-6 text-center"><img src={ui.castle} alt={appName} className="h-24 w-24 object-contain"/><h1 className="text-xl font-black text-navy">{cloud?.profile?.banned?'الحساب محظور':m['enabled']===true?'التطبيق تحت الصيانة':'تحديث مطلوب'}</h1><p className="text-sm text-muted-foreground">{m['enabled']===true?String(m['message']??'نعود إليك قريبًا'):''}</p>{typeof u['url']==='string'&&/^https:\/\//.test(u['url'])&&m['enabled']!==true&&<Button asChild><a href={u['url']} rel="noopener noreferrer">تحديث التطبيق</a></Button>}</div>;
  if ((auth === null || auth === undefined) && !isPublic) return (
    <div dir="rtl" className="mx-auto flex min-h-screen max-w-[440px] flex-col items-center justify-center gap-3 bg-night px-6 text-center text-white">
      <img src={ui.castle} alt={appName} className="h-20 w-20 animate-pulse object-contain" />
      <p className="text-sm font-bold">جاري تجهيز التطبيق...</p>
      <p className="text-xs text-white/60">يتم استعادة اتصال الحساب</p>
    </div>
  );
  const showNav = MAIN.includes(path);
  const party = path === "/" || path === "/mine" || path === "/events";
  const counts = unreadByKind(cloud?.notifications ?? [], cloud?.profile?.id, seen);
  const unread = counts.notification + counts.official + counts.reward;
  const tabs = [
    { to: "/", label: "حفلة", active: party, img: ui.castle, badge: 0 },
    { to: "/messages", label: "رسالة", active: path === "/messages", img: ui.mail, badge: unread },
    { to: "/me", label: "أنا", active: path === "/me", img: profileAvatar(profile), badge: 0, round: true },
  ];
  return (
    <div dir="rtl" onContextMenu={(event: React.MouseEvent<HTMLDivElement>) => event.preventDefault()} className={`relative isolate mx-auto min-h-screen max-w-[440px] bg-background ${showNav ? "pb-[76px]" : ""}`}>
      <PerformanceHud />

      {children}
      {activeRoom && cloud && roomExists(activeRoom) && !isLogin && !(activeRoomDbId && cloud?.roomControls.some(r=>r.room_id===activeRoomDbId&&r.banned)) && <RoomView key={activeRoom} id={activeRoom} minimized={!routeRoom} />}
      {!routeRoom && session && cloud && roomExists(session) && !isLogin && <MiniRoom id={session} lifted={showNav} />}
      {auth && !isLogin && !routeRoom && <DailyCard />}
      <SplashAd />
      {showNav && (
        <nav className="nav-ice nav-shadow fixed bottom-0 left-1/2 z-40 flex h-[62px] w-full max-w-[440px] -translate-x-1/2 items-end justify-around rounded-t-[22px] pb-1.5 text-primary-foreground">
          {tabs.map((t) => (
            <Link key={t.to} to={t.to} replace className="relative flex w-20 flex-col items-center">
              <span className={`relative grid place-items-center rounded-full transition-all duration-200 ${t.active ? "-mt-5 h-[50px] w-[50px] gold-bg shadow-lg ring-2 ring-secondary" : "h-9 w-9 opacity-75 grayscale-[35%]"}`}>
                <img src={t.img} alt="" className={t.round ? `rounded-full object-cover ${t.active ? "h-[42px] w-[42px]" : "h-8 w-8 border border-secondary"}` : t.active ? "h-9 w-9" : "h-8 w-8"} />
                {t.badge > 0 && <Badge n={Math.min(99, t.badge)} />}
              </span>
              <span className={`mt-0.5 text-[11px] font-bold ${t.active ? "" : "opacity-75"}`}>{t.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

export function PartyTabs({ active }: { active: "mine" | "party" | "events" }) {
  const items = [
    { k: "mine", to: "/mine", l: "ملكي" },
    { k: "party", to: "/", l: "حفلات" },
    { k: "events", to: "/events", l: "فعالية" },
  ] as const;
  return (
    <div className="flex h-11 items-center justify-between">
      <div className="flex items-end gap-5">
        {items.map((i) => (
          <Link key={i.k} to={i.to} replace className={`relative pb-1.5 leading-none transition-all ${active === i.k ? "text-[22px] font-black text-navy" : "text-[15px] font-bold text-navy/55"}`}>
            {i.l}
            {active === i.k && <span className="absolute -bottom-0.5 right-1/2 h-[3px] w-5 translate-x-1/2 rounded-full bg-navy" />}
          </Link>
        ))}
      </div>
      <Link to="/search" aria-label="بحث" className="press grid h-9 w-9 place-items-center rounded-full gold-bg text-navy shadow-md ring-2 ring-secondary/80"><Search className="h-[18px] w-[18px]" strokeWidth={2.6} /></Link>
    </div>
  );
}

export function RoomCard({ r }: { r: Room }) {
  const profile = useProfile();
  const {data}=useCloud();
  const control=data?.roomControls.find(c=>c.room_id===r.dbId);
  const frame=control?.frame_id ? data?.assets.find(c=>c.id===control.frame_id&&c.is_active) : undefined;
  if(control?.banned)return null;
  const ov = profile.roomMedia[r.id];
  const cover = ov?.cover || r.img;
  const title = ov?.name || r.name;
  return (
    <Link to="/room/$id" params={{ id: r.id }} className="room-card-pro press flex items-center gap-3.5 p-2.5">
      <div className="relative shrink-0">
        <img src={cover || images.room} alt={title} className="h-[76px] w-[76px] rounded-2xl object-cover shadow-sm" onError={(e) => { if (e.currentTarget.dataset['fallback'] !== "1") { e.currentTarget.dataset['fallback'] = "1"; e.currentTarget.src = images.room; } }} />
        {frame?.url&&<img src={frame.url} alt="إطار الغرفة" className="pointer-events-none absolute -inset-2 h-[92px] w-[92px] max-w-none object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }}/>}
        <span className="absolute bottom-1 right-1 rounded-md bg-night/70 px-1.5 py-px text-[9px] font-bold text-night-foreground backdrop-blur-sm">{r.tag}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5 py-0.5">
        <h3 className="truncate text-[15.5px] font-black leading-tight text-navy">{title}</h3>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[15px] leading-none">{r.flag}</span>
            {r.vip > 0 && <VipChip vip={r.vip} uid={r.ownerId || r.hostId} />}
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[12.5px] font-extrabold text-primary">
            <AudioLines className="h-3.5 w-3.5" />{r.online}
          </span>
        </div>
      </div>
    </Link>
  );
}

/** Floating circle for a minimized room; tap to return, × to leave. */
function MiniRoom({ id, lifted }: { id: string; lifted: boolean }) {
  const room = roomById(id);
  const profile = useProfile();
  const cover = profile.roomMedia[id]?.cover || room.img;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);
  const movedClick = useRef(false);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 6) d.moved = true;
      if (d.moved) setPos({ x: Math.max(8, Math.min(window.innerWidth - 68, e.clientX - d.dx)), y: Math.max(8, Math.min(window.innerHeight - 76, e.clientY - d.dy)) });
    };
    const onUp = () => {
      if (drag.current?.moved) movedClick.current = true;
      drag.current = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onUp); };
  }, []);
  const style = pos ? { left: pos.x, top: pos.y } : { left: "max(12px, calc(50% - 208px))", ...(lifted ? { bottom: 78 } : { bottom: 20 }) };
  return (
    <div className="fade-up fixed z-[45] touch-none select-none" style={style}>
      <div
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, startX: e.clientX, startY: e.clientY, moved: false };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onClickCapture={(e) => {
          if (movedClick.current) { e.preventDefault(); e.stopPropagation(); movedClick.current = false; }
        }}
        aria-label="تحريك الغرفة المصغرة"
        className="cursor-grab touch-none active:cursor-grabbing"
      >
        <Link to="/room/$id" params={{ id }} aria-label={`العودة إلى ${room.name}`} className="mini-room press relative block h-14 w-14 rounded-full">
          <img src={cover} alt="" className="mini-spin h-full w-full rounded-full object-cover" />
          <span className="absolute inset-x-0 -bottom-1 mx-auto flex w-fit items-center gap-0.5 rounded-full bg-night/85 px-1.5 text-[8.5px] font-bold text-night-foreground"><AudioLines className="h-2.5 w-2.5 text-gold" />مباشر</span>
        </Link>
      </div>
      <button onClick={() => setActiveRoom(null)} aria-label="مغادرة الغرفة" className="absolute -top-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-night text-night-foreground shadow"><X className="h-3 w-3" /></button>
    </div>
  );
}
