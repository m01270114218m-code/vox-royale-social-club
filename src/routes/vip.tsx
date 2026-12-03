import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/app/toast";
import { supabase } from "@/integrations/supabase/client";
import { SubHeader, Coin } from "@/components/app/AppShell";
import { Media } from "@/components/app/ui";
import { useCloud } from "@/components/app/cloud";

export const Route = createFileRoute("/vip")({
  head: () => ({ meta: [{ title: "VIP | صدى شات" }, { name: "description", content: "مستويات VIP والامتيازات الحصرية في صدى شات" }, { property: "og:title", content: "VIP | صدى شات" }, { property: "og:description", content: "مستويات VIP والامتيازات الحصرية في صدى شات" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Vip,
});

const CORE = [
  { key: "badge", label: "شارة VIP" },
  { key: "title", label: "لقب VIP" },
  { key: "frame", label: "الإطار الحصري" },
  { key: "card", label: "البطاقة المميزة" },
  { key: "entry_bar", label: "شريط الدخول" },
  { key: "chat_bubble", label: "فقاعة الدردشة" },
  { key: "entrance", label: "الدخولية" },
  { key: "mount", label: "المركبة" },
] as const;

const EXTRAS = [
  { key: "birthday_gift", label: "هدية عيد الميلاد", unlockAt: 1 },
  { key: "room_priority", label: "أولوية الغرفة", unlockAt: 1 },
  { key: "privilege_gift", label: "هدية الامتياز", unlockAt: 1 },
  { key: "block_stranger_calls", label: "حظر اتصالات الغرباء", unlockAt: 2 },
  { key: "store_discount", label: "خصم المتجر", unlockAt: 3 },
  { key: "stealth", label: "الدخول الخفي", unlockAt: 3 },
  { key: "kick_guard", label: "الحماية من الطرد", unlockAt: 4 },
  { key: "gif_background", label: "خلفية GIF", unlockAt: 4 },
  { key: "gif_avatar", label: "صورة GIF متحركة", unlockAt: 5 },
  { key: "rename", label: "تغيير الاسم", unlockAt: 5 },
  { key: "server_megaphone", label: "ميكروفون الخادم", unlockAt: 6 },
  { key: "anti_ban", label: "الحماية من الحظر", unlockAt: 6 },
] as const;

function vipArt(level: number, key: string) {
  return `/vip-new/vip${level}/${key}.webp`;
}

function Vip() {
  const { data: cloud } = useCloud();
  const [lv, setLv] = useState(1);
  const [buying, setBuying] = useState(false);
  const qc = useQueryClient();

  const vipSettingsRaw = cloud?.settings.find(s => s.key === "vip_tiers")?.value;
  const vipSettings = vipSettingsRaw && typeof vipSettingsRaw === "object" && !Array.isArray(vipSettingsRaw) ? vipSettingsRaw as Record<string, unknown> : {};
  const tierMap = vipSettings["tiers"] && typeof vipSettings["tiers"] === "object" && !Array.isArray(vipSettings["tiers"]) ? vipSettings["tiers"] as Record<string, unknown> : {};
  const tierRaw = tierMap[String(lv)];
  const tierCfg = tierRaw && typeof tierRaw === "object" && !Array.isArray(tierRaw) ? tierRaw as Record<string, unknown> : {};
  const vipGlobalRaw = cloud?.settings.find(s => s.key === "vip_protection")?.value;
  const vipGlobal = vipGlobalRaw && typeof vipGlobalRaw === "object" && !Array.isArray(vipGlobalRaw) ? vipGlobalRaw as Record<string, unknown> : {};
  const vipPackage = cloud?.catalog.find(item => item.kind === "vip" && item.rank === lv);
  const vipPrice = Math.max(0, Number(tierCfg["price_coins"] ?? vipPackage?.price ?? lv * 30000) || 0);
  const vipDuration = Math.max(1, Math.min(3650, Number(tierCfg["duration_days"] ?? vipPackage?.duration_days ?? 30) || 30));

  const catalogAsset = (key: string, kind: string) => {
    const id = String(tierCfg[key] ?? "");
    return id ? cloud?.catalog.find(item => item.id === id && item.kind === kind && item.enabled) : undefined;
  };
  const coreAssets: Array<{ key: string; label: string; asset?: { url?: string | null; mime?: string | null }; enabled?: boolean }> = [
    { ...CORE[0], asset: catalogAsset("badge_catalog_id", "vip"), enabled: true },
    { ...CORE[1], enabled: true },
    { ...CORE[2], asset: catalogAsset("frame_catalog_id", "frame"), enabled: tierCfg["force_frame"] === undefined ? vipGlobal["force_frame"] !== false : tierCfg["force_frame"] !== false },
    { ...CORE[3], enabled: true },
    { ...CORE[4], asset: catalogAsset("entry_catalog_id", "entry"), enabled: tierCfg["force_entry"] === undefined ? vipGlobal["force_entry"] !== false : tierCfg["force_entry"] !== false },
    { ...CORE[5], asset: catalogAsset("bubble_catalog_id", "bubble"), enabled: tierCfg["force_bubble"] === undefined ? vipGlobal["force_bubble"] !== false : tierCfg["force_bubble"] !== false },
    { ...CORE[6], enabled: true },
    { ...CORE[7], enabled: true },
  ];
  const unlockedExtras = EXTRAS.filter(item => lv >= item.unlockAt).length;

  const buyVip = async () => {
    if (buying) return;
    setBuying(true);
    try {
      const { error } = await supabase.rpc("purchase_vip", { p_level: lv });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["cloud"] });
      toast.success(`تم تفعيل VIP${lv} لمدة ${vipDuration} يومًا`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "تعذر شراء VIP");
    } finally {
      setBuying(false);
    }
  };

  return (
    <div className="min-h-screen bg-night text-night-foreground">
      <SubHeader title="VIP" dark />
      <div className="px-3.5 pb-6">
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {Array.from({ length: 6 }, (_, i) => i + 1).map(n => (
            <button key={n} onClick={() => setLv(n)} aria-pressed={lv === n}
              className={`press h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-black ${lv === n ? "gold-bg text-navy" : "night-glass"}`}>
              VIP{n}
            </button>
          ))}
        </div>

        <div className="vip-card relative mt-3 overflow-hidden rounded-3xl border border-gold/60 p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block rounded-full bg-gold/20 px-2.5 py-0.5 text-[10.5px] font-black text-gold">عضوية ملكية</span>
              <p className="text-gold-grad mt-1.5 text-[34px] font-black leading-none">VIP {lv}</p>
              <p className="mt-1.5 text-[12px] opacity-85">{8 + unlockedExtras} من 20 امتيازًا متاحًا لهذا المستوى</p>
              <p className="mt-1 text-[10.5px] text-gold">الأصول الجديدة الخاصة بمستوى VIP{lv}</p>
            </div>
            <span className="grid h-24 w-24 shrink-0 place-items-center">
              {coreAssets[0].asset?.url
                ? <Media src={coreAssets[0].asset.url} mime={coreAssets[0].asset.mime} alt="" className="h-[72px] w-[72px] object-contain" />
                : <img src={vipArt(lv, "badge")} alt={`شارة VIP${lv}`} className="h-[72px] w-[72px] object-contain" />}
            </span>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-night/45">
            <div className="gold-bg h-full rounded-full transition-all duration-300" style={{ width: `${Math.round(((8 + unlockedExtras) / 20) * 100)}%` }} />
          </div>
        </div>

        <p className="mb-2 mt-4 text-[14px] font-extrabold">الامتيازات الأساسية</p>
        <div className="grid grid-cols-4 gap-y-3">
          {coreAssets.map(item => (
            <div key={item.key} className={`flex flex-col items-center gap-1 text-center text-[11px] transition ${item.enabled === false ? "opacity-30 grayscale" : ""}`}>
              <span className="grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-2xl night-glass ring-1 ring-ice/40">
                {item.asset?.url
                  ? <Media src={item.asset.url} mime={item.asset.mime} alt="" className="h-9 w-9 object-contain" />
                  : <img src={vipArt(lv, item.key)} alt="" loading="lazy" decoding="async" className="h-9 w-9 object-contain" />}
              </span>
              {item.label}
            </div>
          ))}
        </div>

        <p className="mb-2 mt-4 text-[14px] font-extrabold">الامتيازات الإضافية</p>
        <div className="grid grid-cols-4 gap-y-3">
          {EXTRAS.map(item => {
            const unlocked = lv >= item.unlockAt;
            return (
              <div key={item.key} className={`relative flex flex-col items-center gap-1 text-center text-[11px] transition ${unlocked ? "" : "opacity-35 grayscale"}`}>
                <span className="relative grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-2xl night-glass ring-1 ring-ice/40">
                  <img src={`/vip-new/privileges/${item.key}.webp`} alt="" loading="lazy" decoding="async" className="h-9 w-9 object-contain" />
                  {!unlocked && <span className="absolute bottom-0 right-0 rounded-full bg-night px-1 text-[9px] text-gold">🔒</span>}
                </span>
                {item.label}
                {!unlocked && <span className="-mt-1 text-[9px] font-bold text-gold">VIP{item.unlockAt}+</span>}
              </div>
            );
          })}
        </div>

        <button disabled={buying} onClick={() => void buyVip()} className="press mt-6 flex w-full items-center justify-center gap-2 rounded-full gold-bg py-3 text-[15px] font-black text-navy shadow-lg disabled:opacity-60">
          {buying ? "جارٍ التفعيل..." : `شراء VIP${lv} · ${vipDuration} يوم`}
          <Coin n={vipPrice} />
        </button>
      </div>
    </div>
  );
}
