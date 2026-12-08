import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useCloud } from "./cloud";
import { supabase } from "@/integrations/supabase/client";
import { ui } from "./data";
import { VipChip } from "./ui";
import { toast } from "./toast";
import { pushBack } from "./back";
import { DAILY_REWARDS, DAILY_VIP_DAYS, DAY_MS, dailyDue, nextDailyDay } from "./daily";

let manual = false;
const subs = new Set<() => void>();
/** Open the daily card on demand (from the "me" page). */
export function openDaily() { manual = true; subs.forEach((s) => s()); }
const closeManual = () => { manual = false; subs.forEach((s) => s()); };

/** Daily sign-in reward card. Pops up by itself at most once every 24 hours. */
export function DailyCard() {
  const { data } = useCloud();
  const qc = useQueryClient();
  const asked = useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => manual, () => false);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [backgroundReady, setBackgroundReady] = useState(false);
  const p = data?.profile;
  const dailySetting = data?.settings?.find(setting => setting.key === "daily_rewards")?.value;
  const dailyCfg = dailySetting && typeof dailySetting === "object" && !Array.isArray(dailySetting) ? dailySetting as Record<string, unknown> : {};
  const rewards = Array.isArray(dailyCfg["days"]) ? dailyCfg["days"].map((value, index) => {
    const row = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    return { coins: Number(row["coins"] ?? 0), vip: Number(row["vip"] ?? 0), vip_days: Number(row["vip_days"] ?? 1), frame_id: String(row["frame_id"] ?? ""), entry_id: String(row["entry_id"] ?? "") };
  }) : DAILY_REWARDS.map(row => ({ ...row, vip_days: 1, frame_id: "", entry_id: "" }));
  const giftSetting = data?.settings?.find(setting => setting.key === "daily_reward_gift")?.value;
  const giftCfg = giftSetting && typeof giftSetting === "object" && !Array.isArray(giftSetting) ? giftSetting as Record<string, unknown> : {};
  const backgroundAsset = data?.assets?.find(asset => asset.id === String(dailyCfg["card_background_asset_id"] ?? ""));
  const headerAsset = data?.assets?.find(asset => asset.id === String(dailyCfg["card_header_asset_id"] ?? ""));
  useEffect(() => {
    let active = true;
    const source = backgroundAsset?.url || "";
    setBackgroundReady(false);
    if (!source) return () => { active = false; };
    const image = new Image();
    image.onload = () => { if (active) setBackgroundReady(true); };
    image.onerror = () => { if (active) setBackgroundReady(false); };
    image.src = source;
    return () => { active = false; image.onload = null; image.onerror = null; };
  }, [backgroundAsset?.url]);
  const id = p?.id;
  const lastAt = p?.daily_at ?? null;
  useEffect(() => {
    if (!id) return;
    const now = Date.now();
    if (!dailyDue(lastAt, now)) return;
    const key = `sada-daily-shown-${id}`;
    let shown = 0;
    try { shown = Number(window.localStorage.getItem(key) ?? 0); } catch { /* ignore */ }
    if (now - shown < DAY_MS) return;
    try { window.localStorage.setItem(key, String(now)); } catch { /* ignore */ }
    setAuto(true);
  }, [id, lastAt]);
  const open = !!p && dailyCfg["enabled"] !== false && (auto || asked);
  const close = () => { setAuto(false); closeManual(); };
  useEffect(() => (open ? pushBack(close) : undefined), [open]);
  if (!open || !p) return null;
  const now = Date.now();
  const due = dailyDue(p.daily_at, now);
  const today = due ? nextDailyDay(p.daily_day, p.daily_at, now) : p.daily_day;
  const done = (day: number) => (due ? day < today : day <= today);
  const waitH = p.daily_at ? Math.max(1, Math.ceil((Date.parse(p.daily_at) + DAY_MS - now) / 3600000)) : 0;
  const claim = async () => {
    setBusy(true);
    try {
      const { data: result, error } = await (supabase as any).rpc("claim_daily_reward");
      if (error) throw new Error(error.message);
      const res = (result ?? {}) as Record<string, unknown>;
      await qc.invalidateQueries({ queryKey: ["cloud"] });
      const coins = Number(res["coins"] ?? 0); const vip = Number(res["vip"] ?? 0);
      const itemNames = [res["frame_id"] ? "إطار" : "", res["entry_id"] ? "دخولية" : ""];
      toast(`تم استلام ${[vip ? `VIP${vip}` : "", coins ? `${coins.toLocaleString("en")} عملة` : "", ...itemNames].filter(Boolean).join(" + ") || "مكافأة اليوم"}`);
      close();
    } catch (e) { toast(e instanceof Error ? e.message : "تعذّر الاستلام"); }
    finally { setBusy(false); }
  };
  return (
    <div className="sheet-backdrop fixed inset-0 z-[70] mx-auto grid max-w-[440px] place-items-center px-5" role="dialog" aria-modal="true" aria-label="هدية الدخول اليومي">
      <div className="daily-card pop-in relative w-full overflow-hidden rounded-[26px] bg-cover bg-center p-4 text-night-foreground shadow-2xl" style={backgroundReady && backgroundAsset?.url ? { backgroundImage: `linear-gradient(rgba(8,14,30,.38),rgba(8,14,30,.7)),url("${backgroundAsset.url}")` } : undefined}>
        <button type="button" onClick={close} aria-label="إغلاق" className="press absolute left-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full night-glass"><X className="h-4 w-4" /></button>
        <div className="text-center">
          {headerAsset?.url ? <img src={headerAsset.url} alt="" loading="eager" decoding="async" className="mx-auto max-h-24 max-w-full object-contain drop-shadow-lg" onError={event => event.currentTarget.remove()} /> : null}
          <h2 className="text-gold-grad mt-1 text-[21px] font-black leading-tight">هدية الدخول اليومي</h2>
          <p className="mt-0.5 text-[11.5px] opacity-80">ادخل كل يوم واستلم مكافأة أكبر</p>
        </div>
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {rewards.map((r, i) => {
            const day = i + 1; const isToday = due && day === today; const got = done(day);
            // Resolve only the exact frame/entry selected for this day.
            // Catalog rows point to app_assets through asset_id; some older settings
            // store the app_assets id/key directly, so support both exact references.
            const selectedIds = [...new Set([r.entry_id, r.frame_id].filter(Boolean))];
            const selectedCatalog = (data?.catalog ?? []).filter(item => selectedIds.includes(item.id));
            const selectedAssetIds = new Set(selectedCatalog.map(item => String(item.asset_id ?? "")).filter(Boolean));
            const rewardItems = (() => {
              const resolved = [
                ...selectedCatalog.filter(item => item.url).map(item => ({ id: String(item.asset_id || item.id), name: item.name, url: item.url })),
                ...(data?.assets ?? []).filter(asset =>
                  selectedIds.includes(asset.id) || selectedIds.includes(asset.asset_key) ||
                  selectedAssetIds.has(asset.id) || selectedAssetIds.has(asset.asset_key)
                ).filter(asset => asset.url).map(asset => ({ id: asset.id, name: asset.asset_key, url: asset.url })),
              ];
              return [...new Map(resolved.map(item => [item.id, item])).values()];
            })();
            // De-duplicate by the actual image URL as well as asset ID. The catalog
            // and app_assets can contain two records for the same uploaded coin.
            const normalizeImage = (value: string) => {
              try {
                const url = new URL(value, window.location.origin);
                return url.origin + url.pathname;
              } catch {
                return value.split(/[?#]/, 1)[0] ?? value;
              }
            };
            const uniqueRewardItems = [...new Map(rewardItems.map(item => [normalizeImage(item.url), item])).values()];
            // Coins are represented by the single standard currency icon below.
            // Never render a second coin image from a selected catalog/app asset.
            const displayRewardItems = uniqueRewardItems.filter(item =>
              normalizeImage(item.url) !== normalizeImage(ui.coin) &&
              !/coin|currency|gold|عملة|عملات|ذهب/i.test(String(item.name ?? "")) &&
              !/coin|currency|gold|عملة|عملات|ذهب/i.test(normalizeImage(item.url))
            );
            return (
              <div key={day} className={`daily-day relative flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-center ${day === 7 ? "col-span-3 flex-row gap-3 py-3" : "min-h-[92px]"} ${isToday ? "daily-day-on" : ""} ${got ? "opacity-55" : ""}`}>
                <span className={`text-[10.5px] font-black ${isToday ? "text-navy" : "opacity-80"}`}>اليوم {day}</span>
                <span className="flex items-center gap-1.5">
                  {displayRewardItems.map(item => <img key={normalizeImage(item.url)} src={item.url} alt={item.name} title={item.name} loading="eager" decoding="async" className="h-10 w-10 rounded-lg object-contain drop-shadow" onError={event => event.currentTarget.remove()} />)}
                  {r.vip > 0 && <span className="scale-125"><VipChip vip={r.vip} /></span>}
                  {r.coins > 0 && <img src={ui.coin} alt="عملة ذهبية" className="h-7 w-7 drop-shadow" />}
                </span>
                <span className={`text-[11px] font-black leading-tight ${isToday ? "text-navy" : "text-gold"}`} dir="ltr">{[r.vip ? `VIP${r.vip}` : "", r.coins ? r.coins.toLocaleString("en") : ""].filter(Boolean).join(" + ")}</span>
                {got && <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-primary"><Check className="h-3 w-3" strokeWidth={3} /></span>}
              </div>
            );
          })}
        </div>
        <button type="button" disabled={!due || busy} onClick={() => void claim()} className="press mt-3.5 h-11 w-full rounded-full gold-bg text-[14.5px] font-black text-navy shadow-lg disabled:opacity-60">
          {busy ? "جارٍ الاستلام…" : due ? `استلام مكافأة اليوم ${today}` : `عد بعد ${waitH} ساعة`}
        </button>
        <p className="mt-2 text-center text-[10px] opacity-65">يمكن استلام المكافأة التالية بعد مرور 24 ساعة كاملة</p>
      </div>
    </div>
  );
}
