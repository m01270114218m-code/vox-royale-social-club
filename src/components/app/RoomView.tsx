import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Power, Mic, MicOff, Smile, LayoutGrid, Gamepad2, Mail, Send, Heart, Share2, Plus, Check, Lock, Users, Trash2, Volume2, VolumeX, Pencil, UserPlus, MessageCircle, Gift as GiftIcon, AtSign, Minimize2, X, Music2, Image as ImageIcon } from "lucide-react";
import { toast } from "./toast";
import { Coin } from "./AppShell";
import { images, ui, entries, bubbles, emojis, giftTabs, type GiftTab, type ShopGift, type User } from "./data";
import { readImageFile, uploadImageDataUrl } from "./imageUpload";
import { addStat, findUser, setProfile, setRoomMedia, spendCoins, toggleFollow, useProfile } from "./profile";
import { can, roleLabel, type Role } from "./permissions";
import { setActiveRoom } from "./session";
import { luckyTier, luxuryTier } from "./banners";
import { ActionList, Avatar, GenderChip, LevelChip, RoleBadge, Sheet, SpecialId, VipChip, Media, UserName, UserBadges } from "./ui";
import { Button } from "@/components/ui/button";
import { readCloud, useCloudState } from "./cloud-state";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCloud, cloudAction } from './cloud';
import { ChatText } from './ChatText';
import { RoomMusic } from './RoomMusic';
import { useAgoraRoom } from './voice';

type Msg = { id: string; kind: "chat" | "sys" | "gift" | "notice" | "lucky"; uid?: string; t: string; gift?: string };
type SeatS = { uid: string | null; locked: boolean; muted: boolean; micEnabled: boolean };
type Sheets = { kind: "user"; uid: string } | { kind: "seat"; i: number } | { kind: "menu" } | { kind: "members" } | { kind: "bans" } | { kind: "edit" } | { kind: "gift" } | { kind: "emoji" } | {kind:'music'} | null;
type Banner = { k: number; kind: "luxury" | "lucky"; from: User; to: User; gift: ShopGift; qty: number; room?: string; x?: number; win?: number; sound?: boolean };

const QTYS = [1, 10, 66, 99, 520];
let mid = 1;
const nid = () => String(++mid);

