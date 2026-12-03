import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Check, Crown, Lock, Sparkles, Shield, Zap } from "lucide-react";
import { toast } from "@/components/app/toast";
import { supabase } from "@/integrations/supabase/client";
import { Coin } from "@/components/app/AppShell";
import { Media } from "@/components/app/ui";
import { useCloud } from "@/components/app/cloud";
import {
  VIP_LEVELS,
  VIP_PRICES,
  VIP_DAYS,
  VIP_PRIVILEGES,
  VIP_PRIVILEGE_LABELS,
  VIP_NAME_GRADIENTS,
  type PrivilegeKey,
} from "@/vip-sdk/catalog";
import { vipAssets, vipPrivilegeIcons } from "@/vip-sdk/assets";

export const Route = createFileRoute("/vip")({
  head: () => ({
    meta: [
      { title: "VIP | صدى شات" },
      { name: "description", content: "تجربة VIP الملكية الجديدة" },
    ],
  }),
  component: Vip,
});

const visualLabels = [
  ["badge", "شارة VIP"],
  ["frame", "الإطار"],
  ["entrance", "الدخولية"],
  ["card", "البطاقة"],
  ["entryBar", "شريط الدخول"],
  ["chatBubble", "فقاعة الدردشة"],
  ["title", "اللقب"],
  ["mount", "المركبة"],
] as const;

const privilegeGroups: Array<{ title: string; keys: PrivilegeKey[] }> = [
  { title: "امتيازات أساسية", keys: ["birthday_gift", "room_priority", "privilege_gift", "block_stranger_calls"] },
  { title: "امتيازات متقدمة", keys: ["store_discount", "stealth", "kick_guard", "gif_background"] },
  { title: "امتيازات ملكية", keys: ["gif_avatar", "rename", "server_megaphone", "anti_ban"] },
];

