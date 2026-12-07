import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Power, Mic, MicOff, Smile, LayoutGrid, Mail, Send, Heart, Share2, Plus, Check, Lock, Users, Trash2, Volume2, VolumeX, Pencil, UserPlus, MessageCircle, Gift as GiftIcon, AtSign, Minimize2, X, Music2, Image as ImageIcon, Dices } from "lucide-react";
import { toast } from "./toast";
import { Coin } from "./AppShell";
import { images, ui, entries, bubbles, emojis, giftTabs, type GiftTab, type ShopGift, type User } from "./data";
import { readImageFile, uploadImageDataUrl, uploadOriginalImageFile } from "./imageUpload";
import { addStat, findUser, setProfile, setRoomMedia, spendCoins, toggleFollow, useProfile } from "./profile";
import { can, roleLabel, type Role } from "./permissions";
import { setActiveRoom } from "./session";
import { luckyTier, luxuryTier } from "./banners";
import { ActionList, Avatar, GenderChip, LevelChip, RoleBadge, Sheet, SpecialId, VipChip, Media, mediaKind, UserName, UserBadges } from "./ui";
import { Button } from "@/components/ui/button";
import { readCloud, useCloudState } from "./cloud-state";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCloud, cloudAction } from './cloud';
import { ChatText } from './ChatText';
import { RoomMusic } from './RoomMusic';
import { useAgoraRoom } from './voice';
import { FarmWheelGame } from '@/components/game/FarmWheelGame';
import { ART as FARM_WHEEL_ART } from '@/game/assets';

type Msg = { id: string; kind: "chat" | "sys" | "gift" | "notice" | "lucky"; uid?: string; t: string; gift?: string };
type SeatS = { uid: string | null; locked: boolean; muted: boolean; micEnabled: boolean };
type Sheets = { kind: "user"; uid: string } | { kind: "seat"; i: number } | { kind: "menu" } | { kind: "games" } | { kind: "members" } | { kind: "bans" } | { kind: "edit" } | { kind: "gift" } | { kind: "emoji" } | {kind:'music'} | null;
type Banner = { k: number; kind: "luxury" | "lucky"; from: User; to: User; gift: ShopGift; qty: number; room?: string; x?: number; win?: number; sound?: boolean; durationMs?: number };
type RoomGiftBarItem = { k: number; comboKey: string; gift: ShopGift; sender: User; receivers: User[]; section: GiftTab; count: number; updatedAt: number };
type RouletteWinEvent = { id: string; user_id: string; user_name: string; avatar_url: string; payout: number; round_id?: string; outcome: "melon" | "grape" | "seven" };

