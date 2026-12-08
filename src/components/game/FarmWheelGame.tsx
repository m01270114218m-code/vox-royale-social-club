import { supabase } from "@/integrations/supabase/client";
import { useCloudStateSlice } from "@/components/app/cloud-state";
import { useEffect, useReducer, useRef, useState } from "react";
import { ART, FOOD_ART, FOOD_NAME, MEDAL_ART } from "@/game/assets";
import {
  BET_SECONDS,
  PREPARE_SECONDS,
  RESULT_SECONDS,
  SPIN_SECONDS,
  CHIPS,
  ITEM_IDS,
  MAX_BET_ITEMS,
  MAX_ROUND_STAKE,
  MULTIPLIER,
  activeGroup,
  addBet,
  betBlock,
  betItems,
  chipLabel,
  formatCoins,
  isItem,
  payout,
  spinDelays,
  spinPath,
  totalStaked,
  type BetBlock,
  type BetTarget,
  type Bets,
  type ItemId,
  type OutcomeId,
} from "@/game/rules";
import type { Player } from "@/game/player";
import { sound } from "@/game/sound";

import { GameModal } from "./GameModal";

type Phase = "preparing" | "betting" | "spinning" | "result";

type RoundRecord = { round: number; outcome: OutcomeId; staked: number; won: number };

type GameState = {
  phase: Phase;
  seconds: number;
  phaseStartedAt: number;
  settlementKey: string | null;
  round: number;
  bets: Bets;
  lastBets: Bets;
  balance: number;
  todayWin: number;
  day: string;
  bestWin: number;
  history: OutcomeId[];
  records: RoundRecord[];
  outcome: OutcomeId | null;
  lastWon: number;
  lastStaked: number;
};

type Saved = Pick<
  GameState,
  | "phase" | "seconds" | "phaseStartedAt" | "settlementKey" | "round" | "bets" | "lastBets"
  | "balance" | "todayWin" | "day" | "bestWin" | "history" | "records" | "outcome" | "lastWon" | "lastStaked"
>;

type Action =
  | { type: "hydrate"; saved: Saved; today: string; walletBalance: number }
  | { type: "tick"; now: number; settlementKey: string }
  | { type: "place"; target: BetTarget; chip: number }
  | { type: "repeat" }
  | { type: "settle"; outcome: OutcomeId; balance: number; now: number; won?: number; staked?: number; bestWin?: number }
  | { type: "failed"; now: number }
  | { type: "wallet"; walletBalance: number }
  | { type: "next"; now: number }
  | { type: "shared"; phase: Phase; seconds: number; phaseStartedAt: number; round: number; outcome: OutcomeId | null; history: OutcomeId[]; settlementKey: string; walletBalance: number; playerWon: number; playerStaked: number; bestWin: number };

const STORAGE_KEY = "food-wheel-save-v1";
const storageKeyForUser = (userId: string) => `${STORAGE_KEY}:${userId}`;

type TopPlayer = { name: string; total: number; isMe: boolean };

const initialState: GameState = {
  phase: "preparing",
  seconds: PREPARE_SECONDS,
  phaseStartedAt: Date.now(),
  settlementKey: null,
  round: 1,
  bets: {},
  lastBets: {},
  balance: 0,
  todayWin: 0,
  day: "",
  bestWin: 0,
  history: [],
  records: [],
  outcome: null,
  lastWon: 0,
  lastStaked: 0,
};

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "hydrate": {
      const sameDay = action.saved.day === action.today;
      // A previous client could save more than the server's per-round cap.
      // Such a round cannot have settled, so discard that local stake and resume cleanly.
      const invalidSavedStake = totalStaked(action.saved.bets) > MAX_ROUND_STAKE;
      const phase: Phase = invalidSavedStake ? "preparing" : action.saved.phase;
      const bets = invalidSavedStake ? {} : action.saved.bets;
      return {
        ...state,
        ...action.saved,
        phase,
        seconds: invalidSavedStake ? PREPARE_SECONDS : action.saved.seconds,
        phaseStartedAt: invalidSavedStake ? Date.now() : action.saved.phaseStartedAt,
        settlementKey: invalidSavedStake ? null : action.saved.settlementKey,
        bets,
        balance: phase === "spinning" ? action.saved.balance : Math.max(0, action.walletBalance - totalStaked(bets)),
        // Older saves may hold results the wheel no longer has.
        history: action.saved.history.filter(isItem),
        records: action.saved.records.filter((record) => isItem(record.outcome)),
        day: action.today,
        todayWin: sameDay ? action.saved.todayWin : 0,
      };
    }
    case "tick": {
      if (state.phase !== "preparing" && state.phase !== "betting") return state;
      let phase = state.phase;
      let phaseStartedAt = state.phaseStartedAt;
      let settlementKey = state.settlementKey;
      while (phase === "preparing" || phase === "betting") {
        const duration = (phase === "preparing" ? PREPARE_SECONDS : BET_SECONDS) * 1000;
        const deadline = phaseStartedAt + duration;
        if (action.now < deadline) {
          return { ...state, phase, phaseStartedAt, settlementKey, seconds: Math.max(0, Math.ceil((deadline - action.now) / 1000)) };
        }
        if (phase === "preparing") {
          phase = "betting";
          phaseStartedAt = deadline;
          continue;
        }
        phase = "spinning";
        phaseStartedAt = deadline;
        settlementKey = totalStaked(state.bets) > 0 ? action.settlementKey : null;
      }
      return {
        ...state,
        phase,
        phaseStartedAt,
        settlementKey,
        seconds: Math.max(0, Math.ceil((phaseStartedAt + SPIN_SECONDS * 1000 - action.now) / 1000)),
      };
    }
    case "place": {
      if (state.phase !== "betting") return state;
      if (betBlock(state.bets, action.target, action.chip, state.balance)) return state;
      const bets = addBet(state.bets, action.target, action.chip);
      return {
        ...state,
        balance: state.balance - (totalStaked(bets) - totalStaked(state.bets)),
        bets,
      };
    }
    case "repeat": {
      const cost = totalStaked(state.lastBets);
      if (state.phase !== "betting" || cost === 0 || cost > MAX_ROUND_STAKE || state.balance < cost) return state;
      if (totalStaked(state.bets) > 0 || betItems(state.lastBets).length > MAX_BET_ITEMS) {
        return state;
      }
      return { ...state, balance: state.balance - cost, bets: { ...state.lastBets } };
    }
    case "failed":
      return { ...state, phase: "preparing", seconds: PREPARE_SECONDS, phaseStartedAt: action.now, settlementKey: null, balance: state.balance + totalStaked(state.bets), bets: {}, outcome: null };
    case "wallet": {
      if (state.phase !== "preparing" && state.phase !== "betting") return state;
      return { ...state, balance: Math.max(0, action.walletBalance - totalStaked(state.bets)) };
    }
    case "settle": {
      if (state.phase !== "spinning") return state;
      const staked = Math.max(0, Number.isFinite(action.staked) ? Number(action.staked) : totalStaked(state.bets));
      const won = Math.max(0, Number.isFinite(action.won) ? Number(action.won) : payout(state.bets, action.outcome));
      return {
        ...state,
        phase: "result",
        seconds: RESULT_SECONDS,
        phaseStartedAt: action.now,
        settlementKey: null,
        outcome: action.outcome,
        lastWon: won,
        lastStaked: staked,
        balance: action.balance,
        todayWin: state.todayWin + won,
        bestWin: Math.max(state.bestWin, won, Number(action.bestWin) || 0),
        lastBets: staked > 0 ? state.bets : state.lastBets,
        history: [action.outcome, ...state.history].slice(0, 8),
        records:
          staked > 0
            ? [
                { round: state.round, outcome: action.outcome, staked, won },
                ...state.records,
              ].slice(0, 40)
            : state.records,
      };
    }
    case "shared": {
      const sameRound = state.round === action.round;
      return {
        ...state,
        phase: action.phase,
        seconds: action.seconds,
        phaseStartedAt: action.phaseStartedAt,
        round: action.round,
        settlementKey: sameRound ? state.settlementKey : (action.phase === "spinning" ? action.settlementKey : null),
        bets: sameRound ? state.bets : {},
        balance: sameRound ? state.balance : Math.max(0, action.walletBalance),
        lastWon: action.phase === "result" ? action.playerWon : (sameRound ? state.lastWon : 0),
        lastStaked: action.phase === "result" ? action.playerStaked : (sameRound ? state.lastStaked : 0),
        bestWin: Math.max(state.bestWin, action.bestWin),
        outcome: action.phase === "spinning" || action.phase === "result" ? action.outcome : null,
        history: action.history.filter(isItem),
      };
    }
    case "next":
      return {
        ...state,
        phase: "preparing",
        seconds: PREPARE_SECONDS,
        phaseStartedAt: action.now,
        settlementKey: null,
        round: state.round + 1,
        bets: {},
        outcome: null,
      };
  }
}

