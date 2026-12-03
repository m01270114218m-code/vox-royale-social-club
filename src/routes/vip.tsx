import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/app/toast";
import { supabase } from "@/integrations/supabase/client";
import { SubHeader, Coin } from "@/components/app/AppShell";
import { icons, frames, entries, bubbles, storeItems } from "@/components/app/data";
import { VipChip, Media } from "@/components/app/ui";
import { VIP_LEVELS, VIP_PRICES, VIP_PRIVILEGES, VIP_PRIVILEGE_LABELS, type PrivilegeKey } from "@/vip-sdk/catalog";
import { vipAssets, vipPrivilegeIcons } from "@/vip-sdk/assets";
import { useCloud } from '@/components/app/cloud';

export const Route = createFileRoute("/vip")({
  head: () => ({ meta: [{ title: "VIP | صدى شات" }, { name: "description", content: "مستويات VIP والامتيازات الحصرية في صدى شات" }, { property: "og:title", content: "VIP | صدى شات" }, { property: "og:description", content: "مستويات VIP والامتيازات الحصرية في صدى شات" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Vip,
});

const perks = [
  { l: "شارة VIP", i: icons.badge }, { l: "إطار حصري", i: frames.wings.img }, { l: "مركبة دخول", i: entries.lion.img }, { l: "فقاعة ذهبية", i: bubbles.gold.img },
  { l: "حماية الطرد", i: icons.level }, { l: "حماية الكتم", i: icons.level }, { l: "مقعد مميز", i: storeItems.find((s) => s.key === "seat:throne")!.img }, { l: "هدايا حصرية", i: icons.shop }, { l: "ID مميز", i: icons.id },
];

function Vip() {
  const { data: cloud } = useCloud();
  const [lv, setLv] = useState(1);
  const baseVipVisual = vipAssets(lv);
  const unlockedPrivileges = (Object.keys(VIP_PRIVILEGES) as PrivilegeKey[]).filter(k => lv >= VIP_PRIVILEGES[k]);
  const vipSettingsRaw = cloud?.settings.find(s => s.key === 'vip_tiers')?.value;
  const vipSettings = vipSettingsRaw && typeof vipSettingsRaw === 'object' && !Array.isArray(vipSettingsRaw) ? vipSettingsRaw as Record<string, unknown> : {};
  const tierMap = vipSettings['tiers'] && typeof vipSettings['tiers'] === 'object' && !Array.isArray(vipSettings['tiers']) ? vipSettings['tiers'] as Record<string, unknown> : {};
  const tierRaw = tierMap[String(lv)];
  const tierCfg = tierRaw && typeof tierRaw === 'object' && !Array.isArray(tierRaw) ? tierRaw as Record<string, unknown> : {};
  const vipGlobalRaw = cloud?.settings.find(s => s.key === 'vip_protection')?.value;
  const vipGlobal = vipGlobalRaw && typeof vipGlobalRaw === 'object' && !Array.isArray(vipGlobalRaw) ? vipGlobalRaw as Record<string, unknown> : {};
  const minVip = Math.max(1, Number(vipGlobal['min_vip'] ?? 10) || 10);
  const vipPackage = cloud?.catalog.find(item => item.kind === 'vip' && item.rank === lv);
  const vipPrice = VIP_PRICES[lv as 1|2|3|4|5|6];
  const vipDuration = 30;
  const catalogAsset = (key: string, kind: string) => {
    const id = String(tierCfg[key] ?? '');
    return id ? cloud?.catalog.find(item => item.id === id && item.kind === kind && item.enabled) : undefined;
  };
  const libraryAsset = (key: string) => {
    const id = String(tierCfg[key] ?? '');
    return id ? cloud?.assets.find(asset => asset.id === id || asset.asset_key === id) : undefined;
  };
  const privilegeAsset = (key: PrivilegeKey) => {
    const root = vipSettings['privilege_assets'];
    const map = root && typeof root === 'object' && !Array.isArray(root) ? root as Record<string, unknown> : {};
    const id = String(map[key] ?? '');
    return id ? cloud?.assets.find(asset => asset.id === id || asset.asset_key === id) : undefined;
  };
  const configuredVisual = (key: string, fallback: string) => libraryAsset(key)?.url || fallback;
  const tierPerks: Array<{ l: string; i: string; asset?: { url?: string | null; mime?: string | null } | undefined; enabled?: boolean }> = [
    { ...perks[0]!, asset: catalogAsset('badge_catalog_id', 'vip') },
    { ...perks[1]!, asset: catalogAsset('frame_catalog_id', 'frame'), enabled: tierCfg['force_frame'] === undefined ? vipGlobal['force_frame'] !== false : tierCfg['force_frame'] !== false },
    { ...perks[2]!, asset: catalogAsset('entry_catalog_id', 'entry'), enabled: tierCfg['force_entry'] === undefined ? vipGlobal['force_entry'] !== false : tierCfg['force_entry'] !== false },
    { ...perks[3]!, asset: catalogAsset('bubble_catalog_id', 'bubble'), enabled: tierCfg['force_bubble'] === undefined ? vipGlobal['force_bubble'] !== false : tierCfg['force_bubble'] !== false },
    { ...perks[4]!, enabled: tierCfg['protect_kick'] === undefined ? lv >= minVip && vipGlobal['protect_kick'] !== false : tierCfg['protect_kick'] !== false },
    { ...perks[5]!, enabled: tierCfg['protect_mute'] === undefined ? lv >= minVip && vipGlobal['protect_mute'] !== false : tierCfg['protect_mute'] !== false },
    { ...perks[6]!, asset: catalogAsset('seat_catalog_id', 'seat'), enabled: tierCfg['special_seat'] === undefined ? vipGlobal['special_seat'] !== false : tierCfg['special_seat'] !== false },
    { ...perks[7]!, asset: (() => { const ids = Array.isArray(tierCfg['vip_gift_catalog_ids']) ? tierCfg['vip_gift_catalog_ids'] as unknown[] : []; const id = ids.find(x => typeof x === 'string'); return typeof id === 'string' ? cloud?.catalog.find(item => item.id === id && item.kind === 'gift' && item.enabled) : undefined; })(), enabled: tierCfg['exclusive_gifts'] === undefined ? vipGlobal['exclusive_gifts'] !== false : tierCfg['exclusive_gifts'] !== false },
    { ...perks[8]!, asset: libraryAsset('vip_id_frame_asset_id'), enabled: tierCfg['force_special_id'] === undefined ? vipGlobal['force_special_id'] !== false : tierCfg['force_special_id'] !== false },
  ];
  const vipVisual = {
    title: configuredVisual('vip_title_asset_id', baseVipVisual.title),
    frame: configuredVisual('vip_frame_asset_id', baseVipVisual.frame),
    card: configuredVisual('vip_card_asset_id', baseVipVisual.card),
    entryBar: configuredVisual('vip_entry_bar_asset_id', baseVipVisual.entryBar),
    chatBubble: configuredVisual('vip_chat_bubble_asset_id', baseVipVisual.chatBubble),
    entrance: configuredVisual('vip_entrance_asset_id', baseVipVisual.entrance),
    badge: configuredVisual('vip_badge_asset_id', baseVipVisual.badge),
    mount: configuredVisual('vip_mount_asset_id', baseVipVisual.mount),
  };
  const [buying, setBuying] = useState(false);
  const qc = useQueryClient();
  const buyVip = async () => {
    if (buying) return;
    setBuying(true);
    try {
      const { data, error } = await supabase.rpc("purchase_vip", { p_level: lv });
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
          {VIP_LEVELS.map((n) => (
            <button key={n} onClick={() => setLv(n)} className={`press h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-black ${lv === n ? "gold-bg text-navy" : "night-glass"}`}>VIP{n}</button>
          ))}
        </div>
        <div className="vip-card relative mt-3 overflow-hidden rounded-3xl border border-gold/60 p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="inline-block rounded-full bg-gold/20 px-2.5 py-0.5 text-[10.5px] font-black text-gold">عضوية ملكية</span>
              <p className="text-gold-grad mt-1.5 text-[34px] font-black leading-none">VIP {lv}</p>
              <p className="mt-1.5 text-[12px] opacity-85">{tierPerks.filter(x => x.enabled !== false).length} من {perks.length} امتيازات مفعّلة لهذا المستوى</p>
              <p className="mt-1 text-[10.5px] text-gold">أصول VIP{lv} الأصلية وامتيازاته المرتبطة بالتطبيق</p>
            </div>
            <span className="grid h-24 w-24 place-items-center"><img src={vipVisual.badge} alt="" className="h-24 w-24 object-contain" /></span>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-night/45">
            <div className="gold-bg h-full rounded-full transition-all duration-300" style={{ width: `${Math.round((Math.min(lv + 1, perks.length) / perks.length) * 100)}%` }} />
          </div>
        </div>
        <p className="mt-4 mb-2 text-[14px] font-extrabold">الامتيازات الوظيفية</p>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(VIP_PRIVILEGES) as PrivilegeKey[]).map((key) => { const a = privilegeAsset(key); return <div key={key} className={`rounded-2xl night-glass p-2 text-center ${unlockedPrivileges.includes(key) ? "" : "opacity-30 grayscale"}`}><img src={a?.url || vipPrivilegeIcons[key]} alt="" className="mx-auto h-9 w-9 object-contain" /><p className="mt-1 text-[10px] font-bold">{VIP_PRIVILEGE_LABELS[key]}</p><p className="text-[9px] opacity-70">VIP{VIP_PRIVILEGES[key]}</p></div>; })}
        </div>
        <p className="mt-4 mb-2 text-[14px] font-extrabold">أصول المستوى</p>
        <div className="grid grid-cols-4 gap-2">
          {[["الشارة",vipVisual.badge],["الإطار",vipVisual.frame],["الدخولية",vipVisual.entrance],["البطاقة",vipVisual.card],["الشريط",vipVisual.entryBar],["الفقاعة",vipVisual.chatBubble],["اللقب",vipVisual.title],["المركبة",vipVisual.mount]].map(([label,src]) => <div key={label} className="rounded-xl night-glass p-1.5 text-center"><img src={src} alt="" className="mx-auto h-12 w-full object-contain"/><span className="text-[9px]">{label}</span></div>)}
        </div>
        <p className="mt-4 mb-2 text-[14px] font-extrabold">الامتيازات</p>
        <div className="grid grid-cols-4 gap-y-3">
          {tierPerks.map((p, i) => (
            <div key={p.l} className={`flex flex-col items-center gap-1 text-center text-[11px] transition ${p.enabled === false ? "opacity-30 grayscale" : ""}`}>
              <span className="grid h-[52px] w-[52px] place-items-center rounded-2xl night-glass ring-1 ring-ice/40">
                {p.asset?.url ? <Media src={p.asset.url} mime={p.asset.mime} alt="" className="h-9 w-9" /> : <img src={p.i} alt="" className="h-9 w-9 object-contain" onError={(e) => { e.currentTarget.parentElement?.remove(); }} />}
              </span>{p.l}
            </div>
          ))}
        </div>
        <button disabled={buying} onClick={() => void buyVip()} className="press mt-6 flex w-full items-center justify-center gap-2 rounded-full gold-bg py-3 text-[15px] font-black text-navy shadow-lg disabled:opacity-60">{buying ? "جارٍ التفعيل..." : `شراء VIP${lv} · ${vipDuration} يوم`} <Coin n={vipPrice} /></button>
      </div>
    </div>
  );
}