export function RoomView({ id, minimized }: { id: string; minimized: boolean }) {
  const {data:cloud}=useCloud();
  const room = cloud?.roomList.find((r) => r.id === id) ?? {
    id, name: "جارٍ تحميل الغرفة…", flag: "", vip: 0, online: 0,
    img: cloud?.profile?.avatar_url || cloud?.profile?.avatar || "", host: cloud?.profile?.avatar_url || cloud?.profile?.avatar || "", hostId: cloud?.profile?.id || "",
    badges: [], tag: "غرفة", notice: "", cloud: true,
  };
  const nav = useNavigate();
  const router = useRouter();
  const profile = useProfile();
  const roomOv = profile.roomMedia[id];
  const live = !!room.cloud;
  const roomCover = live ? room.img : roomOv?.cover || room.img;
  const pageAssetConfigRaw = cloud?.settings?.find((setting: { key?: string }) => setting.key === "page_ui_assets")?.value;
  const pageAssetConfig = pageAssetConfigRaw && typeof pageAssetConfigRaw === "object" && !Array.isArray(pageAssetConfigRaw) ? pageAssetConfigRaw as Record<string, unknown> : {};
  const roomBackgroundAssetId = String(pageAssetConfig["room.background"] ?? "");
  const globalRoomBackground = roomBackgroundAssetId ? cloud?.assets?.find((asset: { id: string; url?: string }) => asset.id === roomBackgroundAssetId)?.url : "";
  const roomBg = live ? (globalRoomBackground || room.bg || images.room) : (roomOv?.bg || globalRoomBackground || images.room);
  const roomControl = live ? (cloud?.roomControls?.find((x: { room_id: string; frame_id?: string | null; banned?: boolean; mic_count?: number; gift_bar_position?: string }) => x.room_id === room.dbId) as { room_id: string; frame_id?: string | null; banned?: boolean; mic_count?: number; gift_bar_position?: string; } | undefined) : undefined;
  const roomMicCount = Math.min(20, Math.max(1, Number(roomControl?.mic_count ?? 8)));
    const voiceWaveConfig = useMemo(() => {
    const row = cloud?.settings?.find((x: { key?: string }) => x.key === "voice_wave");
    const v = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    const assetId = typeof v["asset_id"] === "string" ? v["asset_id"] : "";
    const asset = assetId ? cloud?.assets?.find((a: { id: string; url?: string }) => a.id === assetId) : undefined;
    return {
      url: asset?.url || "",
      mime: asset?.mime || "",
      enabled: v["enabled"] !== false && Boolean(asset?.url),
      size: Math.max(0.5, Math.min(2.5, Number(v["size"] ?? 1))),
      speed: Math.max(0.25, Math.min(3, Number(v["speed"] ?? 1))),
    };
  }, [cloud?.settings, cloud?.assets]);
  const roomUiAssetConfig = useMemo(() => {
    const row = cloud?.settings?.find((x: { key?: string }) => x.key === "room_ui_assets");
    const value = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    return value;
  }, [cloud?.settings]);
  const roomUiAsset = (key: string) => {
    const id = String(roomUiAssetConfig[key] ?? "");
    const asset = id ? cloud?.assets?.find(a => a.id === id) : undefined;
    return asset?.url ? { url: asset.url, mime: asset.mime ?? undefined } : null;
  };
  const meU: User = findUser("me", profile) ?? {
    id: "", uid: "", name: "", avatar: "", frame: null, bubble: "none", entry: null, sid: null,
    level: 1, vip: 0, gender: "m", flag: "", bio: "", fans: 0, following: 0, charm: 0, wealth: 0, gifts: [],
  };
  const user = (uid: string): User => findUser(uid, profile) ?? (uid === "me" ? meU : {
    id: uid, uid, name: "جارٍ التحقق", avatar: "", frame: null, bubble: "none", entry: null, sid: null,
    level: 1, vip: 0, gender: "m", flag: "", bio: "", fans: 0, following: 0, charm: 0, wealth: 0, gifts: [],
  });
  // Timers and realtime callbacks must read the newest cloud/profile snapshot,
  // not the empty values captured during the room's first render.
  const userRef = useRef(user);
  userRef.current = user;
  const cloudRef = useRef(cloud);
  cloudRef.current = cloud;

  const myRole: Role = room.ownerId === cloud?.profile?.id || room.hostId === "me" ? "owner" : cloud?.roles.includes("admin") ? "admin" : "member";
  // rooms owned by real users have no simulated guests
  const hostHere = room.hostId === "me";
  const cloudMembers=cloud?.profiles.filter(p=>p.id!==cloud.profile?.id&&!p.banned).map(p=>p.id) ?? [];
  // Mic/seat artwork is room-authoritative. The room owner's active VIP tier can override the equipped seat.
  const roomOwnerId = room.ownerId || room.hostId;
  const roomOwnerProfile = cloud?.profiles.find(p => p.id === roomOwnerId) || (cloud?.profile?.id === roomOwnerId ? cloud.profile : null);
  const vipSettingsRaw = cloud?.settings.find(s => s.key === 'vip_tiers')?.value;
  const vipSettings = vipSettingsRaw && typeof vipSettingsRaw === 'object' && !Array.isArray(vipSettingsRaw) ? vipSettingsRaw as Record<string, unknown> : {};
  const vipTierMap = vipSettings['tiers'] && typeof vipSettings['tiers'] === 'object' && !Array.isArray(vipSettings['tiers']) ? vipSettings['tiers'] as Record<string, unknown> : {};
  const roomOwnerVip = Math.max(0, Number(roomOwnerProfile?.vip ?? 0));
  const roomOwnerVipCfgRaw = vipTierMap[String(roomOwnerVip)];
  const roomOwnerVipCfg = roomOwnerVipCfgRaw && typeof roomOwnerVipCfgRaw === 'object' && !Array.isArray(roomOwnerVipCfgRaw) ? roomOwnerVipCfgRaw as Record<string, unknown> : {};
  const roomOwnerVipActive = roomOwnerVip > 0 && (!roomOwnerProfile?.vip_until || Date.parse(roomOwnerProfile.vip_until) > Date.now());
  const vipSeatId = roomOwnerVipActive && roomOwnerVipCfg['special_seat'] !== false ? String(roomOwnerVipCfg['seat_catalog_id'] ?? '') : '';
  const vipSeat = vipSeatId ? cloud?.catalog.find(c => c.id === vipSeatId && c.kind === 'seat' && c.url) : undefined;
  const equippedSeat = cloud?.equippedItems.find((i: { user_id: string; catalog_id: string }) =>
    i.user_id === roomOwnerId &&
    cloud.catalog.some(c => c.id === i.catalog_id && c.kind === 'seat' && c.enabled && c.url)
  );
  const seatArt = vipSeat?.url
    || cloud?.catalog.find(c => c.id === equippedSeat?.catalog_id && c.kind === 'seat' && c.url)?.url
    || cloud?.catalog.find(c => c.kind === 'seat' && c.enabled && c.url)?.url
    || "";

  const [roomName, setRoomName] = useState(live ? room.name : roomOv?.name || room.name);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [present, setPresent] = useState<string[]>([]);
  const [seats, setSeats] = useState<SeatS[]>(() => Array.from({ length: roomMicCount }, (_: unknown, i: number) => ({ uid: i === 0 && hostHere ? room.hostId : null, locked: false, muted: false, micEnabled: false })));
  const [hearts, setHearts] = useState<number[]>(() => Array.from({ length: roomMicCount }, () => 0));
  useEffect(() => {
    setSeats(current => Array.from({ length: roomMicCount }, (_: unknown, i: number) =>
      current[i] ?? { uid: i === 0 && hostHere ? room.hostId : null, locked: false, muted: false, micEnabled: false }
    ));
    setHearts(current => Array.from({ length: roomMicCount }, (_: unknown, i: number) => current[i] ?? 0));
  }, [roomMicCount, hostHere, room.hostId]);
  const [micOn, setMicOn] = useState(false);
  const [membershipReady, setMembershipReady] = useState(false);
  const [roomMemberIds, setRoomMemberIds] = useState<string[]>([]);
  const [bannedMembers, setBannedMembers] = useState<{ user_id: string; created_at: string }[]>([]);
  const [roomSeatsLoaded, setRoomSeatsLoaded] = useState(false);
  const seenChatIds = useRef<Set<string>>(new Set());
  const previousRoomMembers = useRef<Set<string>>(new Set());
  const previousMembersRoomId = useRef<string | null>(null);
  const normalizedOwnMicRoomRef = useRef<string | null>(null);
  const hasLoadedRoomMembers = useRef(false);
  const [follow, setFollow] = useState(false);
  const [tab, setTab] = useState(0);
  const [sheet, setSheet] = useState<Sheets>(null);
  const [exitMenu, setExitMenu] = useState(false);
  const [gTab, setGTab] = useState<GiftTab>("static");
  const [gSel, setGSel] = useState(0);
  const [qty, setQty] = useState(1);
  const [giftSending, setGiftSending] = useState(false);
  const giftPendingRef = useRef(0);
  const [giftQuick, setGiftQuick] = useState(false);
  const [quickGift, setQuickGift] = useState<{ g: ShopGift & { id?: string }; to: string; qty: number } | null>(null);
  const [comboCount, setComboCount] = useState(0);
  const [giftMulti, setGiftMulti] = useState<string[]>([]);
  const comboTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const quickGiftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [giftTo, setGiftTo] = useState<string>(room.hostId);
  const [bigGifts, setBigGifts] = useState<Array<{ k: number; g: ShopGift; targets: Array<{ dx: number; dy: number; targetSize?: number }>; durationMs: number; displayScale: number; phase: "original" | "shrinking"; onEnd: () => void }>>([]);
  const cloudState = useCloudState();
  const qc = useQueryClient();
  const [flys, setFlys] = useState<Array<{ k: number; img: string; mime?: string | null | undefined; playbackRate: number; dx: number; dy: number; durationMs: number; holdMs: number; scale: number; targetSize: number; phase: "moving" | "arrived" }>>([]);
  const giftBatches = useRef<Map<string, { gift: ShopGift; targets: Array<{ dx: number; dy: number; targetSize?: number }>; receiverIds: Set<string>; total: number; timer?: number }>>(new Map());
  const giftLiveChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [typingUids, setTypingUids] = useState<Set<string>>(() => new Set());
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimers = useRef<Map<string, number>>(new Map());
  const lastTypingBroadcast = useRef(0);
  const [emo, setEmo] = useState<Record<string, { k: number; img: string }>>({});
  const [entry, setEntry] = useState<{ k: number; uid: string } | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [roomEffectsVisible, setRoomEffectsVisible] = useState(() => { try { return localStorage.getItem(`vox-room-effects:${id}`) !== "false"; } catch { return true; } });
  const [bannerLeaving, setBannerLeaving] = useState(false);
  useEffect(() => { try { localStorage.setItem(`vox-room-effects:${id}`, String(roomEffectsVisible)); } catch { /* storage may be unavailable */ } }, [id, roomEffectsVisible]);
  const [assetDisplay, setAssetDisplay] = useState({ giftScale: 1, frameScale: 1, fullscreen: true, giftDurationMs: 0, giftFlyMs: 2500, giftSpeed: 1, giftShrinkMs: 2000, giftAvatarMs: 2000 });
  const [msgs, setMsgs] = useState<Msg[]>([{ id: "0", kind: "notice", t: (live ? room.notice : roomOv?.notice || room.notice) || "أهلاً بالجميع في الغرفة." }]);
  const chatRef = useRef<HTMLDivElement>(null);
  const entryQ = useRef<string[]>([]);
  const entryBusy = useRef(false);
  const entryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bannerQ = useRef<Banner[]>([]);
  const bannerBusy = useRef(false);

  useEffect(() => {
    if (!live) return;
    const next: Record<string, Role> = {};
    if (room.ownerId) next[room.ownerId] = "owner";
    for (const row of cloud?.allRoles ?? []) {
      const value = String(row.role);
      if (value === "admin" || value === "moderator" || value === "member") next[row.user_id] = value === "moderator" ? "admin" : value as Role;
    }
    if (cloud?.profile?.id && cloud.roles.includes("admin")) next[cloud.profile.id] = "admin";
    setRoles(next);
  }, [live, room.ownerId, cloud?.allRoles, cloud?.profile?.id, cloud?.roles.join("|")]);

  const roleOf = (uid: string): Role => roles[uid] ?? (uid === room.ownerId || uid === room.hostId || (uid === cloud?.profile?.id && myRole === "owner") ? "owner" : "member");
  const mySeat = seats.findIndex((s) => s.uid === "me");
  const seated = seats.map((s) => s.uid).filter((u): u is string => !!u);
  const push = (m: Omit<Msg, "id">) => setMsgs((a) => [...a.slice(-80), { ...m, id: nid() }]);
  const sys = (t: string, uid?: string) => push({ kind: "sys", t, ...(uid ? { uid } : {}) });
  const showEmoji = useCallback((uid: string, img: string) => {
    const k = Date.now() + Math.random();
    setEmo((e) => ({ ...e, [uid]: { k, img } }));
    setTimeout(() => setEmo((e) => { if (e[uid]?.k !== k) return e; const n = { ...e }; delete n[uid]; return n; }), 2600);
  }, []);

  // entry show queue
  const playEntry = () => {
    const next = entryQ.current.shift();
    if (!next) { entryBusy.current = false; setEntry(null); return; }
    entryBusy.current = true;
    setEntry(null);
    clearTimeout(entryTimer.current);
    // Give every room member's client three seconds to fetch/decode the selected entry asset.
    entryTimer.current = setTimeout(() => {
      setEntry({ k: Date.now(), uid: next });
      const selectedEntry = userRef.current(next).entry;
      if (!selectedEntry) {
        entryBusy.current = false;
        setEntry(null);
        if (entryQ.current.length) entryTimer.current = setTimeout(playEntry, 0);
        return;
      }
      const latestCloud = cloudRef.current;
      const entryCatalog = selectedEntry.startsWith("cloud-") ? latestCloud?.catalog.find(c => `cloud-${c.id}` === selectedEntry) : undefined;
      const presentation = entryCatalog?.asset_id ? latestCloud?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === entryCatalog.asset_id) : undefined;
      const configuredDuration = Number((presentation as any)?.duration_ms ?? 0);
      const extension = selectedEntry.split("?")[0]?.split(".").pop()?.toLowerCase() ?? "";
      const nativeAnimation = /^video\//i.test(entryCatalog?.mime ?? "") || /^(gif|svga|apng|mp4|webm|mov|m4v|ogv)$/.test(extension) || /^(video\/|image\/gif|image\/apng|application\/x-svga)/i.test(entryCatalog?.mime ?? "");
      if (configuredDuration > 0 || !nativeAnimation) entryTimer.current = setTimeout(playEntry, configuredDuration > 0 ? Math.max(100, Math.min(60110, configuredDuration)) : 6000);
    }, 3000);
  };
  // Queue first and resolve the equipped entry when the display starts. Cloud
  // profile/equipped-item data often arrives after the membership event.
  const enqueueEntry = (uid: string) => { entryQ.current.push(uid); if (!entryBusy.current) playEntry(); };

  // Gift sequence: original in the center -> 2-second shrink/copy phase -> slow copies
  // travel to every selected avatar -> each copy covers the avatar for 2 seconds -> disappears.
  const showGiftFly = (
    img: string,
    targets: Array<{ dx: number; dy: number; targetSize?: number }>,
    durationMs = assetDisplay.giftFlyMs,
    scale = 1,
  ) => {
    const duration = Number(durationMs) || 1;
    const holdMs = Number((assetDisplay as any).giftAvatarMs ?? 1000) || 1000;
    const items = targets.map((target, i) => ({
      k: Date.now() + i + Math.random(),
      img,
      dx: target.dx,
      dy: target.dy,
      durationMs: duration,
      holdMs,
      playbackRate: Math.max(0.01, Number(assetDisplay.giftSpeed) || 1),
      scale,
      targetSize: Math.max(Number(target.targetSize ?? 88), 88),
      phase: "moving" as const,
    }));
    setFlys(current => [...current, ...items]);
    items.forEach(item => {
      window.setTimeout(() => {
        setFlys(current => current.map(x => x.k === item.k ? { ...x, phase: "arrived" as const } : x));
      }, Math.max(0, duration));
      window.setTimeout(() => {
        setFlys(current => current.filter(x => x.k !== item.k));
      }, Math.max(0, duration) + Math.max(0, holdMs));
    });
  };

  const showBigGift = (gift: ShopGift, targets: Array<{ dx: number; dy: number; targetSize?: number }>) => {
    // Original gift stays large for its configured duration, then visibly shrinks for 2 seconds.
    // Copies are prepared during that shrink phase and are released together at its end.
    const assetDuration = Number(gift.duration_ms ?? 0);
    const configuredDuration = assetDuration > 0 ? assetDuration : assetDisplay.giftDurationMs;
    const giftExtension = gift.img.split('?')[0]?.split('.').pop()?.toLowerCase() ?? '';
    const giftMime = String(gift.mime ?? '').toLowerCase();
    const usesNativeEnd = ['gif', 'apng', 'svga', 'mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(giftExtension) ||
      giftMime.includes('gif') || giftMime.includes('apng') || giftMime.startsWith('video/') || giftMime.includes('svga');
    const duration = configuredDuration > 0 ? configuredDuration : usesNativeEnd ? 60000 : 4200;
    const displayScale = Number(gift.display_scale ?? 1) * Number(assetDisplay.giftScale ?? 1);
    const shrinkMs = Math.max(0, Number(assetDisplay.giftShrinkMs ?? 2000) || 2000);
    const k = Date.now() + Math.random();
    let finished = false;
    let timer: number | undefined;
    let shrinkTimer: number | undefined;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (timer) window.clearTimeout(timer);
      setBigGifts(current => current.map(item => item.k === k ? { ...item, phase: "shrinking" as const } : item));
      shrinkTimer = window.setTimeout(() => {
        setBigGifts(current => current.filter(item => item.k !== k));
        showGiftFly(gift.img, targets, assetDisplay.giftFlyMs, displayScale);
      }, shrinkMs);
    };
    setBigGifts(current => [...current, { k, g: gift, targets, durationMs: duration, displayScale, phase: "original", onEnd: finish }]);
    timer = window.setTimeout(finish, Math.max(0, duration));
  };

  // gift banner queue (luxury + lucky), shown one after another
  useEffect(() => {
    const row = cloud?.settings?.find((x: { key?: string }) => x.key === "gift_display");
    const v = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    setAssetDisplay({
      giftScale: Number(v["gift_scale"] ?? 1) || 1,
      frameScale: Number(v["frame_scale"] ?? 1) || 1,
      fullscreen: v["fullscreen"] !== false,
      giftDurationMs: Number(v["gift_duration_ms"] ?? 0) || 0,
      giftFlyMs: Number(v["gift_fly_ms"] ?? 2500) || 2500,
      giftSpeed: Number(v["gift_speed"] ?? 1) || 1,
      giftShrinkMs: Number(v["gift_shrink_ms"] ?? 2000) || 2000,
      giftAvatarMs: Number(v["gift_avatar_ms"] ?? 2000) || 2000,
    } as typeof assetDisplay);
  }, [cloud?.settings]);

  const playBanner = () => {
    const next = bannerQ.current.shift();
    if (!next) { bannerBusy.current = false; setBanner(null); return; }
    bannerBusy.current = true;
    setBanner(next);
    const barSound = next.kind === "lucky" ? giftBarConfig.soundUrl : giftBarConfig.luxurySoundUrl;
    if (roomEffectsVisible && next.sound && barSound) {
      const audio = new Audio(barSound);
      audio.volume = 0.85;
      void audio.play().catch(() => undefined);
    }
    const configuredDuration = Number((next.gift as any).duration_ms ?? 0);
    const duration = configuredDuration > 0
      ? Math.max(100, Math.min(60110, configuredDuration))
      : next.kind === "lucky" ? 2200 : 1700;
    setTimeout(playBanner, duration);
  };
  const enqueueBanner = (b: Omit<Banner, "k">) => {
    const sameLucky = (a: Banner, z: Omit<Banner, "k">) =>
      a.kind === "lucky" && z.kind === "lucky" &&
      a.from.id === z.from.id && a.to.id === z.to.id && a.gift.id === z.gift.id;

    // Lucky gifts share one live bar per sender/receiver/gift. Rapid sends are
    // merged into the same bar instead of producing one bar per database event.
    if (b.kind === "lucky") {
      let mergedIntoCurrent = false;
      setBanner((current) => {
        if (!current || !sameLucky(current, b)) return current;
        mergedIntoCurrent = true;
        return {
          ...current,
          qty: current.qty + b.qty,
          win: Number(current.win ?? 0) + Number(b.win ?? 0),
          x: Math.max(Number(current.x ?? 0), Number(b.x ?? 0)),
        };
      });
      if (mergedIntoCurrent) return;

      const queued = bannerQ.current.find((item) => sameLucky(item, b));
      if (queued) {
        queued.qty += b.qty;
        queued.win = Number(queued.win ?? 0) + Number(b.win ?? 0);
        queued.x = Math.max(Number(queued.x ?? 0), Number(b.x ?? 0));
        return;
      }
    }

    bannerQ.current.push({ ...b, k: Date.now() + Math.random() });
    if (!bannerBusy.current) playBanner();
  };

  useEffect(() => {
    const t0 = setTimeout(() => { sys("دخل الغرفة", "me"); enqueueEntry("me"); }, 900);
    return () => clearTimeout(t0);
  }, []);

  // A single database membership row prevents the same account from appearing twice.
  const roomDbId = room.dbId ?? cloud?.roomList.find((r) => r.id === id)?.dbId;
  const [serverMegaphone, setServerMegaphone] = useState<{ id: string; sender_id: string; message: string; vip_level: number; expires_at: string } | null>(null);
  const [gameWinner, setGameWinner] = useState<{ id: string; user_name: string; avatar_url: string; payout: number; outcome: string | null; created_at: string } | null>(null);
  const gameBarSettings = cloud?.settings?.find((setting: { key?: string }) => setting.key === "room_gift_bars")?.value;
  const gameBarConfig = gameBarSettings && typeof gameBarSettings === "object" && !Array.isArray(gameBarSettings) ? gameBarSettings as Record<string, unknown> : {};
  const gameBarAssetId = String(gameBarConfig["game_bar_asset_id"] ?? "");
  const gameBarAsset = gameBarAssetId ? cloud?.assets?.find(asset => asset.id === gameBarAssetId) : undefined;
  const gameFrameAssetId = String(gameBarConfig["game_frame_asset_id"] ?? "");
  const gameFrameAsset = gameFrameAssetId ? cloud?.assets?.find(asset => asset.id === gameFrameAssetId) : undefined;
  const gameOutcomeAssets = {
    melon: cloud?.assets?.find(asset => asset.id === String(gameBarConfig["game_melon_asset_id"] ?? "")),
    olive: cloud?.assets?.find(asset => asset.id === String(gameBarConfig["game_olive_asset_id"] ?? "")),
    seven: cloud?.assets?.find(asset => asset.id === String(gameBarConfig["game_77_asset_id"] ?? "")),
  };
  // Admin can tune the global game-win ticker threshold and visibility time.
  // Defaults: announce wins of 1,000,000+ coins for five seconds in every room.
  const gameBarMinPayout = Math.max(0, Number(gameBarConfig["game_bar_min_payout"] ?? 1000000) || 0);
  const gameBarDuration = Math.max(1500, Math.min(60000, Number(gameBarConfig["game_bar_duration_ms"] ?? 5000) || 5000));
  useEffect(() => {
    if (!live) { setServerMegaphone(null); return; }
    const channel = supabase.channel(`global-server-megaphone:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "server_megaphone_events" }, (payload) => {
        const event = payload.new as { id: string; sender_id: string; message: string; vip_level: number; expires_at: string };
        if (!event.id || !event.message || Date.parse(event.expires_at) <= Date.now()) return;
        setServerMegaphone(event);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [live, id]);
  useEffect(() => {
    if (!live) { setGameWinner(null); return; }
    const channel = supabase.channel(`global-game-winners:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "roulette_win_events" }, (payload) => {
        const event = payload.new as { id: string; user_name: string; avatar_url: string; payout: number; outcome: string | null; created_at: string };
        if (!event.id || !event.user_name) return;
        if (Number(event.payout) < gameBarMinPayout) return;
        setGameWinner(event);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [live, id, gameBarMinPayout]);
  useEffect(() => {
    if (!gameWinner) return;
    const remaining = Math.max(0, gameBarDuration - (Date.now() - Date.parse(gameWinner.created_at)));
    if (!remaining) { setGameWinner(null); return; }
    const timer = window.setTimeout(() => setGameWinner(current => current?.id === gameWinner.id ? null : current), remaining);
    return () => window.clearTimeout(timer);
  }, [gameWinner, gameBarDuration]);
  useEffect(() => {
    if (!serverMegaphone) return;
    const remaining = Date.parse(serverMegaphone.expires_at) - Date.now();
    if (remaining <= 0) { setServerMegaphone(null); return; }
    const timer = window.setTimeout(() => setServerMegaphone(current => current?.id === serverMegaphone.id ? null : current), remaining);
    return () => window.clearTimeout(timer);
  }, [serverMegaphone]);
  const [roomTotalCoins, setRoomTotalCoins] = useState(0);
  const [roomInteractionPercent, setRoomInteractionPercent] = useState(0);

  // Room header statistics are room-wide. Gift totals are loaded once and then
  // incremented from INSERT events; never rescan the full gift history per tap.
  useEffect(() => {
    if (!live || !roomDbId) {
      setRoomTotalCoins(0);
      setRoomInteractionPercent(0);
      return;
    }
    let cancelled = false;
    let giftStatsReady = false;
    let giftLoading = false;
    let giftReloadQueued = false;
    const pendingGiftEvents = new Map<string, number>();
    const loadedGiftEventIds = new Set<string>();

    const loadGiftTotal = async () => {
      if (giftLoading) { giftReloadQueued = true; return; }
      giftLoading = true;
      do {
        giftReloadQueued = false;
        giftStatsReady = false;
        pendingGiftEvents.clear();
        loadedGiftEventIds.clear();
        let giftTotal = 0;
        let giftOffset = 0;
        let giftError: { message: string } | null = null;
        for (;;) {
          const { data, error } = await (supabase as any).from("room_gift_events")
            .select("id,total_price").eq("room_id", roomDbId)
            .range(giftOffset, giftOffset + 499);
          if (error) { giftError = error; break; }
          const page = data ?? [];
          for (const row of page) {
            loadedGiftEventIds.add(row.id);
            giftTotal += Math.max(0, Number(row.total_price) || 0);
          }
          if (page.length < 500) break;
          giftOffset += 500;
        }
        if (cancelled) break;
        if (giftError) console.warn("[room] gift total unavailable:", giftError.message);
        let pendingTotal = 0;
        for (const [eventId, price] of pendingGiftEvents) {
          if (!loadedGiftEventIds.has(eventId)) {
            loadedGiftEventIds.add(eventId);
            pendingTotal += price;
          }
        }
        giftStatsReady = true;
        setRoomTotalCoins(giftTotal + pendingTotal);
      } while (giftReloadQueued && !cancelled);
      giftLoading = false;
    };

    const refreshInteractionStats = async () => {
      const [reactionsResult, visitorsResult] = await Promise.all([
        (supabase as any).from("chat_message_reactions")
          .select("message_id, chat_messages!inner(room_id)", { count: "exact", head: true })
          .eq("chat_messages.room_id", roomDbId)
          .in("reaction", ["❤️", "♥️", "heart", "love"]),
        supabase.from("room_members").select("user_id", { count: "exact", head: true }).eq("room_id", roomDbId),
      ]);
      if (cancelled) return;
      if (reactionsResult.error || visitorsResult.error) {
        console.warn("[room] interaction percentage unavailable:", reactionsResult.error?.message || visitorsResult.error?.message);
        setRoomInteractionPercent(0);
      } else {
        const heartsCount = Number(reactionsResult.count ?? 0);
        const visitors = Number(visitorsResult.count ?? 0);
        setRoomInteractionPercent(visitors > 0 ? Math.round((heartsCount / visitors) * 100) : 0);
      }
    };

    const channel = supabase.channel(`room-header-stats:${roomDbId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "room_gift_events", filter: `room_id=eq.${roomDbId}` }, (payload) => {
        const event = payload.new as { id?: string; total_price?: number };
        if (!event.id || loadedGiftEventIds.has(event.id)) return;
        const price = Math.max(0, Number(event.total_price) || 0);
        if (!giftStatsReady) pendingGiftEvents.set(event.id, price);
        else {
          loadedGiftEventIds.add(event.id);
          setRoomTotalCoins(current => current + price);
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_message_reactions" }, () => { void refreshInteractionStats(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${roomDbId}` }, () => { void refreshInteractionStats(); })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void loadGiftTotal();
          void refreshInteractionStats();
        }
      });
    return () => { cancelled = true; void supabase.removeChannel(channel); };
  }, [live, roomDbId]);
  useEffect(() => {
    if (live) setRoomName(room.name);
  }, [live, room.name]);
  useEffect(() => {
    if (!live) return;
    const latestNotice = room.notice || "أهلاً بالجميع في الغرفة.";
    setMsgs(current => {
      const index = current.findIndex(message => message.kind === "notice");
      if (index < 0) return [{ id: nid(), kind: "notice", t: latestNotice }, ...current];
      return current.map(message => message.kind === "notice" ? { ...message, t: latestNotice } : message);
    });
  }, [live, room.notice]);
  useEffect(() => {
    if (!live || !roomDbId) {
      setMembershipReady(false);
      return;
    }
    let cancelled = false;
    let acquired = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const join = async () => {
      const { error } = await supabase.rpc('join_room', { p_room_id: roomDbId });
      if (error) {
        if (!cancelled) {
          toast(error.message || 'هذا الحساب موجود بالفعل في الغرفة');
          setActiveRoom(null);
          void nav({ to: '/', replace: true });
        }
        return;
      }
      acquired = true;
      if (cancelled) {
        void supabase.rpc('leave_room', { p_room_id: roomDbId });
        return;
      }
      setMembershipReady(true);
      heartbeat = setInterval(() => {
        void supabase.rpc('heartbeat_room', { p_room_id: roomDbId }).then(({ data: alive, error: beatError }) => {
          if (beatError || !alive) {
            console.warn('[room] membership heartbeat lost:', beatError?.message || 'membership missing');
            setMicOn(false);
            setMembershipReady(false);
            setActiveRoom(null);
            toast('انتهى اتصالك بالغرفة، أعد الدخول للمتابعة');
            void nav({ to: '/', replace: true });
          }
        });
      }, 20000);
    };
    void join();
    return () => {
      cancelled = true;
      if (heartbeat) clearInterval(heartbeat);
      setMembershipReady(false);
      if (acquired) void supabase.rpc('leave_room', { p_room_id: roomDbId });
    };
  }, [id, roomDbId, live, nav]);

  // Initial roster hydration is silent; only subsequent membership additions play entry effects.
  // Gift recipients come only from the real room_members table.
  useEffect(() => {
    if (!live || !roomDbId || !membershipReady) {
      setRoomMemberIds([]);
      return;
    }
    let cancelled = false;
    // Establish a quiet initial roster before processing live joins. Realtime and
    // polling can overlap; serialize reads so a late initial response cannot
    // replace a newer roster and replay entry effects for everyone.
    let initialized = false;
    let loading = false;
    let reloadPending = false;
    const loadMembers = async () => {
      if (cancelled) return;
      if (loading) { reloadPending = true; return; }
      loading = true;
      do {
        reloadPending = false;
        // Use a scoped RPC so active room members can see the roster without
        // depending on the room_members table's row-level SELECT policy.
        const { data, error } = await (supabase as any).rpc(
          "get_room_gift_recipient_ids",
          { p_room_id: roomDbId },
        );
        if (cancelled) break;
        if (error) {
          console.warn("[room] member list unavailable:", error.message);
          // Keep the last known roster; a transient read failure must not look
          // like everyone left and then re-entered on the next successful read.
        } else {
          const nextIds = (data ?? []).map((row: { user_id: unknown }) => String(row.user_id));
          if (!initialized) {
            initialized = true;
            previousRoomMembers.current = new Set(nextIds);
            previousMembersRoomId.current = roomDbId;
            hasLoadedRoomMembers.current = true;
            setPresent(nextIds.map((uid: string) => uid === cloud?.profile?.id ? "me" : uid));
            setRoomMemberIds(nextIds);
          } else {
            setRoomMemberIds(previous => {
              if (previous.length === nextIds.length && previous.every((uid, index) => uid === nextIds[index])) return previous;
              return nextIds;
            });
          }
        }
      } while (reloadPending && !cancelled);
      loading = false;
    };
    const channel = supabase.channel(`room-members:${roomDbId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${roomDbId}` }, () => {
        if (initialized) void loadMembers();
        else reloadPending = true;
      })
      .subscribe();
    void loadMembers();
    const timer = window.setInterval(() => { void loadMembers(); }, 15000);
    return () => { cancelled = true; window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [live, roomDbId, membershipReady, roomMicCount]);


  // Typing is ephemeral room activity: broadcast only the user's ID and typing flag,
  // never the text being composed.
  const broadcastTyping = (active: boolean) => {
    const userId = cloud?.profile?.id;
    const channel = typingChannelRef.current;
    if (!live || !membershipReady || !userId || !channel) return;
    const now = Date.now();
    if (active && now - lastTypingBroadcast.current < 650) return;
    lastTypingBroadcast.current = now;
    void channel.send({
      type: "broadcast",
      event: "typing",
      payload: { user_id: userId, typing: active },
    });
  };

  useEffect(() => {
    if (!live || !roomDbId || !membershipReady || !cloud?.profile?.id) return;
    let cancelled = false;
    const channel = supabase.channel(`room-activity:${roomDbId}`, { config: { private: true } });
    typingChannelRef.current = channel;
    channel
      .on("broadcast", { event: "typing" }, ({ payload }) => {
      const userId = String((payload as { user_id?: unknown })?.user_id ?? "");
      const active = (payload as { typing?: unknown })?.typing === true;
      if (!userId || userId === cloud.profile?.id || !roomMemberIds.includes(userId)) return;
      const existing = typingTimers.current.get(userId);
      if (existing) window.clearTimeout(existing);
      if (active) {
        setTypingUids(current => new Set(current).add(userId));
        typingTimers.current.set(userId, window.setTimeout(() => {
          setTypingUids(current => { const next = new Set(current); next.delete(userId); return next; });
          typingTimers.current.delete(userId);
        }, 2600));
      } else {
        setTypingUids(current => { const next = new Set(current); next.delete(userId); return next; });
        typingTimers.current.delete(userId);
      }
      })
      .on("broadcast", { event: "emoji" }, ({ payload }) => {
      const userId = String((payload as { user_id?: unknown })?.user_id ?? "");
      const img = String((payload as { img?: unknown })?.img ?? "");
      if (!userId || userId === cloud.profile?.id || !roomMemberIds.includes(userId) || !emojis.some(item => item.img === img)) return;
      showEmoji(userId, img);
    });
    void supabase.realtime.setAuth().then(() => {
      if (!cancelled) channel.subscribe();
    }).catch(error => console.warn("[room] typing channel auth failed:", error));
    return () => {
      cancelled = true;
      void channel.send({ type: "broadcast", event: "typing", payload: { user_id: cloud.profile?.id, typing: false } });
      typingChannelRef.current = null;
      for (const timer of typingTimers.current.values()) window.clearTimeout(timer);
      typingTimers.current.clear();
      setTypingUids(new Set());
      void supabase.removeChannel(channel);
    };
  }, [live, roomDbId, membershipReady, cloud?.profile?.id, roomMemberIds.join("|"), showEmoji]);

  // Restore chat history and receive every new room message through Supabase Realtime.
  useEffect(() => {
    if (!live || !roomDbId || !membershipReady) return;
    let cancelled = false;
    const addRemoteMessage = (row: { id: string; sender_id: string; body: string | null; message_type: string; deleted_at?: string | null }) => {
      if (!row.id || seenChatIds.current.has(row.id) || row.deleted_at || row.message_type !== "text" || !row.body) return;
      seenChatIds.current.add(row.id);
      const uid = row.sender_id === cloud?.profile?.id ? "me" : row.sender_id;
      push({ kind: "chat", uid, t: row.body });
    };
    void (supabase as any).from("chat_messages").select("id,sender_id,body,message_type,deleted_at,created_at")
      .eq("room_id", roomDbId).is("deleted_at", null).order("created_at", { ascending: true }).limit(100)
      .then(({ data, error }: { data: Array<{ id: string; sender_id: string; body: string | null; message_type: string; deleted_at: string | null; created_at: string }> | null; error: { message: string } | null }) => {
        if (cancelled) return;
        if (error) { console.warn("[room] chat history unavailable:", error.message); return; }
        for (const row of data ?? []) addRemoteMessage(row);
      });
    const channel = supabase.channel(`room-chat:${roomDbId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: `room_id=eq.${roomDbId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          const deletedId = String((payload.old as { id?: unknown })?.id ?? "");
          if (deletedId) {
            seenChatIds.current.delete(deletedId);
            setMsgs(current => current.filter(m => m.kind !== "chat" || m.id !== deletedId));
          }
          return;
        }
        if (payload.eventType === "UPDATE") {
          const row = payload.new as { id: string; sender_id: string; body: string | null; message_type: string; deleted_at?: string | null };
          if (row.deleted_at) {
            seenChatIds.current.delete(row.id);
            setMsgs(current => current.filter(m => m.kind !== "chat" || m.id !== row.id));
          }
          return;
        }
        addRemoteMessage(payload.new as { id: string; sender_id: string; body: string | null; message_type: string; deleted_at?: string | null });
      })
      .subscribe();
    return () => { cancelled = true; void supabase.removeChannel(channel); };
  }, [live, roomDbId, membershipReady, cloud?.profile?.id]);

  // The room_seats table is authoritative; changes made on one device are reflected on every other device.
  useEffect(() => {
    if (!live || !roomDbId || !membershipReady) { setRoomSeatsLoaded(false); return; }
    let cancelled = false;
    const applySeatRows = (rows: Array<{ seat_number: number; user_id: string | null; seat_status: string; mic_enabled?: boolean }>) => {
      const next: SeatS[] = Array.from({ length: roomMicCount }, () => ({ uid: null, locked: false, muted: false, micEnabled: false }));
      for (const row of rows) {
        if (row.seat_number < 0 || row.seat_number >= roomMicCount) continue;
        const uid = row.user_id === cloud?.profile?.id ? "me" : row.user_id;
        next[row.seat_number] = {
          uid,
          locked: row.seat_status === "locked",
          muted: row.seat_status === "muted",
          micEnabled: row.seat_status === "occupied" && row.mic_enabled === true,
        };
      }
      setSeats(next);
      setRoomSeatsLoaded(true);
    };
    const loadSeats = async () => {
      const { data, error } = await (supabase as any).from("room_seats").select("seat_number,user_id,seat_status,mic_enabled").eq("room_id", roomDbId).order("seat_number");
      if (cancelled) return;
      if (error) { console.warn("[room] seat state unavailable:", error.message); return; }
      applySeatRows(data ?? []);
      if (normalizedOwnMicRoomRef.current !== roomDbId) {
        normalizedOwnMicRoomRef.current = roomDbId;
        const ownSeat = (data ?? []).find((row: { user_id: string | null; seat_status: string; mic_enabled?: boolean }) =>
          row.user_id === cloud?.profile?.id && row.seat_status === "occupied" && row.mic_enabled === true
        );
        if (ownSeat) {
          setMicOn(false);
          const { error: resetMicError } = await (supabase as any).rpc("set_room_seat_mic", {
            p_room_id: roomDbId, p_enabled: false,
          });
          if (resetMicError) console.warn("[room] stale microphone state reset failed:", resetMicError.message);
        }
      }
      if (room.ownerId === cloud?.profile?.id && !(data ?? []).some((row: { seat_number: number; user_id: string | null }) => row.seat_number === 0 && row.user_id === cloud?.profile?.id)) {
        const { error: seatError } = await (supabase as any).rpc("set_room_seat", {
          p_room_id: roomDbId, p_seat_number: 0, p_user_id: cloud?.profile?.id, p_seat_status: "occupied",
        });
        if (seatError) console.warn("[room] host seat initialization failed:", seatError.message);
      }
    };
    void loadSeats();
    const channel = supabase.channel(`room-seats:${roomDbId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_seats", filter: `room_id=eq.${roomDbId}` }, () => { void loadSeats(); })
      .subscribe();
    return () => { cancelled = true; setRoomSeatsLoaded(false); void supabase.removeChannel(channel); };
  }, [live, roomDbId, membershipReady, cloud?.profile?.id, room.ownerId, roomMicCount]);

  // All clients derive the room roster from the same room_members rows.
  // Newly observed members trigger the same room-entry announcement/effect on every device.
  useEffect(() => {
    if (!live || !membershipReady) return;
    if (previousMembersRoomId.current !== roomDbId) {
      previousMembersRoomId.current = roomDbId ?? null;
      previousRoomMembers.current = new Set(roomMemberIds);
      hasLoadedRoomMembers.current = true;
      return;
    }
    const ownId = cloud?.profile?.id;
    const current = new Set(roomMemberIds);
    const ids = roomMemberIds.map((uid) => uid === ownId ? "me" : uid);
    if (ownId && !ids.includes("me")) ids.unshift("me");
    setPresent(ids);
    if (!hasLoadedRoomMembers.current) {
      hasLoadedRoomMembers.current = true;
      previousRoomMembers.current = current;
      return;
    }
    for (const uid of current) {
      if (!previousRoomMembers.current.has(uid) && uid !== ownId) {
        sys("دخل الغرفة", uid);
        enqueueEntry(uid);
      }
    }
    previousRoomMembers.current = current;
  }, [roomMemberIds, cloud?.profile?.id, live, membershipReady, roomDbId]);

  // mic activity time for the host center
  const micLive = membershipReady && micOn && mySeat >= 0 && !seats[mySeat]?.muted;
  const { speakingUids, speakingLevels } = useAgoraRoom(id, micLive, membershipReady);
  useEffect(() => {
    if (!micLive) return;
    void cloudAction('activity',{kind:'mic'}).catch(()=>{});
    const t = setInterval(() => {addStat("mic", 15);void cloudAction('activity',{kind:'mic'}).catch(()=>{});}, 15000);
    return () => clearInterval(t);
  }, [micLive]);

  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" }); }, [msgs.length, tab]);

  const commitSeats = (makeNext: (current: SeatS[]) => SeatS[]) => {
    if (live && !roomSeatsLoaded) { toast("جارٍ مزامنة المقاعد، حاول بعد لحظة"); return; }
    const next = makeNext(seats);
    setSeats(next);
    if (!live || !roomDbId || !cloud?.profile?.id) return;
    const changes = next.map((seat, index) => ({ seat, index, previous: seats[index] }))
      .filter(({ seat, previous }) => !previous || previous.uid !== seat.uid || previous.locked !== seat.locked || previous.muted !== seat.muted || previous.micEnabled !== seat.micEnabled)
      .sort((a, b) => Number(Boolean(a.seat.uid)) - Number(Boolean(b.seat.uid)));
    void (async () => {
      for (const { seat, index } of changes) {
        const userId = seat.uid === "me" ? cloud.profile!.id : seat.uid;
        const status = seat.locked && !userId ? "locked" : seat.muted && userId ? "muted" : userId ? "occupied" : "available";
        const { error } = await (supabase as any).rpc("set_room_seat", {
          p_room_id: roomDbId, p_seat_number: index, p_user_id: userId || null, p_seat_status: status,
        });
        if (error) { toast(error.message || "تعذّر مزامنة المقعد"); break; }
      }
    })();
  };
  const setSeat = (i: number, patch: Partial<SeatS>) => commitSeats((a) => a.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const sitAt = (i: number, uid: string) => commitSeats((a) => a.map((s, j) => (j === i ? { ...s, uid, muted: false, micEnabled: false } : s.uid === uid ? { ...s, uid: null, muted: false, micEnabled: false } : s)));
  const leaveMic = (uid: string) => commitSeats((a) => a.map((s, j) => (s.uid === uid && j !== 0 ? { ...s, uid: null, muted: false, micEnabled: false } : s)));

  const toggleMyMic = async (enabled: boolean) => {
    if (mySeat < 0) { toast("اصعد على مقعد أولاً"); return; }
    if (seats[mySeat]?.muted && enabled) { toast("مايكك مكتوم من المشرف"); return; }
    const previous = micOn;
    setMicOn(enabled);
    setSeats(current => current.map((seat, index) => index === mySeat ? { ...seat, micEnabled: enabled } : seat));
    if (!live || !roomDbId) return;
    const { error } = await (supabase as any).rpc("set_room_seat_mic", {
      p_room_id: roomDbId, p_enabled: enabled,
    });
    if (error) {
      setMicOn(previous);
      setSeats(current => current.map((seat, index) => index === mySeat ? { ...seat, micEnabled: previous } : seat));
      toast(error.message || "تعذّر مزامنة حالة المايك");
    }
  };

  useEffect(() => {
    if (mySeat >= 0 && seats[mySeat]?.muted && micOn) setMicOn(false);
  }, [mySeat, seats, micOn]);

  const tapSeat = (i: number) => {
    if (live && !roomSeatsLoaded) { toast("جارٍ مزامنة المقاعد، حاول بعد لحظة"); return; }
    const s = seats[i]!;
    if (s.uid && s.uid !== "me") { setSheet({ kind: "user", uid: s.uid }); return; }
    if (s.uid === "me" || can(myRole, "lockSeat")) { setSheet({ kind: "seat", i }); return; }
    if (i === 0) { toast("مقعد المضيف خاص بمالك الغرفة"); return; }
    if (s.locked) { toast("هذا المقعد مقفول"); return; }
    sitAt(i, "me"); sys(`صعد على المقعد No.${i + 1}`, "me");
  };

  const seatActions = (i: number) => {
    const s = seats[i]!;
    const items: { label: string; danger?: boolean; onClick: () => void }[] = [];
    if (s.uid === "me") {
      items.push({ label: micOn ? "إيقاف المايك" : "تشغيل المايك", onClick: () => { void toggleMyMic(!micOn); } });
      items.push({ label: "عرض بطاقتي", onClick: () => setTimeout(() => setSheet({ kind: "user", uid: "me" }), 0) });
      if (i !== 0) items.push({ label: "النزول من المايك", danger: true, onClick: () => { leaveMic("me"); void toggleMyMic(false); sys("نزل من المايك", "me"); } });
      return items;
    }
    if (!s.locked && (i !== 0 || room.hostId === "me")) items.push({ label: "الصعود على المقعد", onClick: () => { sitAt(i, "me"); sys(`صعد على المقعد No.${i + 1}`, "me"); } });
    if (i !== 0 && can(myRole, "inviteToMic") && !s.locked) {
      const free = present.find((u) => u !== "me" && !seated.includes(u));
      if (free) items.push({ label: `دعوة ${user(free).name} للمقعد`, onClick: () => { sitAt(i, free); sys(`صعد على المقعد No.${i + 1} بدعوة من ${meU.name}`, free); } });
    }
    if (i !== 0 && can(myRole, "lockSeat")) items.push({ label: s.locked ? "فتح المقعد" : "قفل المقعد", onClick: () => { setSeat(i, { locked: !s.locked }); toast(s.locked ? "تم فتح المقعد" : "تم قفل المقعد"); } });
    return items;
  };

  const send = () => {
    const t = text.trim();
    if (!t) return;
    broadcastTyping(false);
    if (!live || !roomDbId || !cloud?.profile?.id) { toast("الدردشة السحابية غير متاحة الآن"); return; }
    void (supabase as any).from("chat_messages").insert({
      room_id: roomDbId, sender_id: cloud.profile.id, message_type: "text", body: t,
    }).then(({ error }: { error: { message: string } | null }) => {
      if (error) toast(error.message || "تعذّر إرسال الرسالة");
      else setText(""); broadcastTyping(false);
    });
  };

  const sendEmoji = (img: string) => {
    setSheet(null);
    if (mySeat < 0) { toast("اصعد على المايك لإرسال الإيموجي"); return; }
    if (!emojis.some(item => item.img === img)) return;
    showEmoji("me", img);
    const userId = cloud?.profile?.id;
    const channel = typingChannelRef.current;
    if (live && membershipReady && userId && channel) {
      void channel.send({ type: "broadcast", event: "emoji", payload: { user_id: userId, img } });
    }
  };

  const cloudGifts: ShopGift[] = useMemo(() => cloudState.catalog
    .filter((c) => c.kind === "gift" && c.enabled && c.url)
    .map((c) => {
      const m = (c.metadata ?? {}) as Record<string, unknown>;
      const type = String(m["type"] ?? "static");
      const audioKey = typeof m["audio_asset_key"] === "string" ? m["audio_asset_key"] : "";
      const presentation = cloud?.assetPresentation.find((p: any) => p.asset_id === c.asset_id) as any;
      const soundUrl = cloud?.assets.find(a => a.id === presentation?.audio_asset_id)?.url
        || cloudState.assets.find(a => a.asset_key === audioKey)?.url;
      return {
        id: c.id, img: c.url, n: c.name, p: c.price, mime: c.mime ?? "",
        lucky: type === "lucky", animated: type === "animated", full: m["full"] === true,
        duration_ms: Number((presentation as any)?.duration_ms ?? m["duration_ms"] ?? 0) || 0,
        display_scale: Number((presentation as any)?.display_scale ?? m["display_scale"] ?? 1) || 1,
        animation_speed: Number((presentation as any)?.animation_speed ?? m["animation_speed"] ?? 1) || 1,
        ...(soundUrl ? { soundUrl } : {})
      };
    }), [cloudState.catalog, cloudState.assets, cloud?.assetPresentation]);
  const giftBarConfig = useMemo(() => {
    const row = cloud?.settings?.find((s: { key?: string }) => s.key === "room_gift_bars") as { value?: unknown } | undefined;
    const v = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    const asset = (key: string) => {
      const id = typeof v[key] === "string" ? String(v[key]) : "";
      const found = id ? cloud?.assets?.find(a => a.id === id) : undefined;
      return { url: found?.url || "", mime: found?.mime || "" };
    };
    const sound = (key: string) => {
      const assetKey = typeof v[key] === "string" ? String(v[key]) : "";
      return assetKey ? cloud?.assets?.find(a => a.asset_key === assetKey)?.url || "" : "";
    };
    const fields = (key: string, fallback: string[]) => Array.isArray(v[key]) ? (v[key] as unknown[]).filter((x): x is string => typeof x === "string") : fallback;
    return {
      enabled: v["lucky_enabled"] !== false && v["lucky_bar_enabled"] !== false,
      staticBanner: String(v["static_banner"] ?? "luxury"),
      soundUrl: sound("lucky_bar_sound_asset_key"),
      luxurySoundUrl: sound("luxury_bar_sound_asset_key"),
      lucky: { ...asset("lucky_bar_asset_id"), height: Math.max(36, Math.min(260, Number(v["lucky_bar_height"] ?? 104))), width: Math.max(120, Math.min(420, Number(v["lucky_bar_width"] ?? 260))), speed: Math.max(.25, Math.min(4, Number(v["lucky_bar_speed"] ?? 1))), position: String(v["lucky_bar_position"] ?? "top"), fields: fields("lucky_bar_fields", ["gift_image", "sender"]), coinRain: v["lucky_coin_rain"] !== false, coinHeight: Math.max(0, Math.min(700, Number(v["lucky_coin_height"] ?? 300))) },
      luxury: { ...asset("luxury_bar_asset_id"), height: Math.max(36, Math.min(260, Number(v["luxury_bar_height"] ?? 104))), width: Math.max(120, Math.min(420, Number(v["luxury_bar_width"] ?? 260))), speed: Math.max(.25, Math.min(4, Number(v["luxury_bar_speed"] ?? 1))), position: String(v["luxury_bar_position"] ?? "top"), fields: fields("luxury_bar_fields", ["gift_image", "sender", "gift_count"]) },
      mapping: { static: "static", animated: "animated", lucky: "lucky" } as Record<GiftTab, GiftTab>,
    };
  }, [cloud?.settings, cloud?.assets]);
  const baseGiftLists: Record<GiftTab, ShopGift[]> = useMemo(() => ({
    static: cloudGifts.filter(g => !g.lucky && !g.animated),
    animated: cloudGifts.filter(g => !g.lucky && g.animated),
    lucky: cloudGifts.filter(g => g.lucky),
  }), [cloudGifts]);
  const giftLists: Record<GiftTab, ShopGift[]> = useMemo(() => {
    const out: Record<GiftTab, ShopGift[]> = { static: [], animated: [], lucky: [] };
    (Object.keys(out) as GiftTab[]).forEach(dest => {
      out[dest] = baseGiftLists[giftBarConfig.mapping[dest]] ?? [];
    });
    return out;
  }, [baseGiftLists, giftBarConfig.mapping]);
  const list = giftLists[gTab] ?? [];

  // Gift banners are global: a gift sent in any room is announced in every
  // active room. Room-local chat, sound, seat effects and full-screen animation
  // remain restricted to the room where the gift was actually sent.
  useEffect(() => {
    if (!live || !roomDbId || !membershipReady) return;
    const channel = supabase.channel(`global-room-gifts:${roomDbId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "room_gift_events",
      }, (payload) => {
        const event = payload.new as {
          id: string; room_id: string; sender_id: string; receiver_id: string; catalog_id: string;
          gift_name: string; quantity: number; total_price: number;
          lucky_multiplier: number; lucky_win: number; metadata?: Record<string, unknown>;
        };
        const gift = cloudGifts.find((item) => item.id === event.catalog_id);
        if (!gift) {
          void qc.invalidateQueries({ queryKey: ["cloud"] });
          return;
        }
        const senderId = event.sender_id === cloud?.profile?.id ? "me" : event.sender_id;
        const receiverId = event.receiver_id === cloud?.profile?.id ? "me" : event.receiver_id;
        const sender = user(senderId);
        const receiver = user(receiverId);
        const amount = Number(event.quantity) || 1;

        if (String(event.room_id) === String(roomDbId)) {
          const seatIndex = seats.findIndex((seat) => seat.uid === receiverId);
          if (seatIndex >= 0) setHearts((values) => values.map((value, index) => index === seatIndex ? value + Number(event.total_price) : value));
          // Room totals are refreshed from persisted gift events above.
          push({ kind: "gift", uid: senderId, t: `أرسل ${gift.n} ×${amount} إلى ${receiver.name}`, gift: gift.img });
          if (gift.soundUrl) {
            const audio = new Audio(gift.soundUrl);
            audio.volume = 0.9;
            void audio.play().catch(() => undefined);
          }
          const root = roomRef.current?.getBoundingClientRect();
          const receiverSeatIndex = seats.findIndex((seat) => seat.uid === receiverId);
          const seatEl = receiverSeatIndex >= 0
            ? roomRef.current?.querySelector<HTMLElement>(`[data-gift-target-seat="${receiverSeatIndex}"]`)?.getBoundingClientRect()
            : roomRef.current?.querySelector<HTMLElement>(`[data-gift-target-avatar="${receiverId}"]`)?.getBoundingClientRect();
          const target = {
            dx: root && seatEl ? seatEl.left + seatEl.width / 2 - (root.left + root.width / 2) : 0,
            dy: root && seatEl ? seatEl.top + seatEl.height / 2 - (root.top + root.height * 0.42) : -200,
            targetSize: seatEl ? Math.max(seatEl.width, seatEl.height) * 1.35 : 96,
          };
          // Persisted room_gift_events are the single source of truth for the
          // animation. Group multi-recipient sends so one large gift fans out to
          // all selected users together, including users who are not seated.
          const batchId = String(event.metadata?.["batch_id"] ?? "");
          const batchTotal = Math.max(1, Number(event.metadata?.["batch_total"] ?? 1) || 1);
          if (batchId && batchTotal > 1) {
            let batch = giftBatches.current.get(batchId);
            if (!batch) {
              batch = { gift, targets: [], receiverIds: new Set<string>(), total: batchTotal };
              giftBatches.current.set(batchId, batch);
            }
            batch.total = Math.max(batch.total, batchTotal);
            if (!batch.receiverIds.has(event.receiver_id)) {
              batch.receiverIds.add(event.receiver_id);
              batch.targets.push(target);
            }
            if (batch.timer) window.clearTimeout(batch.timer);
            if (batch.receiverIds.size >= batch.total) {
              giftBatches.current.delete(batchId);
              showBigGift(batch.gift, batch.targets);
            } else {
              batch.timer = window.setTimeout(() => {
                const pending = giftBatches.current.get(batchId);
                if (!pending) return;
                giftBatches.current.delete(batchId);
                if (pending.targets.length) showBigGift(pending.gift, pending.targets);
              }, 650);
            }
          } else {
            showBigGift(gift, [target]);
          }
        }

        // Keep the existing banner eligibility, appearance and timed dismissal;
        // only its audience changes from this room to every active room.
        if (gift.lucky && giftBarConfig.enabled) {
          const x = Number(event.lucky_multiplier) || 0;
          const win = Number(event.lucky_win) || 0;
          // Show the lucky strip for both wins and losses; the coin rain remains
          // reserved for actual wins inside GiftBanner.
          enqueueBanner({ kind: "lucky", from: sender, to: receiver, gift, qty: amount, x, win, sound: String(event.room_id) === String(roomDbId) });
        } else if (gift.animated || giftBarConfig.staticBanner === "luxury") {
          // The admin's static_banner setting controls whether ordinary gifts
          // also use the luxury strip.
          enqueueBanner({ kind: "luxury", from: sender, to: receiver, gift, qty: amount, sound: String(event.room_id) === String(roomDbId) });
        }
        // Sender and receiver wallets reconcile through their own filtered profile/ledger subscriptions.
      })
      .subscribe();
    giftLiveChannelRef.current = channel;
    return () => {
      if (giftLiveChannelRef.current === channel) giftLiveChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [live, roomDbId, membershipReady, cloudGifts, cloud?.profile?.id, qc, giftBarConfig.enabled, giftBarConfig.soundUrl, seats, assetDisplay]);

  const sendGiftRpc = async (
    g: ShopGift & { id?: string },
    targetId: string,
    quantity: number,
    batchId?: string,
    batchIndex = 1,
    batchTotal = 1,
  ) => {
    if (!g.id) throw new Error("الهدية غير متاحة حاليًا");
    const recipient = user(targetId);
    if (!roomDbId || !recipient.id) throw new Error("اختر مستخدمًا موجودًا فعليًا في الغرفة");
    const { error } = await (supabase as any).rpc("send_catalog_gift", {
      p_catalog_id: g.id,
      p_receiver_id: recipient.id,
      p_room_id: roomDbId,
      p_quantity: quantity,
      p_batch_id: batchId ?? null,
      p_batch_index: batchIndex,
      p_batch_total: batchTotal,
    });
    if (error) throw new Error(error.message);
  };

  const finishGiftQuick = (g: ShopGift & { id?: string }, targetId: string, quantity: number) => {
    setSheet(null);
    setGiftQuick(true);
    setQuickGift({ g, to: targetId, qty: quantity });
    setComboCount(current => {
      const next = Math.min(3, current + 1);
      clearTimeout(comboTimer.current);
      comboTimer.current = setTimeout(() => setComboCount(0), 2200);
      return next;
    });
    clearTimeout(quickGiftTimer.current);
    quickGiftTimer.current = setTimeout(() => { setGiftQuick(false); setQuickGift(null); }, 5000);
  };

  const sendGift = async (g: ShopGift & {id?:string}, targetId: string = giftTo, quantity: number = qty) => {
    // Show the repeat control immediately. The server remains authoritative for
    // balance checks, debit, recipient credit and the persisted room event.
    finishGiftQuick(g, targetId, quantity);
    giftPendingRef.current += 1;
    setGiftSending(true);
    try {
      await sendGiftRpc(g, targetId, quantity);
    } catch (e) {
      toast(e instanceof Error ? e.message : "تعذّر إرسال الهدية");
    } finally {
      giftPendingRef.current = Math.max(0, giftPendingRef.current - 1);
      setGiftSending(giftPendingRef.current > 0);
    }
  };

  const sendGiftToTargets = async (g: ShopGift & {id?:string}, targets: string[], quantity: number) => {
    const uniqueTargets = [...new Set(targets)].filter(uid => giftTargets.includes(uid));
    if (!uniqueTargets.length) { toast("اختر مستخدمًا واحدًا أو أكثر"); return; }
    // Do not block a new tap while another send is in flight: each tap creates
    // its own database transaction and the balance debit is atomic server-side.
    const batchId = uniqueTargets.length > 1 ? crypto.randomUUID() : undefined;
    finishGiftQuick(g, uniqueTargets[0]!, quantity);
    giftPendingRef.current += 1;
    setGiftSending(true);
    try {
      const results = await Promise.allSettled(uniqueTargets.map((uid, i) =>
        sendGiftRpc(g, uid, quantity, batchId, i + 1, uniqueTargets.length)
      ));
      const failures = results.filter(result => result.status === "rejected");
      if (failures.length) {
        const reason = failures[0]?.status === "rejected" ? failures[0].reason : null;
        toast(failures.length === uniqueTargets.length
          ? (reason instanceof Error ? reason.message : "تعذّر إرسال الهدية")
          : `تم إرسال بعض الهدايا، وتعذّر إرسال ${failures.length} من ${uniqueTargets.length}`);
      }
    } finally {
      giftPendingRef.current = Math.max(0, giftPendingRef.current - 1);
      setGiftSending(giftPendingRef.current > 0);
    }
  };

  const mod = {
    mute: (uid: string) => { const i = seats.findIndex((s) => s.uid === uid); if (i < 0) return; const on = !seats[i]!.muted; setSeat(i, { muted: on }); sys(on ? `تم كتم مايك ${user(uid).name}` : `تم إلغاء كتم ${user(uid).name}`); },
    down: (uid: string) => { leaveMic(uid); sys(`تم إنزال ${user(uid).name} من المايك`); },
    kick: (uid: string) => { if (!live || !roomDbId || !uid || uid === "me") return; void (supabase as any).rpc("moderate_room_ban", { p_room_id: roomDbId, p_user_id: uid, p_banned: true }).then(({ error }: { error: { message: string } | null }) => { if (error) { toast(error.message || "تعذّر طرد المستخدم"); return; } leaveMic(uid); setPresent((p) => p.filter((x) => x !== uid)); setRoomMemberIds((p) => p.filter((x) => x !== uid)); sys(`تم طرد ${user(uid).name} ومنعه من العودة حتى فك الطرد`); }); },
    admin: (uid: string) => { toast(`لم يتم تغيير صلاحية ${user(uid).name}؛ تعيين مشرف الغرفة غير موصول بخادم الصلاحيات بعد.`); },
  };

  const shown = (tab === 0 ? msgs : msgs.filter((m) => m.kind === "chat")).filter((m) => m.kind !== "gift" && m.kind !== "lucky");
  const giftTargets = [...new Set((roomMemberIds ?? []).map(uid => uid === cloud?.profile?.id ? "me" : uid).filter(Boolean))];
  const selectedGiftTargets = giftMulti.filter((uid) => giftTargets.includes(uid));
  const onlineCount = present.length;
  useEffect(() => () => {
    clearTimeout(quickGiftTimer.current);
    clearTimeout(comboTimer.current);
    for (const batch of giftBatches.current.values()) if (batch.timer) window.clearTimeout(batch.timer);
    giftBatches.current.clear();
  }, []);

  const leave = () => { if (router.history.canGoBack()) router.history.back(); else void nav({ to: "/", replace: true }); };
  const shareRoom = async () => {
    const url = new URL(`/room/${encodeURIComponent(id)}`, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: roomName, text: `انضم إلى ${roomName}`, url });
        return;
      }
      if (!navigator.clipboard?.writeText) throw new Error("المشاركة غير مدعومة على هذا الجهاز");
      await navigator.clipboard.writeText(url);
      toast("تم نسخ رابط الغرفة");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast(error instanceof Error ? error.message : "تعذّرت مشاركة رابط الغرفة");
    }
  };
  const minimize = () => { setExitMenu(false); leave(); };
  const close = async () => {
    setExitMenu(false);
    setMicOn(false);
    if (live && roomDbId) {
      const { data, error } = await supabase.rpc("leave_room", { p_room_id: roomDbId });
      if (error || data !== true) {
        toast(error?.message || "تعذّر تسجيل مغادرة الغرفة؛ حاول مرة أخرى");
        return;
      }
    }
    setMembershipReady(false);
    setActiveRoom(null);
    leave();
  };

  const tools = [
    {n:'الأغاني',i:Music2,assetKey:'tool_songs',ok:true,f:()=>setSheet({kind:'music'})},
    { n: "المتواجدون", i: Users, assetKey: "tool_members", ok: true, f: () => setSheet({ kind: "members" }) },
    { n: "المطرودون", i: Users, assetKey: "tool_banned", ok: myRole === "owner" || myRole === "admin" || can(myRole, "kickFromRoom"), f: () => { if (!roomDbId) { toast("بيانات الغرفة غير جاهزة"); return; } void (supabase as any).rpc("list_room_bans", { p_room_id: roomDbId }).then(({ data, error }: { data: { user_id: string; created_at: string }[] | null; error: { message: string } | null }) => { if (error) { toast(error.message); return; } setBannedMembers(data ?? []); setSheet({ kind: "bans" }); }); } },
    { n: "الرسائل", i: Mail, assetKey: "tool_messages", ok: true, f: () => { setSheet(null); setExitMenu(false); void nav({ to: "/messages", replace: true }); } },
    { n: "مشاركة", i: Share2, assetKey: "tool_share", ok: true, f: () => { setSheet(null); void shareRoom(); } },
    { n: "تعديل الغرفة", i: Pencil, assetKey: "tool_edit", ok: can(myRole, "editRoom"), f: () => setSheet({ kind: "edit" }) },
    { n: "مسح الدردشة", i: Trash2, assetKey: "tool_clear_chat", ok: can(myRole, "clearChat"), f: () => {
      if (!live || !roomDbId) { toast("الدردشة السحابية غير متاحة الآن"); return; }
      void (supabase as any).rpc("clear_room_chat", { p_room_id: roomDbId }).then(({ error }: { error: { message: string } | null }) => {
        if (error) { toast(error.message || "تعذّر مسح الدردشة"); return; }
        setMsgs((m) => m.filter((x) => x.kind === "notice"));
        seenChatIds.current.clear();
        setSheet(null);
        toast("تم مسح الدردشة للجميع");
      });
    } },
    { n: "قفل المقاعد", i: Lock, assetKey: "tool_lock_seats", ok: can(myRole, "lockSeat"), f: () => { commitSeats((a) => a.map((s, i) => (i && !s.uid ? { ...s, locked: true } : s))); setSheet(null); toast("تم قفل كل المقاعد الفارغة"); } },
    { n: "فتح المقاعد", i: UserPlus, assetKey: "tool_unlock_seats", ok: can(myRole, "lockSeat"), f: () => { commitSeats((a) => a.map((s) => ({ ...s, locked: false }))); setSheet(null); toast("تم فتح المقاعد"); } },
    { n: "كتم الجميع", i: VolumeX, assetKey: "tool_mute_all", ok: can(myRole, "muteAll"), f: () => { commitSeats((a) => a.map((s) => (s.uid && s.uid !== "me" ? { ...s, muted: true } : s))); setSheet(null); sys("قام المالك بكتم جميع المايكات"); } },
    { n: "إلغاء الكتم", i: Volume2, assetKey: "tool_unmute_all", ok: can(myRole, "muteAll"), f: () => { commitSeats((a) => a.map((s) => ({ ...s, muted: false }))); setSheet(null); sys("تم إلغاء كتم الجميع"); } },
  ].filter((t) => t.ok);

  return (
    <div ref={roomRef} dir="rtl" className={`fixed inset-0 z-50 mx-auto max-w-[440px] overflow-hidden bg-night text-night-foreground ${minimized ? "hidden" : ""}`}>
      <img src={roomBg} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" />
      <div className="absolute inset-0 bg-gradient-to-b from-night/50 via-night/10 to-night/90" />
      <div className="relative flex h-full flex-col">
        {cloud?.catalog.filter(c=>c.kind==='welcome'&&c.enabled).map(c=><div key={c.id} className="relative mx-3 mt-2 flex items-center gap-2 rounded-lg bg-night/70 px-3 py-2 text-[11px]">{c.url&&<img src={c.url} alt="" className="h-8 w-10 object-contain"/>}{c.description||c.name}</div>)}
        {serverMegaphone && (() => { const sender = user(serverMegaphone.sender_id); return (
          <div key={serverMegaphone.id} role="status" aria-live="polite" className="relative z-40 mx-3 mt-2 flex min-h-10 items-center gap-2 overflow-hidden rounded-full border border-gold/70 bg-gradient-to-r from-[#10244f]/95 via-[#174e91]/95 to-[#10244f]/95 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg">
            <img src={sender.avatar || room.host} alt="" className="h-7 w-7 shrink-0 rounded-full border border-gold object-cover" />
            <span className="shrink-0 text-gold">بوق الخادم · VIP{serverMegaphone.vip_level}</span>
            <span className="min-w-0 flex-1 truncate">{sender.name}: {serverMegaphone.message}</span>
          </div>
        ); })()}
        {gameWinner && (() => {
          const outcome = String(gameWinner.outcome || "").toLowerCase();
          // Use the exact outcome symbols used by the roulette game itself.
          const outcomeIcon = outcome === "melon" ? "🍉" : outcome === "grape" || outcome === "olive" ? "🫒" : outcome === "seven" || outcome === "77" ? "77" : "🎮";
          const outcomeName = outcome === "melon" ? "بطيخ" : outcome === "grape" || outcome === "olive" ? "زيتون" : outcome === "seven" || outcome === "77" ? "77" : "مكسب اللعبة";
          const outcomeAsset = outcome === "melon" ? gameOutcomeAssets.melon : outcome === "grape" || outcome === "olive" ? gameOutcomeAssets.olive : outcome === "seven" || outcome === "77" ? gameOutcomeAssets.seven : undefined;
          return (
            <div key={gameWinner.id} role="status" aria-live="polite" className="relative z-40 mx-3 mt-2 flex min-h-11 items-center gap-2 overflow-hidden rounded-full border border-gold/70 bg-gradient-to-r from-[#142b58]/95 to-[#0e477f]/95 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg">
              {gameBarAsset?.url && <Media src={gameBarAsset.url} mime={gameBarAsset.mime} className="pointer-events-none absolute inset-0 h-full w-full object-fill" />}
              {gameFrameAsset?.url && <Media src={gameFrameAsset.url} mime={gameFrameAsset.mime} className="pointer-events-none absolute inset-0 h-full w-full object-fill" />}
              <img src={gameWinner.avatar_url} alt="" className="relative h-8 w-8 shrink-0 rounded-full border border-gold object-cover" />
              <span className="relative min-w-0 flex-1 truncate">فوز {gameWinner.user_name} · <b className="text-gold">{outcomeName}</b></span>
              <span className="relative flex shrink-0 items-center gap-1.5 text-gold">{outcomeAsset?.url ? <Media src={outcomeAsset.url} mime={outcomeAsset.mime} className="h-7 w-7 object-contain" /> : <b className="text-base leading-none">{outcomeIcon}</b>}{Number(gameWinner.payout).toLocaleString("en")} عملة</span>
            </div>
          );
        })()}
        {/* top bar */}
        <div className="flex items-center justify-between gap-2 px-3 pt-3">
          <div className="room-pill flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pe-1 ps-0.5">
            <img src={roomCover} alt="" className="h-9 w-9 shrink-0 rounded-full border border-gold/60 object-cover" />
            <div className="min-w-0">
              <p className="max-w-[118px] truncate text-[12.5px] font-extrabold leading-tight">{roomName}</p>
              <span className="id-chip mt-0.5 inline-flex items-center gap-0.5 rounded-full pe-1 text-[9px] font-bold leading-[14px]" dir="ltr"><span className="id-tag rounded-full px-1 text-[7.5px] font-black">ID</span>{live ? room.id : `10${room.id}3143`}</span>
            </div>
            {room.hostId !== "me" && <button onClick={() => { setFollow((f) => !f); toast(follow ? "تم إلغاء متابعة الغرفة" : "تمت متابعة الغرفة"); }} aria-label="متابعة" className="press grid h-6 w-6 shrink-0 place-items-center rounded-full gold-bg text-navy">{follow ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}</button>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button onClick={() => setSheet({ kind: "members" })} className="flex items-center gap-1" aria-label="المتواجدون">
              <span className="flex -space-x-2 space-x-reverse">{present.slice(-3).map((u) => <img key={u} src={user(u).avatar} alt="" className="h-6 w-6 rounded-full border border-night object-cover" />)}</span>
              <span className="rounded-full night-glass px-2 py-0.5 text-[11px] font-bold">{onlineCount}</span>
            </button>
            <div className="relative">
              <button onClick={() => setExitMenu((v) => !v)} aria-label="خروج" className={`press grid h-8 w-8 place-items-center rounded-full ${exitMenu ? "bg-night-foreground text-night" : "night-glass"}`}><Power className="h-4 w-4" /></button>
              {exitMenu && (
                <>
                  <button aria-label="إغلاق القائمة" className="fixed inset-0 z-40 cursor-default" onClick={() => setExitMenu(false)} />
                  <div className="pop-in absolute left-0 top-10 z-50 flex gap-3 rounded-2xl border border-ice/25 bg-night/95 p-3 shadow-2xl backdrop-blur">
                    <button onClick={minimize} className="press flex w-14 flex-col items-center gap-1 text-[11px] font-bold"><span className="grid h-11 w-11 place-items-center rounded-full bg-primary"><Minimize2 className="h-5 w-5" /></span>تصغير</button>
                    <button onClick={close} className="press flex w-14 flex-col items-center gap-1 text-[11px] font-bold"><span className="grid h-11 w-11 place-items-center rounded-full bg-destructive"><X className="h-5 w-5" /></span>إغلاق</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5 px-3">
          <span className="flex items-center gap-1 rounded-full night-glass px-2 py-0.5 text-[11px]"><Coin n={roomTotalCoins} /></span>
          <span className="flex items-center gap-1 rounded-full night-glass px-2 py-0.5 text-[11px]"><Heart className="h-3 w-3 fill-badge text-badge" />{roomInteractionPercent.toLocaleString("en")}%</span>
        </div>

        {/* seats — keep the chat/input area visible when the owner raises the count above 8 */}
        <div
          className="mt-5 grid px-2"
          style={{
            gridTemplateColumns: roomMicCount <= 8 ? "repeat(4,minmax(0,1fr))" : roomMicCount <= 16 ? "repeat(4,minmax(0,1fr))" : "repeat(5,minmax(0,1fr))",
            columnGap: roomMicCount > 16 ? "4px" : "6px",
            rowGap: roomMicCount > 8 ? "8px" : "14px",
          }}
        >
          {seats.map((s, i) => {
            const compact = roomMicCount > 8;
            const avatarSize = compact ? (roomMicCount > 16 ? 40 : 44) : 54;
            const artSize = compact ? (roomMicCount > 16 ? 38 : 42) : 48;
            const nameWidth = compact ? (roomMicCount > 16 ? 64 : 72) : 78;
            const u = s.uid ? user(s.uid) : null;
            const micVipProfile = u ? cloud?.profiles.find(profile => String(profile.uid) === String(u.uid) || profile.id === u.id) : undefined;
            const micTierRaw = u ? vipTierMap[String(Math.max(0, Number(u.vip ?? 0)))] : undefined;
            const micTierCfg = micTierRaw && typeof micTierRaw === 'object' && !Array.isArray(micTierRaw) ? micTierRaw as Record<string, unknown> : {};
            const micVipActive = !!u && Number(u.vip ?? 0) > 0 && (!micVipProfile?.vip_until || Date.parse(micVipProfile.vip_until) > Date.now());
            const micTierAssetId = micVipActive && micTierCfg['special_seat'] !== false ? String(micTierCfg['seat_catalog_id'] ?? '') : '';
            const micTierArt = micTierAssetId ? cloud?.catalog.find(item => item.id === micTierAssetId && item.kind === 'seat' && item.enabled && item.url)?.url : undefined;
            const userSeatArt = micTierArt || seatArt;
            const myMicOff = !!u && !s.micEnabled;
            const isTyping = !!u && (s.uid === "me" ? !!text.trim() : typingUids.has(u.id));
            const speakerUid = u?.uid ? String(u.uid) : "";
            const speaking = !!u && !s.muted && speakingUids.has(speakerUid);
            const speakingLevel = speakingLevels.get(speakerUid) ?? 0;
            const e = s.uid ? emo[s.uid] : undefined;
            return (
              <button key={i} onClick={() => tapSeat(i)} data-seat-uid={s.uid ?? undefined} className="relative flex min-w-0 flex-col items-center">
                <span data-gift-target-avatar={s.uid ?? undefined} data-gift-target-seat={i} className="relative grid place-items-center" style={{ width: avatarSize + 6, height: avatarSize + 10 }}>
                  <span className="seat-shadow" />
                  {speaking && (voiceWaveConfig.enabled && voiceWaveConfig.url ? (
                    <span className="pointer-events-none absolute inset-0 z-[5] grid place-items-center overflow-visible">
                      <span
                        style={{
                          width: `${32 * voiceWaveConfig.size}px`,
                          height: `${32 * voiceWaveConfig.size}px`,
                          animation: `voiceAssetWave ${1.2 / voiceWaveConfig.speed}s ease-in-out infinite alternate`,
                          transform: `scale(${0.85 + Math.min(1, speakingLevel / 100) * 0.25})`,
                          transformOrigin: "center",
                        }}
                        className="block"
                      >
                        <Media src={voiceWaveConfig.url} mime={voiceWaveConfig.mime} className="h-full w-full object-contain" />
                      </span>
                    </span>
                  ) : (
                    <>
                      <span className="voice-wave" style={{ "--voice-level": Math.max(0.55, speakingLevel / 70) } as CSSProperties} />
                      <span className="voice-wave voice-wave-2" style={{ "--voice-level": Math.max(0.65, speakingLevel / 60) } as CSSProperties} />
                      <span className="voice-wave voice-wave-3" style={{ "--voice-level": Math.max(0.75, speakingLevel / 50) } as CSSProperties} />
                    </>
                  ))}
                  {u ? (
                    <Avatar img={u.avatar} frame={u.frame} size={avatarSize} ring={s.muted ? "seat-muted" : speaking ? "ring-2 ring-ice/80" : ""} />
                  ) : s.locked ? (
                    <span className="relative grid place-items-center" style={{ width: avatarSize, height: avatarSize }}>
                      <img src={userSeatArt} alt="" style={{ width: artSize, height: artSize }} className="object-contain opacity-45 grayscale-[60%]" />
                      <span className="absolute bottom-0 grid h-4 w-4 place-items-center rounded-full bg-night/85"><Lock className="h-2.5 w-2.5 text-gold" strokeWidth={2.6} /></span>
                    </span>
                  ) : (
                    <img src={userSeatArt} alt="" style={{ width: artSize, height: artSize }} className="seat-float object-contain" />
                  )}
                  {u && s.muted && <span className="mic-badge mic-badge-muted absolute z-[30] -bottom-0.5 left-0 grid h-4 w-4 place-items-center rounded-full"><MicOff className="h-2 w-2" strokeWidth={3} /></span>}
                  {u && !s.muted && myMicOff && <span className="mic-badge absolute z-[30] -bottom-0.5 left-0 grid h-4 w-4 place-items-center rounded-full"><MicOff className="h-2 w-2" strokeWidth={3} /></span>}
                  {u && s.uid && <span className="absolute -bottom-0.5 right-0"><RoleBadge role={roleOf(s.uid)} className="h-3.5 w-3.5" /></span>}
                  {e && <img key={e.k} src={e.img} alt="" className="emoji-pop pointer-events-none absolute z-20 object-contain" style={{ width: compact ? 38 : 48, height: compact ? 38 : 48 }} />}
                  {isTyping && !e && (
                    <span className="typing-bubble pop-in absolute -top-5 left-1/2 z-10 flex h-4 -translate-x-1/2 items-center gap-[2px] rounded-full px-1.5">
                      <i className="typing-dot" /><i className="typing-dot" /><i className="typing-dot" />
                    </span>
                  )}
                </span>
                <span className="relative z-[1] seat-name mt-1.5 flex max-w-full items-center justify-center gap-0.5 text-[9.5px] font-bold leading-3" style={{ width: nameWidth }}>
                  {speaking && <span className="eq shrink-0"><i /><i /><i /></span>}
                  {u ? <UserName className="user-name truncate" uid={u.uid} name={u.name} /> : <span className="truncate">{i === 0 ? "المضيف" : s.locked ? "مقفول" : `No.${i + 1}`}</span>}
                </span>
                <span className="mt-0.5 flex items-center gap-0.5 rounded-full night-glass px-1 py-[1px] text-[8.5px] leading-3"><Heart className="h-2 w-2 fill-badge text-badge" />{hearts[i]!.toLocaleString("en")}</span>
              </button>
            );
          })}
        </div>

        {entry && <EntryShow key={entry.k} u={user(entry.uid)} onSkip={() => { clearTimeout(entryTimer.current); setEntry(null); playEntry(); }} />}

        {/* chat tabs */}
        <div className="mt-3 flex items-center gap-5 px-4 text-[13.5px]">
          {["الكل", "الدردشة"].map((l, i) => (
            <button key={l} onClick={() => setTab(i)} className={`relative shrink-0 whitespace-nowrap pb-1 ${tab === i ? "font-black" : "opacity-60"}`}>
              <span className={tab === i ? "room-tab-on" : ""}>{l}</span>{tab === i && <span className="gold-bg absolute bottom-0 right-1/2 h-[3px] w-5 translate-x-1/2 rounded-full" />}
            </button>
          ))}
        </div>
        {typingUids.size > 0 && <p className="px-4 text-[10.5px] text-ice/90">{[...typingUids].map(uid => user(uid).name).filter(Boolean).join("، ")} يكتب الآن...</p>}
        <div ref={chatRef} className="no-scrollbar mt-1.5 flex-1 space-y-2 overflow-y-auto px-3 pb-2">
          {shown.map((m) => {
            if (m.kind === "notice") return <div key={m.id} className="flex items-start gap-1.5">
  <button onClick={() => setSheet({ kind: "user", uid: room.ownerId || room.hostId })} className="mt-0.5 shrink-0"><Avatar img={user(room.ownerId || room.hostId).avatar} frame={user(room.ownerId || room.hostId).frame} size={30} /></button>
  <div className="min-w-0">
    <div className="flex items-center gap-1 text-[10.5px]"><span className="font-black text-gold">إعلان الغرفة</span><RoleBadge role="owner" className="h-3.5 w-3.5" /></div>
    <ChatText bubble={user(room.ownerId || room.hostId).bubble} text={m.t} />
  </div>
</div>;
            const u = m.uid ? user(m.uid) : null;
            if (m.kind !== "chat") return (
              <div key={m.id} className={`inline-flex w-fit max-w-[92%] items-center gap-1.5 rounded-2xl px-3 py-1 text-[11.5px] leading-snug ${m.kind === "lucky" ? "lucky-chip" : m.kind === "gift" ? "gift-chip" : "night-glass"}`}>
                {m.gift && <img src={m.gift} alt="" className="h-5 w-5 shrink-0 object-contain drop-shadow" />}
                <span className="min-w-0">
                  {u && <button onClick={() => setSheet({ kind: "user", uid: m.uid! })} className="me-1 font-extrabold text-gold"><UserName uid={u.uid} name={u.name}/></button>}
                  <span className="opacity-95">{m.t}</span>
                </span>
              </div>
            );
            return (
              <div key={m.id} className="flex items-start gap-1.5">
                <button onClick={() => setSheet({ kind: "user", uid: m.uid! })} className="mt-0.5 shrink-0"><Avatar img={u!.avatar} frame={u!.frame} size={30} /></button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[10.5px]">
                    <span className="user-name max-w-[140px] font-bold text-ice">{u!.name}</span>
                    <RoleBadge role={roleOf(m.uid!)} className="h-3.5 w-3.5" /><LevelChip level={u!.level} /><VipChip vip={u!.vip} />
                  </div>
                  <ChatText bubble={u!.bubble} text={m.t}/>
                </div>
              </div>
            );
          })}
        </div>

        {/* bottom dock */}
        <div className="room-dock mx-2.5 mb-3 flex items-center gap-1.5 rounded-full p-1.5">
          <div className="dock-input flex h-10 min-w-0 flex-1 items-center rounded-full ps-3.5 pe-1.5">
            <input value={text} onChange={(e) => { const value = e.target.value; setText(value); broadcastTyping(!!value.trim()); }} onKeyDown={(e) => e.key === "Enter" && send()} maxLength={120} placeholder="اكتب رسالة للغرفة..." className="w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-night-foreground/55" />
            {text.trim() && <button onClick={send} aria-label="إرسال" className="pop-in grid h-7 w-7 shrink-0 place-items-center rounded-full gold-bg text-navy shadow"><Send className="h-3.5 w-3.5 -scale-x-100" /></button>}
          </div>
          <button onClick={() => { setSheet(null); setExitMenu(false); void nav({ to: "/roulette" as any }); }} aria-label="الألعاب" className="dock-btn">{roomUiAsset("dock_games") ? <Media src={roomUiAsset("dock_games")!.url} mime={roomUiAsset("dock_games")!.mime} className="h-6 w-6 object-contain" /> : <Gamepad2 className="h-[18px] w-[18px]" />}</button>
          <button onClick={() => { if (mySeat < 0) { toast("اصعد على مقعد أولاً"); return; } if (seats[mySeat]!.muted) { toast("مايك مكتوم من المشرف"); return; } void toggleMyMic(!micOn); }} aria-label="المايك" className={`dock-btn ${micOn && mySeat >= 0 ? "dock-btn-on" : ""}`}>{roomUiAsset("dock_mic") ? <Media src={roomUiAsset("dock_mic")!.url} mime={roomUiAsset("dock_mic")!.mime} className="h-6 w-6 object-contain" /> : micOn && mySeat >= 0 ? <Mic className="h-[18px] w-[18px]" /> : <MicOff className="h-[18px] w-[18px] opacity-80" />}</button>
          <button onClick={() => setSheet({ kind: "menu" })} aria-label="إعدادات الغرفة" title="إعدادات الغرفة" className="dock-btn">{roomUiAsset("tool_menu") ? <Media src={roomUiAsset("tool_menu")!.url} mime={roomUiAsset("tool_menu")!.mime} className="h-6 w-6 object-contain" /> : <LayoutGrid className="h-[18px] w-[18px]" />}</button>
          <button onClick={() => setSheet({ kind: "emoji" })} aria-label="إيموجي" className="dock-btn">{roomUiAsset("dock_emoji") ? <Media src={roomUiAsset("dock_emoji")!.url} mime={roomUiAsset("dock_emoji")!.mime} className="h-6 w-6 object-contain" /> : <Smile className="h-[18px] w-[18px]" />}</button>
          <button onClick={() => {
            if (giftQuick && quickGift) { void sendGift(quickGift.g, quickGift.to, quickGift.qty); return; }
            setGiftQuick(false); setQuickGift(null); setComboCount(0); clearTimeout(quickGiftTimer.current); clearTimeout(comboTimer.current);
            setGiftMulti([]); setGiftTo(giftTargets[0] ?? room.hostId); setGiftMulti(giftTargets[0] ? [giftTargets[0]] : []); setSheet({ kind: "gift" });
          }} aria-label={giftQuick && quickGift ? "إعادة إرسال الهدية" : "اختيار هدية"} className="dock-btn">
            {giftQuick && quickGift && roomUiAsset("combo_repeat") ? <Media src={roomUiAsset("combo_repeat")!.url} mime={roomUiAsset("combo_repeat")!.mime} className="h-6 w-6 object-contain" /> : giftQuick && quickGift ? <span className="text-[20px] font-black">↻</span> : roomUiAsset("dock_gift") ? <Media src={roomUiAsset("dock_gift")!.url} mime={roomUiAsset("dock_gift")!.mime} className="h-6 w-6 object-contain" /> : <GiftIcon className="h-5 w-5" />}
          </button>
        </div>
      </div>


      {banner && <GiftBanner key={banner.k} b={banner} leaving={bannerLeaving} />}
      {bigGifts.map((bigGift) => (
        <div key={bigGift.k} className={`big-gift pointer-events-none absolute inset-0 z-40 grid place-items-center`}>
          <div
            className="grid h-full w-full place-items-center"
            style={{
              transform: `scale(${bigGift.displayScale * (bigGift.phase === "shrinking" ? 0.12 : 1)})`,
              transition: bigGift.phase === "shrinking" ? `transform ${Math.max(0, Number(assetDisplay.giftShrinkMs ?? 2000) || 2000)}ms linear` : "none"
            }}
          >
            <Media
              src={bigGift.g.img}
              mime={bigGift.g.mime}
              introSkipSeconds={2}
              className={bigGift.g.full ? "h-full w-full object-contain" : "h-[70%] w-full object-contain"}
              playbackRate={Math.max(0.01, Number(bigGift.g.animation_speed ?? 1) * Number(assetDisplay.giftSpeed ?? 1) || 1)}
              onEnded={bigGift.durationMs > 0 ? undefined : bigGift.onEnd}
              loop={bigGift.durationMs > 0}
            />
          </div>
        </div>
      ))}


      {flys.map((fly) => (
        <div key={fly.k} className="pointer-events-none absolute inset-x-0 top-[42%] z-40 flex h-0 justify-center">
          <div
            className="relative flex items-center justify-center"
            style={{
              transform: `translate(${fly.phase === "arrived" ? fly.dx : 0}px, ${fly.phase === "arrived" ? fly.dy : 0}px)`,
              transition: fly.phase === "moving" ? `transform ${fly.durationMs}ms linear` : "none",
              width: fly.phase === "arrived" ? fly.targetSize : 80 * fly.scale,
              height: fly.phase === "arrived" ? fly.targetSize : 80 * fly.scale,
            }}
          >
            <span className="gift-fx-glow absolute inset-0" />
            <img
              src={fly.img}
              alt=""
              style={{
                width: fly.phase === "arrived" ? fly.targetSize : 80 * fly.scale,
                height: fly.phase === "arrived" ? fly.targetSize : 80 * fly.scale
              }}
              className="relative object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,0.45)]"
            />          </div>
        </div>
      ))}

      <Sheet open={sheet?.kind === "user"} onClose={() => setSheet(null)}>
        {sheet?.kind === "user" && (
          <UserCard u={user(sheet.uid)} self={sheet.uid === "me"} role={roleOf(sheet.uid)} myRole={myRole} onMic={seated.includes(sheet.uid)} muted={!!seats.find((s) => s.uid === sheet.uid)?.muted}
            following={profile.following.includes(sheet.uid)}
            onFollow={() => toast(toggleFollow(sheet.uid) ? "تمت المتابعة" : "تم إلغاء المتابعة")}
            onGift={() => {
              const targetId = roomMemberIds.includes(user(sheet.uid).id)
                ? user(sheet.uid).id
                : roomMemberIds.find((uid) => uid !== cloud?.profile?.id);
              if (!targetId) { toast("لا يوجد مستخدم حاليًا داخل الغرفة لإرسال الهدية"); return; }
              setGiftQuick(false);
              setQuickGift(null);
              clearTimeout(quickGiftTimer.current);
              setGiftTo(targetId);
              setSheet({ kind: "gift" });
            }}
            onMention={() => { setText((t) => `@${user(sheet.uid).name} ${t}`); setSheet(null); }}
            onMessage={() => { const target = sheet.uid; setSheet(null); setExitMenu(false); void nav({ to: "/messages", search: { chat: target }, replace: true }); }}
            onMod={(a) => { mod[a](sheet.uid); setSheet(null); }} />
        )}
      </Sheet>

      <Sheet open={sheet?.kind === "seat"} onClose={() => setSheet(null)}>
        {sheet?.kind === "seat" && <><p className="pt-2 text-center text-[12px] text-muted-foreground">{sheet.i === 0 ? "مقعد المضيف" : `المقعد No.${sheet.i + 1}`}</p><ActionList items={seatActions(sheet.i)} onClose={() => setSheet((s) => (s?.kind === "seat" ? null : s))} /></>}
      </Sheet>

      <Sheet open={sheet?.kind === "emoji"} onClose={() => setSheet(null)} dark title="إيموجي متحرك">
        <div className="grid grid-cols-6 gap-y-2 px-3 pb-2 pt-1">
          {emojis.map((e) => <button key={e.k} onClick={() => sendEmoji(e.img)} className="press grid h-12 place-items-center rounded-xl active:bg-night-foreground/10"><img src={e.img} alt="" className="h-10 w-10" /></button>)}
        </div>
        <p className="px-4 text-center text-[10.5px] opacity-60">يظهر الإيموجي فوق صورتك على المايك</p>
      </Sheet>

      <Sheet open={sheet?.kind === "menu"} onClose={() => setSheet(null)} dark title="أدوات الغرفة">
        <div className="grid grid-cols-4 gap-y-3 px-3 pt-2">
          {tools.map((t) => (
            <button key={t.n} onClick={t.f} className="press flex flex-col items-center gap-1">
              <span className="tool-tile grid h-12 w-12 place-items-center rounded-2xl">{t.assetKey && roomUiAsset(t.assetKey) ? <Media src={roomUiAsset(t.assetKey)!.url} mime={roomUiAsset(t.assetKey)!.mime} className="h-8 w-8 object-contain" /> : <t.i className="h-5 w-5 text-ice drop-shadow" />}</span>
              <span className="text-[10.5px]">{t.n}</span>
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet?.kind === "bans"} onClose={() => setSheet(null)} title="إدارة المطرودين">
        <div className="space-y-2 px-3 pb-3">
          {bannedMembers.map(item => <div key={item.user_id} className="flex items-center gap-2 rounded-xl bg-secondary p-2">
            <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-navy" dir="ltr">{item.user_id}</span>
            <button className="rounded-full gold-bg px-3 py-1.5 text-[11px] font-black text-navy" onClick={() => { void (supabase as any).rpc("moderate_room_ban", { p_room_id: roomDbId, p_user_id: item.user_id, p_banned: false }).then(({ error }: { error: { message: string } | null }) => { if (error) { toast(error.message); return; } setBannedMembers(rows => rows.filter(x => x.user_id !== item.user_id)); toast("تم فك الطرد ويمكنه دخول الغرفة الآن"); }); }}>فك الطرد</button>
          </div>)}
          {!bannedMembers.length && <p className="py-6 text-center text-[12px] text-muted-foreground">لا يوجد مستخدمون مطرودون</p>}
        </div>
      </Sheet>
      <Sheet open={sheet?.kind === "members"} onClose={() => setSheet(null)} title={`المتواجدون (${present.length})`}>
        <div className="divide-y divide-border/60 px-3">
          {[...present].sort((a, b) => ["owner", "admin", "member"].indexOf(roleOf(a)) - ["owner", "admin", "member"].indexOf(roleOf(b))).map((uid) => { const u = user(uid); return (
            <button key={uid} onClick={() => setSheet({ kind: "user", uid })} className="flex w-full items-center gap-2.5 py-2 text-start">
              <Avatar img={u.avatar} frame={u.frame} size={42} className="m-1.5" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[13px] font-bold text-navy"><span className="user-name">{uid === "me" ? `${u.name} (أنا)` : u.name}</span><RoleBadge role={roleOf(uid)} /></p>
                <div className="flex items-center gap-1"><LevelChip level={u.level} /><VipChip vip={u.vip} /><SpecialId uid={u.uid} sid={u.sid} className="text-navy" /></div>
              </div>
              {roleOf(uid) !== "member" && <span className="text-[10.5px] text-muted-foreground">{roleLabel[roleOf(uid)]}</span>}
            </button>
          ); })}
        </div>
      </Sheet>

      <Sheet open={sheet?.kind === "edit"} onClose={() => setSheet(null)} title="تعديل الغرفة">
        <div className="mx-4 mb-3 flex items-center justify-between rounded-xl bg-secondary px-3 py-2.5"><span className="text-[12px] font-bold text-navy">تأثيرات الشاشة داخل الغرفة</span><Button size="sm" variant={roomEffectsVisible ? "default" : "outline"} onClick={() => setRoomEffectsVisible(v => !v)}>{roomEffectsVisible ? "إخفاء التأثيرات" : "إظهار التأثيرات"}</Button></div>
        <EditRoom
          name={roomName}
          notice={msgs.find((m) => m.kind === "notice")?.t ?? room.notice}
          cover={roomCover}
          bg={roomBg}
          hasCustomCover={live ? false : Boolean(roomOv?.cover)}
          hasCustomBg={Boolean(roomOv?.bg)}
          micCount={roomMicCount}
          onSave={async (n, t, cover, bg, micCount) => {
            try {
              if (live) {
                const uploadedCover = cover ? await uploadImageDataUrl(cover, "room-covers") : null;
                const uploadedBackground = bg ? await uploadImageDataUrl(bg, "room-backgrounds") : null;
                const { error } = await (supabase as any).rpc("save_room_settings", { p_name: n, p_notice: t, p_cover_url: uploadedCover, p_background_url: uploadedBackground, p_mic_count: micCount });
                if (error) throw new Error(error.message || "تعذّر حفظ إعدادات الغرفة");
                setRoomName(n);
                await qc.invalidateQueries({ queryKey: ["cloud"] });
              } else {
                setRoomName(n);
                setRoomMedia(id, { name: n, notice: t, cover, bg });
              }
              setMsgs((m) => m.map((x) => (x.kind === "notice" ? { ...x, t } : x)));
              setSheet(null);
              toast("تم حفظ إعدادات الغرفة");
            } catch (error) {
              toast(error instanceof Error ? error.message : "تعذّر حفظ صورة الغرفة");
            }
          }}
        />
      </Sheet>

      <Sheet open={sheet?.kind === "gift"} onClose={() => setSheet(null)} dark>
        <div className="gift-tray-anim">
        <div className="px-3 pb-2 pt-1">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-black text-night-foreground">إرسال الهدية إلى</span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">{selectedGiftTargets.length} محدد</span>
            </div>
            <button type="button" disabled={!giftTargets.length} onClick={() => setGiftMulti(selectedGiftTargets.length === giftTargets.length ? [] : giftTargets)} className="shrink-0 rounded-full border border-primary/40 px-2.5 py-1 text-[10px] font-bold text-primary disabled:opacity-40">
              {selectedGiftTargets.length === giftTargets.length && giftTargets.length > 0 ? "إلغاء تحديد الكل" : "تحديد الكل"}
            </button>
          </div>
          <div className="no-scrollbar flex items-start gap-3 overflow-x-auto pb-1">
            {giftTargets.map((uid) => {
              const target = user(uid);
              const si = seats.findIndex((s) => s.uid === uid);
              const selected = selectedGiftTargets.includes(uid);
              return (
                <button type="button" key={uid} aria-pressed={selected} aria-label={`تحديد ${target.name} لإرسال الهدية`} onClick={() => { setGiftTo(uid); setGiftMulti((prev) => prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]); }} className="relative flex w-14 shrink-0 flex-col items-center gap-1">
                  <span className="relative">
                    <img src={target.avatar} alt="" className={`h-10 w-10 rounded-full border-2 object-cover transition ${selected ? "gold-ring border-primary" : "border-transparent opacity-65"}`} />
                    {selected && <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-primary text-[9px] text-navy"><Check className="h-3 w-3" /></span>}
                  </span>
                  <span className="w-full truncate text-center text-[9px] font-bold text-night-foreground">{target.name}</span>
                  {si >= 0 && <span className="text-[8px] text-night-foreground/55">{si === 0 ? "مضيف" : `مقعد ${si + 1}`}</span>}
                </button>
              );
            })}
            {!giftTargets.length && <span className="py-3 text-[11px] text-night-foreground/65">لا يوجد أعضاء حاليون في الغرفة</span>}
          </div>
        </div>
        <div className="flex items-center justify-between px-3">
          <div className="gift-tabs my-1.5 flex gap-1 rounded-full p-1">
            {giftTabs.map((t) => (
              <button key={t.k} onClick={() => { setGTab(t.k); setGSel(0); }} className={`flex h-7 items-center gap-1 rounded-full px-3 text-[12.5px] transition ${gTab === t.k ? "gold-bg font-black text-navy shadow-md" : "opacity-70"}`}>
                {t.n}
              </button>
            ))}
          </div>
          <Link to="/wallet" onClick={() => setSheet(null)} className="flex items-center gap-1 text-[11.5px]"><Coin n={profile.coins} /><span className="text-gold">›</span></Link>
        </div>
        <div className="grid min-h-[176px] grid-cols-4 content-start gap-1.5 px-3 pt-2">
          {list.map((g, i) => (
            <button key={g.id ?? g.n} onClick={() => setGSel(i)} className={`gift-cell relative flex flex-col items-center rounded-xl py-1.5 ${gSel === i ? "gift-cell-on" : ""}`}>
              <Media src={g.img} mime={g.mime} alt={g.n} className={`h-11 w-11 ${gSel === i ? "gift-bob" : ""}`} />
              <span className="mt-0.5 text-[11px]">{g.n}</span>
              <span className="text-[10px] text-gold"><Coin n={g.p} /></span>
            </button>
          ))}
          {!list.length && <p className="col-span-4 py-8 text-center text-[12px] text-night-foreground/70">لا توجد هدايا منشورة حاليًا</p>}
        </div>
        <div className="mt-3 flex items-center gap-2 px-3">
          <div className="no-scrollbar flex flex-1 gap-1 overflow-x-auto">
            {QTYS.map((q) => <button key={q} onClick={() => setQty(q)} className={`h-7 shrink-0 rounded-full px-2.5 text-[11.5px] font-bold ${qty === q ? "gold-bg text-navy" : "border border-night-foreground/20"}`}>×{q}</button>)}
          </div>
          <button disabled={!giftTargets.length || !list[gSel]} onClick={() => { if (!list[gSel] || !selectedGiftTargets.length) { toast("اختر مستخدمًا واحدًا أو أكثر"); return; } void sendGiftToTargets(list[gSel]!, selectedGiftTargets, qty); }} className="press flex h-9 shrink-0 items-center gap-1.5 rounded-full gold-bg px-4 text-[12px] font-black text-navy shadow-lg disabled:opacity-50">
            <span>{giftSending ? "جارٍ..." : selectedGiftTargets.length === giftTargets.length && giftTargets.length > 1 ? "إرسال للكل" : selectedGiftTargets.length > 1 ? "إرسال للأشخاص المتعددين" : "إرسال"}</span>
            {list[gSel] && <span className="rounded-full bg-navy/15 px-1.5 py-0.5 text-[10.5px]">{(list[gSel]!.p * qty).toLocaleString("en")}</span>}
          </button>
        </div>
        </div>
      </Sheet>
      <RoomMusic open={sheet?.kind==='music'} onClose={()=>setSheet(null)} roomId={roomDbId ?? ""}/>
    </div>
  );
}

function GiftBanner({ b, leaving }: { b: Banner; leaving?: boolean }) {
  const { data: cloudData } = useCloud();
  const lucky = b.kind === "lucky";
  const x = b.x ?? 0;
  const value = b.gift.p * b.qty;
  const tier = lucky ? luckyTier(x) ?? "lucky" : luxuryTier(value) ?? "gold";
  // Respect the original banner style saved on each gift in the catalog.
  const style = b.gift.bannerStyle ?? "luxury";
  const barsRow = cloudData?.settings?.find((s: { key?: string }) => s.key === "room_gift_bars") as { value?: unknown } | undefined;
  const bars = barsRow?.value && typeof barsRow.value === "object" && !Array.isArray(barsRow.value) ? barsRow.value as Record<string, unknown> : {};
  const selectedBarId = String(bars[lucky ? "lucky_bar_asset_id" : "luxury_bar_asset_id"] ?? "");
  const selectedFrameId = String(bars[lucky ? "lucky_frame_asset_id" : "luxury_frame_asset_id"] ?? "");
  const selectedBar = cloudData?.assets?.find((a: { id: string }) => a.id === selectedBarId);
  const selectedFrame = cloudData?.assets?.find((a: { id: string }) => a.id === selectedFrameId);
  const giftAssetId = cloudData?.catalog?.find((c) => c.id === b.gift.id)?.asset_id;
  const giftScale = Number(cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === giftAssetId)?.display_scale ?? 1);
  const bannerScale = Math.max(0.5, Math.min(2.5, giftScale));
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[76px] z-30 h-[104px]">
      {lucky && (b.win ?? 0) > 0 && <div className="coin-rain absolute inset-x-0 -top-[84px] h-[60vh] overflow-hidden">{Array.from({ length: 22 }, (_: undefined, i: number) => <img key={i} src={ui.coin} alt="" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.16}s` }} />)}</div>}
      <div className={`gift-banner gb gb-${tier} gb-style-${style} relative mx-auto mt-2 h-[46px] w-[260px] overflow-hidden transition-transform duration-200 ease-in-out ${leaving ? "-translate-x-[115vw]" : "translate-x-0"}`} style={{ transform: `scale(${Math.max(0.5, Math.min(1.8, bannerScale * 0.86))}` }}>
        {selectedBar?.url && <Media src={selectedBar.url} mime={selectedBar.mime} className="pointer-events-none absolute inset-0 z-0 h-full w-full object-fill" />}
        <span className="gb-wing gb-wing-r" /><span className="gb-wing gb-wing-l" />
        <div className="gb-frame absolute inset-0 rounded-[20px] p-[2px]">
          <div className="gb-plate relative flex h-full items-center gap-1.5 overflow-hidden rounded-[16px] pe-[48px] ps-1">
            <Avatar img={b.from.avatar} frame={b.from.frame} size={30} ring="gb-avatar" />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[12px] font-black">{b.from.name}</p>
              {lucky ? (
                <p className="truncate text-[10.5px]">أرسل <b>{b.gift.n}</b></p>
              ) : (
                <p className="truncate text-[10.5px]">أرسل <b>{b.gift.n}</b> إلى <b>{b.to.name}</b></p>
              )}
            </div>
            <span className="gb-gloss" />
          </div>
        </div>
        {selectedFrame?.url && <Media src={selectedFrame.url} mime={selectedFrame.mime} className="pointer-events-none absolute inset-0 z-20 h-full w-full object-fill" />}
        <div className="absolute -top-3 left-0 flex w-[56px] flex-col items-center">
          <span className="gb-halo absolute top-1 h-16 w-16 rounded-full" />
          <Media
            src={b.gift.img}
            mime={b.gift.mime}
            alt=""
            className="banner-gift relative h-[44px] w-[44px] object-contain"
            loop={Number(b.gift.duration_ms ?? 0) > 0}
            introSkipSeconds={2}
            transparentColor={giftAssetId ? (cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === giftAssetId)?.transparent_color ?? null) : null}
            colorTolerance={giftAssetId ? Number(cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === giftAssetId)?.color_tolerance ?? 18) : 18}
          />
          <span className="gb-num relative -mt-1 text-[19px] font-black leading-none" dir="ltr">×{b.qty}</span>
        </div>
        {[8, 26, 47, 63, 81, 94].map((l, i) => <i key={l} className="gb-spark" style={{ left: `${l}%`, top: i % 2 ? "-6px" : "58px", animationDelay: `${i * 0.25}s` }} />)}
      </div>
    </div>
  );
}

function UserCard({ u, self, role, myRole, onMic, muted, following, onFollow, onGift, onMention, onMessage, onMod }: {
  u: User; self: boolean; role: Role; myRole: Role; onMic: boolean; muted: boolean; following: boolean;
  onFollow: () => void; onGift: () => void; onMention: () => void; onMessage: () => void; onMod: (a: "mute" | "down" | "kick" | "admin") => void;
}) {
  const vipCfgRaw = readCloud().settings.find(s => s.key === "vip_protection")?.value;
  const vipCfg = vipCfgRaw && typeof vipCfgRaw === "object" && !Array.isArray(vipCfgRaw) ? vipCfgRaw as Record<string, unknown> : {};
  const vipMin = Math.max(1, Number(vipCfg['min_vip'] ?? 10) || 10);
  const cloudState = readCloud();
  const vipTierRaw = cloudState.settings.find(s => s.key === 'vip_tiers')?.value;
  const vipTierRoot = vipTierRaw && typeof vipTierRaw === 'object' && !Array.isArray(vipTierRaw) ? vipTierRaw as Record<string, unknown> : {};
  const vipTierMap = vipTierRoot['tiers'] && typeof vipTierRoot['tiers'] === 'object' && !Array.isArray(vipTierRoot['tiers']) ? vipTierRoot['tiers'] as Record<string, unknown> : {};
  const vipTierRawCfg = vipTierMap[String(u.vip)];
  const vipTierCfg = vipTierRawCfg && typeof vipTierRawCfg === 'object' && !Array.isArray(vipTierRawCfg) ? vipTierRawCfg as Record<string, unknown> : {};
  const vipProfile = cloudState.profiles.find(profile => String(profile.uid) === String(u.uid) || profile.id === u.id);
  const vipActive = u.vip > 0 && (!vipProfile?.vip_until || Date.parse(vipProfile.vip_until) > Date.now());
  const tierProtect = (key: string) => vipTierCfg[key] === undefined ? vipActive && u.vip >= vipMin && vipCfg[key] !== false : vipActive && vipTierCfg[key] !== false;
  const protectedMute = tierProtect('protect_mute');
  const protectedDown = tierProtect('protect_down');
  const protectedKick = tierProtect('protect_kick') || tierProtect('protect_ban');
  const vipProfileCardId = String(vipCfg['vip_profile_card_asset_id'] ?? '');
  const vipProfileCardAsset = vipProfileCardId ? cloudState.assets.find(asset => asset.id === vipProfileCardId) : undefined;
  const acts: { k: "mute" | "down" | "kick" | "admin"; n: string; ok: boolean; danger?: boolean }[] = self ? [] : [
    { k: "mute", n: muted ? "إلغاء الكتم" : "كتم المايك", ok: onMic && can(myRole, "mute", role) && !(protectedMute && myRole !== "admin") },
    { k: "down", n: "إنزال من المايك", ok: onMic && can(myRole, "kickFromMic", role) && !(protectedDown && myRole !== "admin") },
    { k: "admin", n: role === "admin" ? "إزالة الإشراف" : "تعيين مشرف", ok: can(myRole, "setAdmin", role) },
    { k: "kick", n: "طرد من الغرفة", ok: can(myRole, "kickFromRoom", role) && !(protectedKick && myRole !== "admin"), danger: true },
  ];
  const allowed = acts.filter((a) => a.ok);
  return (
    <div className="px-4">
      <div className={`relative flex items-start gap-3 overflow-hidden rounded-2xl pt-3 ${vipActive && vipProfileCardAsset?.url ? "border border-gold/60 bg-navy/10 px-2 pb-2" : ""}`}>
        {vipActive && vipProfileCardAsset?.url && <Media src={vipProfileCardAsset.url} mime={vipProfileCardAsset.mime} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-90" />}
        <Avatar img={u.avatar} frame={u.frame} size={72} className="relative z-10 m-3" />
        <div className="relative z-10 min-w-0 flex-1 pt-2">
          <p className="flex items-center gap-1 text-[16px] font-black text-navy"><UserName className="user-name" uid={u.uid} name={u.name}/><span className="text-[13px]">{u.flag}</span></p>
          <div className="mt-0.5"><SpecialId uid={u.uid} sid={u.sid} className="text-navy" /></div>
          <UserBadges userId={self ? readCloud().profile?.id ?? "" : u.id} align="start" size={22} />
          <div className="mt-1 flex flex-wrap items-center gap-1"><GenderChip g={u.gender} /><LevelChip level={u.level} /><VipChip vip={u.vip} />{role !== "member" && <span className="flex items-center gap-0.5 rounded-full bg-secondary px-1.5 text-[9.5px] font-bold leading-4 text-navy"><RoleBadge role={role} className="h-3.5 w-3.5" />{roleLabel[role]}</span>}</div>
        </div>
      </div>
      <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{u.bio}</p>
      <div className="mt-2 grid grid-cols-3 rounded-xl bg-secondary py-2 text-center">
        {[["المتابعون", u.fans], ["المتابَعون", u.following], ["الكاريزما", u.charm]].map(([l, n]) => <div key={l as string}><p className="text-[14px] font-black text-navy">{(n as number).toLocaleString("en")}</p><p className="text-[10.5px] text-muted-foreground">{l}</p></div>)}
      </div>
      {u.entry && <div className="mt-2 flex items-center gap-2 rounded-xl bg-secondary px-2 py-1"><img src={entries[u.entry].img} alt="" className="h-8 w-12 object-contain" /><span className="text-[11.5px] text-navy">مركبة الدخول: <b>{entries[u.entry].n}</b></span></div>}
      <div className="mt-3 grid grid-cols-4 gap-2 text-[11px] font-bold">
        {!self && <button onClick={onFollow} className={`press flex flex-col items-center gap-1 rounded-xl py-2 ${following ? "bg-secondary text-muted-foreground" : "bg-primary text-primary-foreground"}`}>{following ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{following ? "متابَع" : "متابعة"}</button>}
        {!self && <button onClick={onGift} className="press flex flex-col items-center gap-1 rounded-xl gold-bg py-2 text-navy"><GiftIcon className="h-4 w-4" />هدية</button>}
        {!self && <button onClick={onMention} className="press flex flex-col items-center gap-1 rounded-xl bg-secondary py-2 text-navy"><AtSign className="h-4 w-4" />إشارة</button>}
        {!self && <button onClick={onMessage} className="press flex flex-col items-center gap-1 rounded-xl bg-secondary py-2 text-navy"><MessageCircle className="h-4 w-4 text-primary" />رسالة</button>}
      </div>
      <Link to="/user/$id" params={{ id: u.id }} className="press mt-2 block rounded-full border border-primary py-2 text-center text-[13px] font-bold text-primary">عرض الملف الشخصي</Link>
      {self && <Link to="/me/edit" className="press mt-2 block rounded-full gold-bg py-2 text-center text-[13px] font-black text-navy">تعديل ملفي الشخصي</Link>}
      {allowed.length > 0 && (
        <div className="mt-3 border-t border-border/60 pt-2">
          <div className="grid grid-cols-2 gap-2">
            {allowed.map((a) => <button key={a.k} onClick={() => onMod(a.k)} className={`press rounded-xl py-2 text-[12px] font-bold ${a.danger ? "bg-destructive/10 text-destructive" : "bg-secondary text-navy"}`}>{a.n}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}

function EditRoom({ name, notice, cover, bg, hasCustomCover, hasCustomBg, micCount, onSave }: {
  name: string; notice: string; cover: string; bg: string; hasCustomCover: boolean; hasCustomBg: boolean; micCount: number;
  onSave: (n: string, t: string, cover: string | null, bg: string | null, micCount: number) => void | Promise<void>;
}) {
  const [n, setN] = useState(name);
  const [t, setT] = useState(notice);
  const [cImg, setCImg] = useState<string | null>(hasCustomCover ? cover : null);
  const [bImg, setBImg] = useState<string | null>(hasCustomBg ? bg : null);
  const [mics, setMics] = useState(Math.min(20, Math.max(1, micCount)));
  const coverRef = useRef<HTMLInputElement | null>(null);
  const bgRef = useRef<HTMLInputElement | null>(null);

  const pick = async (file: File | undefined, kind: "cover" | "bg") => {
    if (!file) return;
    try {
      const url = await readImageFile(file, kind === "bg" ? 720 : 420, 0.8);
      if (kind === "cover") setCImg(url);
      else setBImg(url);
      toast(kind === "cover" ? "تم اختيار صورة الغرفة" : "تم اختيار خلفية الغرفة");
    } catch {
      toast("تعذّر قراءة الصورة، اختر ملف صورة صالحاً");
    }
  };

  return (
    <div className="space-y-3 px-4 pt-1">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-secondary p-2 text-center">
          <img src={cImg || cover} alt="صورة الغرفة" className="mx-auto h-16 w-16 rounded-xl object-cover shadow" />
          <button type="button" onClick={() => coverRef.current?.click()} className="press mt-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
            <ImageIcon className="h-3 w-3" />صورة الغرفة
          </button>
          {cImg && <button type="button" onClick={() => setCImg(null)} className="mt-1 block w-full text-[10px] text-destructive">استعادة الافتراضية</button>}
          <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0], "cover"); e.target.value = ""; }} />
        </div>
        <div className="rounded-xl bg-secondary p-2 text-center">
          <img src={bImg || bg} alt="خلفية الغرفة" className="mx-auto h-16 w-full rounded-xl object-cover shadow" />
          <button type="button" onClick={() => bgRef.current?.click()} className="press mt-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
            <ImageIcon className="h-3 w-3" />خلفية الغرفة
          </button>
          {bImg && <button type="button" onClick={() => setBImg(null)} className="mt-1 block w-full text-[10px] text-destructive">استعادة الافتراضية</button>}
          <input ref={bgRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0], "bg"); e.target.value = ""; }} />
        </div>
      </div>
      <label className="block text-[12px] font-bold text-muted-foreground">اسم الغرفة<input value={n} maxLength={24} onChange={(e) => setN(e.target.value)} className="mt-1 w-full rounded-xl bg-secondary px-3 py-2 text-[14px] text-navy outline-none" /></label>
      <label className="block text-[12px] font-bold text-muted-foreground">عدد الميكات (1–20)<input type="number" min={1} max={20} value={mics} onChange={e => setMics(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} className="mt-1 w-full rounded-xl bg-secondary px-3 py-2 text-[14px] text-navy outline-none" /></label>
      <label className="block text-[12px] font-bold text-muted-foreground">إعلان الغرفة<textarea value={t} maxLength={120} rows={3} onChange={(e) => setT(e.target.value)} className="mt-1 w-full resize-none rounded-xl bg-secondary px-3 py-2 text-[13px] text-navy outline-none" /></label>
      <button onClick={() => { if (n.trim()) void onSave(n.trim(), t.trim(), cImg, bImg, mics); }} className="press w-full rounded-full gold-bg py-2.5 text-[14px] font-black text-navy">حفظ</button>
    </div>
  );
}

function EntryShow({ u, onSkip }: { u: User; onSkip: () => void }) {
  const {catalog, assets, settings, profiles}=useCloudState();
  const {data:cloudData}=useCloud();
  const cloud = u.entry?.startsWith("cloud-") ? catalog.find(c=>`cloud-${c.id}`===u.entry) : undefined;
  const presentation = (cloud?.asset_id ? cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === cloud.asset_id) : undefined) as any;
  const entrySrc = cloud?.url || (u.entry && !u.entry.startsWith("cloud-") ? u.entry : "");
  const entryExtension = entrySrc.split("?")[0]?.split(".").pop()?.toLowerCase() ?? "";
  const entryMime = cloud?.mime || (/^(mp4|webm|mov|m4v|ogv)$/.test(entryExtension) ? "video/" : entryExtension === "gif" ? "image/gif" : entryExtension === "svga" ? "application/x-svga" : "");
  const isVideo = /^video\//i.test(entryMime) || /^(mp4|webm|mov|m4v|ogv)$/.test(entryExtension);
  const isSvga = /svga/i.test(entryMime) || entryExtension === "svga";
  const isGif = /gif/i.test(entryMime) || entryExtension === "gif";
  const nativeAnimation = isVideo || isSvga || isGif;
  const configuredDuration = Number(presentation?.duration_ms ?? 0);
  const meta=(cloud?.metadata ?? {}) as Record<string, unknown>;
  const audioKey=typeof meta["audio_asset_key"] === "string" ? meta["audio_asset_key"] : "";
  const sound=cloudData?.assets.find(a=>a.id===presentation?.audio_asset_id)?.url || assets.find(a=>a.asset_key===audioKey)?.url;
  const vipProfile=profiles.find(profile=>String(profile.uid)===String(u.uid) || profile.id===u.id || profile.special_id===String(u.uid));
  const vipActive=Number(u.vip)>0&&(!vipProfile?.vip_until||Date.parse(vipProfile.vip_until)>Date.now());
  const vipRootRaw=settings.find(item=>item.key==="vip_tiers")?.value;
  const vipRoot=vipRootRaw&&typeof vipRootRaw==="object"&&!Array.isArray(vipRootRaw)?vipRootRaw as Record<string,unknown>:{};
  const vipTiers=vipRoot["tiers"]&&typeof vipRoot["tiers"]==="object"&&!Array.isArray(vipRoot["tiers"])?vipRoot["tiers"] as Record<string,unknown>:{};
  const vipTierRaw=vipTiers[String(Math.min(6,Math.max(1,Number(u.vip)||1)))];
  const vipTier=vipTierRaw&&typeof vipTierRaw==="object"&&!Array.isArray(vipTierRaw)?vipTierRaw as Record<string,unknown>:{};
  const entryBarId=vipActive?String(vipTier["vip_entry_bar_asset_id"]??vipTier["entry_bar_asset_id"]??""):"";
  // findUser/meAsUser already resolve the VIP entry strip; also support both
  // the current and legacy setting keys for older tier configurations.
  const entryBar=u.entryBar || assets.find(asset=>(asset.id===entryBarId || asset.asset_key===entryBarId) && asset.url)?.url;
  useEffect(() => {
    if (!sound) return;
    const audio = new Audio(sound);
    audio.volume = 0.9;
    void audio.play().catch(() => undefined);
    return () => { audio.pause(); audio.currentTime = 0; };
  }, [sound]);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-hidden bg-transparent" role="status" aria-label="دخول الغرفة">
      {entrySrc ? <span
        className="absolute inset-0 block h-full w-full"
        style={{ transform: `scale(${Math.max(0.1, Math.min(10, Number(presentation?.entry_size ?? 1)))})` }}
      >
        <Media
          src={entrySrc}
          mime={entryMime}
          alt=""
          controls={false}
          muted={Boolean(sound)}
          loop={!nativeAnimation || configuredDuration > 0}
          onEnded={nativeAnimation && configuredDuration <= 0 ? onSkip : undefined}
          className="h-full w-full object-contain"
          {...(presentation?.animation_speed != null ? { playbackRate: Math.max(0.1, Math.min(10, Number(presentation.animation_speed))) } : {})}
          transparentColor={presentation?.transparent_color ?? null}
          colorTolerance={Number(presentation?.color_tolerance ?? 18)}
        />
      </span> : <div className="relative z-10 flex flex-col items-center gap-3 text-white"><Avatar img={u.avatar} frame={u.frame} size={92}/><b className="text-xl">{u.name}</b></div>}
      <div className={`absolute inset-x-0 bottom-16 z-20 mx-auto h-12 min-w-[220px] max-w-[90%] overflow-hidden rounded-full ${entryBar ? "bg-transparent" : u.vip >= 5 ? "entry-strip-gold" : "entry-strip"}`}>
        {entryBar && <img src={entryBar} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-fill" onError={e=>{e.currentTarget.src=`/vip-new/vip${Math.min(6,Math.max(1,Number(u.vip)||1))}/entry_bar.webp`;}} />}
        <div className={`entry-strip-track relative z-10 flex h-full w-max items-center gap-2 px-3 ${entryBar ? "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" : ""}`}>
          <Avatar img={u.avatar} frame={u.frame} size={34} />
          <span className="rounded-full bg-black/35 px-3 py-1 text-[15px] font-black leading-tight text-white shadow-sm"><UserName className="max-w-[180px] truncate text-white" uid={u.uid} name={u.name}/></span>
          <VipChip vip={u.vip} uid={u.uid} />
        </div>
      </div>
      <button type="button" onClick={onSkip} className="pointer-events-auto absolute right-4 top-5 z-30 rounded-full border border-white/50 bg-black/70 px-5 py-2 text-[13px] font-black text-white shadow-lg">تخطي</button>
    </div>
  );
}