// Wheel geometry, in container-width units.
const CENTER_X = 50;
const CENTER_Y = 56;
const RADIUS = 28;

// The game is a sheet at the bottom of the screen (size in src/styles.css); everything inside scales with its width.
const SHEET_SIZE = { width: "var(--sheet-w)", height: "var(--sheet-h)" };

const BLOCK_NOTICE: Record<BetBlock, string> = {
  max: `الحد الأقصى ${MAX_BET_ITEMS} خانات في الجولة الواحدة`,
  group: "مع تفعيل مجموعة كاملة يُسمح بخانتين فقط من المجموعة الأخرى",
  balance: "الرصيد غير كافٍ، اضغط الزر الأخضر للحصول على عملات",
  round_limit: "وصلت إلى الحد الأقصى لرهان الجولة (20 مليون عملة)",
};

// Podium order on screen, left to right: second, first, third.
const PODIUM = [
  { place: 1, height: "h-[7cqw]", tone: "from-fw-cream to-fw-sky" },
  { place: 0, height: "h-[10cqw]", tone: "from-fw-gold to-fw-gold-deep" },
  { place: 2, height: "h-[5cqw]", tone: "from-fw-gold-deep to-fw-wood" },
] as const;

const RANK_STYLE = [
  "border-fw-gold-deep bg-linear-to-b from-fw-gold to-fw-gold-deep/70",
  "border-fw-sky bg-linear-to-b from-fw-sky/60 to-fw-sky",
  "border-fw-wood bg-linear-to-b from-fw-gold-deep/70 to-fw-wood/80",
] as const;

function cabinPosition(index: number) {
  const angle = ((-90 + index * 45) * Math.PI) / 180;
  return {
    left: `${(CENTER_X + RADIUS * Math.cos(angle)).toFixed(2)}cqw`,
    top: `${(CENTER_Y + RADIUS * Math.sin(angle)).toFixed(2)}cqw`,
  };
}

