import { createFileRoute } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, HelpCircle, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EntryArtwork } from "@/components/vip/EntryArtwork";
import { FullScreenEntry } from "@/components/vip/FullScreenEntry";
import { useEntryPreview } from "@/components/vip/useEntryPreview";
import { useCloud } from "@/components/app/cloud";
import { Media } from "@/components/app/ui";
import { profileAvatar, useProfile } from "@/components/app/profile";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/components/app/toast";

const art = (level: number, kind: string) => `/vip-new/vip${level}/${kind === "bar" ? "entry_bar" : kind === "bubble" ? "chat_bubble" : kind}.webp`;
const EMBLEMS: Record<number, string> = Object.fromEntries([1,2,3,4,5,6].map(level => [level, `/vip-new/vip${level}/badge.webp`]));
const MOUNTS: Record<number, string> = Object.fromEntries([1,2,3,4,5,6].map(level => [level, `/vip-new/vip${level}/mount.webp`]));
type ExtraPrivilegeKey = "birthday_gift" | "room_priority" | "privilege_gift" | "block_stranger_calls" | "store_discount" | "stealth" | "kick_guard" | "gif_background" | "gif_avatar" | "rename" | "server_megaphone" | "anti_ban";
type VipMembership = { level: number; expiresAt: string };
type PurchaseResponse = { ok: true; kind: "buy" | "renew" | "upgrade"; balance: number; vip: VipMembership } | { ok: false; reason: "insufficient_balance" | "lower_level" | "unknown_level" | "error"; missing?: number };
const VIP_LEVELS = [
  { level: 1, price: 800000, privilegeCount: 3 }, { level: 2, price: 2000000, privilegeCount: 4 },
  { level: 3, price: 5000000, privilegeCount: 6 }, { level: 4, price: 10000000, privilegeCount: 8 },
  { level: 5, price: 18000000, privilegeCount: 10 }, { level: 6, price: 30000000, privilegeCount: 12 },
] as const;
const TIERS = [...VIP_LEVELS].reverse().map((l) => ({ level: l.level, price: l.price, extras: l.privilegeCount, emblem: EMBLEMS[l.level] ?? "", mount: MOUNTS[l.level] ?? "" }));
const EXTRA_PRIVILEGES: { key: ExtraPrivilegeKey; label: string }[] = [
  { key: "birthday_gift", label: "هدية عيد الميلاد" }, { key: "room_priority", label: "الأولوية في الغرفة" },
  { key: "privilege_gift", label: "هدية الامتياز" }, { key: "block_stranger_calls", label: "رفض اتصال الغرباء" },
  { key: "store_discount", label: "خصم المتجر" }, { key: "stealth", label: "خلسة غامضة" },
  { key: "kick_guard", label: "الوقاية من الطرد" }, { key: "gif_background", label: "خلفية GIF" },
  { key: "gif_avatar", label: "صورة GIF رمزية" }, { key: "rename", label: "تعديل الاسم" },
  { key: "server_megaphone", label: "بوق الخادم" }, { key: "anti_ban", label: "مضاد للحظر" },
];
function privilegeMinLevel(key: ExtraPrivilegeKey) { const i = EXTRA_PRIVILEGES.findIndex(p => p.key === key); return VIP_LEVELS.find(v => v.privilegeCount > i)?.level ?? 6; }
function activeVip(vip: VipMembership | null, now: Date) { return vip && Date.parse(vip.expiresAt) > now.getTime() ? vip : null; }
function daysLeft(vip: VipMembership | null, now: Date) { const active = activeVip(vip, now); return active ? Math.max(0, Math.ceil((Date.parse(active.expiresAt) - now.getTime()) / 86400000)) : 0; }
function purchaseKind(vip: VipMembership | null, level: number, now: Date): "buy" | "renew" | "upgrade" | "blocked" { const current = activeVip(vip, now); if (!current) return "buy"; if (current.level > level) return "blocked"; return current.level === level ? "renew" : "upgrade"; }
const EXTRA_ICONS: Record<ExtraPrivilegeKey, string> = {
  birthday_gift: "/vip-new/privileges/birthday_gift.webp", room_priority: "/vip-new/privileges/room_priority.webp",
  privilege_gift: "/vip-new/privileges/privilege_gift.webp", block_stranger_calls: "/vip-new/privileges/block_stranger_calls.webp",
  store_discount: "/vip-new/privileges/store_discount.webp", stealth: "/vip-new/privileges/stealth.webp",
  kick_guard: "/vip-new/privileges/kick_guard.webp", gif_background: "/vip-new/privileges/gif_background.webp",
  gif_avatar: "/vip-new/privileges/gif_avatar.webp", rename: "/vip-new/privileges/rename.webp",
  server_megaphone: "/vip-new/privileges/server_megaphone.webp", anti_ban: "/vip-new/privileges/anti_ban.webp",
};
const EXTRAS = EXTRA_PRIVILEGES.map((p) => ({ icon: EXTRA_ICONS[p.key], label: p.label, unlockAt: privilegeMinLevel(p.key) }));
const goldCoin = "/vip-new/coin.webp";
const preloadedVipArtwork = new Set<string>();

