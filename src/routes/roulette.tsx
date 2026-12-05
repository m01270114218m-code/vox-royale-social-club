import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SubHeader, Coin } from "@/components/app/AppShell";
import { useCloud } from "@/components/app/cloud";
import { toast } from "@/components/app/toast";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/roulette")({
  head: () => ({ meta: [{ title: "الروليت | الوحدة العربية" }, { name: "description", content: "لعبة الروليت بعملات التطبيق الافتراضية" }] }),
  component: RoulettePage,
});

type Selection = "melon" | "grape" | "seven";
type RouletteState = {
  round_id: string;
  round_no: number;
  locks_at: string;
  server_now: string;
  balance: number;
  bets: Partial<Record<Selection, number>>;
  history: Array<{ round_no: number; outcome: Selection; settled_at: string }>;
  last_result: null | { round_no: number; outcome: Selection; bet: number; win: number; winners?: Array<{ user_id?: string; name: string; avatar?: string; win: number; me: boolean }> };
  my_history: Array<{ round: number; sym: Selection; bet: number; win: number }>;
  leaderboard: Array<{ name: string; total_win: number }>;
  game_settings: Record<string, unknown>;
};

const OPTIONS: Array<{ key: Selection; label: string; symbol: string; fallback: number }> = [
  { key: "melon", label: "البطيخ", symbol: "🍉", fallback: 2 },
  { key: "grape", label: "الزيتون", symbol: "🫒", fallback: 2 },
  { key: "seven", label: "الرقم 7", symbol: "7️⃣", fallback: 8 },
];
const outcomeLabel = (key: Selection | null | undefined) => key === "grape" ? "الزيتون" : OPTIONS.find(option => option.key === key)?.label ?? "—";

