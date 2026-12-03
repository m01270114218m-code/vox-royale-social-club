import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/app/toast";
import { supabase } from "@/integrations/supabase/client";
import { SubHeader, Coin } from "@/components/app/AppShell";
import { Media } from "@/components/app/ui";
import { useCloud } from "@/components/app/cloud";

export const Route = createFileRoute("/vip")({
  head: () => ({ meta: [{ title: "VIP | صدى شات" }, { name: "description", content: "عضوية VIP الملكية بستة مستويات وامتيازاتها" }] }),
  component: Vip,
});

const LEVELS = [
  { level: 1, price: 800000, extras: 3 },
  { level: 2, price: 2000000, extras: 4 },
  { level: 3, price: 5000000, extras: 6 },
  { level: 4, price: 10000000, extras: 8 },
  { level: 5, price: 18000000, extras: 10 },
  { level: 6, price: 30000000, extras: 12 },
] as const;

const PRIVILEGES = [
  ["birthday_gift", "هدية عيد ميلاد"],
  ["room_priority", "أولوية الغرفة"],
  ["privilege_gift", "هدية امتياز"],
  ["block_stranger_calls", "رفض اتصالات الغرباء"],
  ["store_discount", "خصم المتجر"],
  ["stealth", "وضع التخفي"],
  ["kick_guard", "الحماية من الطرد"],
  ["gif_background", "خلفية GIF"],
  ["gif_avatar", "صورة GIF متحركة"],
  ["rename", "تغيير الاسم"],
  ["server_megaphone", "بوق الخادم"],
  ["anti_ban", "حماية إضافية"],
] as const;