function Vip() {
  const { data: cloud } = useCloud();
  const qc = useQueryClient();
  const [level, setLevel] = useState(1);
  const [buying, setBuying] = useState(false);

  const settings = useMemo(() => {
    const raw = cloud?.settings.find((s) => s.key === "vip_tiers")?.value;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  }, [cloud]);

  const tiers = useMemo(() => {
    const raw = settings.tiers;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  }, [settings]);

  const tier = useMemo(() => {
    const raw = tiers[String(level)];
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  }, [tiers, level]);

  const globalProtection = useMemo(() => {
    const raw = cloud?.settings.find((s) => s.key === "vip_protection")?.value;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  }, [cloud]);

  const base = vipAssets(level);
  const asset = (key: string, fallback: string) => {
    const id = String(tier[key] ?? "");
    const found = id ? cloud?.assets.find((a) => a.id === id || a.asset_key === id) : undefined;
    return found?.url || fallback;
  };

  const visual = {
    title: asset("vip_title_asset_id", base.title),
    frame: asset("vip_frame_asset_id", base.frame),
    card: asset("vip_card_asset_id", base.card),
    entryBar: asset("vip_entry_bar_asset_id", base.entryBar),
    chatBubble: asset("vip_chat_bubble_asset_id", base.chatBubble),
    entrance: asset("vip_entrance_asset_id", base.entrance),
    badge: asset("vip_badge_asset_id", base.badge),
    mount: asset("vip_mount_asset_id", base.mount),
  };

  const privilegeAsset = (key: PrivilegeKey) => {
    const root = settings.privilege_assets;
    const map = root && typeof root === "object" && !Array.isArray(root) ? root as Record<string, unknown> : {};
    const id = String(map[key] ?? "");
    return id ? cloud?.assets.find((a) => a.id === id || a.asset_key === id)?.url || vipPrivilegeIcons[key] : vipPrivilegeIcons[key];
  };

  const unlocked = (key: PrivilegeKey) => level >= VIP_PRIVILEGES[key];
  const enabledVisual = (key: string, fallback = true) => tier[key] === undefined ? fallback : tier[key] !== false;
  const gradients = VIP_NAME_GRADIENTS[level] || VIP_NAME_GRADIENTS[1];
  const price = VIP_PRICES[level as 1 | 2 | 3 | 4 | 5 | 6];

  const selectLevel = (next: number) => {
    if (next < 1 || next > 6) return;
    setLevel(next);
  };

  const buyVip = async () => {
    if (buying) return;
    setBuying(true);
    try {
      const { error } = await supabase.rpc("purchase_vip", { p_level: level });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["cloud"] });
      toast.success(`تم تفعيل VIP${level} لمدة ${VIP_DAYS} يومًا`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "تعذر شراء VIP");
    } finally {
      setBuying(false);
    }
  };

  return (
    <div
      className="min-h-screen overflow-x-hidden text-white"
      style={{
        background:
          "radial-gradient(circle at 50% -10%, rgba(255,213,93,.20), transparent 32%), radial-gradient(circle at 10% 35%, rgba(70,120,255,.12), transparent 28%), #07090f",
      }}
    >
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07090f]/85 px-4 py-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <button onClick={() => history.back()} className="grid h-10 w-10 place-items-center rounded-full bg-white/5" aria-label="رجوع">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <div className="text-[10px] font-bold tracking-[.35em] text-yellow-300/70">ROYAL MEMBERSHIP</div>
            <h1 className="text-lg font-black">VIP الملكي</h1>
          </div>
          <div className="grid h-10 w-10 place-items-center rounded-full bg-yellow-300/10 text-yellow-300">
            <Crown className="h-5 w-5" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pb-32 pt-4">
        <section className="relative overflow-hidden rounded-[34px] border border-yellow-200/20 bg-gradient-to-b from-[#17130b] via-[#0f1016] to-[#090a0f] shadow-[0_25px_80px_rgba(0,0,0,.55)]">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-yellow-300/10 blur-3xl" />
          <div className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl" />

          <div className="relative px-4 pt-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[.2em] text-yellow-300/70">
                  <Sparkles className="h-3.5 w-3.5" /> Exclusive
                </div>
                <div
                  className="mt-1 text-4xl font-black"
                  style={{ backgroundImage: `linear-gradient(90deg,${gradients.join(",")})`, WebkitBackgroundClip: "text", color: "transparent" }}
                >
                  VIP {level}
                </div>
                <p className="mt-1 text-xs text-white/55">مستوى ملكي كامل لمدة {VIP_DAYS} يوم</p>
              </div>
              <div className="relative h-28 w-28">
                <div className="absolute inset-1 rounded-full bg-yellow-300/10 blur-xl" />
                <img src={visual.badge} alt="" className="relative h-full w-full object-contain drop-shadow-[0_15px_30px_rgba(255,200,50,.25)]" />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-6 gap-1.5 rounded-2xl bg-black/30 p-1.5">
              {VIP_LEVELS.map((n) => (
                <button
                  key={n}
                  onClick={() => selectLevel(n)}
                  className="relative h-11 overflow-hidden rounded-xl transition-all"
                  style={{
                    background: n === level ? "linear-gradient(135deg, rgba(255,221,94,.30), rgba(255,170,50,.08))" : "rgba(255,255,255,.035)",
                    boxShadow: n === level ? "inset 0 0 0 1px rgba(255,221,94,.45), 0 6px 20px rgba(255,195,60,.12)" : "none",
                  }}
                >
                  <span className="text-xs font-black">VIP</span>
                  <span className="ml-0.5 text-sm font-black text-yellow-200">{n}</span>
                </button>
              ))}
            </div>

            <div className="mt-5 flex min-h-[245px] items-center justify-center">
              <div className="relative h-64 w-full">
                <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border border-yellow-300/15 shadow-[0_0_80px_rgba(255,196,50,.12)]" />
                <div className="absolute left-1/2 top-1/2 h-52 w-52 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/10" />
                {enabledVisual("vip_frame_asset_id") && <img src={visual.frame} alt="" className="absolute left-1/2 top-1/2 h-52 w-52 -translate-x-1/2 -translate-y-1/2 object-contain drop-shadow-[0_20px_35px_rgba(255,180,50,.18)]" />}
                <img src={visual.card} alt="" className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 object-contain opacity-95" />
                <img src={visual.badge} alt="" className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 object-contain" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pb-5">
              <div className="rounded-2xl bg-white/[.045] p-3 text-center"><Crown className="mx-auto h-5 w-5 text-yellow-300" /><b className="mt-1 block text-xs">مظهر ملكي</b><span className="text-[9px] text-white/45">أصول المستوى</span></div>
              <div className="rounded-2xl bg-white/[.045] p-3 text-center"><Shield className="mx-auto h-5 w-5 text-cyan-300" /><b className="mt-1 block text-xs">حماية</b><span className="text-[9px] text-white/45">حسب المستوى</span></div>
              <div className="rounded-2xl bg-white/[.045] p-3 text-center"><Zap className="mx-auto h-5 w-5 text-orange-300" /><b className="mt-1 block text-xs">مميزات</b><span className="text-[9px] text-white/45">تفتح تدريجيًا</span></div>
            </div>
          </div>
        </section>

        <section className="mt-5">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <p className="text-[10px] font-black tracking-[.2em] text-yellow-300/60">VIP COLLECTION</p>
              <h2 className="text-lg font-black">مقتنيات VIP {level}</h2>
            </div>
            <span className="text-[10px] text-white/40">8 أصول</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {visualLabels.map(([key, label]) => (
              <div key={key} className="overflow-hidden rounded-2xl border border-white/8 bg-white/[.035] p-2">
                <div className="grid h-20 place-items-center rounded-xl bg-black/20">
                  <img src={visual[key]} alt="" className="h-full w-full object-contain" />
                </div>
                <p className="mt-1.5 truncate text-center text-[9px] font-bold text-white/70">{label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-6">
          <div className="mb-3">
            <p className="text-[10px] font-black tracking-[.2em] text-yellow-300/60">ROYAL PRIVILEGES</p>
            <h2 className="text-lg font-black">كل امتيازات VIP {level}</h2>
          </div>
          <div className="space-y-4">
            {privilegeGroups.map((group) => (
              <div key={group.title} className="overflow-hidden rounded-3xl border border-white/8 bg-white/[.025]">
                <div className="border-b border-white/7 px-4 py-3 text-xs font-black">{group.title}</div>
                <div className="grid grid-cols-2 gap-px bg-white/5">
                  {group.keys.map((key) => {
                    const on = unlocked(key);
                    return (
                      <div key={key} className={`relative flex items-center gap-3 bg-[#0c0e14] p-3 ${on ? "" : "opacity-45"}`}>
                        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/[.045]">
                          <img src={privilegeAsset(key)} alt="" className="h-9 w-9 object-contain" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-black">{VIP_PRIVILEGE_LABELS[key]}</p>
                          <p className="mt-0.5 text-[9px] text-white/40">يفتح عند VIP{VIP_PRIVILEGES[key]}</p>
                        </div>
                        {on ? <Check className="ml-auto h-4 w-4 shrink-0 text-emerald-300" /> : <Lock className="ml-auto h-3.5 w-3.5 shrink-0 text-white/30" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-6 overflow-hidden rounded-3xl border border-yellow-300/15 bg-gradient-to-r from-yellow-300/[.10] to-transparent p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-black text-yellow-300/70">الترقية الملكية</p>
              <p className="mt-1 text-xl font-black">VIP {level}</p>
              <p className="mt-1 text-[10px] text-white/45">السعر والإعدادات مرتبطان مباشرة بالنظام</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-black text-yellow-200">{price.toLocaleString()}</p>
              <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-white/50"><Coin n={1} /> عملة</div>
            </div>
          </div>
        </section>
      </main>

      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#07090f]/90 p-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <button onClick={() => selectLevel(level - 1)} disabled={level === 1} className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/7 disabled:opacity-25"><ChevronRight className="h-5 w-5" /></button>
          <button disabled={buying} onClick={() => void buyVip()} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-yellow-300 via-yellow-200 to-orange-300 text-sm font-black text-black shadow-[0_10px_35px_rgba(255,194,53,.20)] disabled:opacity-60">
            {buying ? "جارٍ التفعيل..." : `تفعيل VIP ${level} · ${price.toLocaleString()}`}
          </button>
          <button onClick={() => selectLevel(level + 1)} disabled={level === 6} className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/7 disabled:opacity-25"><ChevronLeft className="h-5 w-5" /></button>
        </div>
      </div>
    </div>
  );
}