function RoulettePage() {
  const queryClient = useQueryClient();
  const cloud = useCloud();
  const [amount, setAmount] = useState("1000");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const stateQuery = useQuery<RouletteState>({
    queryKey: ["roulette-state"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("roulette_get_state");
      if (error) throw new Error(error.message || "تعذّر تحميل حالة اللعبة");
      if (!data || typeof data !== "object") throw new Error("استجابة اللعبة غير صالحة");
      return data as RouletteState;
    },
    staleTime: 0,
    refetchInterval: 4000,
    retry: 1,
  });
  const state = stateQuery.data;
  const elapsed = state ? Math.max(0, (now - stateQuery.dataUpdatedAt) / 1000) : 0;
  const rawSecondsLeft = state ? (Date.parse(state.locks_at) - Date.parse(state.server_now)) / 1000 - elapsed : 0;
  const secondsLeft = Number.isFinite(rawSecondsLeft) ? Math.max(0, Math.ceil(rawSecondsLeft)) : 0;
  const balanceReady = !!cloud.data?.profile?.id;
  const enabled = !!state && balanceReady && state.game_settings?.["enabled"] !== false && secondsLeft > 0;
  // profiles.coins is the balance used by gifts, recharge and the visible app wallet.
  // Never fall back to the legacy wallets mirror, which may lag after gifts.
  const balance = Number(cloud.data?.profile?.coins ?? 0);
  const betAmount = Number(amount);
  const multipliers = {
    melon: Math.max(1, Number(state?.game_settings?.["payout_melon"] ?? 2)),
    grape: Math.max(1, Number(state?.game_settings?.["payout_grape"] ?? 2)),
    seven: Math.max(1, Number(state?.game_settings?.["payout_seven"] ?? 8)),
  };

  const betMutation = useMutation({
    mutationFn: async ({ selection, value }: { selection: Selection; value: number }) => {
      const { data, error } = await (supabase as any).rpc("roulette_place_bet", {
        p_selection: selection,
        p_amount: value,
        p_idempotency_key: crypto.randomUUID(),
      });
      if (error) throw new Error(error.message || "تعذّر تسجيل الرهان");
      return data as { bet_id: string; balance: number; duplicate: boolean };
    },
    onSuccess: async () => {
      toast.success("تم تسجيل رهانك في الجولة الحالية");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["roulette-state"] }),
        queryClient.invalidateQueries({ queryKey: ["cloud"] }),
      ]);
    },
    onError: error => toast(error instanceof Error ? error.message : "تعذّر تسجيل الرهان"),
  });

  const placeBet = (selection: Selection) => {
    if (!state) return;
    if (!enabled) { toast(state.game_settings?.["enabled"] === false ? "اللعبة متوقفة حالياً" : "انتهى وقت الرهان"); return; }
    if (!Number.isSafeInteger(betAmount) || betAmount <= 0) { toast("أدخل مبلغاً صحيحاً أكبر من صفر"); return; }
    if (betAmount > balance) { toast("رصيدك لا يكفي لهذا الرهان"); return; }
    betMutation.mutate({ selection, value: betAmount });
  };

  return (
    <div className="min-h-screen pb-8">
      <SubHeader title="الألعاب" />
      <div className="space-y-3 px-3.5 pt-3">
        <section className="vip-banner relative overflow-hidden rounded-2xl p-4 shadow-lg">
          <div className="relative flex items-center justify-between gap-3">
            <div><p className="text-[11px] font-bold opacity-80">لعبة العملات الافتراضية</p><h1 className="mt-1 text-[22px] font-black">روليت الوحدة العربية</h1><p className="mt-1 text-[10.5px] opacity-75">النتيجة والخصم والمكافأة تُعالج على الخادم</p></div>
            <div className="rounded-2xl border border-gold/50 bg-black/15 px-3 py-2 text-center"><b className="block text-[22px] font-black">{state?.round_no ?? "—"}</b><span className="text-[9px] opacity-80">الجولة</span></div>
          </div>
          <div className="relative mt-3 flex items-center justify-between rounded-xl bg-black/15 px-3 py-2">
            <span className="text-[11px] font-bold">{state?.game_settings?.["enabled"] === false ? "اللعبة متوقفة" : secondsLeft > 0 ? "الوقت المتبقي للرهان" : "جارٍ تجهيز الجولة التالية"}</span>
            <b className="text-[19px] font-black tabular-nums">{state?.game_settings?.["enabled"] === false ? "—" : `${secondsLeft}ث`}</b>
          </div>
        </section>

        <section className="surface p-3.5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[14px] font-black text-navy">اختر النتيجة</h2><Coin n={balanceReady ? balance : "…"} /></div>
          <label className="mb-2 block text-[11px] font-bold text-muted-foreground">قيمة الرهان</label>
          <input aria-label="قيمة الرهان" inputMode="numeric" type="number" min="1" value={amount} onChange={event => setAmount(event.target.value.replace(/\D/g, ""))} className="h-11 w-full rounded-xl bg-secondary px-3 text-[15px] font-black text-navy outline-none" />
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {[100, 500, 1000, 5000].map(value => <Button key={value} size="sm" variant={betAmount === value ? "default" : "secondary"} onClick={() => setAmount(String(value))}>{value.toLocaleString("en")}</Button>)}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {OPTIONS.map(option => (
              <button key={option.key} type="button" disabled={!enabled || betMutation.isPending} onClick={() => placeBet(option.key)} className="press flex min-h-[116px] flex-col items-center justify-center gap-1 rounded-2xl border border-gold/40 bg-gradient-to-b from-secondary to-background p-2 text-center disabled:opacity-45">
                <span className="text-[34px] leading-none">{option.symbol}</span>
                <b className="text-[12px] font-black text-navy">{option.label}</b>
                <span className="text-[10px] font-bold text-primary">×{multipliers[option.key]}</span>
              </button>
            ))}
          </div>
          {betMutation.isPending && <p className="mt-2 text-center text-[11px] text-muted-foreground">جارٍ تأكيد الرهان من الخادم…</p>}
          <p className="mt-3 text-center text-[10px] text-muted-foreground">تُستخدم عملات التطبيق الافتراضية فقط، ولا تُستخدم أموال حقيقية.</p>
        </section>

        <section className="surface p-3.5">
          <h2 className="mb-2 text-[13px] font-black text-navy">رهاناتك في الجولة</h2>
          <div className="grid grid-cols-3 gap-2">
            {OPTIONS.map(option => <div key={option.key} className="rounded-xl bg-secondary px-2 py-2 text-center"><span className="block text-[20px]">{option.symbol}</span><b className="text-[12px] text-navy">{Number(state?.bets?.[option.key] ?? 0).toLocaleString("en")}</b><p className="text-[9px] text-muted-foreground">{option.label}</p></div>)}
          </div>
        </section>

        {state?.last_result && <section className="surface p-3.5">
          <h2 className="mb-2 text-[13px] font-black text-navy">آخر نتيجة · الجولة {state.last_result.round_no}</h2>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-primary/10 p-3"><b className="text-[14px] text-navy">{outcomeLabel(state.last_result.outcome)}</b><span className="text-[11px] text-muted-foreground">رهانك {Number(state.last_result.bet).toLocaleString("en")}</span><b className="text-[13px] text-primary">ربحك {Number(state.last_result.win).toLocaleString("en")}</b></div>
          {!!state.last_result.winners?.length && <div className="mt-2 space-y-1.5"><p className="text-[10px] font-bold text-muted-foreground">الفائزون في الجولة</p>{state.last_result.winners.map((winner,index)=><div key={winner.user_id ?? `${winner.name}-${index}`} className="flex items-center justify-between rounded-lg bg-secondary px-3 py-2 text-[11px]"><span className="font-bold text-navy">{winner.name}{winner.me ? " · أنت" : ""}</span><b className="text-primary">{Number(winner.win).toLocaleString("en")} عملة</b></div>)}</div>}
        </section>}

        <section className="surface p-3.5">
          <h2 className="mb-2 text-[13px] font-black text-navy">سجل نتائج الجولات</h2>
          {state?.history?.length ? <div className="flex flex-wrap gap-2">{state.history.map(row => <span key={row.round_no} className="rounded-full bg-secondary px-3 py-1.5 text-[10px] font-bold text-navy">#{row.round_no} · {outcomeLabel(row.outcome)}</span>)}</div> : <p className="py-3 text-center text-[11px] text-muted-foreground">لا توجد نتائج سابقة بعد</p>}
        </section>

        <section className="surface p-3.5">
          <h2 className="mb-2 text-[13px] font-black text-navy">سجل أرباحك</h2>
          {state?.my_history?.length ? <div className="space-y-1.5">{state.my_history.slice(0, 8).map((row, index) => <div key={`${row.round}-${index}`} className="flex items-center justify-between rounded-lg bg-secondary px-3 py-2 text-[11px]"><span>جولة {row.round} · {outcomeLabel(row.sym)}</span><span>رهان {Number(row.bet).toLocaleString("en")}</span><b className={row.win > 0 ? "text-primary" : "text-muted-foreground"}>{Number(row.win).toLocaleString("en")}</b></div>)}</div> : <p className="py-3 text-center text-[11px] text-muted-foreground">لم تشارك في جولات مكتملة بعد</p>}
        </section>

        <section className="surface p-3.5">
          <h2 className="mb-2 text-[13px] font-black text-navy">أعلى اللاعبين ربحاً</h2>
          {state?.leaderboard?.length ? <div className="space-y-1.5">{state.leaderboard.slice(0, 10).map((row, index) => <div key={`${row.name}-${index}`} className="flex items-center justify-between rounded-lg bg-secondary px-3 py-2 text-[11px]"><span>{index + 1}. {row.name}</span><b className="text-primary">{Number(row.total_win).toLocaleString("en")}</b></div>)}</div> : <p className="py-3 text-center text-[11px] text-muted-foreground">لا توجد أرباح مسجلة بعد</p>}
        </section>

        {stateQuery.isError && <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center"><p className="text-[12px] font-bold text-destructive">{stateQuery.error instanceof Error ? stateQuery.error.message : "تعذّر تحميل اللعبة"}</p><Button className="mt-2" variant="outline" onClick={() => void stateQuery.refetch()}>إعادة المحاولة</Button></div>}
        {stateQuery.isPending && <p className="py-5 text-center text-[12px] text-muted-foreground">جارٍ تحميل حالة اللعبة…</p>}
      </div>
    </div>
  );
}