function Vip() {
  const { data: cloud } = useCloud();
  const [level, setLevel] = useState(6);
  const [buying, setBuying] = useState(false);
  const qc = useQueryClient();
  const db = (cloud ?? {}) as any;
  const profile = db.profile ?? {};
  const settings = db.settings?.find((s: any) => s.key === "vip_tiers")?.value ?? {};
  const tierMap = settings.tiers && typeof settings.tiers === "object" ? settings.tiers : {};
  const tier = tierMap[String(level)] ?? {};
  const selected = LEVELS[level - 1]!;
  const price = Math.max(0, Number(tier.price_coins ?? selected.price) || 0);
  const duration = Math.max(1, Number(tier.duration_days ?? 30) || 30);
  const assets = db.assets ?? [];
  const asset = (key: string) => assets.find((a: any) => a.asset_key === key || a.storage_path === key);
  const image = (kind: string) => asset(`vip-package/vip${level}/${kind}.webp`);
  const privilegeAssets = useMemo(() => PRIVILEGES.map(([key, label]) => ({
    key, label, item: asset(`vip-package/privileges/${key}.webp`),
  })), [assets]);
  const activeVip = Number(profile.vip ?? 0);
  const balance = Number(profile.coins ?? profile.coin_balance ?? 0);

  const buyVip = async () => {
    if (buying) return;
    setBuying(true);
    try {
      const { error } = await supabase.rpc("purchase_vip", { p_level: level });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["cloud"] });
      toast.success(`تم تفعيل VIP${level} لمدة ${duration} يومًا`);
    } catch (error) {
      toast(error instanceof Error ? error.message : "تعذر شراء VIP");
    } finally {
      setBuying(false);
    }
  };

  return (
    <main className={`vip-stage tier-${level} min-h-screen overflow-hidden text-white`} dir="rtl">
      <SubHeader title="VIP ROYALE" dark />
      <div className="relative mx-auto max-w-[460px] px-3 pb-28 pt-2">
        <div className="vip-beam pointer-events-none absolute inset-x-0 top-0 h-64" />
        <div className="relative z-10 flex items-center justify-between rounded-2xl border border-amber-300/30 bg-black/35 px-3 py-2 backdrop-blur">
          <div><p className="text-[10px] text-amber-100/70">عضويتك الحالية</p><strong className="text-lg text-amber-300">VIP {activeVip}</strong></div>
          <div className="text-left"><p className="text-[10px] text-amber-100/70">رصيد العملات</p><strong className="text-base"><Coin n={balance} /></strong></div>
        </div>

        <nav className="relative z-10 my-4 grid grid-cols-6 gap-1.5" aria-label="مستويات VIP">
          {LEVELS.map((item) => <button key={item.level} type="button" onClick={() => setLevel(item.level)}
            className={`rounded-xl border px-1 py-2 text-xs font-black transition ${level === item.level ? "border-amber-200 bg-amber-300 text-black shadow-lg shadow-amber-500/30" : "border-white/15 bg-black/35 text-white/80"}`}>
            VIP{item.level}
          </button>)}
        </nav>

        <section className="relative z-10 overflow-hidden rounded-[28px] border border-amber-200/40 bg-gradient-to-b from-amber-200/15 via-black/65 to-black/90 p-4 shadow-2xl">
          <div className="absolute inset-0 opacity-40" style={{ background: "radial-gradient(ellipse at 50% 0%, var(--tier), transparent 65%)" }} />
          <div className="relative flex min-h-36 items-center justify-center">
            {image("badge")?.url ? <Media src={image("badge").url} mime={image("badge").mime} alt={`شارة VIP ${level}`} className="h-36 w-full object-contain drop-shadow-[0_0_22px_rgba(255,210,100,.35)]" /> : <span className="text-6xl font-black text-amber-300">VIP {level}</span>}
          </div>
          <div className="relative mt-2 text-center">
            <p className="text-[10px] font-bold tracking-[.35em] text-amber-100/65">ROYAL MEMBERSHIP</p>
            <h1 className="mt-1 text-3xl font-black text-amber-200">VIP {level}</h1>
            <p className="mt-1 text-xs text-white/65">امتيازات ملكية حصرية لمدة {duration} يومًا</p>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {(["title", "frame", "card", "entry_bar", "chat_bubble", "entrance"] as const).map((kind) => {
              const item = image(kind);
              return <div key={kind} className="flex min-h-24 flex-col items-center justify-center rounded-2xl border border-amber-100/15 bg-white/[.045] p-2">
                {item?.url ? <Media src={item.url} mime={item.mime} alt="" className="h-16 w-full object-contain" /> : <span className="text-xs text-white/30">—</span>}
                <span className="mt-1 text-[10px] text-amber-100/80">{({ title: "لقب VIP", frame: "الإطار", card: "البطاقة", entry_bar: "شريط الدخول", chat_bubble: "فقاعة الدردشة", entrance: "الدخولية" } as Record<string,string>)[kind]}</span>
              </div>;
            })}
          </div>
        </section>

        <section className="relative z-10 mt-5 rounded-3xl border border-amber-100/15 bg-black/45 p-3">
          <div className="mb-3 flex items-center justify-center gap-3"><span className="h-px flex-1 bg-amber-200/30"/><h2 className="text-sm font-black text-amber-200">المزيد من الامتيازات</h2><span className="h-px flex-1 bg-amber-200/30"/></div>
          <div className="grid grid-cols-3 gap-3">
            {privilegeAssets.map((perk, index) => {
              const unlocked = index < selected.extras;
              return <div key={perk.key} className={`flex flex-col items-center gap-1 text-center ${unlocked ? "" : "opacity-30 grayscale"}`}>
                <div className="grid h-14 w-14 place-items-center rounded-2xl border border-amber-100/20 bg-white/5">
                  {perk.item?.url ? <Media src={perk.item.url} mime={perk.item.mime} alt="" className="h-11 w-11 object-contain" /> : <span className="text-xl text-amber-200">✦</span>}
                </div>
                <span className="text-[10px] text-white/85">{perk.label}</span>
              </div>;
            })}
          </div>
        </section>

        <div className="vip-purchase-bar">
          <button type="button" disabled={buying || (activeVip > level)} onClick={() => void buyVip()} className="vip-buy-button btn-tier">
            {buying ? "جارٍ التفعيل..." : activeVip === level ? "تجديد العضوية" : activeVip > level ? "لديك مستوى أعلى" : "تفعيل العضوية"}
          </button>
          <div className="vip-price"><span className="text-xs text-amber-100/65">السعر · {duration} يوم</span><strong className="vip-price-value">{price.toLocaleString("en-US")}</strong><span className="text-[10px] text-amber-100/65">عملة</span></div>
        </div>
      </div>
    </main>
  );
}