const BUY_LABEL = { buy: "شراء", renew: "تجديد", upgrade: "ترقية", blocked: "شراء" } as const;

const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  x: Math.round(Math.cos((i / 22) * Math.PI * 2) * (70 + (i % 4) * 22)),
  y: Math.round(Math.sin((i / 22) * Math.PI * 2) * (60 + (i % 3) * 24)),
  r: (i * 47) % 360, dl: (i % 5) * 0.04, w: 4 + (i % 3) * 2,
}));

const STARS = Array.from({ length: 34 }, (_, i) => ({
  left: (i * 37) % 100, top: (i * 53) % 100, size: 1 + (i % 2), d: 2 + (i % 5) * 0.7, dl: (i % 7) * 0.4,
}));

function Ornament({ children }: { children: string }) {
  return (
    <div className="section-ornament" aria-label={children}>
      <span aria-hidden="true" />
      <h2>{children}</h2>
      <span aria-hidden="true" />
    </div>
  );
}

function Item({ label, children, level }: { label: string; children: ReactNode; level: number }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" type="button" aria-label={label} className="privilege-item vip-item-button">
          <div className="vip-item-art">{children}</div>
          <span>{label}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className={`tier-${level} vip-perk-dialog`} aria-describedby={undefined}>
        <DialogTitle className="vip-dialog-title">{label}</DialogTitle>
        <div className="vip-perk-enlarged">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export function VipScreen() {
  const { data: cloud } = useCloud();
  const profile = useProfile();
  const qc = useQueryClient();
  const [level, setLevel] = useState(1);
  const { entry, playEntry, clearEntry } = useEntryPreview();
  const [bought, setBought] = useState(false);
  const [buying, setBuying] = useState(false);
  const [failure, setFailure] = useState<Extract<PurchaseResponse, { ok: false }> | null>(null);
  const [help, setHelp] = useState(false);
  const [hint, setHint] = useState<{ i: number; n: number } | null>(null);
  const [extraPreview, setExtraPreview] = useState<number | null>(null);
  const [localVip, setLocalVip] = useState<VipMembership | null>(null);
  const now = new Date();
  const baseTier = TIERS.find((t) => t.level === level);
  const settingsRaw = cloud?.settings.find((s) => s.key === "vip_tiers")?.value;
  const settings = settingsRaw && typeof settingsRaw === "object" && !Array.isArray(settingsRaw) ? settingsRaw as Record<string, unknown> : {};
  const tiers = settings["tiers"] && typeof settings["tiers"] === "object" && !Array.isArray(settings["tiers"]) ? settings["tiers"] as Record<string, unknown> : {};
  const tierCfgRaw = tiers[String(level)];
  const tierCfg = tierCfgRaw && typeof tierCfgRaw === "object" && !Array.isArray(tierCfgRaw) ? tierCfgRaw as Record<string, unknown> : {};
  // Match the authoritative server-side tier configuration and its fallback prices.
  const vipPrice = Math.max(0, Number(tierCfg["price_coins"] ?? baseTier?.price ?? 0) || 0);
  const tier = baseTier ? { ...baseTier, price: vipPrice } : null;
  // Duration is read from the same tier config consumed by purchase_vip.
  const vipDurationDays = Math.max(1, Math.min(3650, Number(tierCfg["duration_days"] ?? 30) || 30));
  const tierAsset = (field: string, kind: string, fallback: string) => {
    const id = String(tierCfg[field] ?? "");
    return cloud?.catalog.find(item => item.id === id && item.kind === kind && item.enabled && item.url)?.url || fallback;
  };
  const tierRawAsset = (field: string | string[], fallback: string) => {
    const fields = Array.isArray(field) ? field : [field];
    const id = fields.map(key => String(tierCfg[key] ?? "")).find(Boolean) ?? "";
    // A selected asset remains valid while referenced even if it is hidden from
    // the general library; don't silently fall back to the old bundled artwork.
    return cloud?.assets.find(asset => asset.id === id)?.url || fallback;
  };
  const tierTitle = tierRawAsset(["title_asset_id", "vip_title_asset_id"], art(level, "title"));
  const tierBadge = tierRawAsset(["badge_asset_id", "vip_badge_asset_id"], tierTitle);
  const tierFrameId = [tierCfg["frame_asset_id"], tierCfg["vip_frame_asset_id"]].map(value => String(value ?? "")).find(Boolean) ?? "";
  const tierFrameAsset = cloud?.assets.find(asset => asset.id === tierFrameId);
  const tierFrameCatalog = cloud?.catalog.find(item => item.id === String(tierCfg["frame_catalog_id"] ?? "") && item.kind === "frame" && item.url);
  const tierFrame = tierFrameAsset?.url || tierFrameCatalog?.url || art(level, "frame");
  const tierFrameMime = tierFrameAsset?.mime || tierFrameCatalog?.mime || "";
  const tierEntry = tierRawAsset(["entry_asset_id", "vip_entrance_asset_id"], "") || tierAsset("entry_catalog_id", "entry", art(level, "entrance"));
  const tierBubble = tierRawAsset(["bubble_asset_id", "vip_chat_bubble_asset_id"], "") || tierAsset("bubble_catalog_id", "bubble", art(level, "bubble"));
  const tierCard = tierRawAsset(["card_asset_id", "vip_card_asset_id"], art(level, "card"));
  const tierEntryBar = tierRawAsset(["entry_bar_asset_id", "vip_entry_bar_asset_id"], art(level, "bar"));
  const tierMount = tierRawAsset(["mount_asset_id", "vip_mount_asset_id"], tier?.mount ?? art(level, "mount"));
  const tierIdFrameId = String(tierCfg["vip_id_frame_asset_id"] ?? "");
  const tierIdFrame = cloud?.assets.find(asset => asset.id === tierIdFrameId)?.url || "";
  const tierNameColor = typeof tierCfg["vip_name_color"] === "string" ? String(tierCfg["vip_name_color"]) : "";
  useEffect(() => {
    // Warm the currently selected VIP tier's artwork in parallel so the
    // showcase, card, frame and entry effects can render from the browser cache.
    const sources = [tierBadge, tierTitle, tierFrame, tierEntry, tierBubble, tierCard, tierEntryBar, tierMount, goldCoin];
    for (const source of new Set(sources)) {
      if (!source || preloadedVipArtwork.has(source)) continue;
      preloadedVipArtwork.add(source);
      const image = new Image();
      image.decoding = "async";
      image.loading = "eager";
      image.src = source;
      void image.decode().catch(() => {});
    }
  }, [tierBadge, tierTitle, tierFrame, tierEntry, tierBubble, tierCard, tierEntryBar, tierMount]);
  const tierPrivilegesRaw = tierCfg["privileges"];
  const tierPrivileges = tierPrivilegesRaw && typeof tierPrivilegesRaw === "object" && !Array.isArray(tierPrivilegesRaw) ? tierPrivilegesRaw as Record<string, unknown> : {};
  const privilegeGiftIds = Array.isArray(tierCfg["privilege_gift_catalog_ids"]) ? tierCfg["privilege_gift_catalog_ids"].filter((id): id is string => typeof id === "string") : [];
  const privilegeGifts = cloud?.catalog.filter(item => privilegeGiftIds.includes(item.id) && item.kind === "gift" && item.enabled && !!item.url) ?? [];
  const serverVipLevel = Number(cloud?.profile?.vip ?? 0);
  const serverVipUntil = cloud?.profile?.vip_until ?? null;
  const serverVip = serverVipLevel > 0 && serverVipUntil ? { level: serverVipLevel, expiresAt: serverVipUntil } : null;
  const selectionMembership = activeVip(localVip ?? serverVip, now);
  useEffect(() => { setLevel(selectionMembership?.level ?? 1); }, [selectionMembership?.level, selectionMembership?.expiresAt]);
  const user = {
    name: cloud?.profile?.name || profile.name || "مستخدم",
    displayId: cloud?.profile?.special_id != null && String(cloud.profile.special_id).trim() ? String(cloud.profile.special_id) : cloud?.profile?.uid != null ? String(cloud.profile.uid) : null,
    avatarUrl: cloud?.profile?.avatar_url || cloud?.profile?.avatar || profileAvatar(profile),
  };
  const session = cloud?.profile ? { user, balance: Number(cloud.profile.coins ?? 0), vip: localVip ?? serverVip } : null;
  const displayId = user.displayId ?? `8888${level}`;
  const avatar = user.avatarUrl ?? "/vip-new/privileges/gif_avatar.webp";
  const membership = session ? activeVip(session.vip, now) : null;
  const kind = purchaseKind(session?.vip ?? null, level, now);
  const close = () => false;
  const closeDialogs = () => { setBought(false); setHelp(false); setFailure(null); };
  const purchase = async (targetLevel: number): Promise<PurchaseResponse> => {
    try {
      const { data, error } = await supabase.rpc("purchase_vip", { p_level: targetLevel });
      if (error) {
        const message = error.message.toLowerCase();
        if (message.includes("insufficient") || message.includes("balance") || message.includes("رصيد غير كاف")) return { ok: false, reason: "insufficient_balance" };
        if (message.includes("lower") || message.includes("higher")) return { ok: false, reason: "lower_level" };
        throw error;
      }
      const purchaseData = data as { ok?: boolean; kind?: "buy" | "renew" | "upgrade"; balance?: number; vip?: { level?: number; expiresAt?: string }; price?: number; duration_days?: number } | null;
      const expiresAt = purchaseData?.vip?.expiresAt;
      if (!purchaseData?.ok || !expiresAt) throw new Error("لم يؤكد الخادم تفعيل عضوية VIP");
      const nextVip = { level: Number(purchaseData.vip?.level ?? targetLevel), expiresAt };
      setLocalVip(nextVip);
      await qc.invalidateQueries({ queryKey: ["cloud"] });
      toast.success(`تم تفعيل VIP${targetLevel}`);
      return { ok: true, kind: purchaseData.kind ?? (kind === "renew" || kind === "upgrade" ? kind : "buy"), balance: Math.max(0, Number(purchaseData.balance ?? 0)), vip: nextVip };
    } catch {
      return { ok: false, reason: "error" };
    }
  };
  const buy = async () => {
    if (buying || kind === "blocked") return;
    setBuying(true);
    const result = await purchase(level);
    setBuying(false);
    if (result.ok) setBought(true); else setFailure(result);
  };
  if (!tier) return null;

  return (
    <div id="vip-screen-root" className="vip-screen-root"><main className={`tier-${level} min-h-screen bg-night font-display text-vip-ivory`} dir="rtl">
        <div className="vip-stage relative mx-auto min-h-screen max-w-[430px] overflow-hidden pb-28">
        <div className="vip-beam pointer-events-none absolute inset-x-0 top-0 h-[390px]" />
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {STARS.map((s, i) => (
            <span key={i} className="star" style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, ["--d" as string]: `${s.d}s`, ["--dl" as string]: `${s.dl}s` }} />
          ))}
        </div>

        <div className="hidden" aria-hidden="true">{TIERS.map((t) => <img key={t.level} src={t.emblem} alt="" />)}</div>

        <header className="relative z-10 grid h-11 grid-cols-[72px_1fr_72px] items-center px-3">
          <div className="flex items-center">
            <button type="button" aria-label="مساعدة" onClick={() => setHelp(true)} className="vip-icon-button">
              <HelpCircle className="size-[18px]" />
            </button>
          </div>
          <h1 className="vip-title">VIP</h1>
          <button type="button" aria-label="رجوع" onClick={() => { if (!close()) window.history.back(); }} className="vip-icon-button justify-self-end">
            <ChevronRight className="size-6" />
          </button>
        </header>

        <nav dir="ltr" aria-label="مستويات VIP" className="vip-level-selector relative z-10">
          {TIERS.map((t) => (
            <button key={t.level} type="button" onClick={() => { clearEntry(); setLevel(t.level); closeDialogs(); setHint(null); }} aria-pressed={t.level === level}
              className={`vip-tab ${t.level === level ? "vip-tab-active" : ""}`}>
              VIP{t.level}
            </button>
          ))}
        </nav>

        {session && (
          <div className="vip-status relative z-10" role="status">
<span>{membership ? <>عضويتك الحالية <bdi className="vip-font-latin">VIP{membership.level}</bdi> · باقي {daysLeft(membership, now)} يوماً</> : "لست عضواً في VIP بعد"}</span>
          </div>
        )}

        <section className="relative z-10 mt-1" aria-labelledby="privileges-title">
          <div className="wing-showcase relative mx-auto h-[128px] w-full overflow-visible">
            <span key={`f${level}`} className="tier-flash" aria-hidden="true" />
            <Media key={`m${level}`} src={tierBadge} alt={`شارة VIP${level}`} className="winged-emblem entrance glow-pulse" />
          </div>
          <div id="privileges-title"><Ornament>تأثير الامتياز</Ornament></div>

          <div key={`p${level}`} className="vip-privileges-panel stagger px-3 pb-5 pt-1">
            <div className="vip-privilege-grid">
              <Item label="لقب VIP" level={level}>
                <Media src={tierTitle} alt={`لقب VIP${level}`} className="vip-title-art" />
              </Item>
              <Item label="الإطار الحصري" level={level}>
                <div className="vip-frame" aria-label={`إطار VIP${level}`}>
                  <span className={`vip-frame-inner ${user.avatarUrl ? "vip-frame-photo" : ""}`}><Media src={avatar} alt="" className="h-full w-full object-cover" /></span>
                  <Media src={tierFrame} mime={tierFrameMime} alt="" className="vip-frame-art glow-pulse" loop />
                </div>
              </Item>
              <Item label="بطاقة مميزة" level={level}>
                <div className="vip-card">
                  <Media src={tierCard} alt="" className="vip-card-bg" />
                  {tierIdFrame && <Media src={tierIdFrame} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                  <Media src={tierBadge} alt="" className="vip-card-crest" />
                  <span className="vip-card-name vip-name" style={tierNameColor ? { color: tierNameColor } : undefined}>{user.name}</span><span className="vip-card-id">ID {displayId}</span>
                </div>
              </Item>
              <div className="col-span-3">
                <Button variant="ghost" type="button" onClick={() => playEntry("bar")} className="privilege-item vip-entry-trigger w-full" aria-label={`تشغيل دخول VIP${level} إلى الغرفة`}>
                  <div className="vip-entry-track">
                    <EntryArtwork image={tierEntryBar} level={level} name={user.name} />
                  </div>
                  <span>شريط الدخول</span>
                </Button>
              </div>
              <Item label="فقاعة الدردشة" level={level}>
                <div className="vip-bubble bubble-bob">
                  <Media src={tierBubble} alt={`فقاعة VIP${level}`} className="vip-bubble-art" />
                  <span className="vip-bubble-text">مرحباً 👋</span>
                </div>
              </Item>
                <Item label="الاسم الملون" level={level}><span className="vip-name vip-name-lg" style={tierNameColor ? { color: tierNameColor } : undefined}>{user.name}</span></Item>
                <Button variant="ghost" type="button" onClick={() => playEntry("mount")} className="privilege-item vip-item-button" aria-label="تشغيل تأثير الدخولية">
                  <div className="vip-item-art">
                    <Media key={`r${level}`} src={tierMount} alt={`دخولية VIP${level}`} className="vip-entrance-art" />
                  </div>
                  <span>الدخولية</span>
                </Button>
            </div>
            {privilegeGifts.length > 0 && <div className="mt-4 rounded-2xl border border-gold/30 bg-night/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><b className="text-[12px] font-black text-gold">هدايا الامتياز · VIP{level}</b><span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] text-gold">{privilegeGifts.length} هدية</span></div>
              <div className="flex items-center gap-2 overflow-x-auto">{privilegeGifts.map(gift => <div key={gift.id} className="flex w-[68px] shrink-0 flex-col items-center gap-1 rounded-xl bg-white/5 p-2"><Media src={gift.url} mime={gift.mime} alt={gift.name} className="h-10 w-10 object-contain" /><span className="w-full truncate text-center text-[9.5px] font-bold text-vip-ivory">{gift.name}</span></div>)}</div>
            </div>}
          </div>
        </section>

        <section className="relative z-10 mx-3 mt-5" aria-labelledby="more-title">
          <div className="gold-divider" />
          <div className="more-panel px-3 pb-5">
            <div id="more-title"><Ornament>المزيد من الامتيازات</Ornament></div>
            <div key={`x${level}`} className="stagger grid grid-cols-3 gap-x-2 gap-y-4">
              {EXTRAS.map(({ icon, label }, i) => {
                const featureKey = EXTRA_PRIVILEGES[i]?.key;
                const configured = featureKey ? tierPrivileges[featureKey] : undefined;
                const on = typeof configured === "boolean" ? configured : i < tier.extras;
                return (
                  <button key={label} type="button" style={{ ["--i" as string]: i }}
                    className={`extra-item ${on ? "" : "extra-item-locked"}`}
                    aria-label={on ? label : `${label} — يفتح في VIP${EXTRAS[i]?.unlockAt}`}
                    onClick={() => { if (on) { setExtraPreview(i); return; } setHint((h) => ({ i, n: (h?.n ?? 0) + 1 })); }}>
                    <div className="extra-icon">
                      <img src={icon} alt="" width={40} height={40} loading="lazy" />
                      {!on && <span className="extra-lock" aria-hidden="true"><Lock className="size-2.5" /></span>}
                    </div>
                    <span>{label}</span>
                    {!on && <bdi className="extra-unlock">VIP{EXTRAS[i]?.unlockAt}+</bdi>}
                    {hint?.i === i && (
                      <span key={hint.n} className="extra-hint" role="status" onAnimationEnd={() => setHint(null)}>يفتح في VIP{EXTRAS[i]?.unlockAt}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="vip-purchase-bar" aria-label={`شراء VIP${level}`}>
          <button type="button" onClick={() => { void buy(); }} disabled={buying || kind === "blocked"} aria-busy={buying} className="btn-tier shine vip-buy-button">
            <span className="vip-buy-label">{BUY_LABEL[kind]}</span>
            <span className="vip-buy-tier">VIP{level}</span>
          </button>
          <div className="vip-price" aria-label={`${tier.price} كوينز لمدة ${vipDurationDays} يوماً`}>
            <span className="vip-coin-wrap"><img src={goldCoin} alt="" className="vip-coin-icon" /></span>
            <bdi className="vip-price-value">{tier.price.toLocaleString("en-US")}</bdi>
            <span className="vip-price-period">كوينز / {vipDurationDays} يوماً</span>
          </div>
        </div>

        {entry && (
          <FullScreenEntry key={entry.id} level={level} kind={entry.kind}
            image={entry.kind === "mount" ? tierMount : tierBadge}
            bar={tierEntryBar} name={user.name}
            onClose={clearEntry} onReplay={() => playEntry(entry.kind)} />
        )}

        <Dialog open={extraPreview !== null} onOpenChange={(open) => { if (!open) setExtraPreview(null); }}>
          <DialogContent className={`tier-${level} vip-perk-dialog`} aria-describedby={undefined}>
            <DialogTitle className="vip-dialog-title">{extraPreview === null ? "" : EXTRAS[extraPreview]?.label}</DialogTitle>
            <div className="vip-perk-enlarged">
              {extraPreview !== null && <img src={EXTRAS[extraPreview]?.icon} alt={EXTRAS[extraPreview]?.label ?? ""} className="vip-extra-preview-art float" />}
            </div>
          </DialogContent>
        </Dialog>

        {(bought || help || failure) && (
          <div className="vip-dialog-backdrop" role="presentation" onClick={closeDialogs}>
            <div className="gold-border vip-dialog dialog-pop" role="dialog" aria-modal="true" aria-label={help ? "مساعدة VIP" : failure ? "تعذّر الشراء" : `تفعيل VIP${level}`} onClick={(event) => event.stopPropagation()}>
              <button type="button" aria-label="إغلاق" onClick={closeDialogs} className="vip-icon-button absolute left-3 top-3"><X className="size-4" /></button>
              {help ? (
                <>
                  <HelpCircle className="mx-auto size-10 vip-text-gold" />
                  <h2 className="vip-dialog-title mt-3">امتيازات VIP</h2>
                  <p className="mt-2 text-xs leading-6 vip-text-muted">اختر المستوى لاستعراض شارته وركوبته وإطاره ودخوليته. اضغط على الركوبة أو تأثير الدخول لمشاهدة الحركة.</p>
                </>
              ) : failure ? (
                <>
                  <img src={goldCoin} alt="" className="mx-auto size-12 object-contain" />
                  <h2 className="vip-dialog-title mt-3">{failure.reason === "insufficient_balance" ? "رصيدك غير كافٍ" : failure.reason === "lower_level" ? "لديك مستوى أعلى فعّال" : "تعذّر إتمام الشراء"}</h2>
                  <p className="mt-2 text-xs leading-6 vip-text-muted">
                    {failure.reason === "insufficient_balance"
                      ? <>ينقصك <bdi className="vip-font-latin vip-text-gold">{(failure.missing ?? Math.max(0, tier.price - (session?.balance ?? 0))).toLocaleString("en-US")}</bdi> كوينز لشراء VIP{level}.</>
                      : failure.reason === "lower_level" ? "يمكنك تجديد مستواك الحالي أو الترقية إلى مستوى أعلى." : "لم يُخصم شيء من رصيدك. حاول مرة أخرى."}
                  </p>
                </>
              ) : (
                <>
                  <div className="relative mx-auto size-28">
                    <span className="buy-burst" aria-hidden="true" />
                    {CONFETTI.map((c, i) => (
                      <span key={i} className="confetti" aria-hidden="true" style={{ ["--x" as string]: `${c.x}px`, ["--y" as string]: `${c.y}px`, ["--r" as string]: `${c.r}deg`, ["--dl" as string]: `${c.dl}s`, width: c.w, height: c.w * 1.8 }} />
                    ))}
                    <img src={tier.emblem} alt="" className="entrance glow-pulse relative size-28 object-contain" />
                  </div>
                  <h2 className="vip-dialog-title mt-2">تم تفعيل VIP{level}</h2>
                  <p className="mt-1 text-[11px] vip-text-gold-soft">{`ساري لمدة ${daysLeft(membership, now)} يوماً`}</p>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </main></div>
  );
}

function VipRoute() {
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  useEffect(() => { setPortal(document.body); }, []);
  if (!portal) return null;
  return createPortal(<VipScreen />, portal);
}

export const Route = createFileRoute("/vip")({
  head: () => ({ meta: [{ title: "VIP | الوحدة العربية" }, { name: "description", content: "مستويات VIP والامتيازات الحصرية في الوحدة العربية" }] }),
  component: VipRoute,
});