const QTYS = [1, 10, 66, 99, 520];
const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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
  const roomBg = live ? (room.bg || images.room) : (roomOv?.bg || images.room);
  const roomControl = live ? (cloud?.roomControls?.find((x: { room_id: string; frame_id?: string | null; banned?: boolean; mic_count?: number; gift_bar_position?: string }) => x.room_id === room.dbId) as { room_id: string; frame_id?: string | null; banned?: boolean; mic_count?: number; gift_bar_position?: string; } | undefined) : undefined;
  const roomMicCount = Math.min(20, Math.max(1, Number(roomControl?.mic_count ?? 8)));
    const voiceWaveConfig = useMemo(() => {
    const row = cloud?.settings?.find((x: { key?: string }) => x.key === "voice_wave");
    const v = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    const assetFor = (id: unknown) => typeof id === "string" ? cloud?.assets?.find((a: { id: string; url?: string }) => a.id === id && a.url) : undefined;
    const asset = assetFor(v["asset_id"]);
    const size = Math.max(0.5, Math.min(2.5, Number(v["size"] ?? 1)));
    const width = Math.max(24, Math.min(120, Number(v["width"] ?? 42)));
    const speed = Math.max(0.25, Math.min(3, Number(v["speed"] ?? 1)));
    const userAssetsRaw = v["by_user"] && typeof v["by_user"] === "object" && !Array.isArray(v["by_user"]) ? v["by_user"] as Record<string, unknown> : {};
    const userAssets: Record<string, { url: string; mime: string; size: number; width: number; speed: number }> = {};
    for (const [key, id] of Object.entries(userAssetsRaw)) {
      const userAsset = assetFor(id);
      if (userAsset?.url) userAssets[key] = { url: userAsset.url, mime: userAsset.mime || "", size, width, speed };
    }
    return {
      url: asset?.url || "",
      mime: asset?.mime || "",
      size,
      width,
      speed,
      userAssets,
    };
  }, [cloud?.settings, cloud?.assets]);
  const meU: User = findUser("me", profile) ?? {
    id: "", uid: "", name: "", avatar: "", frame: null, bubble: "none", entry: null, sid: null,
    level: 1, vip: 0, gender: "m", flag: "", bio: "", fans: 0, following: 0, charm: 0, wealth: 0, gifts: [],
  };
  const user = (uid: string): User => findUser(uid, profile) ?? (uid === "me" ? meU : {
    id: uid, uid, name: "جارٍ التحقق", avatar: "", frame: null, bubble: "none", entry: null, sid: null,
    level: 1, vip: 0, gender: "m", flag: "", bio: "", fans: 0, following: 0, charm: 0, wealth: 0, gifts: [],
  });
  const userRef = useRef(user);
  userRef.current = user;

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
  const vipSeat = vipSeatId ? cloud?.catalog.find(c => c.id === vipSeatId && c.kind === 'seat' && c.enabled && c.url) : undefined;
  const equippedSeat = cloud?.equippedItems.find((i: { user_id: string; catalog_id: string }) =>
    i.user_id === roomOwnerId &&
    cloud.catalog.some(c => c.id === i.catalog_id && c.kind === 'seat' && c.enabled && c.url)
  );
  const seatArt = vipSeat?.url
    || cloud?.catalog.find(c => c.id === equippedSeat?.catalog_id && c.kind === 'seat' && c.enabled && c.url)?.url
    || cloud?.catalog.find(c => c.kind === 'seat' && c.enabled && c.url)?.url
    || "";

  const [roomName, setRoomName] = useState(live ? room.name : roomOv?.name || room.name);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [present, setPresent] = useState<string[]>([]);
  const [seats, setSeats] = useState<SeatS[]>(() => Array.from({ length: roomMicCount }, (_: unknown, i: number) => ({ uid: i === 0 && hostHere ? room.hostId : null, locked: false, muted: false, micEnabled: false })));
  const seatsRef = useRef(seats);
  seatsRef.current = seats;
  const [hearts, setHearts] = useState<number[]>(() => Array.from({ length: roomMicCount }, () => 0));
  const [weeklyGiftCoins, setWeeklyGiftCoins] = useState(0);
  const [roomActivity, setRoomActivity] = useState(0);
  useEffect(() => {
    setSeats(current => Array.from({ length: roomMicCount }, (_: unknown, i: number) =>
      current[i] ?? { uid: i === 0 && hostHere ? room.hostId : null, locked: false, muted: false, micEnabled: false }
    ));
    setHearts(current => Array.from({ length: roomMicCount }, (_: unknown, i: number) => current[i] ?? 0));
  }, [roomMicCount, hostHere, room.hostId]);
  const [micOn, setMicOn] = useState(false);
  const [membershipReady, setMembershipReady] = useState(false);
  const [roomMemberIds, setRoomMemberIds] = useState<string[]>([]);
  const [stealthMemberIds, setStealthMemberIds] = useState<string[]>([]);
  const canInspectStealth = !!cloud?.roles.some(role => role === "admin" || role === "super_admin");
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
  const [showGiftBag, setShowGiftBag] = useState(false);
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [farmWheelOpen, setFarmWheelOpen] = useState(false);
  const rouletteFrameRef = useRef<HTMLIFrameElement | null>(null);
  const rouletteGameOriginRef = useRef("https://vox-royale-roulette-77-voice-play.vercel.app");
  const [gSel, setGSel] = useState(0);
  const [qty, setQty] = useState(1);

  const [giftQuick, setGiftQuick] = useState(false);
  const [quickGift, setQuickGift] = useState<{ g: ShopGift & { id?: string }; to: string; qty: number } | null>(null);
  const [comboCount, setComboCount] = useState(0);
  const [giftMulti, setGiftMulti] = useState<string[]>([]);
  const comboTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const quickGiftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [giftTo, setGiftTo] = useState<string>(room.hostId);
  const [bigGifts, setBigGifts] = useState<Array<{ k: number; g: ShopGift; targets: Array<{ dx: number; dy: number; targetSize?: number }>; durationMs: number; displayScale: number; loop: boolean; repeatCount: number; phase: "original" | "shrinking"; onEnd: () => void; onVideoEnded: () => void; onVideoReplay: () => void; onMediaReady: () => void }>>([]);
  const [roomGiftBars, setRoomGiftBars] = useState<RoomGiftBarItem[]>([]);
  const roomGiftBarTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const roomGiftComboRef = useRef<Map<string, { id: number; lastAt: number; count: number }>>(new Map());
  const cloudState = useCloudState();
  const roomGiftDisplayRaw = cloudState.settings.find(row => row.key === "gift_display")?.value
    ?? cloud?.settings?.find((row: { key?: string }) => row.key === "gift_display")?.value;
  const roomGiftDisplayConfig = roomGiftDisplayRaw && typeof roomGiftDisplayRaw === "object" && !Array.isArray(roomGiftDisplayRaw)
    ? roomGiftDisplayRaw as Record<string, unknown> : {};
  const roomUiAssetsRaw = cloudState.settings.find(row => row.key === "room_ui_assets")?.value
    ?? cloud?.settings?.find((row: { key?: string }) => row.key === "room_ui_assets")?.value;
  const roomUiAssets = roomUiAssetsRaw && typeof roomUiAssetsRaw === "object" && !Array.isArray(roomUiAssetsRaw)
    ? roomUiAssetsRaw as Record<string, unknown> : {};
  const roomUiAsset = (key: string) => {
    const raw = roomUiAssets[key];
    const assetId = typeof raw === "string" ? raw
      : raw && typeof raw === "object" && !Array.isArray(raw)
        ? String((raw as Record<string, unknown>)["asset_id"] ?? (raw as Record<string, unknown>)["id"] ?? (raw as Record<string, unknown>)["asset_key"] ?? "")
        : "";
    return assetId
      ? cloudState.assets.find(asset => (asset.id === assetId || asset.asset_key === assetId) && !!asset.url)
      : undefined;
  };
  const roomGamesRaw = cloudState.settings.find(row => row.key === "room_games")?.value;
  const roomGamesConfig = roomGamesRaw && typeof roomGamesRaw === "object" && !Array.isArray(roomGamesRaw)
    ? roomGamesRaw as Record<string, unknown> : {};
  const rouletteCardName = String(roomGamesConfig["name"] ?? "روليت 77");
  const rouletteCardImageId = String(roomGamesConfig["image_asset_id"] ?? "");
  const rouletteCardBgId = String(roomGamesConfig["background_asset_id"] ?? "");
  const rouletteCardImage = cloudState.assets.find(asset => asset.id === rouletteCardImageId && asset.url);
  const rouletteCardBackground = cloudState.assets.find(asset => asset.id === rouletteCardBgId && asset.url);
  const rouletteConfigRaw = cloudState.settings.find(row => row.key === "roulette_game")?.value;
  const rouletteConfig = rouletteConfigRaw && typeof rouletteConfigRaw === "object" && !Array.isArray(rouletteConfigRaw) ? rouletteConfigRaw as Record<string, unknown> : {};
  const sevenWinAssetId = String(rouletteConfig["seven_win_asset_id"] ?? "");
  const sevenWinAsset = cloudState.assets.find(asset => asset.id === sevenWinAssetId && asset.url);
  const rouletteWinBarConfig = useMemo(() => {
    const row = cloud?.settings?.find((item: { key?: string }) => item.key === "room_gift_bars");
    const value = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    const assetId = typeof value["roulette_win_bar_asset_id"] === "string" ? value["roulette_win_bar_asset_id"] : "";
    const asset = assetId ? cloud?.assets?.find(item => item.id === assetId && item.url) : undefined;
    return {
      url: asset?.url || "",
      mime: asset?.mime || "",
      enabled: value["roulette_win_bar_enabled"] !== false,
      speed: Math.max(0.25, Math.min(4, Number(value["roulette_win_bar_speed"] ?? 1))),
      width: Math.max(180, Math.min(520, Number(value["roulette_win_bar_width"] ?? 360))),
      height: Math.max(36, Math.min(120, Number(value["roulette_win_bar_height"] ?? 48))),
      durationMs: Math.max(1000, Math.min(60000, Number(value["roulette_win_bar_duration_seconds"] ?? 5) * 1000)),
    };
  }, [cloud?.settings, cloud?.assets]);
  const rouletteCardEnabled = roomGamesConfig["enabled"] !== false;
  const farmWheelRaw = cloudState.settings.find(row => row.key === "farm_wheel_game")?.value;
  const farmWheelConfig = farmWheelRaw && typeof farmWheelRaw === "object" && !Array.isArray(farmWheelRaw)
    ? farmWheelRaw as Record<string, unknown> : {};
  const farmWheelCardEnabled = farmWheelConfig["enabled"] !== false;
  const farmWheelName = String(farmWheelConfig["name"] ?? "عجلة المزرعة");
  const farmWheelImageId = String(farmWheelConfig["image_asset_id"] ?? "");
  const farmWheelImage = cloudState.assets.find(asset => asset.id === farmWheelImageId && asset.url);

  const myVipLevel = Number(cloudState.profile?.vip ?? 0);
  const myVipUntil = cloudState.profile?.vip_until;
  const vipRootRawForMegaphone = cloudState.settings.find(row => row.key === "vip_tiers")?.value;
  const vipRootForMegaphone = vipRootRawForMegaphone && typeof vipRootRawForMegaphone === "object" && !Array.isArray(vipRootRawForMegaphone) ? vipRootRawForMegaphone as Record<string, unknown> : {};
  const vipTiersForMegaphone = vipRootForMegaphone["tiers"] && typeof vipRootForMegaphone["tiers"] === "object" && !Array.isArray(vipRootForMegaphone["tiers"]) ? vipRootForMegaphone["tiers"] as Record<string, unknown> : {};
  const myVipTierRaw = vipTiersForMegaphone[String(myVipLevel)];
  const myVipTier = myVipTierRaw && typeof myVipTierRaw === "object" && !Array.isArray(myVipTierRaw) ? myVipTierRaw as Record<string, unknown> : {};
  const myVipPrivileges = myVipTier["privileges"] && typeof myVipTier["privileges"] === "object" && !Array.isArray(myVipTier["privileges"]) ? myVipTier["privileges"] as Record<string, unknown> : {};
  const canSendServerMegaphone = myVipLevel > 0 && !!myVipUntil && Date.parse(myVipUntil) > Date.now() && myVipPrivileges["server_megaphone"] === true;
  const megaphoneDisplayRaw = cloudState.settings.find(row => row.key === "server_megaphone_display")?.value;
  const megaphoneDisplay = megaphoneDisplayRaw && typeof megaphoneDisplayRaw === "object" && !Array.isArray(megaphoneDisplayRaw) ? megaphoneDisplayRaw as Record<string, unknown> : {};
  const megaphoneAssetId = String(megaphoneDisplay["asset_id"] ?? "");
  const megaphoneAsset = cloudState.assets.find(asset => asset.id === megaphoneAssetId && asset.url);
  const megaphoneTopOffset = Math.max(0, Math.min(200, Number(megaphoneDisplay["top_offset_px"] ?? 12) || 0));
  const megaphonePosition = String(megaphoneDisplay["horizontal_position"] ?? "center");
  const megaphonePositionClass = megaphonePosition === "left" ? "left-3 translate-x-0" : megaphonePosition === "right" ? "right-3 translate-x-0" : "left-1/2 -translate-x-1/2";
  const roomPriority = (uid: string) => {
    const member = cloudState.profiles.find(row => row.id === uid || String(row.uid) === uid || row.special_id === uid);
    const level = Number(member?.vip ?? 0);
    if (!member || level < 1 || !member.vip_until || Date.parse(member.vip_until) <= Date.now()) return 0;
    const raw = vipTiersForMegaphone[String(level)];
    const cfg = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const privileges = cfg["privileges"] && typeof cfg["privileges"] === "object" && !Array.isArray(cfg["privileges"]) ? cfg["privileges"] as Record<string, unknown> : {};
    return privileges["room_priority"] === true ? level : 0;
  };
  const qc = useQueryClient();
  const [flys, setFlys] = useState<Array<{ k: number; img: string; mime?: string | null | undefined; playbackRate: number; dx: number; dy: number; durationMs: number; holdMs: number; scale: number; targetSize: number; naturalEnd: boolean; phase: "start" | "moving" | "arrived" }>>([]);
  const giftBatches = useRef<Map<string, { gift: ShopGift; sender: User; targets: Array<{ dx: number; dy: number; targetSize?: number }>; receivers: User[]; receiverIds: Set<string>; total: number; quantity: number; timer?: number }>>(new Map());
  // Track local optimistic displays so the sender sees the gift immediately
  // without replaying the same animation when the authoritative row arrives.
  const optimisticGiftEventsRef = useRef<Map<string, { count: number; expiresAt: number }>>(new Map());
  const seenGiftEventIdsRef = useRef<Set<string>>(new Set());
  const giftAudioRef = useRef<Map<number, HTMLAudioElement>>(new Map());
  const giftAudioSyncRef = useRef<Map<number, number>>(new Map());
  const giftCancelHandlersRef = useRef<Map<number, () => void>>(new Map());
  const pendingGiftAnimationsRef = useRef<Array<{ gift: ShopGift; targets: Array<{ dx: number; dy: number; targetSize?: number }> }>>([]);
  const giftAnimationTransitionRef = useRef(false);
  const activeBigGiftRef = useRef(false);
  const activeBigGiftIsVideoRef = useRef(false);
  const activeBigGiftEndRef = useRef<(() => void) | null>(null);
  const showBigGiftRef = useRef<(gift: ShopGift, targets: Array<{ dx: number; dy: number; targetSize?: number }>) => void>(() => undefined);
  const giftLiveChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => {
    for (const timer of roomGiftBarTimers.current.values()) clearTimeout(timer);
    roomGiftBarTimers.current.clear();
    for (const batch of giftBatches.current.values()) if (batch.timer) clearTimeout(batch.timer);
    giftBatches.current.clear();
  }, []);
  useEffect(() => {
    const root = roomRef.current;
    const viewport = window.visualViewport;
    if (!root) return;
    // Resize the room to the visible WebView viewport. The flex chat area
    // contracts while the composer stays immediately above the keyboard.
    const syncVisibleViewport = () => {
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      root.style.top = `${Math.max(0, top)}px`;
      root.style.height = `${Math.max(1, height)}px`;
      root.style.minHeight = `${Math.max(1, height)}px`;
      root.style.maxHeight = `${Math.max(1, height)}px`;
      root.style.bottom = "auto";
    };
    viewport?.addEventListener("resize", syncVisibleViewport);
    viewport?.addEventListener("scroll", syncVisibleViewport);
    window.addEventListener("resize", syncVisibleViewport);
    window.addEventListener("orientationchange", syncVisibleViewport);
    syncVisibleViewport();
    return () => {
      viewport?.removeEventListener("resize", syncVisibleViewport);
      viewport?.removeEventListener("scroll", syncVisibleViewport);
      window.removeEventListener("resize", syncVisibleViewport);
      window.removeEventListener("orientationchange", syncVisibleViewport);
      root.style.removeProperty("top");
      root.style.removeProperty("height");
      root.style.removeProperty("min-height");
      root.style.removeProperty("max-height");
      root.style.removeProperty("bottom");
    };
  }, []);
  const [text, setText] = useState("");
  const [chatFocused, setChatFocused] = useState(false);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const [megaphoneSending, setMegaphoneSending] = useState(false);
  const [serverMegaphone, setServerMegaphone] = useState<{ id: string; message: string; senderId: string; senderName: string; vipLevel: number; expiresAt: string } | null>(null);
  const [typingUids, setTypingUids] = useState<Set<string>>(() => new Set());
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimers = useRef<Map<string, number>>(new Map());
  const lastTypingBroadcast = useRef(0);
  const [emo, setEmo] = useState<Record<string, { k: number; img: string; mime?: string | null; scale: number }>>({});
  const [entry, setEntry] = useState<{ k: number; uid: string } | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bannerReadyKeyRef = useRef<number | null>(null);
  const [rouletteWinBanner, setRouletteWinBanner] = useState<RouletteWinEvent | null>(null);
  const rouletteWinTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showNextRouletteWinnerRef = useRef<(() => void) | null>(null);
  const rouletteWinPumpActiveRef = useRef(false);
  const rouletteWinQueueRef = useRef<RouletteWinEvent[]>([]);
  const rouletteWinSeenRef = useRef<Set<string>>(new Set());
  const rouletteWinActiveRef = useRef<RouletteWinEvent | null>(null);
  useEffect(() => () => {
    if (rouletteWinTimerRef.current) clearTimeout(rouletteWinTimerRef.current);
    rouletteWinTimerRef.current = undefined;
    rouletteWinQueueRef.current = [];
    rouletteWinActiveRef.current = null;
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = undefined;
    bannerQ.current = [];
    bannerBusy.current = false;
  }, []);
  const [roomEffectsVisible, setRoomEffectsVisible] = useState(() => { try { return localStorage.getItem(`vox-room-effects:${id}`) !== "false"; } catch { return true; } });
  const [bannerLeaving, setBannerLeaving] = useState(false);
  const sendRouletteAuth = async (targetOrigin = rouletteGameOriginRef.current) => {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) { toast("سجّل الدخول أولاً لفتح اللعبة"); return; }
    rouletteFrameRef.current?.contentWindow?.postMessage({
      type: "VOX_ROULETTE_AUTH",
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      supabaseUrl: import.meta.env["VITE_SUPABASE_URL"],
      publishableKey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
      user: { id: data.session.user.id, name: meU.name || "لاعب", avatar: meU.avatar || "" },
    }, targetOrigin);
  };
  useEffect(() => {
    const handleGameMessage = (event: MessageEvent) => {
      let trustedGameOrigin = false;
      try {
        const origin = new URL(event.origin);
        trustedGameOrigin = origin.protocol === "https:" &&
          (origin.hostname === "vox-royale-roulette-77-voice-play.vercel.app" ||
           (origin.hostname.startsWith("vox-royale-roulette-77-") && origin.hostname.endsWith("-voice-play.vercel.app")));
      } catch {}
      if (event.source !== rouletteFrameRef.current?.contentWindow || !trustedGameOrigin) return;
      rouletteGameOriginRef.current = event.origin;
      if (event.data?.type === "VOX_ROULETTE_READY") {
        void sendRouletteAuth(event.origin);
        return;
      }
      if (event.data?.type === "VOX_OPEN_WALLET") {
        setRouletteOpen(false);
        void nav({ to: "/wallet" });
      }
    };
    window.addEventListener("message", handleGameMessage);
    return () => window.removeEventListener("message", handleGameMessage);
  }, [nav]);
  useEffect(() => {
    if (!rouletteOpen) return;
    void sendRouletteAuth();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.access_token) return;
      rouletteFrameRef.current?.contentWindow?.postMessage({
        type: "VOX_ROULETTE_AUTH",
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        supabaseUrl: import.meta.env["VITE_SUPABASE_URL"],
        publishableKey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
        user: { id: session.user.id, name: meU.name || "لاعب", avatar: meU.avatar || "" },
      }, rouletteGameOriginRef.current);
    });
    return () => data.subscription.unsubscribe();
  }, [rouletteOpen, meU.name, meU.avatar]);
  useEffect(() => {
    const channel = supabase.channel("global-server-megaphone")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "server_megaphone_events" }, payload => {
        const event = payload.new as { id: string; sender_id: string; message: string; vip_level: number; expires_at: string };
        const state = readCloud();
        const sender = event.sender_id === state.profile?.id ? state.profile : state.profiles.find(row => row.id === event.sender_id);
        setServerMegaphone({ id: event.id, message: event.message, senderId: event.sender_id, senderName: sender?.name || "عضو VIP", vipLevel: Number(event.vip_level) || 1, expiresAt: event.expires_at });
      })
      .subscribe();
    return () => { if (rouletteWinTimerRef.current) clearTimeout(rouletteWinTimerRef.current); rouletteWinTimerRef.current = undefined; rouletteWinQueueRef.current = []; void supabase.removeChannel(channel); };
  }, [cloud?.profile?.id]);
  useEffect(() => {
    if (!serverMegaphone) return;
    const delay = Math.max(0, Date.parse(serverMegaphone.expiresAt) - Date.now());
    const timer = window.setTimeout(() => setServerMegaphone(current => current?.id === serverMegaphone.id ? null : current), delay);
    return () => window.clearTimeout(timer);
  }, [serverMegaphone?.id]);
  useEffect(() => { try { localStorage.setItem(`vox-room-effects:${id}`, String(roomEffectsVisible)); } catch { /* storage may be unavailable */ } }, [id, roomEffectsVisible]);
  const [assetDisplay, setAssetDisplay] = useState({ giftScale: 1, entryScale: 1, frameScale: 1, fullscreen: true, giftDurationMs: 0, entryDurationMs: 0, giftRepeatMultiplier: 1, entryRepeatMultiplier: 1, giftFlyMs: 2500, giftSpeed: 1, giftShrinkMs: 2000, giftAvatarMs: 2000 });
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
  const push = (m: Omit<Msg, "id">) => { setMsgs((a) => [...a.slice(-80), { ...m, id: nid() }]); setRoomActivity(value => value + 1); };
  const sys = (t: string, uid?: string) => push({ kind: "sys", t, ...(uid ? { uid } : {}) });
  const showEmoji = (uid: string, img: string, mime?: string | null) => {
    const k = Date.now() + Math.random();
    const emojiRaw = cloudState.settings.find(setting => setting.key === "animated_emoji")?.value;
    const emojiSettings = emojiRaw && typeof emojiRaw === "object" && !Array.isArray(emojiRaw) ? emojiRaw as Record<string, unknown> : {};
    const durationMs = Math.max(250, Math.min(120000, Number(emojiSettings["duration_ms"] ?? 2600) || 2600));
    const repeatMultiplier = Math.max(1, Math.min(20, Number(emojiSettings["repeat_multiplier"] ?? 1) || 1));
    const scale = Math.max(0.25, Math.min(5, Number(emojiSettings["display_scale"] ?? 1) || 1));
    setEmo((e) => ({ ...e, [uid]: { k, img, scale, ...(mime ? { mime } : {}) } }));
    setRoomActivity(value => value + 1);
    window.setTimeout(() => setEmo((e) => { if (e[uid]?.k !== k) return e; const n = { ...e }; delete n[uid]; return n; }), durationMs * repeatMultiplier);
  };

  // Entry effects are swapped in-place; never insert a blank three-second gap
  // between queued users. Configured duration keeps looping media alive until
  // its exact end time, then the next entry is mounted immediately.
  const playEntry = () => {
    const next = entryQ.current.shift();
    if (!next) { entryBusy.current = false; setEntry(null); return; }
    entryBusy.current = true;
    clearTimeout(entryTimer.current);
    setEntry({ k: Date.now(), uid: next });
    const selectedEntry = user(next).entry;
    const directEntryAssetId = selectedEntry?.startsWith("asset-") ? selectedEntry.slice(6) : "";
    const entryCatalog = selectedEntry?.startsWith("cloud-") ? cloud?.catalog.find(c => `cloud-${c.id}` === selectedEntry) : undefined;
    const directEntryAsset = directEntryAssetId ? cloud?.assets.find(asset => asset.id === directEntryAssetId) : undefined;
    const entryAsset = entryCatalog ?? directEntryAsset;
    const entryMime = entryAsset?.mime ?? "";
    const entryUrl = entryAsset?.url ?? "";
    const isEntryVideo = mediaKind(entryUrl, entryMime) === "video";
    const presentation = entryAsset?.id ? cloud?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === entryAsset.id) : undefined;
    const globalEntryDuration = Number(roomGiftDisplayConfig["entry_duration_ms"] ?? 0);
    const baseDuration = globalEntryDuration > 0 ? globalEntryDuration : Number((presentation as any)?.duration_ms ?? 0);
    const entryRepeatMultiplier = Math.max(0.01, Number(roomGiftDisplayConfig["entry_repeat_multiplier"] ?? assetDisplay.entryRepeatMultiplier ?? 1) || 1);
    const configuredDuration = baseDuration > 0 ? baseDuration * entryRepeatMultiplier : 0;
    const isTimedEntry = isEntryVideo || /gif|svga|apng/i.test(entryMime) || /\.(gif|svga|apng)(?:[?#]|$)/i.test(entryUrl);
    const hasNaturalEnd = isEntryVideo || /gif|svga/i.test(entryMime) || /\.(gif|svga)(?:[?#]|$)/i.test(entryUrl);
    // Never let an admin duration timer cut off a video/GIF/SVGA entry.
    // Native animated media advances the queue only after its real end event.
    if (!hasNaturalEnd) entryTimer.current = setTimeout(
      playEntry,
      configuredDuration > 0 ? Math.max(100, Math.min(120000, configuredDuration)) : (isTimedEntry ? 60000 : 4500),
    );
  };
  const enqueueEntry = (uid: string) => { if (!user(uid).entry) return; entryQ.current.push(uid); if (!entryBusy.current) playEntry(); };

  // Gift sequence: original in the center -> 2-second shrink/copy phase -> slow copies
  // travel to every selected avatar -> each copy covers the avatar for 2 seconds -> disappears.
  const showGiftFly = (
    img: string,
    targets: Array<{ dx: number; dy: number; targetSize?: number }>,
    durationMs = assetDisplay.giftFlyMs,
    scale = 1,
    mime?: string | null,
    minimumHoldMs = 0,
    forceTimed = false,
    disappearOnArrival = false,
  ) => {
    const duration = Math.max(250, Number(durationMs) || 1400);
    const kind = mediaKind(img, mime);
    const extension = img.split(/[?#]/, 1)[0]?.split(".").pop()?.toLowerCase() ?? "";
    const naturalEnd = !forceTimed && (kind === "video" || kind === "svga" || (kind === "image" && extension === "gif"));
    // Video-gift thumbnails are deliberately short-lived after reaching the
    // recipient avatar; the full video is announced in its own room ticker.
    const holdMs = forceTimed ? Math.max(1000, Number(minimumHoldMs) || 1000) : naturalEnd || disappearOnArrival ? 0 : Math.max(2000, Math.max(0, Number(minimumHoldMs) || 0));
    const items = targets.map((target, i) => ({
      k: Date.now() + i + Math.random(),
      img,
      mime,
      dx: target.dx,
      dy: target.dy,
      durationMs: duration,
      holdMs,
      playbackRate: 1,
      scale,
      targetSize: forceTimed
        ? Math.min(56, Math.max(36, Number(target.targetSize ?? 44)))
        : Math.max(Number(target.targetSize ?? 88), 88),
      naturalEnd,
      phase: "start" as const,
    }));
    setFlys(current => [...current, ...items]);
    const itemKeys = new Set(items.map(item => item.k));
    requestAnimationFrame(() => {
      setFlys(current => current.map(item => itemKeys.has(item.k) ? { ...item, phase: "moving" as const } : item));
    });
    if (!items.some(item => item.naturalEnd)) {
      window.setTimeout(() => {
        setFlys(current => current.filter(item => !itemKeys.has(item.k)));
      }, duration + holdMs);
    }
  };

  const showBigGift = (gift: ShopGift, targets: Array<{ dx: number; dy: number; targetSize?: number }>) => {
    // One visual lane: queue sends rather than rendering multiple gifts in
    // separate screen tiles. A playing video always completes before the next.
    if (giftAnimationTransitionRef.current) {
      pendingGiftAnimationsRef.current.push({ gift, targets });
      return;
    }
    if (activeBigGiftRef.current) {
      pendingGiftAnimationsRef.current.push({ gift, targets });
      giftAnimationTransitionRef.current = true;
      if (activeBigGiftIsVideoRef.current) return;
      activeBigGiftEndRef.current?.();
      window.setTimeout(() => {
        if (!giftAnimationTransitionRef.current) return;
        giftAnimationTransitionRef.current = false;
        const next = pendingGiftAnimationsRef.current.shift();
        if (next) showBigGiftRef.current(next.gift, next.targets);
      }, 320);
      return;
    }
    // Uploaded video/GIF/SVGA files play once at their original playback rate.
    // All legacy duration/repeat controls are ignored for native media.
    const videoRepeatCount = 1;
    const giftExtension = gift.img.split('?')[0]?.split('.').pop()?.toLowerCase() ?? '';
    const giftMime = String(gift.mime ?? '').toLowerCase();
    const isVideoGift = mediaKind(gift.img, gift.mime) === "video" || giftMime.startsWith("video/") || ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi', 'flv', 'ts', '3gp', 'mpeg', 'mpg'].includes(giftExtension);
    const usesNativeEnd = isVideoGift || ['gif', 'svga', 'mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi', 'flv', 'ts', '3gp', 'mpeg', 'mpg'].includes(giftExtension) ||
      giftMime.includes('gif') || giftMime.startsWith('video/') || giftMime.includes('svga');
    // Video repeats the configured number of complete plays. Keep its final
    // decoded frame visible until the admin minimum duration and matching audio
    // have both finished; never cut off a source that runs longer than the minimum.
    const timedAnimatedLoop = false; // Never loop or truncate uploaded animation because of legacy duration controls.
    // Never shrink a video gift on a timer while its source is still playing.
    // Let the native player reach its real end (and complete configured repeats);
    // the configured duration is a minimum hold, not permission to cut the clip.
    const loopVideoGiftForDuration = false;
    const isStaticImageGift = mediaKind(gift.img, gift.mime) === "image" && !usesNativeEnd;
    const duration = usesNativeEnd ? 0 : isStaticImageGift ? 1000 : 4200; // Static images use a fast one-second presentation.
    const configuredGiftScale = Number(isVideoGift
      ? roomGiftDisplayConfig["video_gift_scale"] ?? roomGiftDisplayConfig["gift_scale"] ?? 1
      : roomGiftDisplayConfig["gift_scale"] ?? 1);
    const displayScale = Number(gift.display_scale ?? 1) * (Number.isFinite(configuredGiftScale) && configuredGiftScale > 0 ? configuredGiftScale : 1);
    const shrinkMs = isStaticImageGift ? 300 : 250;
    const k = Date.now() + Math.random();
    let finished = false;
    let cancelled = false;
    let timer: number | undefined;
    let shrinkTimer: number | undefined;
    let startedAt = 0;
    let actualVideoDurationMs = 0;
    let mediaEnded = !usesNativeEnd;
    let soundEnded = !gift.soundUrl;
    const finish = () => {
      if (finished || cancelled) return;
      finished = true;
      if (timer) window.clearTimeout(timer);
      if (shrinkTimer) window.clearTimeout(shrinkTimer);
      const syncTimer = giftAudioSyncRef.current.get(k);
      if (syncTimer !== undefined) { window.clearInterval(syncTimer); giftAudioSyncRef.current.delete(k); }
      const audio = giftAudioRef.current.get(k);
      if (audio) { audio.pause(); audio.currentTime = 0; audio.onended = null; audio.onerror = null; giftAudioRef.current.delete(k); }
      if (isVideoGift) {
        // Video gifts stay full-size for their complete native duration, then
        // disappear in place. They never shrink, clone, or fly to an avatar.
        giftCancelHandlersRef.current.delete(k);
        activeBigGiftRef.current = false;
        activeBigGiftIsVideoRef.current = false;
        activeBigGiftEndRef.current = null;
        setBigGifts(current => current.filter(item => item.k !== k));
        if (giftAnimationTransitionRef.current) {
          window.setTimeout(() => {
            if (!giftAnimationTransitionRef.current) return;
            giftAnimationTransitionRef.current = false;
            const next = pendingGiftAnimationsRef.current.shift();
            if (next) showBigGiftRef.current(next.gift, next.targets);
          }, 0);
        }
        return;
      }
      setBigGifts(current => current.map(item => item.k === k ? { ...item, phase: "shrinking" as const } : item));
      shrinkTimer = window.setTimeout(() => {
        giftCancelHandlersRef.current.delete(k);
        if (cancelled) return;
        activeBigGiftRef.current = false;
        activeBigGiftIsVideoRef.current = false;
        activeBigGiftEndRef.current = null;
        setBigGifts(current => current.filter(item => item.k !== k));
        showGiftFly(gift.img, targets, 250, displayScale, gift.mime, 0, false, isStaticImageGift);
      }, shrinkMs);
    };
    const tryFinish = () => {
      if (!startedAt || finished || cancelled) return;
      const remaining = duration - (Date.now() - startedAt);
      if (remaining > 0) {
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(tryFinish, remaining);
        return;
      }
      if (mediaEnded && soundEnded) finish();
      // Once the minimum duration has elapsed, wait for the real media end
      // events instead of polling or allowing either track to loop.
    };
    const onVideoEnded = () => {
      if (cancelled) return;
      mediaEnded = true;
      // If the source ends naturally (no configured repeat window), stop its
      // companion track at the same media boundary. Never leave audio running
      // over a vanished video surface.
      if (!loopVideoGiftForDuration) {
        const audio = giftAudioRef.current.get(k);
        if (audio) {
          audio.pause();
          audio.currentTime = 0;
        }
        soundEnded = true;
      }
      tryFinish();
    };
    const onVideoReplay = () => {
      const audio = giftAudioRef.current.get(k);
      if (!audio || finished || cancelled) return;
      mediaEnded = false;
      soundEnded = false;
      try { audio.currentTime = 0; } catch { /* the audio element will reset on play */ }
      void audio.play().catch(() => { soundEnded = true; tryFinish(); });
    };
    const onMediaReady = (video?: HTMLVideoElement) => {
      if (cancelled) return;
      if (video && Number.isFinite(video.duration) && video.duration > 0) actualVideoDurationMs = video.duration * 1000;
      // A decode/network failure is not completion. Keep the original-size gift visible;
      // only a confirmed native ended event may start the shrink transition.
      if (startedAt) return;
      startedAt = Date.now();
      if (gift.soundUrl) {
        const audio = new Audio(gift.soundUrl);
        audio.preload = "auto";
        audio.loop = loopVideoGiftForDuration;
        audio.volume = 0.9;
        audio.onended = () => { soundEnded = true; tryFinish(); };
        audio.onerror = () => { soundEnded = true; tryFinish(); };
        giftAudioRef.current.set(k, audio);
        const startCompanionAudio = () => {
          if (finished || cancelled || !giftAudioRef.current.has(k)) return;
          // Align the sound to the video's actual playback clock, not to the
          // time the network happened to finish loading the audio file.
          if (video && Number.isFinite(video.currentTime)) audio.currentTime = video.currentTime;
          if (video) audio.playbackRate = video.playbackRate;
          void audio.play().catch(() => { soundEnded = true; tryFinish(); });
          if (video) {
            const syncTimer = window.setInterval(() => {
              if (finished || cancelled || mediaEnded || audio.ended || audio.paused) return;
              const drift = video.currentTime - audio.currentTime;
              if (Math.abs(drift) > 0.12) {
                try { audio.currentTime = Math.max(0, video.currentTime); } catch { /* wait for next sync tick */ }
              }
              audio.playbackRate = video.playbackRate;
            }, 250);
            giftAudioSyncRef.current.set(k, syncTimer);
          }
        };
        if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) startCompanionAudio();
        else audio.addEventListener("canplay", startCompanionAudio, { once: true });
      }
      timer = window.setTimeout(tryFinish, duration);
    };
    const loop = timedAnimatedLoop || loopVideoGiftForDuration;
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      if (shrinkTimer) window.clearTimeout(shrinkTimer);
      const syncTimer = giftAudioSyncRef.current.get(k);
      if (syncTimer !== undefined) { window.clearInterval(syncTimer); giftAudioSyncRef.current.delete(k); }
      const audio = giftAudioRef.current.get(k);
      if (audio) { audio.pause(); audio.currentTime = 0; audio.onended = null; audio.onerror = null; giftAudioRef.current.delete(k); }
      giftCancelHandlersRef.current.delete(k);
      setBigGifts(current => current.filter(item => item.k !== k));
    };
    giftCancelHandlersRef.current.set(k, cancel);
    activeBigGiftRef.current = true;
    activeBigGiftIsVideoRef.current = isVideoGift;
    activeBigGiftEndRef.current = finish;
    setBigGifts([{ k, g: gift, targets, durationMs: duration, displayScale, loop, repeatCount: isVideoGift ? videoRepeatCount : 1, phase: "original", onEnd: finish, onVideoEnded, onVideoReplay, onMediaReady }]);
  };
  showBigGiftRef.current = showBigGift;

  const cancelGiftAnimations = (broadcast = false) => {
    if (broadcast) {
      const channel = giftLiveChannelRef.current;
      if (channel) void channel.send({ type: "broadcast", event: "gift_skip", payload: { room_id: roomDbId, user_id: cloud?.profile?.id ?? null, at: Date.now() } });
    }
    for (const cancel of [...giftCancelHandlersRef.current.values()]) cancel();
    giftCancelHandlersRef.current.clear();
    for (const audio of giftAudioRef.current.values()) { audio.pause(); audio.currentTime = 0; }
    giftAudioRef.current.clear();
    for (const timer of giftAudioSyncRef.current.values()) window.clearInterval(timer);
    giftAudioSyncRef.current.clear();
    setBigGifts([]);
    setFlys([]);
    pendingGiftAnimationsRef.current = [];
    activeBigGiftRef.current = false;
    activeBigGiftIsVideoRef.current = false;
    activeBigGiftEndRef.current = null;
    giftAnimationTransitionRef.current = false;
  };

  const isVideoGift = (gift: ShopGift) => mediaKind(gift.img, gift.mime) === "video" ||
    String(gift.mime ?? "").toLowerCase().startsWith("video/");
  const roomGiftBarConfig = (section: GiftTab) => {
    const prefix = `video_bar_${section}`;
    const assetId = String(roomGiftDisplayConfig[`${prefix}_asset_id`] ?? "");
    const asset = assetId ? cloudState.assets.find(item => item.id === assetId && item.url) : undefined;
    const horizontal = String(roomGiftDisplayConfig[`${prefix}_horizontal`] ?? "center");
    const vertical = String(roomGiftDisplayConfig[`${prefix}_vertical`] ?? "top");
    return {
      asset,
      width: Math.max(180, Math.min(520, Number(roomGiftDisplayConfig[`${prefix}_width`] ?? 360))),
      height: Math.max(38, Math.min(120, Number(roomGiftDisplayConfig[`${prefix}_height`] ?? 58))),
      durationMs: Math.max(1000, Math.min(30000, Number(roomGiftDisplayConfig[`${prefix}_duration_seconds`] ?? 5) * 1000)),
      horizontal: ["left", "right"].includes(horizontal) ? horizontal : "center",
      vertical: ["center", "bottom"].includes(vertical) ? vertical : "top",
      offset: Math.max(0, Math.min(240, Number(roomGiftDisplayConfig[`${prefix}_offset`] ?? 76))),
    };
  };
  const enqueueRoomGiftBar = (gift: ShopGift, sender: User, receivers: User[], quantity: number) => {
    const section: GiftTab = gift.lucky ? "lucky" : gift.animated ? "animated" : "static";
    const uniqueReceivers = [...new Map(receivers.map(receiver => [receiver.id || receiver.uid, receiver] as const)).values()];
    const comboKey = [gift.id ?? gift.img, sender.id || sender.uid].join(":");
    const now = Date.now();
    // One visual animation represents the batch, while the ticker count reflects
    // every gift delivered to every selected recipient.
    const batchGiftCount = Math.max(1, quantity) * Math.max(1, uniqueReceivers.length);
    const previous = roomGiftComboRef.current.get(comboKey);
    const continuing = !!previous && now - previous.lastAt <= 1400;
    const id = continuing ? previous!.id : now + Math.random();
    const count = continuing ? previous!.count + batchGiftCount : batchGiftCount;
    roomGiftComboRef.current.set(comboKey, { id, lastAt: now, count });
    setRoomGiftBars(current => {
      const next = continuing
        ? current.map(item => item.k === id ? {
            ...item,
            count,
            updatedAt: now,
            receivers: [...new Map([...item.receivers, ...uniqueReceivers].map(receiver => [receiver.id || receiver.uid, receiver] as const)).values()],
          } : item)
        : [...current, { k: id, comboKey, gift, sender, receivers: uniqueReceivers, section, count, updatedAt: now }];
      return next.slice(-9);
    });
    const oldTimer = roomGiftBarTimers.current.get(id);
    if (oldTimer) clearTimeout(oldTimer);
    const durationMs = roomGiftBarConfig(section).durationMs;
    const timer = setTimeout(() => {
      setRoomGiftBars(current => current.filter(item => item.k !== id));
      roomGiftBarTimers.current.delete(id);
      const latest = roomGiftComboRef.current.get(comboKey);
      if (latest?.id === id) roomGiftComboRef.current.delete(comboKey);
    }, durationMs);
    roomGiftBarTimers.current.set(id, timer);
  };
  const presentGiftInRoom = (gift: ShopGift, sender: User, receivers: User[], targets: Array<{ dx: number; dy: number; targetSize?: number }>, quantity: number) => {
    // Every gift type gets the new room-local ticker. The legacy lucky/luxury
    // ticker remains independent and global.
    enqueueRoomGiftBar(gift, sender, receivers, quantity);
    // Every gift, including video, uses the same single centered presentation
    // lane. Video playback ends naturally and is removed without an avatar fly.
    showBigGift(gift, targets);
  };
  const optimisticGiftKey = (catalogId: string, receiverId: string) => `${catalogId}:${receiverId}`;
  const markOptimisticGiftEvents = (gift: ShopGift, receiverIds: string[]) => {
    const expiresAt = Date.now() + 20000;
    for (const uid of receiverIds) {
      const receiver = user(uid);
      const key = optimisticGiftKey(String(gift.id ?? ""), String(receiver.id || (uid === "me" ? cloud?.profile?.id : uid)));
      const previous = optimisticGiftEventsRef.current.get(key);
      optimisticGiftEventsRef.current.set(key, { count: previous && previous.expiresAt > Date.now() ? previous.count + 1 : 1, expiresAt });
    }
  };
  const consumeOptimisticGiftEvent = (catalogId: string, receiverId: string) => {
    const key = optimisticGiftKey(catalogId, receiverId);
    const pending = optimisticGiftEventsRef.current.get(key);
    if (!pending || pending.expiresAt < Date.now()) {
      optimisticGiftEventsRef.current.delete(key);
      return false;
    }
    if (pending.count <= 1) optimisticGiftEventsRef.current.delete(key);
    else optimisticGiftEventsRef.current.set(key, { ...pending, count: pending.count - 1 });
    return true;
  };
  const presentOptimisticGift = (gift: ShopGift, receiverIds: string[], quantity: number) => {
    const uniqueIds = [...new Set(receiverIds)];
    if (!uniqueIds.length) return;
    markOptimisticGiftEvents(gift, uniqueIds);
    const root = roomRef.current?.getBoundingClientRect();
    const receivers = uniqueIds.map(uid => user(uid));
    const targets = uniqueIds.map((uid, index) => {
      const receiver = receivers[index]!;
      const receiverId = receiver.id || (uid === "me" ? cloud?.profile?.id ?? "" : uid);
      const seatIndex = seats.findIndex(seat => seat.uid === uid || seat.uid === receiverId);
      const seatEl = seatIndex >= 0
        ? roomRef.current?.querySelector<HTMLElement>(`[data-gift-target-seat="${seatIndex}"]`)?.getBoundingClientRect()
        : roomRef.current?.querySelector<HTMLElement>(`[data-gift-target-avatar="${receiverId}"]`)?.getBoundingClientRect();
      return {
        dx: root && seatEl ? seatEl.left + seatEl.width / 2 - (root.left + root.width / 2) : 0,
        dy: root && seatEl ? seatEl.top + seatEl.height / 2 - (root.top + root.height * 0.42) : -200,
        targetSize: seatEl ? Math.max(seatEl.width, seatEl.height) * 1.35 : 96,
      };
    });
    // Paint synchronously in this click turn; the database confirms balances,
    // ownership and delivery in parallel without blocking the animation.
    presentGiftInRoom(gift, user("me"), receivers, targets, quantity);
  };

  // gift banner queue (luxury + lucky), shown one after another
  useEffect(() => {
    const v = roomGiftDisplayConfig;
    setAssetDisplay({
      giftScale: Number(v["gift_scale"] ?? 1) || 1,
      entryScale: Number(v["entry_scale"] ?? 1) || 1,
      frameScale: Number(v["frame_scale"] ?? 1) || 1,
      fullscreen: v["fullscreen"] !== false,
      giftDurationMs: Number(v["gift_duration_ms"] ?? 0) || 0,
      entryDurationMs: Number(v["entry_duration_ms"] ?? 0) || 0,
      giftRepeatMultiplier: Math.max(0.01, Number(v["gift_repeat_multiplier"] ?? 1) || 1),
      entryRepeatMultiplier: Math.max(0.01, Number(v["entry_repeat_multiplier"] ?? 1) || 1),
      giftFlyMs: Number(v["gift_fly_ms"] ?? 2500) || 2500,
      giftSpeed: Number(v["gift_speed"] ?? 1) || 1,
      giftShrinkMs: Number(v["gift_shrink_ms"] ?? 2000) || 2000,
      giftAvatarMs: Number(v["gift_avatar_ms"] ?? 2000) || 2000,
    } as typeof assetDisplay);
  }, [roomGiftDisplayRaw]);

  const startBannerDuration = (next: Banner) => {
    if (bannerReadyKeyRef.current !== next.k || bannerTimerRef.current) return;
    // Start the sound on the exact frame the bar and coin effects become visible.
    const hasQueuedTicker = bannerQ.current.length > 0 || rouletteWinQueueRef.current.length > 0;
    const duration = hasQueuedTicker ? 3000 : 5000;
    bannerTimerRef.current = setTimeout(() => {
      bannerTimerRef.current = undefined;
      bannerReadyKeyRef.current = null;
      playBanner();
    }, duration);
  };
  const playBanner = () => {
    // Gift and roulette bars use one shared visual lane.
    if (rouletteWinActiveRef.current) { bannerBusy.current = false; return; }
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = undefined;
    const next = bannerQ.current.shift();
    if (!next) {
      bannerBusy.current = false;
      bannerReadyKeyRef.current = null;
      setBanner(null);
      return;
    }
    bannerBusy.current = true;
    bannerReadyKeyRef.current = next.k;
    setBanner(next);
    const barSound = next.kind === "lucky" ? giftBarConfig.soundUrl : giftBarConfig.luxurySoundUrl;
    if (roomEffectsVisible && next.sound && barSound) {
      const audio = new Audio(barSound);
      audio.volume = 0.85;
      void audio.play().catch(() => undefined);
    }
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

    const durationSeconds = b.kind === "lucky" ? Number(giftBarConfig.lucky.durationSeconds ?? 5) : Number(giftBarConfig.luxury.durationSeconds ?? 5);
    bannerQ.current.push({ ...b, k: Date.now() + Math.random(), durationMs: Math.max(1, Math.min(60, durationSeconds)) * 1000 });
    if (!bannerBusy.current) playBanner();
  };

  useEffect(() => {
    // Do not add an artificial half-second delay before the room owner's entry.
    sys("دخل الغرفة", "me");
    enqueueEntry("me");
  }, []);

  // A single database membership row prevents the same account from appearing twice.
  const roomDbId = room.dbId ?? cloud?.roomList.find((r) => r.id === id)?.dbId;
  useEffect(() => {
    if (!live || !roomDbId) { setWeeklyGiftCoins(0); return; }
    let alive = true;
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    void (supabase as any).from("room_gift_events").select("total_price,created_at").eq("room_id", roomDbId).gte("created_at", since)
      .then(({ data, error }: { data: Array<{ total_price: number | null }> | null; error: { message: string } | null }) => {
        if (!alive) return;
        if (error) { console.warn("[room] weekly gift total unavailable:", error.message); return; }
        setWeeklyGiftCoins((data ?? []).reduce((sum, row) => sum + Math.max(0, Number(row.total_price) || 0), 0));
      });
    return () => { alive = false; };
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
    // Realtime updates are immediate; this slower fallback is only for a
    // dropped channel and avoids a room-member RPC every 15 seconds per viewer.
    const timer = window.setInterval(() => { void loadMembers(); }, 30000);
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
    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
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
    }).on("broadcast", { event: "stealth" }, async ({ payload }) => {
      const stealthPayload = payload as { user_id?: unknown; stealth?: unknown };
      const changedUserId = String(stealthPayload?.user_id ?? "");
      if (changedUserId && changedUserId !== cloud.profile?.id && stealthPayload.stealth === true) {
        if (canInspectStealth) {
          setStealthMemberIds(current => current.includes(changedUserId) ? current : [...current, changedUserId]);
          setRoomMemberIds(current => current.includes(changedUserId) ? current : [...current, changedUserId]);
          setPresent(current => current.includes(changedUserId) ? current : [...current, changedUserId]);
        } else {
          setRoomMemberIds(current => current.filter(uid => uid !== changedUserId));
          setPresent(current => current.filter(uid => uid !== changedUserId));
        }
        setTypingUids(current => { const next = new Set(current); next.delete(changedUserId); return next; });
        const typingTimer = typingTimers.current.get(changedUserId);
        if (typingTimer) window.clearTimeout(typingTimer);
        typingTimers.current.delete(changedUserId);
        setSeats(current => current.map(seat => seat.uid === changedUserId ? { ...seat, uid: null, micEnabled: false } : seat));
        setMsgs(current => current.filter(message => message.uid !== changedUserId));
        setEmo(current => { const updated = { ...current }; delete updated[changedUserId]; return updated; });
        setServerMegaphone(current => current?.senderId === changedUserId ? null : current);
        setBanner(current => current && (current.from.uid === changedUserId || current.to.uid === changedUserId) ? null : current);
        bannerQ.current = bannerQ.current.filter(item => item.from.uid !== changedUserId && item.to.uid !== changedUserId);
        entryQ.current = entryQ.current.filter(uid => uid !== changedUserId);
        setEntry(current => current?.uid === changedUserId ? null : current);
      } else if (changedUserId && stealthPayload.stealth === false) {
        setStealthMemberIds(current => current.filter(uid => uid !== changedUserId));
      }
      const [members, seatRows] = await Promise.all([
        (supabase as any).rpc("get_room_gift_recipient_ids", { p_room_id: roomDbId }),
        (supabase as any).from("room_seats").select("seat_number,user_id,seat_status,mic_enabled").eq("room_id", roomDbId).order("seat_number"),
      ]);
      if (!members.error) setRoomMemberIds((members.data ?? []).map((row: { user_id: unknown }) => String(row.user_id)));
      if (!seatRows.error) {
        const next: SeatS[] = Array.from({ length: roomMicCount }, () => ({ uid: null, locked: false, muted: false, micEnabled: false }));
        for (const row of seatRows.data ?? []) {
          if (row.seat_number < 0 || row.seat_number >= roomMicCount) continue;
          next[row.seat_number] = {
            uid: row.user_id === cloud.profile?.id ? "me" : row.user_id,
            locked: row.seat_status === "locked",
            muted: row.seat_status === "muted",
            micEnabled: row.seat_status === "occupied" && row.mic_enabled === true,
          };
        }
        setSeats(next);
      }
    }).on("broadcast", { event: "emoji" }, ({ payload }) => {
      const data = payload as { user_id?: unknown; emoji_key?: unknown };
      const userId = String(data?.user_id ?? "");
      const emojiKey = String(data?.emoji_key ?? "");
      if (!userId || userId === cloud.profile?.id || !roomMemberIds.includes(userId) || !emojiKey) return;
      const asset = cloudState.assets.find(item => item.id === emojiKey);
      if (asset?.url) { showEmoji(userId, asset.url, asset.mime); return; }
      const bundled = emojis.find(item => item.k === emojiKey);
      if (bundled) showEmoji(userId, bundled.img);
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
  }, [live, roomDbId, membershipReady, cloud?.profile?.id, roomMemberIds.join("|")]);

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
      if (room.ownerId === cloud?.profile?.id && isUuid(roomDbId) && isUuid(cloud?.profile?.id) && !(data ?? []).some((row: { seat_number: number; user_id: string | null }) => row.seat_number === 0 && row.user_id === cloud?.profile?.id)) {
        const { error: seatError } = await (supabase as any).rpc("set_room_seat", {
          p_room_id: roomDbId, p_seat_number: 0, p_user_id: cloud.profile.id, p_seat_status: "occupied",
        });
        if (seatError) console.warn("[room] host seat initialization failed:", seatError.message);
      }
    };
    void loadSeats();
    const channel = supabase.channel(`room-seats:${roomDbId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_seats", filter: `room_id=eq.${roomDbId}` }, () => { setRoomActivity(value => value + 1); void loadSeats(); })
      .subscribe();
    return () => { cancelled = true; setRoomSeatsLoaded(false); void supabase.removeChannel(channel); };
  }, [live, roomDbId, membershipReady, cloud?.profile?.id, room.ownerId, roomMicCount]);

  useEffect(() => {
    if (!live || !roomDbId || !membershipReady || !canInspectStealth) { setStealthMemberIds([]); return; }
    let active = true;
    void (supabase as any).rpc("get_room_stealth_user_ids", { p_room_id: roomDbId }).then(({ data, error }: { data: Array<{ user_id: string }> | null; error: { message: string } | null }) => {
      if (active && !error) setStealthMemberIds((data ?? []).map(row => String(row.user_id)));
    });
    return () => { active = false; };
  }, [live, roomDbId, membershipReady, canInspectStealth]);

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
      if (!previousRoomMembers.current.has(uid) && uid !== ownId && !stealthMemberIds.includes(uid)) {
        sys("دخل الغرفة", uid);
        enqueueEntry(uid);
      }
    }
    previousRoomMembers.current = current;
  }, [roomMemberIds, cloud?.profile?.id, live, membershipReady, roomDbId, stealthMemberIds]);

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
        // "me" is a UI-only seat marker, never a database UUID. Reject any unresolved ID before RPC.
        if (userId && !isUuid(userId)) { toast("تعذّر مزامنة المقعد: معرّف المستخدم غير صالح"); continue; }
        if (!isUuid(roomDbId)) { toast("تعذّر مزامنة المقعد: معرّف الغرفة غير صالح"); break; }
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
      else { setText(""); broadcastTyping(false); chatInputRef.current?.blur(); setChatFocused(false); }
    });
  };

  const sendServerMegaphone = async () => {
    const message = text.trim();
    if (!message || !canSendServerMegaphone || megaphoneSending) return;
    setMegaphoneSending(true);
    try {
      const { error } = await (supabase as any).rpc("send_server_megaphone", { p_message: message });
      if (error) throw new Error(error.message);
      setText("");
      broadcastTyping(false);
      chatInputRef.current?.blur();
      setChatFocused(false);
      toast("تم إرسال رسالة بوق الخادم إلى جميع الغرف");
    } catch (error) { toast(error instanceof Error ? error.message : "تعذّر إرسال بوق الخادم"); }
    finally { setMegaphoneSending(false); }
  };
  const sendEmoji = (img: string, mime?: string | null) => {
    setSheet(null);
    if (mySeat < 0) { toast("اصعد على المايك لإرسال الإيموجي"); return; }
    showEmoji("me", img, mime);
    const selectedEmoji = roomEmojis.find(item => item.img === img);
    if (live && cloud?.profile?.id && selectedEmoji && typingChannelRef.current) {
      void typingChannelRef.current.send({
        type: "broadcast",
        event: "emoji",
        payload: { user_id: cloud.profile.id, emoji_key: selectedEmoji.k },
      });
    }
  };

  const emojiConfigRaw = cloudState.settings.find(setting => setting.key === "animated_emoji")?.value;
  const emojiConfig = emojiConfigRaw && typeof emojiConfigRaw === "object" && !Array.isArray(emojiConfigRaw) ? emojiConfigRaw as Record<string, unknown> : {};
  const configuredEmojiIds = Array.isArray(emojiConfig["asset_ids"]) ? emojiConfig["asset_ids"].filter((value): value is string => typeof value === "string") : [];
  const roomEmojiOptions = configuredEmojiIds.map(assetId => cloudState.assets.find(asset => asset.id === assetId)).filter((asset): asset is NonNullable<typeof asset> => !!asset).map(asset => ({ k: asset.id, img: asset.url, mime: asset.mime }));
  const roomEmojis = roomEmojiOptions.length ? roomEmojiOptions : emojis.map(emoji => ({ ...emoji, mime: undefined as string | undefined }));
  const emojiBackgroundId = typeof emojiConfig["background_asset_id"] === "string" ? emojiConfig["background_asset_id"] : "";
  const emojiBackground = cloudState.assets.find(asset => asset.id === emojiBackgroundId);
  const cloudGifts: ShopGift[] = useMemo(() => cloudState.catalog
    .filter((c) => c.kind === "gift" && c.enabled && c.url)
    .map((c) => {
      const m = (c.metadata ?? {}) as Record<string, unknown>;
      const type = String(m["type"] ?? "static");
      const audioKey = typeof m["audio_asset_key"] === "string" ? m["audio_asset_key"] : "";
      const cardBackgroundId = typeof m["card_background_asset_id"] === "string" ? m["card_background_asset_id"] : "";
      const cardBackground = cardBackgroundId ? cloudState.assets.find(asset => asset.id === cardBackgroundId) : undefined;
      const presentation = cloud?.assetPresentation.find((p: any) => p.asset_id === c.asset_id) as any;
      const soundUrl = cloud?.assets.find(a => a.id === presentation?.audio_asset_id)?.url
        || cloudState.assets.find(a => a.asset_key === audioKey)?.url;
      return {
        id: c.id, img: c.url, n: c.name, p: c.price, mime: c.mime ?? "",
        ...(cardBackground?.url ? { cardBg: cardBackground.url } : {}),
        lucky: type === "lucky", animated: type === "animated", full: m["full"] === true,
        duration_ms: Number((presentation as any)?.duration_ms ?? m["duration_ms"] ?? 0) || 0,
        display_scale: Number((presentation as any)?.display_scale ?? m["display_scale"] ?? 1) || 1,
        animation_speed: Number((presentation as any)?.animation_speed ?? m["animation_speed"] ?? 1) || 1,
        ...(soundUrl ? { soundUrl } : {})
      };
    }), [cloudState.catalog, cloudState.assets]);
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
      rtp: Math.max(0, Math.min(100, Number(v["lucky_return_percent"] ?? v["lucky_rtp"] ?? 30))),
      soundUrl: sound("lucky_bar_sound_asset_key"),
      luxurySoundUrl: sound("luxury_bar_sound_asset_key"),
      lucky: { ...asset("lucky_bar_asset_id"), durationSeconds: Math.max(1, Math.min(60, Number(v["lucky_bar_duration_seconds"] ?? 5))), height: Math.max(36, Math.min(260, Number(v["lucky_bar_height"] ?? 104))), width: Math.max(120, Math.min(420, Number(v["lucky_bar_width"] ?? 260))), speed: Math.max(.25, Math.min(4, Number(v["lucky_bar_speed"] ?? 1))), position: String(v["lucky_bar_position"] ?? "top"), fields: fields("lucky_bar_fields", ["gift_image", "sender"]), coinRain: v["lucky_coin_rain"] !== false, coinHeight: Math.max(0, Math.min(700, Number(v["lucky_coin_height"] ?? 300))) },
      luxury: { ...asset("luxury_bar_asset_id"), enabled: v["luxury_bar_enabled"] !== false, durationSeconds: Math.max(1, Math.min(60, Number(v["luxury_bar_duration_seconds"] ?? 5))), height: Math.max(36, Math.min(260, Number(v["luxury_bar_height"] ?? 104))), width: Math.max(120, Math.min(420, Number(v["luxury_bar_width"] ?? 260))), speed: Math.max(.25, Math.min(4, Number(v["luxury_bar_speed"] ?? 1))), position: String(v["luxury_bar_position"] ?? "top"), fields: fields("luxury_bar_fields", ["gift_image", "sender", "gift_count"]) },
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
  const giftBag = cloudState.items.filter(item => item.user_id === cloud?.profile?.id && (!item.expires_at || Date.parse(item.expires_at) > Date.now())).map(item => ({ item, catalog: cloudState.catalog.find(c => c.id === item.catalog_id) })).filter(row => row.catalog?.kind === "gift" && !!row.catalog.url).map(({item,catalog}) => ({id:catalog!.id,img:catalog!.url,n:catalog!.name,p:0,mime:catalog!.mime??"",lucky:false,animated:false,full:false,ownedItemId:item.id,quantity:Math.max(1,Number((item as any).quantity??1))}));
  const activeGiftList = showGiftBag ? giftBag : list;

  // Gift banners are global: a gift sent in any room is announced in every
  // active room. Room-local chat, sound, seat effects and full-screen animation
  // remain restricted to the room where the gift was actually sent.
  useEffect(() => {
    if (!live || !roomDbId || !membershipReady) return;
    const channel = supabase.channel(`global-room-gifts:${roomDbId}`)
      .on("broadcast", { event: "gift_skip" }, () => {
        for (const cancel of [...giftCancelHandlersRef.current.values()]) cancel();
        giftCancelHandlersRef.current.clear();
        for (const audio of giftAudioRef.current.values()) { audio.pause(); audio.currentTime = 0; }
        giftAudioRef.current.clear();
        for (const timer of giftAudioSyncRef.current.values()) window.clearInterval(timer);
        giftAudioSyncRef.current.clear();
        setBigGifts([]);
        setFlys([]);
        pendingGiftAnimationsRef.current = [];
        activeBigGiftRef.current = false;
        activeBigGiftIsVideoRef.current = false;
        activeBigGiftEndRef.current = null;
        giftAnimationTransitionRef.current = false;
      })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "room_gift_events",
        filter: `room_id=eq.${roomDbId}`,
      }, (payload) => {
        const event = payload.new as {
          id: string; room_id: string; sender_id: string; receiver_id: string; catalog_id: string; created_at?: string;
          gift_name: string; quantity: number; total_price: number;
          lucky_multiplier: number; lucky_win: number; metadata?: Record<string, unknown>;
        };
        // Realtime reconnects can replay an INSERT; render each persisted event once.
        if (event.id && seenGiftEventIdsRef.current.has(event.id)) return;
        if (event.id) {
          seenGiftEventIdsRef.current.add(event.id);
          if (seenGiftEventIdsRef.current.size > 500) {
            const oldest = seenGiftEventIdsRef.current.values().next().value;
            if (oldest) seenGiftEventIdsRef.current.delete(oldest);
          }
        }
        const gift = cloudGifts.find((item) => item.id === event.catalog_id);
        if (!gift) {
          void qc.invalidateQueries({ queryKey: ["cloud"] });
          return;
        }
        const senderId = event.sender_id === cloud?.profile?.id ? "me" : event.sender_id;
        const receiverId = event.receiver_id === cloud?.profile?.id ? "me" : event.receiver_id;
        const sender = userRef.current(senderId);
        const receiver = userRef.current(receiverId);
        const amount = Number(event.quantity) || 1;

        if (String(event.room_id) === String(roomDbId)) {
          if (!event.created_at || Date.parse(event.created_at) >= Date.now() - 7 * 86400000) setWeeklyGiftCoins(value => value + Math.max(0, Number(event.total_price) || 0));
          const seatIndex = seatsRef.current.findIndex((seat) => seat.uid === receiverId);
          if (seatIndex >= 0) setHearts(values => values.map((value, index) => index === seatIndex ? value + Number(event.total_price) : value));
          push({ kind: "gift", uid: senderId, t: `أرسل ${gift.n} ×${amount} إلى ${receiver.name}`, gift: gift.img });
          const root = roomRef.current?.getBoundingClientRect();
          const receiverSeatIndex = seatsRef.current.findIndex((seat) => seat.uid === receiverId);
          const seatEl = receiverSeatIndex >= 0
            ? roomRef.current?.querySelector<HTMLElement>(`[data-gift-target-seat="${receiverSeatIndex}"]`)?.getBoundingClientRect()
            : roomRef.current?.querySelector<HTMLElement>(`[data-gift-target-avatar="${receiverId}"]`)?.getBoundingClientRect();
          const target = {
            dx: root && seatEl ? seatEl.left + seatEl.width / 2 - (root.left + root.width / 2) : 0,
            dy: root && seatEl ? seatEl.top + seatEl.height / 2 - (root.top + root.height * 0.42) : -200,
            targetSize: seatEl ? Math.max(seatEl.width, seatEl.height) * 1.35 : 96,
          };
          // The sender already rendered an optimistic local copy at tap time.
          // Consume its matching persisted row to avoid a duplicate animation.
          const wasOptimistic = event.sender_id === cloud?.profile?.id &&
            consumeOptimisticGiftEvent(event.catalog_id, event.receiver_id);
          // Persisted room_gift_events remain authoritative for everyone else.
          const batchId = String(event.metadata?.["batch_id"] ?? "");
          const batchTotal = Math.max(1, Number(event.metadata?.["batch_total"] ?? 1) || 1);
          if (!wasOptimistic && batchId && batchTotal > 1) {
            let batch = giftBatches.current.get(batchId);
            if (!batch) {
              batch = { gift, sender, targets: [], receivers: [], receiverIds: new Set<string>(), total: batchTotal, quantity: amount };
              giftBatches.current.set(batchId, batch);
            }
            batch.total = Math.max(batch.total, batchTotal);
            batch.quantity = Math.max(batch.quantity, amount);
            if (!batch.receiverIds.has(event.receiver_id)) {
              batch.receiverIds.add(event.receiver_id);
              batch.targets.push(target);
              batch.receivers.push(receiver);
            }
            if (batch.timer) window.clearTimeout(batch.timer);
            const flush = () => {
              const pending = giftBatches.current.get(batchId);
              if (!pending) return;
              giftBatches.current.delete(batchId);
              if (pending.targets.length) presentGiftInRoom(pending.gift, pending.sender, pending.receivers, pending.targets, pending.quantity);
            };
            if (batch.receiverIds.size >= batch.total) flush();
            else batch.timer = window.setTimeout(flush, 80);
          } else if (!wasOptimistic) {
            // Legacy bag RPCs may omit batch metadata for any gift format.
            // Group a short same-sender/same-gift burst so multi-recipient sends
            // produce one shared animation and one recipient-aware room ticker.
            const pendingKey = `gift:${event.sender_id}:${event.catalog_id}`;
            let pending = giftBatches.current.get(pendingKey);
            if (!pending) {
              pending = { gift, sender, targets: [], receivers: [], receiverIds: new Set<string>(), total: 1, quantity: amount };
              giftBatches.current.set(pendingKey, pending);
            }
            if (pending.receiverIds.has(event.receiver_id)) pending.quantity += amount;
            else {
              pending.receiverIds.add(event.receiver_id);
              pending.targets.push(target);
              pending.receivers.push(receiver);
              pending.quantity = Math.max(pending.quantity, amount);
            }
            if (pending.timer) window.clearTimeout(pending.timer);
            pending.timer = window.setTimeout(() => {
              const grouped = giftBatches.current.get(pendingKey);
              if (!grouped) return;
              giftBatches.current.delete(pendingKey);
              if (grouped.targets.length) presentGiftInRoom(grouped.gift, grouped.sender, grouped.receivers, grouped.targets, grouped.quantity);
            }, 60);
          }
        }

        // Legacy lucky/luxury banners are handled by the separate app-wide
        // subscription below. This room-scoped channel is reserved for the new
        // video-gift ticker and room-local gift animation only.
        // Gift inventory, notifications and balances are patched by their own
        // realtime channels; avoid a full cold-start snapshot after every send.
      })
      .subscribe();
    giftLiveChannelRef.current = channel;
    return () => {
      if (giftLiveChannelRef.current === channel) giftLiveChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [live, roomDbId, membershipReady, cloudGifts, cloud?.profile?.id, qc, roomGiftDisplayRaw, cloudState.assets]);

  // Preserve the original lucky/luxury strip independently from the new
  // room-only video-gift strip. The legacy strip remains app-wide, as before.
  useEffect(() => {
    if (!live || !membershipReady) return;
    const channel = supabase.channel("global-room-gift-banners")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "room_gift_events" }, payload => {
        const event = payload.new as {
          room_id: string; sender_id: string; receiver_id: string; catalog_id: string;
          quantity: number; lucky_multiplier: number; lucky_win: number; metadata?: Record<string, unknown>;
        };
        const gift = cloudGifts.find(item => item.id === event.catalog_id);
        if (!gift || isVideoGift(gift)) return;
        const sender = user(event.sender_id === cloud?.profile?.id ? "me" : event.sender_id);
        const receiver = user(event.receiver_id === cloud?.profile?.id ? "me" : event.receiver_id);
        const amount = Math.max(1, Number(event.quantity) || 1);
        if (gift.lucky && giftBarConfig.enabled) {
          const win = Number(event.lucky_win) || 0;
          if (win <= 0) return;
          const x = Number(event.lucky_multiplier) || 0;
          const savedReturn = Number(event.metadata?.["lucky_return_percent"]);
          const returnPercent = Number.isFinite(savedReturn) ? savedReturn : giftBarConfig.rtp;
          enqueueBanner({ kind: "lucky", from: sender, to: receiver, gift, qty: amount, x, win, sound: true });
        } else if (gift.animated && giftBarConfig.luxury.enabled) {
          enqueueBanner({ kind: "luxury", from: sender, to: receiver, gift, qty: amount, sound: true });
        }
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [live, membershipReady, cloudGifts, cloud?.profile?.id, giftBarConfig.enabled, giftBarConfig.rtp, giftBarConfig.luxury.enabled]);

  // Roulette wins are announced globally in every active room. The database
  // trigger creates one event only after a bet is settled as a win.
  useEffect(() => {
    if (!live || !membershipReady) return;
    const cfgRow = cloud?.settings?.find((row: { key?: string }) => row.key === "room_gift_bars");
    const cfg = cfgRow?.value && typeof cfgRow.value === "object" && !Array.isArray(cfgRow.value)
      ? cfgRow.value as Record<string, unknown> : {};
    if (cfg["roulette_win_bar_enabled"] === false) return;
    let cancelled = false;
    const channel = supabase.channel(`global-roulette-wins:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "roulette_win_events" }, payload => {
        const event = payload.new as RouletteWinEvent;
        const payout = Math.max(0, Number(event.payout) || 0);
        const minimumPayout = Math.max(1, Number(cfg["roulette_win_min_coins"] ?? 10000) || 10000);
        if (!event.id || !event.user_id || !["melon", "grape", "seven"].includes(event.outcome)) return;
        // Exactly one ticker per winner per round. If several winning bets
        // settle for the same player, combine their payouts instead of
        // displaying duplicate banners.
        const winnerKey = `${event.round_id || event.id}:${event.user_id}`;
        if (rouletteWinSeenRef.current.has(winnerKey)) {
          const queuedIndex = rouletteWinQueueRef.current.findIndex(item =>
            `${item.round_id || item.id}:${item.user_id}` === winnerKey
          );
          if (queuedIndex >= 0) {
            const queued = rouletteWinQueueRef.current[queuedIndex];
            if (queued) rouletteWinQueueRef.current[queuedIndex] = { ...queued, payout: Number(queued.payout || 0) + payout };
          } else if (rouletteWinActiveRef.current &&
            `${rouletteWinActiveRef.current.round_id || rouletteWinActiveRef.current.id}:${rouletteWinActiveRef.current.user_id}` === winnerKey) {
            const combined = { ...rouletteWinActiveRef.current, payout: Number(rouletteWinActiveRef.current.payout || 0) + payout };
            rouletteWinActiveRef.current = combined;
            setRouletteWinBanner(combined);
          }
          return;
        }
        rouletteWinSeenRef.current.add(winnerKey);
        if (rouletteWinSeenRef.current.size > 600) {
          const oldest = rouletteWinSeenRef.current.values().next().value;
          if (oldest) rouletteWinSeenRef.current.delete(oldest);
        }
        rouletteWinQueueRef.current.push({ ...event, payout });

        // The database settles wallet entries before the visual wheel finishes.
        // Gate the global ticker on the shared server phase, so every room waits
        // until the spin is actually over instead of announcing during rotation.
        const showNextWinner = async () => {
          if (cancelled) return;
          if (bannerBusy.current) {
            rouletteWinTimerRef.current = setTimeout(() => {
              rouletteWinTimerRef.current = undefined;
              void showNextWinner();
            }, 120);
            return;
          }
          const next = rouletteWinQueueRef.current.shift();
          if (!next) {
            rouletteWinActiveRef.current = null;
            setRouletteWinBanner(null);
            rouletteWinTimerRef.current = undefined;
            rouletteWinPumpActiveRef.current = false;
            if (bannerQ.current.length) playBanner();
            return;
          }
          const { data: cycle, error } = await (supabase as any).rpc("roulette_get_cycle_state");
          if (cancelled) {
            rouletteWinQueueRef.current.unshift(next);
            rouletteWinPumpActiveRef.current = false;
            return;
          }
          if (error || !cycle || String(cycle.phase) === "spin") {
            rouletteWinQueueRef.current.unshift(next);
            rouletteWinTimerRef.current = setTimeout(() => {
              rouletteWinTimerRef.current = undefined;
              void showNextWinner();
            }, 400);
            return;
          }
          let accurateNext = next;
          if (next.round_id) {
            const { data: payoutRows } = await (supabase as any).from("roulette_win_events").select("payout").eq("round_id", next.round_id).eq("user_id", next.user_id);
            if (Array.isArray(payoutRows) && payoutRows.length) accurateNext = { ...next, payout: payoutRows.reduce((sum: number, row: { payout?: unknown }) => sum + Math.max(0, Number(row.payout) || 0), 0) };
          }
          if (Number(accurateNext.payout || 0) < minimumPayout) { void showNextWinner(); return; }
          rouletteWinActiveRef.current = accurateNext;
          setRouletteWinBanner(accurateNext);
        };
        showNextRouletteWinnerRef.current = () => { void showNextWinner(); };
        if (!rouletteWinPumpActiveRef.current) {
          rouletteWinPumpActiveRef.current = true;
          rouletteWinTimerRef.current = setTimeout(() => { rouletteWinTimerRef.current = undefined; void showNextWinner(); }, 650);
        }
      })
      .subscribe();
    return () => {
      cancelled = true;
      if (rouletteWinTimerRef.current) clearTimeout(rouletteWinTimerRef.current);
      rouletteWinTimerRef.current = undefined;
      rouletteWinPumpActiveRef.current = false;
      void supabase.removeChannel(channel);
    };
  }, [live, membershipReady, id, cloud?.settings]);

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
    const { data, error } = await (supabase as any).rpc("send_catalog_gift", {
      p_catalog_id: g.id,
      p_receiver_id: recipient.id,
      p_room_id: roomDbId,
      p_quantity: quantity,
      p_batch_id: batchId ?? null,
      p_batch_index: batchIndex,
      p_batch_total: batchTotal,
    });
    if (error) throw new Error(error.message);
    if (!data || data.ok !== true) throw new Error("لم يؤكد الخادم تسجيل الهدية للمستلم");
  };

  const finishGiftQuick = (g: ShopGift & { id?: string }, targetId: string, quantity: number) => {
    setSheet(null);
    setGiftQuick(true);
    setQuickGift({ g, to: targetId, qty: quantity });
    setComboCount(current => {
      const next = current + 1;
      clearTimeout(comboTimer.current);
      comboTimer.current = setTimeout(() => setComboCount(0), 2200);
      return next;
    });
    clearTimeout(quickGiftTimer.current);
    quickGiftTimer.current = setTimeout(() => { setGiftQuick(false); setQuickGift(null); }, 5000);
  };

  const sendGift = async (g: ShopGift & {id?:string}, targetId: string = giftTo, quantity: number = qty) => {
    const requiredCoins = Math.max(0, Number(g.p) || 0) * Math.max(1, Number(quantity) || 1);
    if (Number(profile.coins ?? 0) < requiredCoins) { toast("رصيدك غير كافٍ لإرسال هذه الهدية"); return; }
    try {
      // The server must confirm the wallet debit and delivery before any
      // optimistic animation is shown. An insufficient balance never appears sent.
      await sendGiftRpc(g, targetId, quantity);
      presentOptimisticGift(g, [targetId], quantity);
      finishGiftQuick(g, targetId, quantity);
      // Profile balance changes arrive through the profile realtime channel.
    } catch (e) {
      setGiftQuick(false);
      setQuickGift(null);
      const message = e instanceof Error ? e.message : ""; toast(/insufficient|balance|رصيد/i.test(message) ? "رصيدك غير كافٍ لإرسال هذه الهدية" : message || "تعذّر إرسال الهدية");
    }
  };

  const sendGiftToTargets = async (g: ShopGift & {id?:string}, targets: string[], quantity: number) => {
    const uniqueTargets = [...new Set(targets)].filter(uid => giftTargets.includes(uid));
    if (!uniqueTargets.length) { toast("اختر مستخدمًا واحدًا أو أكثر"); return; }
    if (uniqueTargets.length > 100) { toast("الحد الأقصى للإرسال الجماعي 100 مستلم في العملية الواحدة"); return; }
    const requiredCoins = Math.max(0, Number(g.p) || 0) * Math.max(1, Number(quantity) || 1) * uniqueTargets.length;
    if (Number(profile.coins ?? 0) < requiredCoins) { toast("رصيدك غير كافٍ لإرسال الهدايا إلى كل المستلمين المحددين"); return; }
    try {
      if (!g.id || !roomDbId) throw new Error("الهدية أو الغرفة غير متاحة");
      const receiverIds = uniqueTargets.map(uid => user(uid).id).filter((id): id is string => !!id);
      if (receiverIds.length !== uniqueTargets.length) throw new Error("تعذر التحقق من أحد المستلمين");
      // Single server round-trip and one database transaction. If any receiver
      // cannot be charged, PostgreSQL rolls back the entire batch.
      const { data, error } = await (supabase as any).rpc("send_catalog_gift_batch", {
        p_catalog_id: g.id,
        p_receiver_ids: receiverIds,
        p_room_id: roomDbId,
        p_quantity: quantity,
        p_batch_id: crypto.randomUUID(),
      });
      if (error) throw new Error(error.message);
      if (!data || data.ok !== true || Number(data.sent_count) !== receiverIds.length) throw new Error("لم يؤكد الخادم إرسال جميع الهدايا");
      presentOptimisticGift(g, uniqueTargets, quantity);
      finishGiftQuick(g, uniqueTargets[0]!, quantity);
    } catch (e) {
      setGiftQuick(false);
      setQuickGift(null);
      const message = e instanceof Error ? e.message : "";
      toast(/insufficient|balance|رصيد/i.test(message) ? "رصيدك غير كافٍ لإرسال الهدايا إلى كل المستلمين" : message || "تعذّر إرسال الهدايا");
    }
  };

  const sendGiftFromBag = async (gift: ShopGift & { id?: string; quantity?: number }, targets: string[], requestedQuantity: number) => {
    if (!gift.id || !roomDbId) return;
    const uniqueTargets = [...new Set(targets)].filter(uid => giftTargets.includes(uid));
    if (!uniqueTargets.length) { toast("اختر مستخدمًا واحدًا أو أكثر"); return; }
    if (uniqueTargets.length > 100) { toast("الحد الأقصى للإرسال الجماعي 100 مستلم في العملية الواحدة"); return; }
    const eachQuantity = Math.min(Math.max(1, requestedQuantity), Math.floor(Number(gift.quantity ?? 1) / uniqueTargets.length));
    if (eachQuantity < 1) { toast("عدد الهدايا في حقيبتك لا يكفي لكل المستلمين المحددين"); return; }
    try {
      const receiverIds = uniqueTargets.map(uid => user(uid).id).filter((id): id is string => !!id);
      if (receiverIds.length !== uniqueTargets.length) throw new Error("تعذر التحقق من أحد المستلمين");
      setSheet(null);
      // Inventory is debited and every delivery is committed atomically.
      const { data, error } = await (supabase as any).rpc("send_owned_catalog_gift_batch", {
        p_catalog_id: gift.id,
        p_receiver_ids: receiverIds,
        p_room_id: roomDbId,
        p_quantity: eachQuantity,
      });
      if (error) throw new Error(error.message);
      if (!data || data.ok !== true || Number(data.sent_count) !== receiverIds.length) throw new Error("لم يؤكد الخادم إرسال جميع هدايا الحقيبة");
      presentOptimisticGift(gift, uniqueTargets, eachQuantity);
      toast("تم إرسال " + gift.n + " من حقيبتك إلى " + uniqueTargets.length + " مستخدم");
    } catch (error) {
      toast(error instanceof Error ? error.message : "تعذّر إرسال هدية الحقيبة");
    }
  };

  const mod = {
    mute: (uid: string) => { const i = seats.findIndex((s) => s.uid === uid); if (i < 0) return; const on = !seats[i]!.muted; setSeat(i, { muted: on }); sys(on ? `تم كتم مايك ${user(uid).name}` : `تم إلغاء كتم ${user(uid).name}`); },
    down: (uid: string) => { leaveMic(uid); sys(`تم إنزال ${user(uid).name} من المايك`); },
    kick: (uid: string) => { if (!live || !isUuid(roomDbId) || !isUuid(uid)) { if (uid === "me" || !isUuid(uid)) toast("لا يمكن إرسال معرّف غير صالح إلى قاعدة البيانات"); return; } void (supabase as any).rpc("moderate_room_ban", { p_room_id: roomDbId, p_user_id: uid, p_banned: true }).then(({ error }: { error: { message: string } | null }) => { if (error) { toast(error.message || "تعذّر طرد المستخدم"); return; } leaveMic(uid); setPresent((p) => p.filter((x) => x !== uid)); setRoomMemberIds((p) => p.filter((x) => x !== uid)); sys(`تم طرد ${user(uid).name} ومنعه من العودة حتى فك الطرد`); }); },
    admin: (uid: string) => { const on = roleOf(uid) !== "admin"; setRoles((r) => ({ ...r, [uid]: on ? "admin" : "member" })); sys(on ? `تم تعيين ${user(uid).name} مشرفاً` : `تمت إزالة ${user(uid).name} من الإشراف`); },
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
    { n: "الألعاب", assetKey: "games", i: Dices, ok: true, f: () => setSheet({ kind: "games" }) },
    {n:'الأغاني',assetKey:'music',i:Music2,ok:true,f:()=>setSheet({kind:'music'})},
    { n: "المتواجدون", assetKey: "members", i: Users, ok: true, f: () => setSheet({ kind: "members" }) },
    { n: "المطرودون", assetKey: "bans", i: Users, ok: myRole === "owner" || myRole === "admin" || can(myRole, "kickFromRoom"), f: () => { if (!roomDbId) { toast("بيانات الغرفة غير جاهزة"); return; } void (supabase as any).rpc("list_room_bans", { p_room_id: roomDbId }).then(({ data, error }: { data: { user_id: string; created_at: string }[] | null; error: { message: string } | null }) => { if (error) { toast(error.message); return; } setBannedMembers(data ?? []); setSheet({ kind: "bans" }); }); } },
    { n: "الرسائل", assetKey: "messages", i: Mail, ok: true, f: () => { setSheet(null); setExitMenu(false); void nav({ to: "/messages", replace: true }); } },
    { n: "مشاركة", assetKey: "share", i: Share2, ok: true, f: () => { setSheet(null); toast("تم نسخ رابط الغرفة"); } },
    { n: "تعديل الغرفة", assetKey: "edit", i: Pencil, ok: can(myRole, "editRoom"), f: () => setSheet({ kind: "edit" }) },
    { n: "مسح الدردشة", assetKey: "clear_chat", i: Trash2, ok: can(myRole, "clearChat"), f: () => {
      if (!live || !roomDbId) { toast("الدردشة السحابية غير متاحة الآن"); return; }
      void (supabase as any).rpc("clear_room_chat", { p_room_id: roomDbId }).then(({ error }: { error: { message: string } | null }) => {
        if (error) { toast(error.message || "تعذّر مسح الدردشة"); return; }
        setMsgs((m) => m.filter((x) => x.kind === "notice"));
        seenChatIds.current.clear();
        setSheet(null);
        toast("تم مسح الدردشة للجميع");
      });
    } },
    { n: "قفل المقاعد", assetKey: "lock_seats", i: Lock, ok: can(myRole, "lockSeat"), f: () => { commitSeats((a) => a.map((s, i) => (i && !s.uid ? { ...s, locked: true } : s))); setSheet(null); toast("تم قفل كل المقاعد الفارغة"); } },
    { n: "فتح المقاعد", assetKey: "unlock_seats", i: UserPlus, ok: can(myRole, "lockSeat"), f: () => { commitSeats((a) => a.map((s) => ({ ...s, locked: false }))); setSheet(null); toast("تم فتح المقاعد"); } },
    { n: "كتم الجميع", assetKey: "mute_all", i: VolumeX, ok: can(myRole, "muteAll"), f: () => { commitSeats((a) => a.map((s) => (s.uid && s.uid !== "me" ? { ...s, muted: true } : s))); setSheet(null); sys("قام المالك بكتم جميع المايكات"); } },
    { n: "إلغاء الكتم", assetKey: "unmute_all", i: Volume2, ok: can(myRole, "muteAll"), f: () => { commitSeats((a) => a.map((s) => ({ ...s, muted: false }))); setSheet(null); sys("تم إلغاء كتم الجميع"); } },
  ].filter((t) => t.ok);

  return (
    <div ref={roomRef} dir="rtl" className={`room-view-root fixed inset-x-0 top-0 z-50 mx-auto h-[100svh] min-h-[100svh] max-h-[100svh] max-w-[440px] overflow-hidden bg-night text-night-foreground ${minimized ? "hidden" : ""}`}>
      <img src={roomBg} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" />
      <div className="absolute inset-0 bg-gradient-to-b from-night/50 via-night/10 to-night/90" />
      <div className="relative flex h-full flex-col">
        {cloud?.catalog.filter(c=>c.kind==='welcome'&&c.enabled).map(c=><div key={c.id} className="relative mx-3 mt-2 flex items-center gap-2 rounded-lg bg-night/70 px-3 py-2 text-[11px]">{c.url&&<img src={c.url} alt="" className="h-8 w-10 object-contain"/>}{c.description||c.name}</div>)}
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
              <button onClick={() => setExitMenu((v) => !v)} aria-label="خروج" className={`press grid h-8 w-8 place-items-center rounded-full ${exitMenu ? "bg-night-foreground text-night" : "night-glass"}`}><RoomAssetIcon asset={roomUiAsset("exit")} Icon={Power} className="h-4 w-4" /></button>
              {exitMenu && (
                <>
                  <button aria-label="إغلاق القائمة" className="fixed inset-0 z-40 cursor-default" onClick={() => setExitMenu(false)} />
                  <div className="pop-in absolute left-0 top-10 z-50 flex gap-3 rounded-2xl border border-ice/25 bg-night/95 p-3 shadow-2xl backdrop-blur">
                    <button onClick={minimize} className="press flex w-14 flex-col items-center gap-1 text-[11px] font-bold"><span className="grid h-11 w-11 place-items-center rounded-full bg-primary"><RoomAssetIcon asset={roomUiAsset("minimize")} Icon={Minimize2} className="h-5 w-5" /></span>تصغير</button>
                    <button onClick={close} className="press flex w-14 flex-col items-center gap-1 text-[11px] font-bold"><span className="grid h-11 w-11 place-items-center rounded-full bg-destructive"><RoomAssetIcon asset={roomUiAsset("close")} Icon={X} className="h-5 w-5" /></span>إغلاق</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5 px-3">
          <span className="flex items-center gap-1 rounded-full night-glass px-2 py-0.5 text-[11px]"><Coin n={weeklyGiftCoins} /></span>
          <span className="flex items-center gap-1 rounded-full night-glass px-2 py-0.5 text-[11px]"><Heart className="h-3 w-3 fill-badge text-badge" />{roomActivity.toLocaleString("en")}</span>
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
            // Agora uses the numeric profiles.uid; accept every stable profile identifier
            // so the activity indicator still resolves when a seat stores auth id or special ID.
            const speakerKeys = u ? [u.uid, u.id, u.sid, s.uid].filter((value): value is string => typeof value === "string" && value.length > 0) : [];
            const speaking = !!u && !s.muted && speakerKeys.some(key => speakingUids.has(key));
            const speakingLevel = speakerKeys.reduce((level, key) => Math.max(level, speakingLevels.get(key) ?? 0), 0);
            const seatVoiceWaveConfig = u
              ? voiceWaveConfig.userAssets[u.uid] ?? (u.sid ? voiceWaveConfig.userAssets[u.sid] : undefined) ?? voiceWaveConfig.userAssets[u.id] ?? voiceWaveConfig
              : voiceWaveConfig;
            const e = s.uid ? emo[s.uid] : undefined;
            return (
              <button key={i} onClick={() => tapSeat(i)} data-seat-uid={s.uid ?? undefined} className="relative flex min-w-0 flex-col items-center">
                <span data-gift-target-avatar={s.uid ?? undefined} data-gift-target-seat={i} className="relative grid place-items-center" style={{ width: avatarSize + 6, height: avatarSize + 10 }}>
                  <span className="seat-shadow" />
                  {speaking && (seatVoiceWaveConfig.url ? (
                    <span className="pointer-events-none absolute left-1/2 top-1/2 z-[5] grid -translate-x-1/2 -translate-y-1/2 place-items-center overflow-visible">
                      <span style={{ width: `${Math.max(avatarSize + 16, Math.min(seatVoiceWaveConfig.width * seatVoiceWaveConfig.size, avatarSize + 48))}px`, height: `${Math.max(avatarSize + 16, Math.min(seatVoiceWaveConfig.width * seatVoiceWaveConfig.size, avatarSize + 48))}px`, animation: `voice-wave-pulse ${1.2 / seatVoiceWaveConfig.speed}s ease-in-out infinite` }} className="block origin-center">
                        <Media src={seatVoiceWaveConfig.url} mime={seatVoiceWaveConfig.mime} className="h-full w-full object-fill" />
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
                    <Avatar img={u.avatar} frame={u.frame} size={avatarSize} className="relative z-[10]" ring={s.muted ? "seat-muted" : speaking ? "ring-2 ring-ice/80" : ""} />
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
                  {e && <span className="emoji-pop pointer-events-none absolute z-20" style={{ width: 48 * e.scale, height: 48 * e.scale }}><Media key={e.k} src={e.img} mime={e.mime} alt="" className="h-full w-full object-contain" /></span>}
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
    <ChatText bubble="none" text={m.t} />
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
                    <UserName uid={u!.uid} name={u!.name} className="user-name max-w-[140px] font-bold text-ice" />
                    <RoleBadge role={roleOf(m.uid!)} className="h-3.5 w-3.5" /><LevelChip level={u!.level} /><VipChip vip={u!.vip} uid={u!.uid} />
                  </div>
                  <ChatText bubble={u!.bubble} text={m.t}/>
                </div>
              </div>
            );
          })}
        </div>

        {/* bottom dock */}
        <div className={`room-dock relative isolate mx-2.5 mb-3 flex min-h-[64px] w-auto max-w-full items-center gap-1.5 overflow-hidden rounded-2xl p-1.5 ${chatFocused ? "room-dock-chat-focus" : ""}`} style={roomUiAsset("bottom_bar_bg") || roomUiAsset("chat_bar") ? { background: "transparent", border: 0, boxShadow: "none", backdropFilter: "none" } : undefined}>
          {(roomUiAsset("bottom_bar_bg") || roomUiAsset("chat_bar")) && <Media src={(roomUiAsset("bottom_bar_bg") || roomUiAsset("chat_bar"))!.url} mime={(roomUiAsset("bottom_bar_bg") || roomUiAsset("chat_bar"))!.mime ?? ""} alt="" className="pointer-events-none absolute inset-0 z-0 h-full w-full object-fill" />}
          <div className={`dock-input relative z-[1] flex h-14 min-h-14 min-w-0 items-center gap-2 overflow-hidden rounded-xl bg-transparent ps-2 pe-1 ${text.trim() ? "flex-1 basis-0" : "flex-[1_1_0%] basis-0"}`}>
            <input ref={chatInputRef} dir="rtl" onFocus={() => { setChatFocused(true); window.setTimeout(() => chatInputRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 80); }} onBlur={() => setChatFocused(false)} style={{ position: "relative", zIndex: 1, textOverflow: "clip" }} value={text} onChange={(e) => { const value = e.target.value; setText(value); broadcastTyping(!!value.trim()); }} onKeyDown={(e) => e.key === "Enter" && send()} maxLength={120} placeholder="اكتب رسالة للغرفة..." className="h-full w-full min-w-0 flex-1 basis-0 bg-transparent text-[16px] font-semibold leading-normal text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] outline-none placeholder:text-white/85" />
            {text.trim() && canSendServerMegaphone && <button type="button" onPointerDown={e => e.preventDefault()} disabled={megaphoneSending} onClick={() => void sendServerMegaphone()} aria-label="بوق الخادم" title="إرسال إلى جميع الغرف" className={`pop-in relative mx-1 grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full disabled:opacity-50 ${roomUiAsset("megaphone") ? "bg-transparent shadow-none" : "bg-amber-300 text-amber-950 shadow"}`}><RoomAssetIcon asset={roomUiAsset("megaphone")} Icon={Volume2} className="h-3.5 w-3.5" full /></button>}
            {text.trim() && <button onPointerDown={e => e.preventDefault()} onClick={send} aria-label="إرسال" className={`pop-in relative mx-1 grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full ${roomUiAsset("send") ? "bg-transparent shadow-none" : "gold-bg text-navy shadow"}`}><RoomAssetIcon asset={roomUiAsset("send")} Icon={Send} className="h-3.5 w-3.5 -scale-x-100" full /></button>}
          </div>
          {!text.trim() && <>
            <button onClick={() => setSheet({ kind: "emoji" })} aria-label="إيموجي" className={`dock-btn relative z-[1] ${roomUiAsset("emoji") ? "overflow-hidden !bg-transparent !shadow-none !border-0 !p-0" : ""}`}>{roomUiAsset("emoji") ? <Media src={roomUiAsset("emoji")!.url} mime={roomUiAsset("emoji")!.mime ?? ""} alt="" className="pointer-events-none block h-full w-full object-fill" /> : <Smile className="h-[18px] w-[18px]" />}</button>
            <button onClick={() => { if (mySeat < 0) { toast("اصعد على مقعد أولاً"); return; } if (seats[mySeat]!.muted) { toast("مايك مكتوم من المشرف"); return; } void toggleMyMic(!micOn); }} aria-label="المايك" className={`dock-btn relative z-[1] ${micOn && mySeat >= 0 && !roomUiAsset("mic_on") ? "dock-btn-on" : ""} ${roomUiAsset(micOn && mySeat >= 0 ? "mic_on" : "mic_off") ? "overflow-hidden !bg-transparent !shadow-none !border-0" : ""}`}>{micOn && mySeat >= 0 ? <RoomAssetIcon asset={roomUiAsset("mic_on")} Icon={Mic} className="h-[18px] w-[18px]" full /> : <RoomAssetIcon asset={roomUiAsset("mic_off")} Icon={MicOff} className="h-[18px] w-[18px] opacity-80" full />}</button>
            <button onClick={() => setSheet({ kind: "games" })} aria-label="الألعاب" title="الألعاب" className={`dock-btn relative z-[1] ${roomUiAsset("games") ? "overflow-hidden !bg-transparent !shadow-none !border-0" : ""}`}><RoomAssetIcon asset={roomUiAsset("games")} Icon={Dices} className="h-[18px] w-[18px]" full /></button>
            <button onClick={() => setSheet({ kind: "menu" })} aria-label="القائمة" className={`dock-btn relative z-[1] ${roomUiAsset("menu") ? "overflow-hidden !bg-transparent !shadow-none !border-0" : ""}`}><RoomAssetIcon asset={roomUiAsset("menu")} Icon={LayoutGrid} className="h-[18px] w-[18px]" full /><span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-badge" /></button>
            <button onClick={() => { setGiftQuick(false); setQuickGift(null); setComboCount(0); clearTimeout(quickGiftTimer.current); clearTimeout(comboTimer.current); setGiftMulti([]); setGiftMulti([]); setGiftTo(giftTargets[0] ?? room.hostId); setGiftMulti(giftTargets[0] ? [giftTargets[0]] : []); setSheet({ kind: "gift" }); }} aria-label="الهدايا" className={`press relative z-[1] grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full ${roomUiAsset("gift") ? "bg-transparent shadow-none" : "gift-box-3d text-navy"}`}>
              <RoomAssetIcon asset={roomUiAsset("gift")} Icon={GiftIcon} className="h-5 w-5" full />
            </button>
          </>}
        </div>
      </div>

      {serverMegaphone && <div style={{ top: megaphoneTopOffset }} className={`pointer-events-none fixed ${megaphonePositionClass} z-[85] w-[min(94vw,420px)] min-h-[66px] overflow-hidden rounded-none bg-transparent px-3 py-2 text-white shadow-none`}>
        {megaphoneAsset && <Media src={megaphoneAsset.url} mime={megaphoneAsset.mime} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-fill" />}
        <div className="relative z-[1] flex h-full items-center gap-2 px-4 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"><Volume2 className="h-4 w-4 shrink-0 text-amber-200" /><b className="text-[11px] text-amber-100">بوق الخادم</b><span className="ms-auto truncate text-[10px] text-white/90">{serverMegaphone.senderName}</span><VipChip vip={serverMegaphone.vipLevel} uid={serverMegaphone.senderId} /></div>
        <p className="relative z-[1] mt-1 break-words text-center text-[13px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">{serverMegaphone.message}</p>
      </div>}
      {giftQuick && !sheet && quickGift && (
        <button
          type="button"
          onClick={() => { void sendGift(quickGift.g, quickGift.to, quickGift.qty); }}
          aria-label={`إعادة إرسال الهدية ×${Math.max(1, comboCount)}`}
          title="إعادة إرسال نفس الهدية"
          className={`absolute bottom-[76px] right-3 z-30 grid h-11 min-w-11 place-items-center overflow-hidden rounded-full px-2 text-[13px] font-black disabled:cursor-wait disabled:opacity-50 ${roomUiAsset("resend") ? "bg-transparent shadow-none" : "gold-bg text-navy shadow-xl ring-2 ring-gold/30"}`}
        >
          <RoomAssetIcon asset={roomUiAsset("resend")} Icon={GiftIcon} className="h-full w-full" full />
          <span className={`relative z-[1] ${roomUiAsset("resend") ? "absolute inset-0 flex items-center justify-center text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]" : ""}`}>×{Math.max(1, comboCount)}</span>
        </button>
      )}
      {(bigGifts.length > 0 || flys.length > 0) && <button type="button" onClick={() => cancelGiftAnimations(true)} className="pointer-events-auto absolute right-3 top-3 z-[95] rounded-full border border-white/50 bg-black/75 px-4 py-2 text-[12px] font-black text-white shadow-lg active:scale-95">تخطي الهدية</button>}
      {roomGiftBars.map((bar, index) => {
        const cfg = roomGiftBarConfig(bar.section);
        const stackIndex = roomGiftBars.slice(0, index).filter(item => item.section === bar.section).length;
        const stackOffset = stackIndex * (cfg.height + 8);
        const horizontalStyle = cfg.horizontal === "left" ? { left: 8 } : cfg.horizontal === "right" ? { right: 8 } : { left: "50%" };
        const verticalStyle = cfg.vertical === "bottom"
          ? { bottom: `calc(env(safe-area-inset-bottom) + ${cfg.offset + stackOffset}px)` }
          : cfg.vertical === "center"
            ? { top: `calc(50% + ${stackOffset}px)` }
            : { top: `calc(env(safe-area-inset-top) + ${cfg.offset + stackOffset}px)` };
        const transform = cfg.horizontal === "center"
          ? (cfg.vertical === "center" ? "translate(-50%, -50%)" : "translateX(-50%)")
          : (cfg.vertical === "center" ? "translateY(-50%)" : undefined);
        return <div key={bar.k} className="pointer-events-none absolute z-[86]" style={{ ...horizontalStyle, ...verticalStyle, width: `min(94vw, ${cfg.width}px)`, height: cfg.height, transform }}>
          <RoomGiftBar item={bar} asset={cfg.asset} height={cfg.height} />
        </div>;
      })}
      {rouletteWinBanner && rouletteWinBarConfig.enabled && <RouletteWinBanner key={rouletteWinBanner.id} event={rouletteWinBanner} gameName={rouletteCardName} gameImageUrl={rouletteCardImage?.url} sevenWinImageUrl={sevenWinAsset?.url} barAsset={rouletteWinBarConfig} barSize={{ width: rouletteWinBarConfig.width, height: rouletteWinBarConfig.height }} onReady={() => {
        if (rouletteWinTimerRef.current) clearTimeout(rouletteWinTimerRef.current);
        const hasQueuedTicker = rouletteWinQueueRef.current.length > 0 || bannerQ.current.length > 0;
        rouletteWinTimerRef.current = setTimeout(() => {
          setRouletteWinBanner(null);
          rouletteWinActiveRef.current = null;
          rouletteWinTimerRef.current = undefined;
          void showNextRouletteWinnerRef.current?.();
        }, hasQueuedTicker ? 3000 : 5000);
      }} />}
      {banner && <GiftBanner key={banner.k} b={banner} leaving={bannerLeaving} onReady={() => startBannerDuration(banner)} />}
      {bigGifts.slice(0, 1).map((bigGift) => (
        <div key={bigGift.k} className="big-gift pointer-events-none absolute inset-0 z-40 grid place-items-center" style={{ width: "100%", height: "100%" }}>
          <div
            className="grid h-full w-full place-items-center"
            style={{
              transform: `scale(${bigGift.displayScale * (bigGift.phase === "shrinking" ? 0.12 : 1)})`,
              transition: bigGift.phase === "shrinking" ? "transform 2000ms linear" : "none"
            }}
          >
            <Media
              src={bigGift.g.img}
              mime={bigGift.g.mime}
              introSkipSeconds={0}
              muted={bigGift.phase === "shrinking" || !!bigGift.g.soundUrl}
              onReady={bigGift.onMediaReady}
              className={bigGift.g.full || bigGift.g.mime?.toLowerCase().startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|mkv|avi|flv|ts|3gp|mpeg|mpg)(?:[?#]|$)/i.test(bigGift.g.img) ? "h-full w-full object-contain" : "h-[70%] w-full object-contain"}
              playbackRate={1}
              repeatCount={bigGift.repeatCount}
              onReplay={bigGift.onVideoReplay}
              onEnded={mediaKind(bigGift.g.img, bigGift.g.mime) === "video" || ["gif","svga"].includes(bigGift.g.img.split(/[?#]/,1)[0]?.split(".").pop()?.toLowerCase() ?? "") || bigGift.g.mime?.toLowerCase().includes("gif") || bigGift.g.mime?.toLowerCase().includes("svga") ? bigGift.onVideoEnded : undefined}
              loop={bigGift.phase === "original" && bigGift.loop}
            />
          </div>
        </div>
      ))}


      {flys.map((fly) => (
        <div key={fly.k} className="pointer-events-none absolute inset-x-0 top-[42%] z-40 flex h-0 justify-center">
          <div
            className="relative flex items-center justify-center"
            style={{
              transform: fly.phase === "start" ? "translate(0px, 0px)" : `translate(${fly.dx}px, ${fly.dy}px)`,
              transition: fly.phase === "moving" ? `transform ${fly.durationMs}ms linear` : "none",
              width: fly.phase === "arrived" ? fly.targetSize : 80 * fly.scale,
              height: fly.phase === "arrived" ? fly.targetSize : 80 * fly.scale,
            }}
          >
            <span className="gift-fx-glow absolute inset-0" />
            <Media
              src={fly.img}
              mime={fly.mime}
              autoPlay
              muted={!!fly.mime?.toLowerCase().startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|mkv|avi|flv|ts|3gp|mpeg|mpg)(?:[?#]|$)/i.test(fly.img)}
              alt=""
              loop={false}
              playbackRate={1}
              onEnded={fly.naturalEnd ? () => setFlys(current => current.filter(item => item.k !== fly.k)) : undefined}
              className="relative h-full w-full object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,0.45)]"
            />          </div>
        </div>
      ))}

      <Sheet open={sheet?.kind === "user"} onClose={() => setSheet(null)} transparent>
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

      <Sheet open={sheet?.kind === "emoji"} onClose={() => setSheet(null)} dark transparent={!!emojiBackground?.url}>
        <div className="relative isolate overflow-hidden rounded-t-[20px]" style={emojiBackground?.url ? { background: "transparent", border: 0, boxShadow: "none" } : undefined}>
          {emojiBackground?.url && <Media src={emojiBackground.url} mime={emojiBackground.mime} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-100" />}
          <div className="relative grid grid-cols-6 gap-y-2 px-3 pb-3 pt-3">
            {roomEmojis.map((e) => <button key={e.k} onClick={() => sendEmoji(e.img, e.mime)} className="press grid h-12 place-items-center rounded-xl active:bg-night-foreground/10"><Media src={e.img} mime={e.mime} alt="" className="h-10 w-10 object-contain" /></button>)}
          </div>
        </div>
      </Sheet>

      <Sheet open={sheet?.kind === "games"} onClose={() => setSheet(null)} dark title="الألعاب">
        <div className="grid grid-cols-2 gap-3 px-3 py-3">
          {rouletteCardEnabled && <button type="button" onClick={() => { setSheet(null); setRouletteOpen(true); }} className="group flex min-w-0 flex-col gap-2 rounded-2xl border border-primary/35 bg-night-foreground/5 p-2 text-center shadow-lg active:scale-[.98]">
            <span className="relative block aspect-square w-full overflow-hidden rounded-xl border border-primary/35 bg-gradient-to-br from-primary/25 to-night/90 shadow-inner" style={rouletteCardBackground?.url ? { backgroundImage: `linear-gradient(180deg,rgba(5,8,20,.12),rgba(5,8,20,.62)),url("${rouletteCardBackground.url}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
              {rouletteCardImage?.url ? <img src={rouletteCardImage.url} alt={rouletteCardName} className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-primary"><Dices className="h-12 w-12" /></span>}
              <span className="absolute inset-x-1 bottom-1 rounded-lg bg-black/55 px-2 py-1 text-[10px] font-black text-white">العب الآن</span>
            </span>
            <span className="truncate text-[12px] font-black text-night-foreground">{rouletteCardName}</span>
          </button>}
          {farmWheelCardEnabled && <button type="button" onClick={() => { setSheet(null); setFarmWheelOpen(true); }} className="group flex min-w-0 flex-col gap-2 rounded-2xl border border-amber-300/35 bg-night-foreground/5 p-2 text-center shadow-lg active:scale-[.98]">
            <span className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-xl border border-amber-300/35 bg-gradient-to-br from-[#477a45] via-[#244b3d] to-[#172b3e] shadow-inner">
              <img src={farmWheelImage?.url || FARM_WHEEL_ART.cabin} alt={farmWheelName} loading="lazy" decoding="async" className="h-full w-full object-contain drop-shadow-lg" />
              <span className="absolute inset-x-1 bottom-1 rounded-lg bg-black/55 px-2 py-1 text-[10px] font-black text-white">العب الآن</span>
            </span>
            <span className="truncate text-[12px] font-black text-night-foreground">{farmWheelName}</span>
          </button>}
          {!rouletteCardEnabled && !farmWheelCardEnabled && <p className="col-span-2 py-5 text-center text-xs text-night-foreground/60">لا توجد ألعاب متاحة حالياً</p>}
        </div>
      </Sheet>

      <Sheet open={sheet?.kind === "menu"} onClose={() => setSheet(null)} transparent title="أدوات الغرفة">
        <div className="relative isolate overflow-hidden rounded-t-[20px]">
          {roomUiAsset("tools_card_bg") && <Media src={roomUiAsset("tools_card_bg")!.url} mime={roomUiAsset("tools_card_bg")!.mime ?? ""} alt="" autoPlay muted loop className="pointer-events-none absolute inset-0 z-0 h-full w-full object-fill" />}
          <div className="relative z-[1] grid grid-cols-4 gap-x-1 gap-y-2 px-2 pt-1.5 pb-2">
          {tools.map((t) => (
            <button key={t.n} onClick={t.f} className="press flex flex-col items-center gap-0.5">
              <span className={`tool-tile relative grid h-10 w-10 place-items-center overflow-hidden rounded-xl ${roomUiAsset("tools_card_bg") || roomUiAsset(t.assetKey ?? "") ? "!bg-transparent !shadow-none !border-0" : ""}`}><RoomAssetIcon asset={roomUiAsset(t.assetKey ?? "")} Icon={t.i} className="h-full w-full text-ice drop-shadow" /></span>
              <span className="text-[9.5px] leading-tight">{t.n}</span>
            </button>
          ))}
          </div>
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
          {[...present].sort((a, b) => roomPriority(b) - roomPriority(a) || ["owner", "admin", "member"].indexOf(roleOf(a)) - ["owner", "admin", "member"].indexOf(roleOf(b))).map((uid) => { const u = user(uid); return (
            <button key={uid} onClick={() => setSheet({ kind: "user", uid })} className="flex w-full items-center gap-2.5 py-2 text-start">
              <Avatar img={u.avatar} frame={u.frame} size={42} className="m-1.5" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[13px] font-bold text-navy"><UserName className="user-name" uid={u.uid} name={uid === "me" ? `${u.name} (أنا)` : u.name} /><RoleBadge role={roleOf(uid)} />{canInspectStealth && stealthMemberIds.includes(uid) && <span aria-label="جلسة غامضة" title="جلسة غامضة" className="h-2 w-2 shrink-0 rounded-full bg-red-500 ring-2 ring-red-500/20" />}</p>
                <div className="flex items-center gap-1"><LevelChip level={u.level} /><VipChip vip={u.vip} uid={u.uid} /><SpecialId uid={u.uid} sid={u.sid} className="text-navy" /></div>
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

      <Sheet open={sheet?.kind === "gift"} onClose={() => setSheet(null)} transparent>
        <div className="gift-tray-anim relative isolate -mt-1 max-h-[min(68vh,520px)] overflow-y-auto overflow-x-hidden" style={roomUiAsset("gift_box_bg") ? { background: "transparent", border: 0, boxShadow: "none" } : undefined}>
        {roomUiAsset("gift_box_bg") && <Media src={roomUiAsset("gift_box_bg")!.url} mime={roomUiAsset("gift_box_bg")!.mime ?? ""} alt="" autoPlay muted loop className="pointer-events-none absolute inset-0 z-0 h-full w-full object-fill" />}
        <div className="relative z-[1] px-2 pb-0.5 pt-0.5">
          <div className="mb-0.5 flex items-center justify-between gap-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black text-night-foreground">إرسال الهدية إلى</span>
              <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold text-primary">{selectedGiftTargets.length} محدد</span>
            </div>
            <button type="button" disabled={!giftTargets.length} onClick={() => setGiftMulti(selectedGiftTargets.length === giftTargets.length ? [] : giftTargets)} className="shrink-0 rounded-full border border-primary/40 px-2 py-0.5 text-[9px] font-bold text-primary disabled:opacity-40">
              {selectedGiftTargets.length === giftTargets.length && giftTargets.length > 0 ? "إلغاء تحديد الكل" : "تحديد الكل"}
            </button>
          </div>
          <div className="no-scrollbar flex items-start gap-1 overflow-x-auto pb-0">
            {giftTargets.map((uid) => {
              const target = user(uid);
              const si = seats.findIndex((s) => s.uid === uid);
              const selected = selectedGiftTargets.includes(uid);
              return (
                <button type="button" key={uid} aria-pressed={selected} aria-label={`تحديد ${target.name} لإرسال الهدية`} onClick={() => { setGiftTo(uid); setGiftMulti((prev) => prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]); }} className="relative flex w-10 shrink-0 flex-col items-center gap-0">
                  <span className="relative">
                    <img src={target.avatar} alt="" className={`h-8 w-8 rounded-full border object-cover transition ${selected ? "gold-ring border-primary" : "border-transparent opacity-65"}`} />
                    {selected && <span className="absolute -bottom-0.5 -right-0.5 grid h-3 w-3 place-items-center rounded-full bg-primary text-[8px] text-navy"><Check className="h-3 w-3" /></span>}
                  </span>
                  <span className="w-full truncate text-center text-[8px] font-bold text-night-foreground">{target.name}</span>
                  {si >= 0 && <span className="text-[7px] text-night-foreground/55">{si === 0 ? "مضيف" : `مقعد ${si + 1}`}</span>}
                </button>
              );
            })}
            {!giftTargets.length && <span className="py-3 text-[11px] text-night-foreground/65">لا يوجد أعضاء حاليون في الغرفة</span>}
          </div>
        </div>
        <div className="relative z-[1] flex items-center justify-between px-3">
          <div className="gift-tabs my-1.5 flex gap-1 rounded-full p-1">
            {giftTabs.map((t) => (
              <button key={t.k} onClick={() => { setShowGiftBag(false); setGTab(t.k); setGSel(0); }} className={`flex h-7 items-center gap-1 rounded-full px-3 text-[12.5px] transition ${!showGiftBag && gTab === t.k ? "gold-bg font-black text-navy shadow-md" : "opacity-70"}`}>
                {t.n}
              </button>
            ))}
            <button type="button" onClick={() => { setShowGiftBag(true); setGSel(0); }} className={`flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[12.5px] transition ${showGiftBag ? "gold-bg font-black text-navy shadow-md" : "opacity-70"}`}>حقيبتي ({giftBag.reduce((sum,g)=>sum+g.quantity,0)})</button>
          </div>
          <Link to="/wallet" onClick={() => setSheet(null)} className="flex items-center gap-1 text-[11.5px]"><Coin n={profile.coins} /><span className="text-gold">›</span></Link>
        </div>
        <div dir="rtl" className="relative z-[1] no-scrollbar flex min-h-[136px] snap-x snap-mandatory gap-1 overflow-x-auto px-3 pt-1">
          {Array.from({ length: Math.ceil(activeGiftList.length / 8) }, (_, page) => (
            <div dir="rtl" key={page} className="grid min-w-full shrink-0 snap-start grid-cols-4 grid-rows-2 content-start gap-1">
              {activeGiftList.slice(page * 8, page * 8 + 8).map((g, offset) => {
                const i = page * 8 + offset;
                return <button key={g.id ?? g.n} onClick={() => setGSel(i)} style={"cardBg" in g && g.cardBg ? { backgroundImage: `linear-gradient(180deg, rgba(9,16,31,.32), rgba(9,16,31,.82)), url("${g.cardBg}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined} className={`gift-cell relative flex flex-col items-center rounded-lg py-1 ${gSel === i ? "gift-cell-on" : ""}`}>
                  <Media src={g.img} mime={g.mime} alt={g.n} preview className={`h-9 w-9 ${gSel === i ? "gift-bob" : ""}`} />
                  <span className="mt-0.5 text-[11px]">{g.n}</span>
                  <span className="text-[10px] text-gold">{showGiftBag ? "×" + Number((g as any).quantity ?? 1) : <Coin n={g.p} />}</span>
                </button>;
              })}
            </div>
          ))}
          {!activeGiftList.length && <p className="w-full py-8 text-center text-[12px] text-night-foreground/70">{showGiftBag ? "لا توجد هدايا مستلمة في حقيبتك بعد" : "لا توجد هدايا منشورة حاليًا"}</p>}
        </div>
        <div className="relative z-[1] mt-1.5 flex items-center gap-2 px-3 pb-1">
          <div className="no-scrollbar flex flex-1 gap-1 overflow-x-auto">
            {QTYS.map((q) => <button key={q} onClick={() => setQty(q)} className={`h-7 shrink-0 rounded-full px-2.5 text-[11.5px] font-bold ${qty === q ? "gold-bg text-navy" : "border border-night-foreground/20"}`}>×{q}</button>)}
          </div>
          <button disabled={!giftTargets.length || !activeGiftList[gSel]} onClick={() => { if (!activeGiftList[gSel] || !selectedGiftTargets.length) { toast("اختر مستخدمًا واحدًا أو أكثر"); return; } if (showGiftBag) void sendGiftFromBag(activeGiftList[gSel]!, selectedGiftTargets, qty); else void sendGiftToTargets(activeGiftList[gSel]!, selectedGiftTargets, qty); }} className="press flex h-8 shrink-0 items-center gap-1.5 rounded-full gold-bg px-3.5 text-[11px] font-black text-navy shadow-lg disabled:opacity-50">
            <span>{showGiftBag ? "إرسال من الحقيبة" : selectedGiftTargets.length === giftTargets.length && giftTargets.length > 1 ? "إرسال للكل" : selectedGiftTargets.length > 1 ? "إرسال للأشخاص المتعددين" : "إرسال"}</span>
            {showGiftBag && activeGiftList[gSel] && <span className="rounded-full bg-navy/15 px-1.5 py-0.5 text-[10.5px]">×{Number((activeGiftList[gSel] as any).quantity ?? 1)}</span>}
            {!showGiftBag && activeGiftList[gSel] && <span className="rounded-full bg-navy/15 px-1.5 py-0.5 text-[10.5px]">{(activeGiftList[gSel]!.p * qty).toLocaleString("en")}</span>}
          </button>
        </div>
        </div>
      </Sheet>
      {farmWheelOpen && <div className="fixed inset-0 z-[81] overflow-y-auto bg-transparent">
        <button onClick={() => setFarmWheelOpen(false)} aria-label="إغلاق عجلة المزرعة" className="absolute right-3 top-3 z-[83] grid h-9 w-9 place-items-center rounded-full bg-night/80 text-white shadow-lg"><X className="h-5 w-5" /></button>
        <FarmWheelGame embedded />
      </div>}
      {rouletteOpen && <div className="fixed inset-0 z-[80] bg-transparent">
        <button onClick={() => setRouletteOpen(false)} aria-label="إغلاق لعبة روليت 77" className="absolute right-3 top-3 z-[82] grid h-9 w-9 place-items-center rounded-full bg-night/80 text-white shadow-lg"><X className="h-5 w-5" /></button>
        <iframe
          ref={rouletteFrameRef}
          src="https://vox-royale-roulette-77-voice-play.vercel.app/?embed=room"
          title="Roulette 77"
          allow="autoplay; fullscreen"
          onLoad={() => { void sendRouletteAuth(); }}
          className="h-full w-full border-0 bg-transparent"
          style={{ background: "transparent" }}
        />
      </div>}
      <RoomMusic open={sheet?.kind==='music'} onClose={()=>setSheet(null)} roomId={roomDbId ?? ""}/>
    </div>
  );
}


function RoomAssetIcon({ asset, Icon, className = "h-5 w-5", full = true }: { asset?: { url: string; mime?: string | null } | undefined; Icon: any; className?: string; full?: boolean }) {
  if (!asset?.url) return <Icon className={className} />;
  // Render inside the icon's own fixed-size parent; never position an asset against the full room.
  return <Media src={asset.url} mime={asset.mime ?? ""} alt="" className={full ? "pointer-events-none block h-full w-full max-h-full max-w-full object-contain" : className + " max-h-full max-w-full object-contain"} />;
}

function RoomGiftBar({ item, asset, height }: {
  item: RoomGiftBarItem;
  asset?: { url: string; mime?: string | null } | undefined;
  height: number;
}) {
  const [assetReady, setAssetReady] = useState(!asset?.url);
  useEffect(() => { setAssetReady(!asset?.url); }, [asset?.url]);
  const receiverNames = item.receivers.length === 1
    ? item.receivers[0]?.name ?? "المستلم"
    : item.receivers.length <= 3
      ? item.receivers.map(receiver => receiver.name).join("، ")
      : `${item.receivers.slice(0, 2).map(receiver => receiver.name).join("، ")} +${item.receivers.length - 2}`;
  return <div
    dir="rtl"
    className="relative isolate flex h-full w-full items-center justify-between gap-1.5 overflow-hidden rounded-2xl px-2 text-white"
    style={{
      width: "100%",
      height,
      visibility: asset?.url && !assetReady ? "hidden" : "visible",
      background: asset?.url ? "transparent" : "linear-gradient(110deg,rgba(12,19,42,.96),rgba(65,38,94,.94),rgba(13,21,43,.96))",
      border: asset?.url ? 0 : "1px solid rgba(252,211,77,.5)",
      boxShadow: asset?.url ? "none" : "0 5px 20px rgba(0,0,0,.38)",
    }}
  >
    {asset?.url && <Media src={asset.url} mime={asset.mime ?? ""} alt="" className="!absolute !inset-0 !block !h-full !w-full !max-h-full !max-w-full !object-fill" onReady={() => setAssetReady(true)} /> }
    <div className="relative z-[1] flex min-w-0 flex-1 items-center gap-1.5">
      <Avatar img={item.sender.avatar} frame={item.sender.frame} size={30} />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-[10px] font-black"><UserName uid={item.sender.uid || item.sender.id} name={item.sender.name} /></p>
        <p className="truncate text-[8px] text-white/75">المرسل</p>
      </div>
    </div>
    <div className="relative z-[1] flex shrink-0 items-center justify-center gap-1.5">
      <strong className="min-w-[30px] text-center text-[17px] font-black text-amber-200" dir="ltr">×{item.count}</strong>
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-transparent">
        {mediaKind(item.gift.img, item.gift.mime) === "video"
          ? <video src={item.gift.img} autoPlay muted loop playsInline preload="auto" className="h-full w-full rounded-[10px] bg-transparent object-contain" />
          : <Media src={item.gift.img} mime={item.gift.mime} alt="" loop className="h-full w-full rounded-[10px] bg-transparent object-contain" /> }
      </span>
    </div>
    <div className="relative z-[1] flex min-w-0 flex-1 items-center justify-end gap-1.5">
      <div className="min-w-0 flex-1 leading-tight text-end">
        <p className="truncate text-[10px] font-black">{receiverNames}</p>
        <p className="truncate text-[8px] text-white/75">{item.receivers.length > 1 ? `${item.receivers.length} مستلمين` : "المستلم"}</p>
      </div>
      <div className="flex shrink-0 -space-x-2" dir="ltr">
        {item.receivers.slice(0, 4).map(receiver => <Avatar key={receiver.id || receiver.uid} img={receiver.avatar} frame={receiver.frame} size={28} className="rounded-full ring-2 ring-[#1b2140]" />)}
        {item.receivers.length > 4 && <span className="grid h-7 min-w-7 place-items-center rounded-full bg-black/50 px-1 text-[9px] font-black ring-2 ring-[#1b2140]">+{item.receivers.length - 4}</span>}
      </div>
    </div>
  </div>;
}

function RouletteWinBanner({ event, gameName, gameImageUrl, sevenWinImageUrl, barAsset, barSize, onReady }: { event: RouletteWinEvent; gameName?: string; gameImageUrl?: string | undefined; sevenWinImageUrl?: string | undefined; barAsset?: { url?: string; mime?: string; speed?: number }; barSize?: { width: number; height: number }; onReady: () => void }) {
  const { profiles } = useCloudState();
  const winnerProfile = profiles.find(profile => profile.id === event.user_id);
  const readyRef = useRef(false);
  const notifyReady = () => { if (readyRef.current) return; readyRef.current = true; onReady(); };
  useEffect(() => { if (!barAsset?.url) notifyReady(); }, [barAsset?.url]);
  const amount = Number(event.payout) || 0;
  const fruit = event.outcome === "melon" ? "🍉" : "77";
  const fruitName = event.outcome === "melon" ? "البطيخ" : event.outcome === "grape" ? "الزيتون" : "77";
  const compact = (value: number) => {
    if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString("en", { maximumFractionDigits: 1 })}B`;
    if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString("en", { maximumFractionDigits: 1 })}M`;
    if (value >= 1_000) return `${(value / 1_000).toLocaleString("en", { maximumFractionDigits: 1 })}K`;
    return value.toLocaleString("en");
  };
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+76px)] z-[86] h-[58px]">
      <style>{`@keyframes rouletteTickerIn { from { transform: translateX(110%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }`}</style>
      <div className="gift-banner gb gb-gold gb-style-lucky relative isolate mx-auto mt-1 flex h-[48px] w-[min(94vw,360px)] max-w-[360px] items-center overflow-hidden rounded-[18px]" style={{ width: `min(94vw, ${barSize?.width ?? 360}px)`, height: barSize?.height ?? 48, minHeight: barSize?.height ?? 48, maxHeight: barSize?.height ?? 48, animation: `rouletteTickerIn ${450 / Math.max(0.25, Math.min(4, Number(barAsset?.speed ?? 1)))}ms ease-out both`, background: barAsset?.url ? "transparent" : undefined, boxShadow: barAsset?.url ? "none" : undefined }}>
        {barAsset?.url && <div className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-hidden rounded-[18px]" aria-hidden="true"><Media src={barAsset.url} mime={barAsset.mime} alt="" className="!absolute !inset-0 !block !h-full !w-full !max-h-full !max-w-full !object-fill" onReady={notifyReady} /></div>}
        {!barAsset?.url && <><span className="gb-wing gb-wing-r" /><span className="gb-wing gb-wing-l" /></>}
        <div className="gb-frame absolute inset-0 z-10 rounded-[20px] p-[2px]" style={barAsset?.url ? { background: "transparent", border: 0, boxShadow: "none", padding: 0 } : undefined}>
          <div className="gb-plate relative flex h-full items-center gap-2 overflow-hidden rounded-[16px] px-2" style={barAsset?.url ? { background: "transparent", border: 0, boxShadow: "none", padding: 0 } : undefined}>
            <img src={gameImageUrl || "/avatar.webp"} alt="اللعبة" className="relative z-20 h-[30px] w-[30px] shrink-0 rounded-lg border border-amber-200/80 object-cover" />
            <div className="min-w-0 flex-1 text-center leading-tight">
              <p className="flex min-w-0 items-center justify-center gap-1 truncate text-[11px] font-black"><UserName uid={event.user_id} name={winnerProfile?.name || event.user_name || "لاعب"} /> <VipChip vip={Number(winnerProfile?.vip ?? 0)} uid={event.user_id} /><span className="text-amber-100/90">· {gameName || "روليت 77"} · مكاسب {fruitName} {event.outcome === "grape" ? <img src="data:image/webp;base64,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data:image/webp;base64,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" alt="الزيتون" className="inline-block h-[18px] w-[18px] align-middle object-contain" /> : event.outcome === "seven" ? <img src={sevenWinImageUrl || gameImageUrl || "/avatar.webp"} alt="مكسب 77" className="inline-block h-[22px] w-[26px] align-middle object-contain" /> : fruit}</span></p>
              <p className="flex min-w-0 items-center justify-center gap-1 truncate text-[10px] font-bold text-amber-100"><LevelChip level={Number(winnerProfile?.level ?? 1)} /><SpecialId uid={event.user_id} sid={winnerProfile?.special_id ?? null} /> +{amount.toLocaleString("en")} عملة</p>
            </div>
            <img src={event.avatar_url || "/avatar.webp"} alt={event.user_name || "الفائز"} className="relative z-20 h-[34px] w-[34px] shrink-0 rounded-full border-2 border-amber-200 object-cover" />
            <span className="gb-gloss" />
          </div>
        </div>
        {!barAsset?.url && [8, 26, 47, 63, 81, 94].map((left, index) => <i key={left} className="gb-spark" style={{ left: `${left}%`, top: index % 2 ? "-6px" : "58px", animationDelay: `${index * 0.25}s` }} />)}
      </div>
    </div>
  );
}

function GiftBanner({ b, leaving, onReady }: { b: Banner; leaving?: boolean; onReady?: () => void }) {
  const { data: cloudData } = useCloud();
  const [mediaReady, setMediaReady] = useState(false);
  const readyOnce = useRef(false);
  const [giftMediaReady, setGiftMediaReady] = useState(false);
  const [barMediaReady, setBarMediaReady] = useState(false);
  const notifyReady = () => { if (readyOnce.current) return; readyOnce.current = true; setMediaReady(true); onReady?.(); };
  const lucky = b.kind === "lucky";
  const x = b.x ?? 0;
  const value = b.gift.p * b.qty;
  const tier = lucky ? luckyTier(x) ?? "lucky" : luxuryTier(value) ?? "gold";
  // The existing banner designs are intentionally swapped: luxury gets the current lucky design,
  // while lucky gets the current luxury design. Fixed gifts never call GiftBanner.
  const style = b.kind === "luxury" ? "lucky" : "luxury";
  const giftAssetId = cloudData?.catalog?.find((c) => c.id === b.gift.id)?.asset_id;
  const giftScale = Number(cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === giftAssetId)?.display_scale ?? 1);
  const barsRaw = cloudData?.settings?.find((s: { key?: string }) => s.key === "room_gift_bars")?.value;
  const bars = barsRaw && typeof barsRaw === "object" && !Array.isArray(barsRaw) ? barsRaw as Record<string, unknown> : {};
  const barAssetId = String(bars[lucky ? "lucky_bar_asset_id" : "luxury_bar_asset_id"] ?? "");
  const barAsset = cloudData?.assets?.find((asset: { id: string; url?: string }) => asset.id === barAssetId && asset.url);
  const barMediaReadyDefault = !barAsset?.url;
  useEffect(() => { if (giftMediaReady && (barMediaReady || barMediaReadyDefault)) notifyReady(); }, [giftMediaReady, barMediaReady, barMediaReadyDefault]);
  const barHeight = Math.max(36, Math.min(260, Number(bars[lucky ? "lucky_bar_height" : "luxury_bar_height"] ?? 104)));
  const barWidth = Math.max(120, Math.min(420, Number(bars[lucky ? "lucky_bar_width" : "luxury_bar_width"] ?? 260)));
  const barSpeed = Math.max(0.25, Math.min(4, Number(bars[lucky ? "lucky_bar_speed" : "luxury_bar_speed"] ?? 1)));
  const bannerScale = Math.max(0.5, Math.min(2.5, giftScale));
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[76px] z-30 h-[104px]">
      {lucky && mediaReady && (b.win ?? 0) > 0 && bars["lucky_coin_rain"] !== false && <div className="coin-rain absolute inset-x-0 -top-[84px] h-[60vh] overflow-hidden" style={{ height: `${Math.max(0, Math.min(700, Number(bars["lucky_coin_height"] ?? 300)))}px`, animationDuration: `${Math.max(1, Number(b.durationMs ?? 5000) / 1000 / barSpeed)}s` }}>{Array.from({ length: 22 }, (_: undefined, i: number) => <img key={i} src={ui.coin} alt="" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.16}s` }} />)}</div>}
      <div className={`gift-banner gb gb-${tier} gb-style-${style} relative mx-auto mt-2 h-[46px] w-[260px] transition-transform duration-200 ease-in-out ${leaving ? "-translate-x-[115vw]" : "translate-x-0"}`} style={{ width: barWidth, height: barHeight, transform: `scale(${Math.max(0.5, Math.min(1.8, bannerScale * 0.86))})`, animationDuration: `${Math.max(1, Number(b.durationMs ?? 5000) / 1000 / barSpeed)}s`, animationPlayState: mediaReady ? "running" : "paused", background: barAsset?.url ? "transparent" : undefined, boxShadow: barAsset?.url ? "none" : undefined }}>
        {!barAsset?.url && <><span className="gb-wing gb-wing-r" /><span className="gb-wing gb-wing-l" /></>}
        {barAsset?.url && <Media src={barAsset.url} mime={barAsset.mime} alt="" className="absolute inset-0 z-0 h-full w-full object-fill" onReady={() => setBarMediaReady(true)} />}
        <div className="gb-frame absolute inset-0 rounded-[20px] p-[2px]" style={barAsset?.url ? { background: "transparent", border: 0, boxShadow: "none", padding: 0 } : undefined}>
          <div className="gb-plate relative flex h-full items-center gap-1.5 overflow-hidden rounded-[16px] pe-[48px] ps-1" style={barAsset?.url ? { background: "transparent", border: 0, boxShadow: "none" } : undefined}>
            <Avatar img={b.from.avatar} frame={b.from.frame} size={30} ring="gb-avatar" />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="flex min-w-0 items-center gap-1 truncate text-[12px] font-black">{b.from.name}<VipChip vip={b.from.vip} uid={b.from.uid || b.from.id} /></p>
              {lucky ? (
                <div className="min-w-0 space-y-0.5 text-[10px] leading-tight">
                  <p className="truncate"><b>{b.gift.n} ×{b.qty}</b></p>
                  <p className="flex min-w-0 items-center gap-1 whitespace-nowrap">
                    
                    {Number(b.win ?? 0) > 0
                      ? <><b>+{Number(b.win).toLocaleString("en")} عملة</b><span>· ربح ×{x}</span></>
                      : <span>· لم يتحقق الربح</span>}
                  </p>
                </div>
              ) : (
                <p className="truncate text-[10.5px]">أرسل <b>{b.gift.n}</b> إلى <b>{b.to.name}</b></p>
              )}
            </div>
            <span className="gb-gloss" />
          </div>
        </div>
        <div className="absolute -top-3 left-0 flex w-[56px] flex-col items-center">
          <span className="gb-halo absolute top-1 h-16 w-16 rounded-full" />
          <Media
            src={b.gift.img}
            mime={b.gift.mime}
            alt=""
            className="banner-gift relative h-[44px] w-[44px] object-contain"
            loop={false}
            introSkipSeconds={0}
            transparentColor={giftAssetId ? (cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === giftAssetId)?.transparent_color ?? null) : null}
            colorTolerance={giftAssetId ? Number(cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === giftAssetId)?.color_tolerance ?? 18) : 18}
            onReady={() => setGiftMediaReady(true)}
          />
          <span className="gb-num relative -mt-1 text-[19px] font-black leading-none" dir="ltr">×{b.qty}</span>
        </div>
        {!barAsset?.url && [8, 26, 47, 63, 81, 94].map((l, i) => <i key={l} className="gb-spark" style={{ left: `${l}%`, top: i % 2 ? "-6px" : "58px", animationDelay: `${i * 0.25}s` }} />)}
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
  const userCardSettingRaw = cloudState.settings.find(setting => setting.key === 'user_profile_cards')?.value;
  const userCardSetting = userCardSettingRaw && typeof userCardSettingRaw === 'object' && !Array.isArray(userCardSettingRaw) ? userCardSettingRaw as Record<string, unknown> : {};
  const userCardMap = userCardSetting['by_user'] && typeof userCardSetting['by_user'] === 'object' && !Array.isArray(userCardSetting['by_user']) ? userCardSetting['by_user'] as Record<string, unknown> : {};
  const assignedProfileCardId = String(userCardMap[u.uid] ?? (u.sid ? userCardMap[u.sid] : undefined) ?? userCardMap[u.id] ?? '');
  const assignedProfileCard = assignedProfileCardId ? cloudState.assets.find(asset => asset.id === assignedProfileCardId && asset.url) : undefined;
  const vipProfileCardAssetId = vipActive ? String(vipTierCfg['profile_card_asset_id'] ?? '') : '';
  const vipProfileCard = vipProfileCardAssetId ? cloudState.assets.find(asset => asset.id === vipProfileCardAssetId && asset.url) : undefined;
  const profileCardAsset = assignedProfileCard || vipProfileCard;
  const tierProtect = (key: string) => vipTierCfg[key] === undefined ? vipActive && u.vip >= vipMin && vipCfg[key] !== false : vipActive && vipTierCfg[key] !== false;
  const protectedMute = tierProtect('protect_mute');
  const protectedDown = tierProtect('protect_down');
  const protectedKick = tierProtect('protect_kick') || tierProtect('protect_ban');
  const acts: { k: "mute" | "down" | "kick" | "admin"; n: string; ok: boolean; danger?: boolean }[] = self ? [] : [
    { k: "mute", n: muted ? "إلغاء الكتم" : "كتم المايك", ok: onMic && can(myRole, "mute", role) && !(protectedMute && myRole !== "admin") },
    { k: "down", n: "إنزال من المايك", ok: onMic && can(myRole, "kickFromMic", role) && !(protectedDown && myRole !== "admin") },
    { k: "admin", n: role === "admin" ? "إزالة الإشراف" : "تعيين مشرف", ok: can(myRole, "setAdmin", role) },
    { k: "kick", n: "طرد من الغرفة", ok: can(myRole, "kickFromRoom", role) && !(protectedKick && myRole !== "admin"), danger: true },
  ];
  const allowed = acts.filter((a) => a.ok);
  return (
    <div className="relative isolate overflow-hidden rounded-t-[20px] bg-white px-4">
      {profileCardAsset?.url && <Media src={profileCardAsset.url} mime={profileCardAsset.mime ?? ''} alt="" className="pointer-events-none absolute inset-0 z-0 h-full w-full object-fill" />}
      
      <div className="relative z-[1]">
      <div className="flex items-start gap-3 pt-3">
        <Avatar img={u.avatar} frame={u.frame} size={72} className="m-3" />
        <div className="min-w-0 flex-1 pt-2">
          <p className="flex items-center gap-1 text-[16px] font-black text-navy"><UserName className="user-name" uid={u.uid} name={u.name}/><span className="text-[13px]">{u.flag}</span></p>
          <div className="mt-0.5"><SpecialId uid={u.uid} sid={u.sid} className="text-navy" /></div>
          <UserBadges userId={self ? readCloud().profile?.id ?? "" : u.id} align="start" size={22} />
          <div className="mt-1 flex flex-wrap items-center gap-1"><GenderChip g={u.gender} /><LevelChip level={u.level} /><VipChip vip={u.vip} uid={u.uid} />{role !== "member" && <span className="flex items-center gap-0.5 rounded-full bg-secondary px-1.5 text-[9.5px] font-bold leading-4 text-navy"><RoleBadge role={role} className="h-3.5 w-3.5" />{roleLabel[role]}</span>}</div>
        </div>
      </div>
      <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{u.bio}</p>
      <div className={`mt-2 grid grid-cols-3 rounded-xl py-2 text-center ${profileCardAsset?.url ? "bg-transparent" : "bg-secondary"}`}>
        {[["المتابعون", u.fans], ["المتابَعون", u.following], ["الكاريزما", u.charm]].map(([l, n]) => <div key={l as string}><p className="text-[14px] font-black text-navy">{(n as number).toLocaleString("en")}</p><p className="text-[10.5px] text-muted-foreground">{l}</p></div>)}
      </div>
      {u.entry && <div className={`mt-2 flex items-center gap-2 rounded-xl px-2 py-1 ${profileCardAsset?.url ? "bg-transparent" : "bg-secondary"}`}><img src={entries[u.entry].img} alt="" className="h-8 w-12 object-contain" /><span className="text-[11.5px] text-navy">مركبة الدخول: <b>{entries[u.entry].n}</b></span></div>}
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
  const cloudState = useCloudState();
  const vipLevel = Number(cloudState.profile?.vip ?? 0);
  const vipUntil = cloudState.profile?.vip_until;
  const vipRootRaw = cloudState.settings.find(row => row.key === "vip_tiers")?.value;
  const vipRoot = vipRootRaw && typeof vipRootRaw === "object" && !Array.isArray(vipRootRaw) ? vipRootRaw as Record<string, unknown> : {};
  const vipTiers = vipRoot["tiers"] && typeof vipRoot["tiers"] === "object" && !Array.isArray(vipRoot["tiers"]) ? vipRoot["tiers"] as Record<string, unknown> : {};
  const vipTierRaw = vipTiers[String(vipLevel)];
  const vipTier = vipTierRaw && typeof vipTierRaw === "object" && !Array.isArray(vipTierRaw) ? vipTierRaw as Record<string, unknown> : {};
  const vipPrivileges = vipTier["privileges"] && typeof vipTier["privileges"] === "object" && !Array.isArray(vipTier["privileges"]) ? vipTier["privileges"] as Record<string, unknown> : {};
  const canUseGifBackground = vipLevel > 0 && !!vipUntil && Date.parse(vipUntil) > Date.now() && vipPrivileges["gif_background"] === true;
  const coverRef = useRef<HTMLInputElement | null>(null);
  const bgRef = useRef<HTMLInputElement | null>(null);

  const pick = async (file: File | undefined, kind: "cover" | "bg") => {
    if (!file) return;
    try {
      const url = file.type === "image/gif" && kind === "bg"
        ? canUseGifBackground ? await uploadOriginalImageFile(file, "room-background") : (() => { throw new Error("ميزة خلفية GIF غير مفعّلة لمستوى VIP الحالي"); })()
        : await readImageFile(file, kind === "bg" ? 720 : 420, 0.8);
      if (kind === "cover") setCImg(url);
      else setBImg(url);
      toast(file.type === "image/gif" ? "تم رفع خلفية GIF مع الحفاظ على حركتها" : kind === "cover" ? "تم اختيار صورة الغرفة" : "تم اختيار خلفية الغرفة");
    } catch (error) {
      toast(error instanceof Error ? error.message : "تعذّر قراءة الصورة، اختر ملف صورة صالحاً");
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
  const directEntryAssetId = u.entry?.startsWith("asset-") ? u.entry.slice(6) : "";
  const directEntryAsset = directEntryAssetId ? assets.find(asset => asset.id === directEntryAssetId) : undefined;
  const cloud = u.entry?.startsWith("cloud-")
    ? catalog.find(c=>`cloud-${c.id}`===u.entry)
    : directEntryAsset
      ? { id: directEntryAsset.id, asset_id: directEntryAsset.id, url: directEntryAsset.url, mime: directEntryAsset.mime, metadata: {} }
      : undefined;
  const presentation = (cloud?.asset_id ? cloudData?.assetPresentation?.find((p: { asset_id: string | null }) => p.asset_id === cloud.asset_id) : undefined) as any;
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
  const entryBarAsset=assets.find(asset=>(asset.id===entryBarId || asset.asset_key===entryBarId) && asset.url);
  const entryBar=entryBarAsset?.url;
  const entryMediaKind = cloud?.url ? mediaKind(cloud.url, cloud.mime) : "file";
  const isVideo = entryMediaKind === "video";
  const isNaturallyEndedMedia = isVideo || entryMediaKind === "svga" ||
    (entryMediaKind === "image" && (/gif/i.test(cloud?.mime ?? "") || /\.gif(?:[?#]|$)/i.test(cloud?.url ?? "")));
  const giftDisplaySettings = settings.find(item => item.key === "gift_display")?.value;
  const giftDisplayConfig = giftDisplaySettings && typeof giftDisplaySettings === "object" && !Array.isArray(giftDisplaySettings) ? giftDisplaySettings as Record<string, unknown> : {};
  const globalEntryDuration = Number(giftDisplayConfig["entry_duration_ms"] ?? 0);
  const entryBaseDuration = globalEntryDuration > 0 ? globalEntryDuration : Number(presentation?.duration_ms ?? 0);
  // Native clips and animations keep their own source duration; the configured
  // display duration is only a fallback for static entry artwork.
  const entryDuration = !isNaturallyEndedMedia && entryBaseDuration > 0
    ? entryBaseDuration * Math.max(0.01, Number(giftDisplayConfig["entry_repeat_multiplier"] ?? 1) || 1)
    : 0;
  const entryDisplayScale = Number(presentation?.entry_size ?? 1) * Number(giftDisplayConfig["entry_scale"] ?? 1);
  const [showEntryStrip, setShowEntryStrip] = useState(true);
  useEffect(() => {
    if (!vipActive) return;
    const timer = window.setTimeout(() => setShowEntryStrip(false), 3000);
    return () => window.clearTimeout(timer);
  }, [vipActive, u.uid, u.vip]);
  const skipEntryRef = useRef(onSkip);
  const entryAudioRef = useRef<HTMLAudioElement | null>(null);
  const entrySyncTimerRef = useRef<number | null>(null);
  skipEntryRef.current = onSkip;
  useEffect(() => {
    if (!entryDuration || entryDuration <= 0) return;
    const timer = window.setTimeout(() => skipEntryRef.current(), Math.max(250, entryDuration));
    return () => window.clearTimeout(timer);
  }, [entryDuration]);
  useEffect(() => {
    if (!sound) return;
    const audio = new Audio(sound);
    audio.preload = "auto";
    audio.volume = 0.9;
    entryAudioRef.current = audio;
    void audio.load();
    return () => {
      if (entrySyncTimerRef.current !== null) window.clearInterval(entrySyncTimerRef.current);
      entrySyncTimerRef.current = null;
      audio.pause();
      audio.currentTime = 0;
      if (entryAudioRef.current === audio) entryAudioRef.current = null;
    };
  }, [sound]);
  const startEntryAudio = (video?: HTMLVideoElement) => {
    const audio = entryAudioRef.current;
    if (!audio || !sound) return;
    const start = () => {
      if (entryAudioRef.current !== audio) return;
      if (video && Number.isFinite(video.currentTime)) audio.currentTime = video.currentTime;
      audio.playbackRate = video?.playbackRate ?? 1;
      void audio.play().catch(() => undefined);
      if (video && entrySyncTimerRef.current === null) {
        entrySyncTimerRef.current = window.setInterval(() => {
          if (entryAudioRef.current !== audio || audio.ended || audio.paused) return;
          const drift = video.currentTime - audio.currentTime;
          if (Math.abs(drift) > 0.12) {
            try { audio.currentTime = Math.max(0, video.currentTime); } catch { /* retry on next sync tick */ }
          }
          audio.playbackRate = video.playbackRate;
        }, 200);
      }
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) start();
    else audio.addEventListener("canplay", start, { once: true });
  };
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-hidden bg-transparent" role="status" aria-label="دخول الغرفة">
      {cloud?.url ? <span
        className="absolute inset-0 block h-full w-full"
        style={{ transform: `scale(${Number.isFinite(entryDisplayScale) ? entryDisplayScale : 1})` }}
      >
        <Media
          src={cloud.url}
          mime={cloud.mime}
          alt=""
          controls={false}
          muted={Boolean(sound)}
          loop={!isNaturallyEndedMedia}
          onEnded={isNaturallyEndedMedia ? onSkip : undefined}
          introSkipSeconds={0}
          className="h-full w-full object-contain"
          {...(presentation?.animation_speed != null ? { playbackRate: Math.max(0.1, Math.min(10, Number(presentation.animation_speed))) } : {})}
          transparentColor={presentation?.transparent_color ?? null}
          colorTolerance={Number(presentation?.color_tolerance ?? 18)}
          onReady={startEntryAudio}
        />
      </span> : <div className="relative z-10 flex flex-col items-center gap-3 text-white"><Avatar img={u.avatar} frame={u.frame} size={92}/><b className="text-xl">{u.name}</b></div>}
      {(!vipActive || showEntryStrip) && <div className={`absolute inset-x-0 bottom-16 z-20 mx-auto h-12 min-w-[220px] max-w-[90%] overflow-hidden rounded-full ${entryBar ? "bg-transparent" : u.vip >= 5 ? "entry-strip-gold" : "entry-strip"}`}>
        {entryBar && <Media src={entryBar} mime={entryBarAsset?.mime ?? ''} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-fill" />}
        <div className={`entry-strip-track relative z-10 flex h-full w-max items-center gap-2 px-3 ${entryBar ? "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" : ""}`}>
          <Avatar img={u.avatar} frame={u.frame} size={34} />
          <span className="rounded-full bg-black/35 px-3 py-1 text-[15px] font-black leading-tight text-white shadow-sm">
            <UserName className="max-w-[180px] truncate text-white" uid={u.uid} name={u.name}/>
          </span>
          <VipChip vip={u.vip} uid={u.uid} />
        </div>
      </div>}
      <button type="button" onClick={onSkip} className="pointer-events-auto absolute right-4 top-5 z-30 rounded-full border border-white/50 bg-black/70 px-5 py-2 text-[13px] font-black text-white shadow-lg">تخطي</button>
    </div>
  );
}