function hotItem(history: OutcomeId[]): ItemId | null {
  const counts = new Map<ItemId, number>();
  for (const id of history) counts.set(id, (counts.get(id) ?? 0) + 1);
  let best: ItemId | null = null;
  let bestCount = 1;
  for (const id of ITEM_IDS) {
    const count = counts.get(id) ?? 0;
    if (count > bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

function Coin({ className }: { className: string }) {
  return <img src={ART.coin} alt="" className={className} />;
}

export function FarmWheelGame({ embedded = false }: { embedded?: boolean }) {
  const profile = useCloudStateSlice("profile");
  const [state, dispatch] = useReducer(reducer, initialState);
  const [chip, setChip] = useState<number>(CHIPS[0]);
  const [highlight, setHighlight] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState<"help" | "history" | "table" | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [sharedReady, setSharedReady] = useState(false);
  const [player, setPlayer] = useState<Player | null>(null);
  const [top, setTop] = useState<TopPlayer[]>([]);
  const soundRef = useRef(true);
  const spinStart = useRef(0);
  const betsRef = useRef<Bets>({});
  const playerRef = useRef<Player | null>(null);
  const loadTop = async () => {
    const { data, error } = await supabase.rpc("farm_wheel_top_players_today", { p_limit: 10 });
    if (error) throw error;
    return { top: ((data ?? []) as Array<{ name: string; total: number | string; is_me: boolean }>).map((row) => ({ name: row.name, total: Number(row.total), isMe: Boolean(row.is_me) })) };
  };

  soundRef.current = soundOn;
  betsRef.current = state.bets;
  playerRef.current = player;

  // Bind to the authenticated VOX ROYALE account, never to query-string identity.
  useEffect(() => {
    let active = true;
    if (!profile?.id) return;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error || !data.user || data.user.id !== profile.id) {
        setNotice("يجب تسجيل الدخول بحساب VOX ROYALE للعب");
        return;
      }
      const current: Player = { id: data.user.id, name: String(profile.display_name || profile.name || profile.username || "لاعب") };
      setPlayer(current);
      const today = new Date().toDateString();
      const emptySaved: Saved = {
        phase: "preparing", seconds: PREPARE_SECONDS, phaseStartedAt: Date.now(), settlementKey: null,
        round: 1, bets: {}, lastBets: {}, balance: 0, todayWin: 0, day: today, bestWin: 0,
        history: [], records: [], outcome: null, lastWon: 0, lastStaked: 0,
      };
      let saved = emptySaved;
      try {
        const raw = window.localStorage.getItem(storageKeyForUser(profile.id));
        if (raw) saved = { ...emptySaved, ...(JSON.parse(raw) as Partial<Saved>) };
      } catch { /* use an empty local history */ }
      // Re-open on the same point in the round. If betting ended while the app
      // was closed, continue into settlement with the same idempotency key.
      const now = Date.now();
      let phase = saved.phase;
      let phaseStartedAt = Number(saved.phaseStartedAt) || now;
      let settlementKey = saved.settlementKey || null;
      let round = Number(saved.round) || 1;
      let bets = saved.bets && typeof saved.bets === "object" ? saved.bets : {};
      if (phase === "result" && now >= phaseStartedAt + RESULT_SECONDS * 1000) {
        phase = "preparing";
        phaseStartedAt += RESULT_SECONDS * 1000;
        round += 1;
        bets = {};
        settlementKey = null;
      }
      if (phase === "preparing" && now >= phaseStartedAt + PREPARE_SECONDS * 1000) {
        phase = "betting";
        phaseStartedAt += PREPARE_SECONDS * 1000;
      }
      if (phase === "betting" && now >= phaseStartedAt + BET_SECONDS * 1000) {
        phase = "spinning";
        phaseStartedAt += BET_SECONDS * 1000;
        if (totalStaked(bets) > 0) settlementKey = settlementKey || crypto.randomUUID();
      }
      if (phase === "spinning" && totalStaked(bets) > 0 && !settlementKey) settlementKey = crypto.randomUUID();
      const phaseDuration = phase === "preparing" ? PREPARE_SECONDS : phase === "betting" ? BET_SECONDS : phase === "spinning" ? SPIN_SECONDS : RESULT_SECONDS;
      saved = {
        ...saved, phase, phaseStartedAt, settlementKey, round, bets,
        seconds: Math.max(0, Math.ceil((phaseStartedAt + phaseDuration * 1000 - now) / 1000)),
      };
      dispatch({ type: "hydrate", saved, today, walletBalance: Number(profile.coins ?? 0) });
      setHydrated(true);
      loadTop().then((result) => { if (active) setTop(result.top); }).catch(() => undefined);
    }).catch(() => { if (active) setNotice("تعذر التحقق من حسابك الآن"); });
    return () => { active = false; };
  }, [profile?.id]);

  useEffect(() => {
    if (!hydrated) return;
    const saved: Saved = {
      phase: state.phase,
      seconds: state.seconds,
      phaseStartedAt: state.phaseStartedAt,
      settlementKey: state.settlementKey,
      round: state.round,
      bets: state.bets,
      lastBets: state.lastBets,
      balance: state.balance,
      todayWin: state.todayWin,
      day: state.day || new Date().toDateString(),
      bestWin: state.bestWin,
      history: state.history,
      records: state.records,
      outcome: state.outcome,
      lastWon: state.lastWon,
      lastStaked: state.lastStaked,
    };
    try {
      window.localStorage.setItem(storageKeyForUser(profile?.id || player?.id || "guest"), JSON.stringify(saved));
    } catch {
      // Saving is best effort.
    }
  }, [hydrated, state]);

  // Keep the displayed wallet in sync with the canonical profile balance while
  // preserving the locally reserved stake during an open betting phase.
  useEffect(() => {
    if (!hydrated || profile?.coins == null) return;
    if (state.phase === "preparing" || state.phase === "betting") {
      dispatch({ type: "wallet", walletBalance: Number(profile.coins) || 0 });
    }
  }, [hydrated, profile?.coins, state.phase]);

  // The server owns the single global round clock and winning result.
  useEffect(() => {
    if (!hydrated || !player) return;
    let active = true;
    const syncSharedRound = async () => {
      const { data, error } = await supabase.rpc("farm_wheel_shared_state");
      if (error || !active || !data) return;
      const shared = data as { phase: Phase; seconds: number; phase_started_at: string; round: number | string; outcome: string | null; history: string[]; player_won?: number | string; player_staked?: number | string; best_win?: number | string };
      const phaseStartedAt = new Date(shared.phase_started_at).getTime();
      if (!Number.isFinite(phaseStartedAt)) return;
      dispatch({
        type: "shared",
        phase: shared.phase,
        seconds: Number(shared.seconds) || 0,
        phaseStartedAt,
        round: Number(shared.round),
        outcome: isItem(shared.outcome) ? shared.outcome : null,
        history: Array.isArray(shared.history) ? shared.history.filter(isItem) : [],
        settlementKey: crypto.randomUUID(),
        walletBalance: Number(profile?.coins ?? state.balance) || 0,
        playerWon: Number(shared.player_won) || 0,
        playerStaked: Number(shared.player_staked) || 0,
        bestWin: Number(shared.best_win) || 0,
      });
      setSharedReady(true);
    };
    setSharedReady(false);
    void syncSharedRound();
    const timer = window.setInterval(() => { void syncSharedRound(); }, 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [hydrated, player]);

  // Countdown while bets are open.
  useEffect(() => {
    if (!hydrated || !player || (state.phase !== "preparing" && state.phase !== "betting")) return;
    const timer = window.setInterval(() => dispatch({ type: "tick", now: Date.now(), settlementKey: crypto.randomUUID() }), 1000);
    return () => window.clearInterval(timer);
  }, [hydrated, player, state.phase, state.round]);

  // Original animation retained; round outcome and any wallet settlement are server-authoritative.
  useEffect(() => {
    if (!sharedReady || state.phase !== "spinning") return;
    let cancelled = false;
    const timers: number[] = [];
    let pendingSpinTimer: number | undefined;
    let pendingIndex = spinStart.current;
    const stopPendingSpin = () => {
      if (pendingSpinTimer !== undefined) {
        window.clearInterval(pendingSpinTimer);
        pendingSpinTimer = undefined;
      }
    };
    const run = (outcome: OutcomeId, ranking: TopPlayer[] | null, walletBalance: number, playerWon = 0, playerStaked = totalStaked(betsRef.current), bestWin = state.bestWin) => {
      if (cancelled) return;
      const total = Math.max(250, SPIN_SECONDS * 1000 - (Date.now() - state.phaseStartedAt));
      const path = spinPath(outcome, spinStart.current);
      const delays = spinDelays(path.length, total - 400);
      path.forEach((index, step) => timers.push(window.setTimeout(() => {
        setHighlight(index);
        if (soundRef.current) sound.hop();
      }, delays[step])));
      timers.push(window.setTimeout(() => {
        spinStart.current = path[path.length - 1] ?? 0;
        if (ranking) setTop(ranking);
        dispatch({ type: "settle", outcome, balance: walletBalance, now: Date.now(), won: playerWon, staked: playerStaked, bestWin });
      }, total));
    };
    const staked = totalStaked(betsRef.current);
    if (staked === 0) {
      void supabase.rpc("farm_wheel_shared_state").then(({ data, error }) => {
        if (cancelled) return;
        const shared = data as { outcome?: string; player_won?: number | string; player_staked?: number | string; best_win?: number | string } | null;
        if (error || !isItem(shared?.outcome)) {
          setNotice("تعذر تحميل نتيجة الجولة المشتركة، جارٍ إعادة المحاولة");
          return;
        }
        run(shared.outcome, top, Number(profile?.coins ?? state.balance), Number(shared.player_won) || 0, Number(shared.player_staked) || 0, Number(shared.best_win) || state.bestWin);
      }).catch(() => {
        if (!cancelled) setNotice("تعذر تحميل نتيجة الجولة المشتركة");
      });
    } else {
      // Start the wheel motion as soon as betting closes. The wheel keeps moving
      // while the server securely chooses and settles the result; only the server
      // response is allowed to determine the final stopping item.
      pendingSpinTimer = window.setInterval(() => {
        pendingIndex = (pendingIndex + 1) % ITEM_IDS.length;
        setHighlight(pendingIndex);
        if (soundRef.current) sound.hop();
      }, 110);
      const p_bets = ITEM_IDS.filter((id) => (betsRef.current[id] ?? 0) > 0)
        .map((selection) => ({ selection, amount: betsRef.current[selection]! }));
      const idempotencyKey = `${state.round}:${state.settlementKey || crypto.randomUUID()}`;
      const settleOnServer = async () => {
        let response = await supabase.rpc("farm_wheel_play_round", { p_bets, p_idempotency_key: idempotencyKey });
        // Retry with the same key after a transient failure: the server returns the first settlement if it already committed.
        if (response.error) response = await supabase.rpc("farm_wheel_play_round", { p_bets, p_idempotency_key: idempotencyKey });
        if (response.error) throw response.error;
        return response.data as { outcome?: string; balance?: number; won?: number | string; staked?: number | string };
      };
      settleOnServer()
        .then((result) => {
          if (!isItem(result?.outcome) || !Number.isFinite(Number(result.balance))) throw new Error("INVALID_ROUND_RESULT");
          stopPendingSpin();
          spinStart.current = pendingIndex;
          // Decelerate into the exact server-confirmed outcome. A leaderboard
          // request must not delay the animation or make the game feel stuck.
          run(result.outcome, null, Number(result.balance), Number(result.won) || 0, Number(result.staked) || 0, Math.max(state.bestWin, Number(result.won) || 0));
          void loadTop().then(({ top: ranking }) => {
            if (!cancelled) setTop(ranking);
          }).catch(() => undefined);
        })
        .catch((error) => {
          stopPendingSpin();
          if (cancelled) return;
          console.error("[farm-wheel] settlement failed", error);
          setNotice(String(error?.message ?? "").includes("INSUFFICIENT_FUNDS") ? "رصيدك غير كافٍ لإتمام الجولة" : "تعذر إتمام الجولة، لم يتم خصم أي عملات");
          dispatch({ type: "failed", now: Date.now() });
        });
    }
    return () => { cancelled = true; stopPendingSpin(); timers.forEach((timer) => window.clearTimeout(timer)); };
  }, [state.phase, sharedReady]);

  // Show the result, then open the next round.
  useEffect(() => {
    if (!sharedReady || state.phase !== "result") return;
    if (soundRef.current) {
      if (state.lastWon > 0) sound.win();
      else if (state.lastStaked > 0) sound.lose();
    }
    const remaining = Math.max(0, RESULT_SECONDS * 1000 - (Date.now() - state.phaseStartedAt));
    const timer = window.setTimeout(() => {
      setHighlight(null);
      dispatch({ type: "next", now: Date.now() });
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.lastWon, state.lastStaked, sharedReady]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 1800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const betting = state.phase === "betting";
  const preparing = state.phase === "preparing";
  // Always render the signed-in player's real profile photo in every player slot.
  const playerAvatar = String(profile?.avatar_url || profile?.avatar || "/avatar.webp");
  const winners: ItemId[] = state.phase === "result" && state.outcome ? [state.outcome] : [];
  const chosenCount = betItems(state.bets).length;
  const group = activeGroup(state.bets);
  const hot = hotItem(state.history);
  const canRepeat =
    betting &&
    totalStaked(state.lastBets) > 0 &&
    totalStaked(state.lastBets) <= MAX_ROUND_STAKE &&
    totalStaked(state.bets) === 0 &&
    betItems(state.lastBets).length <= MAX_BET_ITEMS &&
    state.balance >= totalStaked(state.lastBets);

  function placeBet(target: BetTarget) {
    if (!hydrated || !player) { setNotice("يجب تسجيل الدخول بحساب VOX ROYALE للعب"); return; }
    if (!betting) {
      setNotice("جاري احتساب الجولة، انتظر الجولة الأخرى");
      return;
    }
    const block = betBlock(state.bets, target, chip, state.balance);
    if (block) {
      setNotice(BLOCK_NOTICE[block]);
      return;
    }
    if (soundOn) sound.bet();
    dispatch({ type: "place", target, chip });
  }

  return (
    <main
      className={`farm-wheel-host pointer-events-none flex min-h-dvh items-end justify-center font-fw-sans ${embedded ? "farm-wheel-embedded" : ""}`}
      dir="ltr"
    >
      <div
        data-testid="game-sheet"
        className="pointer-events-auto flex w-full max-w-[460px] justify-center overflow-hidden rounded-t-[1.25rem] bg-fw-sky bg-cover bg-top shadow-fw-board"
        style={{ backgroundImage: `url(${ART.sky})` }}
      >
        <div className="@container relative flex shrink-0 flex-col" style={SHEET_SIZE}>
          <h1 className="sr-only">عجلة الأطعمة</h1>
          {(preparing || state.phase === "spinning") && <div className="absolute top-[10cqw] left-1/2 z-30 -translate-x-1/2 rounded-full bg-fw-ink/75 px-[3cqw] py-[1cqw] text-center text-[3cqw] font-black text-fw-cream whitespace-nowrap">
            {preparing ? "استعد لبدء الجولة" : "جاري احتساب الجولة، انتظر الجولة الأخرى"}
          </div>}

          <img
            src={ART.bird}
            alt=""
            className="pointer-events-none absolute top-[14cqw] left-0 hidden w-[7cqw] motion-safe:block motion-safe:animate-fw-fly"
          />

          {/* Top bar */}
          <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-[2.5cqw] pt-[2.5cqw]">
            <div className="flex min-w-0 items-center gap-[1.4cqw] rounded-full bg-fw-ink/35 px-[2cqw] py-[0.6cqw]">
              <img src={playerAvatar} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/avatar.webp"; }} alt="" className="size-[7cqw] shrink-0 rounded-full border border-fw-gold object-cover" />
              <span className="max-w-[18cqw] truncate font-fw-display text-[2.7cqw] text-fw-cream">{String(profile?.display_name || profile?.name || profile?.username || "لاعب")}</span>
              <span className="whitespace-nowrap font-fw-display text-[3.2cqw] text-fw-cream">الجولة: <span data-testid="round">{state.round}</span></span>
            </div>
            <div className="flex gap-[2cqw]">
              <button
                type="button"
                aria-label={soundOn ? "إيقاف الصوت" : "تشغيل الصوت"}
                aria-pressed={soundOn}
                onClick={() => setSoundOn((on) => !on)}
                className="size-[8.5cqw] transition-transform active:scale-90"
              >
                <img
                  src={ART.btnMusic}
                  alt=""
                  className={`size-full fw-art-shadow ${soundOn ? "" : "opacity-60 grayscale"}`}
                />
              </button>
              <button
                type="button"
                aria-label="طريقة اللعب"
                onClick={() => setPanel("help")}
                className="size-[8.5cqw] transition-transform active:scale-90"
              >
                <img src={ART.btnHelp} alt="" className="size-full fw-art-shadow" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPanel("table")}
            className="absolute top-[11cqw] left-[2.5cqw] z-20 flex w-[12cqw] flex-col items-center transition-transform active:scale-90"
          >
            <img src={ART.trophy} alt="" className="w-[9.5cqw] fw-art-shadow" />
            <span className="-mt-[1cqw] font-fw-display text-[3.5cqw] text-fw-gold fw-text-outline">
              الجدول
            </span>
          </button>

          {/* Wheel */}
          <div className="relative h-[96cqw] w-full shrink-0">
            {/* Legs */}
            {[115.5, 64.5].map((angle) => (
              <div
                key={angle}
                className="absolute h-[5.5cqw] w-[46cqw] origin-left rounded-full border-[0.5cqw] border-fw-wood-deep bg-linear-to-b from-fw-gold via-fw-gold-deep to-fw-wood"
                style={{
                  left: `${CENTER_X}cqw`,
                  top: `${CENTER_Y - 2.75}cqw`,
                  transform: `rotate(${angle}deg)`,
                }}
              />
            ))}
            {/* Spokes */}
            {ITEM_IDS.map((id, index) => (
              <div
                key={id}
                className="absolute h-[2.2cqw] origin-left rounded-full border-[0.4cqw] border-fw-wood-deep bg-linear-to-b from-fw-wood to-fw-wood-deep"
                style={{
                  width: `${RADIUS}cqw`,
                  left: `${CENTER_X}cqw`,
                  top: `${CENTER_Y - 1.1}cqw`,
                  transform: `rotate(${-90 + index * 45}deg)`,
                }}
              />
            ))}

            {/* Cabins */}
            {ITEM_IDS.map((id, index) => {
              const lit = highlight === index || winners.includes(id);
              const bet = state.bets[id] ?? 0;
              // Once the limit is reached, foods without a bet can no longer be tapped.
              const locked = betting && bet === 0 && betBlock(state.bets, id, 0, 0) !== null;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`cabin-${id}`}
                  aria-label={`${FOOD_NAME[id]} ${MULTIPLIER[id]}x`}
                  disabled={locked}
                  onClick={() => placeBet(id)}
                  className={`absolute w-[15.5cqw] -translate-x-1/2 -translate-y-1/2 transition-[transform,opacity,filter] duration-150 active:scale-95 disabled:opacity-55 disabled:grayscale ${
                    winners.includes(id) ? "z-20 motion-safe:animate-fw-win" : "z-10"
                  }`}
                  style={cabinPosition(index)}
                >
                  <img
                    src={ART.cabin}
                    alt=""
                    className={`w-full ${lit ? "fw-cabin-lit" : "fw-art-shadow"}`}
                  />
                  <img
                    src={FOOD_ART[id]}
                    alt=""
                    className="absolute -top-[3.4cqw] -left-[2.8cqw] w-[11cqw] fw-art-shadow"
                  />
                  <span className="absolute top-[0.5cqw] -right-[4cqw] font-fw-display text-[4.8cqw] leading-none text-fw-gold italic fw-text-outline">
                    x{MULTIPLIER[id]}
                  </span>
                  {hot === id && (
                    <span className="absolute -top-[5cqw] right-[-2.5cqw] rounded-[1.2cqw] rounded-bl-none bg-fw-panel px-[1.3cqw] py-[0.3cqw] font-fw-display text-[2.6cqw] leading-tight text-fw-gold shadow-fw-board">
                      Hot
                    </span>
                  )}
                  {bet > 0 && (
                    <span className="absolute bottom-[1.2cqw] left-1/2 flex -translate-x-1/2 items-center gap-[0.5cqw] rounded-full bg-fw-ink/85 py-[0.3cqw] pr-[1.3cqw] pl-[0.4cqw] animate-fw-pop">
                      <Coin className="size-[3cqw]" />
                      <span
                        data-testid={`bet-${id}`}
                        className="font-fw-display text-[2.6cqw] leading-none whitespace-nowrap text-fw-gold"
                      >
                        {chipLabel(bet)}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}

            {/* Hub with the mascot and the countdown */}
            <div
              className="absolute z-10 size-[25cqw] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.8cqw] border-fw-gold bg-linear-to-b from-fw-wood to-fw-wood-deep shadow-fw-board"
              style={{ left: `${CENTER_X}cqw`, top: `${CENTER_Y}cqw` }}
            >
              <img
                src={ART.lion}
                alt="الأسد"
                className="absolute bottom-[1cqw] left-1/2 w-[17.5cqw] max-w-none -translate-x-1/2 fw-art-shadow"
              />
              <div
                role="timer"
                aria-label={preparing ? "الاستعداد لبدء الجولة" : betting ? "الوقت المتبقي للرهان" : "جاري احتساب الجولة"}
                className="absolute -bottom-[4cqw] left-1/2 flex size-[10cqw] -translate-x-1/2 items-center justify-center rounded-full border-[0.9cqw] border-fw-gold-deep bg-linear-to-b from-fw-gold to-fw-gold-deep shadow-fw-board"
              >
                <span
                  data-testid="countdown"
                  className="font-fw-display text-[5.4cqw] leading-none text-fw-cream italic fw-text-outline"
                >
                  {state.seconds}
                </span>
              </div>
            </div>

            {/* Salad and pizza: one tap bets on all four foods of the group */}
            {(["salad", "pizza"] as const).map((id) => {
              const on = group === id;
              const block = betting ? betBlock(state.bets, id, 0, 0) : null;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`group-${id}`}
                  aria-pressed={on}
                  disabled={block !== null}
                  onClick={() => placeBet(id)}
                  className={`absolute bottom-0 z-20 flex w-[20cqw] flex-col items-center transition-[transform,opacity,filter] active:scale-95 disabled:opacity-55 disabled:grayscale ${
                    id === "salad" ? "left-[7cqw]" : "right-[7cqw]"
                  }`}
                >
                  <img
                    src={FOOD_ART[id]}
                    alt=""
                    className={`w-[17cqw] ${on ? "fw-cabin-lit" : "fw-art-shadow"}`}
                  />
                  <span
                    className={`-mt-[1.2cqw] rounded-t-[1.2cqw] border-x-[0.4cqw] border-t-[0.4cqw] px-[2.5cqw] font-fw-display text-[3.4cqw] leading-snug ${
                      on
                        ? "border-fw-gold-deep bg-fw-gold text-fw-ink"
                        : "border-fw-cream-deep bg-fw-cream text-fw-panel-deep"
                    }`}
                  >
                    {FOOD_NAME[id]}
                  </span>
                </button>
              );
            })}

            {/* Round result with today's top three players */}
            {state.phase === "result" && state.outcome && (
              <div
                role="status"
                dir="rtl"
                data-testid="round-result"
                className="absolute top-[13cqw] left-1/2 z-30 w-[82cqw] -translate-x-1/2 rounded-[5cqw] border-[1cqw] border-fw-gold bg-linear-to-b from-fw-panel to-fw-panel-deep p-[1.2cqw] shadow-fw-board animate-fw-pop"
              >
                <p className="absolute -top-[4.6cqw] left-1/2 w-max -translate-x-1/2 rounded-[2.5cqw] border-[0.7cqw] border-fw-gold-deep bg-linear-to-b from-fw-gold to-fw-gold-deep px-[8cqw] py-[0.4cqw] font-fw-display text-[4.8cqw] leading-snug text-fw-ink shadow-fw-board">
                  نتيجة الجولة
                </p>
                <div className="rounded-[3.8cqw] border-[0.5cqw] border-fw-panel-deep bg-linear-to-b from-fw-cream to-fw-cream-deep px-[2.5cqw] pt-[3.5cqw] pb-[2.2cqw]">
                  {/* The winning food */}
                  <div className="flex items-center gap-[1.5cqw]">
                    <div className="relative size-[30cqw] shrink-0">
                      <img
                        src={ART.winburst}
                        alt=""
                        className={`absolute inset-0 size-full object-contain motion-safe:animate-fw-burst ${
                          state.lastWon > 0 ? "" : "opacity-45 grayscale"
                        }`}
                      />
                      <img
                        src={FOOD_ART[state.outcome]}
                        alt=""
                        className="absolute top-1/2 left-1/2 size-[19cqw] -translate-x-1/2 -translate-y-1/2 object-contain fw-art-shadow motion-safe:animate-fw-win"
                      />
                      {state.lastWon > 0 && (
                        <img
                          src={ART.crown}
                          alt=""
                          className="absolute -top-[1cqw] left-1/2 w-[10cqw] -translate-x-1/2 fw-art-shadow"
                        />
                      )}
                      <span
                        dir="ltr"
                        className="absolute right-[1cqw] bottom-[1.5cqw] rounded-full border-[0.5cqw] border-fw-ink bg-linear-to-b from-fw-gold to-fw-gold-deep px-[1.8cqw] font-fw-display text-[4.4cqw] leading-snug text-fw-ink italic"
                      >
                        x{MULTIPLIER[state.outcome]}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 text-center">
                      <p className="font-fw-display text-[6.4cqw] leading-tight text-fw-panel-deep">
                        {FOOD_NAME[state.outcome]}
                      </p>
                      {state.lastWon > 0 ? (
                        <>
                          <p className="text-[3.3cqw] leading-tight font-bold text-fw-leaf-deep">
                            مبروك! ربحت
                          </p>
                          <p className="mt-[0.8cqw] flex items-center justify-center gap-[1.2cqw] rounded-full border-[0.5cqw] border-fw-gold-deep bg-fw-ink px-[2cqw] py-[0.6cqw] font-fw-display text-[6.2cqw] leading-tight whitespace-nowrap text-fw-gold">
                            <Coin className="size-[5.6cqw] shrink-0" />
                            <span dir="ltr" data-testid="round-won">
                              +{formatCoins(state.lastWon)}
                            </span>
                          </p>
                        </>
                      ) : (
                        <p className="mt-[1cqw] rounded-[2cqw] bg-fw-ink/10 px-[1.5cqw] py-[1.2cqw] text-[3.4cqw] leading-snug font-bold text-fw-wood-deep">
                          {state.lastStaked > 0
                            ? "حظ أوفر في الجولة القادمة"
                            : "لم تراهن في هذه الجولة"}
                        </p>
                      )}
                      <p className="mt-[1.2cqw] flex items-center justify-center gap-[1cqw] text-[3cqw] leading-none font-bold text-fw-wood-deep">
                        رهانك
                        <Coin className="size-[3.4cqw]" />
                        <span dir="ltr" className="font-fw-display text-[3.6cqw] text-fw-ink">
                          {formatCoins(state.lastStaked)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Today's top three on a podium */}
                  <div className="mt-[1.5cqw] flex items-center gap-[1.5cqw]">
                    <span className="h-[0.5cqw] flex-1 rounded-full bg-fw-gold-deep/60" />
                    <p className="font-fw-display text-[3.8cqw] leading-none text-fw-panel-deep">
                      أعلى 3 لاعبين اليوم
                    </p>
                    <span className="h-[0.5cqw] flex-1 rounded-full bg-fw-gold-deep/60" />
                  </div>
                  <ol
                    dir="ltr"
                    className="mt-[1.5cqw] grid grid-cols-3 items-end gap-[1.5cqw]"
                    data-testid="top-three"
                  >
                    {PODIUM.map(({ place, height, tone }) => {
                      const entry = top[place];
                      return (
                        <li
                          key={place}
                          style={{ order: place === 0 ? 2 : place === 1 ? 1 : 3 }}
                          className="flex min-w-0 flex-col items-center"
                        >
                          <img
                            src={MEDAL_ART[place]}
                            alt={`المركز ${place + 1}`}
                            className={`object-contain fw-art-shadow ${
                              place === 0 ? "h-[11cqw]" : "h-[9cqw]"
                            }`}
                          />
                          <span
                            dir="rtl"
                            className={`mt-[0.4cqw] w-full truncate text-center text-[3.1cqw] leading-tight font-bold ${
                              entry?.isMe ? "text-fw-panel" : "text-fw-ink"
                            }`}
                          >
                            {entry ? `${entry.name}${entry.isMe ? " (أنت)" : ""}` : "لا يوجد بعد"}
                          </span>
                          <div
                            className={`mt-[0.6cqw] flex w-full items-center justify-center gap-[0.6cqw] rounded-t-[2cqw] border-x-[0.5cqw] border-t-[0.5cqw] border-fw-ink/25 bg-linear-to-b ${tone} ${height}`}
                          >
                            {entry && (
                              <>
                                <Coin className="size-[3.4cqw] shrink-0" />
                                <span className="font-fw-display text-[3.3cqw] leading-none whitespace-nowrap text-fw-ink">
                                  {formatCoins(entry.total)}
                                </span>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            )}

            {notice && (
              <p
                role="alert"
                className="absolute top-[50cqw] left-1/2 z-40 w-[70cqw] -translate-x-1/2 rounded-[3cqw] bg-fw-ink/90 px-[3cqw] py-[2cqw] text-center text-[3.6cqw] font-bold text-fw-cream animate-fw-pop"
              >
                {notice}
              </p>
            )}
          </div>

          {/* Platform */}
          <div className="relative z-10 mx-[5cqw] grid grid-cols-2 gap-[2.5cqw] rounded-t-[2.5cqw] border-x-[0.7cqw] border-t-[0.7cqw] border-fw-gold-deep bg-linear-to-b from-fw-gold to-fw-cream-deep px-[2cqw] pt-[1.8cqw] pb-[1.5cqw]">
            <div className="flex items-center gap-[1.6cqw] rounded-[1.8cqw] border-[0.4cqw] border-fw-cream-deep bg-fw-cream p-[1.1cqw]">
              <img
                src={playerAvatar} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/avatar.webp"; }}
                alt=""
                className="size-[7.5cqw] rounded-[1.2cqw] border-[0.5cqw] border-fw-gold-deep"
              />
              <div className="min-w-0 text-right" dir="rtl">
                <p className="truncate text-[2.6cqw] leading-tight font-bold text-fw-wood-deep">
                  أكبر ربح لي
                </p>
                <p className="flex items-center gap-[0.8cqw]">
                  <Coin className="size-[3.6cqw]" />
                  <span
                    data-testid="best-win"
                    className="font-fw-display text-[3.9cqw] leading-none text-fw-ink"
                  >
                    {formatCoins(state.bestWin)}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPanel("history")}
              className="flex items-center justify-center gap-[1.6cqw] rounded-[1.8cqw] border-[0.4cqw] border-fw-cream-deep bg-fw-cream p-[1.1cqw] transition-transform active:scale-95"
            >
              <img src={ART.notebook} alt="" className="w-[6.5cqw] shrink-0" />
              <span className="font-fw-display text-[3.3cqw] whitespace-nowrap text-fw-ink">
                تاريخي الخاص بي
              </span>
            </button>
          </div>

          {/* Control panel */}
          <div className="relative z-10 flex flex-1 flex-col gap-[2cqw] px-[3cqw] pt-[2.4cqw] pb-[2.5cqw]">
            {/* Red backdrop that reaches both edges of the sheet */}
            <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 border-t-[1cqw] border-fw-panel-deep bg-linear-to-b from-fw-panel to-fw-panel-deep" />
            <div className="flex items-center gap-[2cqw] rounded-[2.5cqw] bg-fw-panel-deep px-[2.5cqw] py-[1.2cqw]">
              <span className="font-fw-display text-[3.4cqw] text-fw-cream">النتيجة</span>
              <ol
                aria-label="آخر النتائج"
                className="grid flex-1 grid-cols-8 gap-[1.6cqw]"
                data-testid="results"
              >
                {Array.from({ length: 8 }, (_, index) => {
                  const outcome = state.history[index];
                  return (
                    <li
                      key={`${state.history[index] ?? "empty"}-${index}-${state.history[0] ?? "none"}`}
                      style={{ animationDelay: `${index * 35}ms` }}
                      className="relative flex aspect-square items-center justify-center rounded-full border-[0.4cqw] border-fw-cream-deep bg-fw-cream motion-safe:animate-fw-pop"
                    >
                      {outcome && (
                        <img
                          src={FOOD_ART[outcome]}
                          alt={FOOD_NAME[outcome]}
                          className="w-[78%]"
                        />
                      )}
                      {index === 0 && outcome && (
                        <span className="absolute -top-[2cqw] left-1/2 -translate-x-1/2 rounded-[1cqw] border-[0.3cqw] border-fw-ink bg-fw-gold px-[0.8cqw] font-fw-display text-[2.2cqw] leading-tight text-fw-ink">
                          NEW
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            <div
              className="flex items-end justify-around pt-[1.2cqw]"
              role="radiogroup"
              aria-label="قيمة الرهان"
            >
              {CHIPS.map((value) => {
                const selected = chip === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`رهان ${chipLabel(value)}`}
                    onClick={() => setChip(value)}
                    className={`relative w-[13cqw] transition-transform duration-150 ${
                      selected ? "-translate-y-[1cqw] scale-110" : "scale-95"
                    }`}
                  >
                    <img
                      src={ART.chip}
                      alt=""
                      className={`w-full ${selected ? "fw-art-shadow" : "fw-chip-idle"}`}
                    />
                    <Coin className="absolute top-[3.8cqw] left-1/2 size-[3.8cqw] -translate-x-1/2" />
                    <span className="absolute bottom-[2.4cqw] left-1/2 -translate-x-1/2 font-fw-display text-[3.7cqw] leading-none text-fw-cream fw-text-outline">
                      {chipLabel(value)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-auto grid grid-cols-[auto_minmax(0,1.3fr)_minmax(0,0.9fr)_auto] items-end gap-[1.8cqw]">
              <img
                src={playerAvatar} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/avatar.webp"; }}
                alt=""
                className="size-[9cqw] rounded-[1.8cqw] border-[0.6cqw] border-fw-gold"
              />
              <div className="min-w-0">
                <p
                  className="truncate text-right text-[3cqw] leading-tight font-bold text-fw-cream"
                  dir="rtl"
                >
                  {player?.name ?? "رصيدي"}
                </p>
                <div className="flex items-center gap-[1cqw] rounded-full bg-fw-cream py-[0.5cqw] pr-[0.5cqw] pl-[1cqw]">
                  <Coin className="size-[4.4cqw] shrink-0" />
                  <span
                    data-testid="balance"
                    className="min-w-0 flex-1 text-center font-fw-display text-[3.5cqw] leading-none whitespace-nowrap text-fw-ink"
                  >
                    {formatCoins(state.balance)}
                  </span>
                  <button
                    type="button"
                    aria-label="إضافة عملات مجانية"
                    onClick={() => setNotice("اشحن رصيدك من محفظة VOX ROYALE لإضافة العملات")}
                    className="size-[5.8cqw] shrink-0 transition-transform active:scale-90"
                  >
                    <img src={ART.btnPlus} alt="" className="size-full" />
                  </button>
                </div>
              </div>
              <div className="min-w-0">
                <p
                  className="truncate text-right text-[3cqw] leading-tight font-bold text-fw-cream"
                  dir="rtl"
                >
                  أرباح اليوم
                </p>
                <div className="flex items-center gap-[1cqw] rounded-full bg-fw-cream py-[0.5cqw] pr-[2cqw] pl-[1cqw]">
                  <Coin className="size-[4.4cqw] shrink-0" />
                  <span
                    data-testid="today-win"
                    className="min-w-0 flex-1 py-[1.15cqw] text-center font-fw-display text-[3.5cqw] leading-none whitespace-nowrap text-fw-ink"
                  >
                    {formatCoins(state.todayWin)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={!canRepeat}
                onClick={() => {
                  if (soundOn) sound.bet();
                  dispatch({ type: "repeat" });
                }}
                className="rounded-full border-[0.7cqw] border-fw-leaf-deep bg-linear-to-b from-fw-leaf to-fw-leaf-deep px-[2.6cqw] py-[2cqw] font-fw-display text-[3.6cqw] leading-none whitespace-nowrap text-fw-cream shadow-fw-board transition-transform active:scale-95 disabled:opacity-70 disabled:grayscale"
              >
                رهان مكرر
              </button>
            </div>
          </div>
        </div>
      </div>

      <GameModal
        open={panel === "help"}
        onOpenChange={(open) => setPanel(open ? "help" : null)}
        title="طريقة اللعب"
      >
        <ol className="list-decimal space-y-2 pr-5 text-sm leading-relaxed font-medium">
          <li>اختر قيمة الرهان من الأزرار الأربعة في الأسفل.</li>
          <li>
            استعد 4 ثوانٍ، ثم اضغط على الطعام الذي تتوقع فوزه خلال 15 ثانية. يمكنك
            الرهان على {MAX_BET_ITEMS} خانات كحد أقصى في الجولة.
          </li>
          <li>زر السلطة يراهن على الفراولة والذرة والخس والعنب معًا.</li>
          <li>زر البيتزا يراهن على الدجاج والأخطبوط والسمك واللحم معًا.</li>
          <li>
            عند تفعيل مجموعة كاملة لا يمكن تفعيل المجموعة الأخرى، ويُسمح بخانتين فقط منها.
          </li>
          <li>
            عندما يصل العدّاد إلى صفر تدور العجلة {SPIN_SECONDS} ثوانٍ وتتوقف على طعام واحد، ثم تظهر
            النتيجة {RESULT_SECONDS} ثوانٍ.
          </li>
          <li>إذا فاز طعامك تحصل على رهانك مضروبًا في الرقم المكتوب بجانبه.</li>
          <li>زر «رهان مكرر» يعيد رهانات جولتك السابقة.</li>
        </ol>
        <p className="mt-3 rounded-xl bg-fw-cream-deep p-3 text-sm font-bold">
          العملات تخص محفظة حسابك في VOX ROYALE، ويتم التحقق من الرصيد وتسوية كل جولة على الخادم.
        </p>
      </GameModal>

      <GameModal
        open={panel === "history"}
        onOpenChange={(open) => setPanel(open ? "history" : null)}
        title="تاريخي الخاص بي"
      >
        <RecordList records={state.records} empty="لم تراهن في أي جولة بعد." />
      </GameModal>

      <GameModal
        open={panel === "table"}
        onOpenChange={(open) => setPanel(open ? "table" : null)}
        title="ترتيب اليوم"
      >
        <PlayerRanking top={top} />
      </GameModal>
    </main>
  );
}

function PlayerRanking({ top }: { top: TopPlayer[] }) {
  if (top.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-6">
        <img src={ART.crown} alt="" className="w-20" />
        <p className="text-center font-bold text-fw-wood-deep">
          لا يوجد فائزون اليوم بعد. كن أول من يربح!
        </p>
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center gap-2 px-2 pb-1 text-xs font-bold text-fw-wood-deep">
        <span className="w-9 text-center">الترتيب</span>
        <span className="flex-1 text-right">اسم اللاعب</span>
        <span>النقاط</span>
      </div>
      <ol className="space-y-1.5" data-testid="ranking">
        {top.map((entry, index) => {
          const medal = MEDAL_ART[index];
          return (
            <li
              key={index}
              className={`flex items-center gap-2 rounded-xl border-2 px-2 py-1 ${
                RANK_STYLE[index] ?? "border-fw-cream-deep bg-fw-cream-deep/60"
              }`}
            >
              {medal ? (
                <img
                  src={medal}
                  alt={`المركز ${index + 1}`}
                  className="h-10 w-9 shrink-0 object-contain"
                />
              ) : (
                <span className="flex h-10 w-9 shrink-0 items-center justify-center font-fw-display text-lg leading-none">
                  {index + 1}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-right text-sm font-bold">
                {entry.name}
                {entry.isMe ? " (أنت)" : ""}
              </span>
              <span className="flex items-center gap-1 font-fw-display text-lg" dir="ltr">
                <img src={ART.coin} alt="" className="size-5" />
                {formatCoins(entry.total)}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function RecordList({ records, empty }: { records: RoundRecord[]; empty: string }) {
  if (records.length === 0) {
    return <p className="py-8 text-center font-bold text-fw-wood-deep">{empty}</p>;
  }
  return (
    <table className="w-full border-separate border-spacing-y-1.5 text-sm">
      <thead>
        <tr className="text-xs text-fw-wood-deep">
          <th className="px-2 text-right font-bold">الجولة</th>
          <th className="px-2 font-bold">النتيجة</th>
          <th className="px-2 text-left font-bold">الرهان</th>
          <th className="px-2 text-left font-bold">الربح</th>
        </tr>
      </thead>
      <tbody>
        {records.map((record, index) => (
          <tr key={`${record.round}-${index}`} className="bg-fw-cream-deep/70">
            <td className="rounded-r-xl px-2 py-1.5 font-fw-display text-base">
              {record.round}
            </td>
            <td className="px-2 py-1">
              <img
                src={FOOD_ART[record.outcome]}
                alt={FOOD_NAME[record.outcome]}
                className="mx-auto size-8 object-contain"
              />
            </td>
            <td className="px-2 text-left font-fw-display text-base" dir="ltr">
              {formatCoins(record.staked)}
            </td>
            <td
              className={`rounded-l-xl px-2 text-left font-fw-display text-base ${
                record.won > 0 ? "text-fw-leaf-deep" : "text-fw-panel"
              }`}
              dir="ltr"
            >
              {formatCoins(record.won)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
