// Pure game rules: no React, no browser APIs.

export const ITEM_IDS = [
  "chicken",
  "octopus",
  "fish",
  "meat",
  "grapes",
  "lettuce",
  "corn",
  "strawberry",
] as const;

export type ItemId = (typeof ITEM_IDS)[number];
export type GroupId = "salad" | "pizza";
/** The wheel always stops on one of its eight foods. */
export type OutcomeId = ItemId;
/** What a player can tap to bet: one food, or a group button that covers its four foods. */
export type BetTarget = ItemId | GroupId;
export type Bets = Partial<Record<ItemId, number>>;

/** How many times the stake a winning item pays back. */
export const MULTIPLIER: Record<ItemId, number> = {
  chicken: 45,
  octopus: 25,
  fish: 15,
  meat: 10,
  grapes: 5,
  lettuce: 5,
  corn: 5,
  strawberry: 5,
};

/** The salad button bets on every fruit and vegetable; the pizza button on every meat. */
export const GROUP_ITEMS: Record<GroupId, readonly ItemId[]> = {
  salad: ["grapes", "lettuce", "corn", "strawberry"],
  pizza: ["chicken", "octopus", "fish", "meat"],
};

/** Normal-result weights out of 10,000. The x45 result is server-scheduled once per hour. */
export const WEIGHTS: Record<ItemId, number> = {
  chicken: 0,
  octopus: 50,
  fish: 250,
  meat: 700,
  grapes: 2_250,
  lettuce: 2_250,
  corn: 2_250,
  strawberry: 2_250,
};

/** A player may bet on at most this many of the eight foods in one round. */
export const MAX_BET_ITEMS = 6;
/** Server-side hard cap; the UI must stop a round before this amount. */
export const MAX_ROUND_STAKE = 20_000_000;

export const CHIPS = [1_000, 5_000, 20_000, 100_000] as const;
export const PREPARE_SECONDS = 4;
export const BET_SECONDS = 15;
/** After betting closes the wheel spins for this long, then the result stays up this long. */
export const SPIN_SECONDS = 3;
export const RESULT_SECONDS = 5;
export const STARTING_BALANCE = 500_000;
export const FREE_COINS = 100_000;

export function isGroup(target: BetTarget): target is GroupId {
  return target === "salad" || target === "pizza";
}

export function isItem(value: unknown): value is ItemId {
  return typeof value === "string" && (ITEM_IDS as readonly string[]).includes(value);
}

/** The foods a tap bets on. */
export function targetItems(target: BetTarget): readonly ItemId[] {
  return isGroup(target) ? GROUP_ITEMS[target] : [target];
}

export function betItems(bets: Bets): ItemId[] {
  return ITEM_IDS.filter((id) => (bets[id] ?? 0) > 0);
}

/** A group is on once all four of its foods carry a bet. */
export function activeGroup(bets: Bets): GroupId | null {
  for (const group of ["salad", "pizza"] as const) {
    if (GROUP_ITEMS[group].every((id) => (bets[id] ?? 0) > 0)) return group;
  }
  return null;
}

export type BetBlock = "group" | "max" | "balance" | "round_limit";

/** Why a tap cannot be added to the round's bets, or null when it can. */
export function betBlock(
  bets: Bets,
  target: BetTarget,
  chip: number,
  balance: number,
): BetBlock | null {
  const items = targetItems(target);
  const chosen = betItems(bets);
  const added = items.filter((id) => !chosen.includes(id));
  const active = activeGroup(bets);
  if (active && added.length > 0) {
    // With one group on, the other group button is off and only two of its foods may be picked.
    const otherChosen = chosen.length - GROUP_ITEMS[active].length;
    if (isGroup(target) || otherChosen >= MAX_BET_ITEMS - GROUP_ITEMS[active].length) {
      return "group";
    }
  }
  if (chosen.length + added.length > MAX_BET_ITEMS) return "max";
  if (totalStaked(bets) + chip * items.length > MAX_ROUND_STAKE) return "round_limit";
  if (balance < chip * items.length) return "balance";
  return null;
}

/** The bets after one chip is put on each food the tap covers. */
export function addBet(bets: Bets, target: BetTarget, chip: number): Bets {
  const next: Bets = { ...bets };
  for (const id of targetItems(target)) next[id] = (next[id] ?? 0) + chip;
  return next;
}

/** Picks the round result from a random number in [0, 1). */
export function pickOutcome(random: number, previous?: OutcomeId | null): OutcomeId {
  // Avoid a repeated result in consecutive free/demo rounds while preserving
  // the configured weighted distribution across the remaining outcomes.
  const total = ITEM_IDS.reduce((sum, id) => sum + (id === previous ? 0 : WEIGHTS[id]), 0);
  let cursor = Math.min(Math.max(random, 0), 0.999999) * total;
  for (const id of ITEM_IDS) {
    if (id === previous) continue;
    cursor -= WEIGHTS[id];
    if (cursor < 0) return id;
  }
  return ITEM_IDS.find(id => id !== previous && WEIGHTS[id] > 0) ?? "grapes";
}

export function totalStaked(bets: Bets): number {
  return ITEM_IDS.reduce((sum, id) => sum + (bets[id] ?? 0), 0);
}

/** Coins paid back for a round: the stake on the winning food times its multiplier. */
export function payout(bets: Bets, outcome: OutcomeId): number {
  return (bets[outcome] ?? 0) * MULTIPLIER[outcome];
}

/** The highlight path of the spin: two full laps, then on to the result. */
export function spinPath(outcome: OutcomeId, start: number): number[] {
  const count = ITEM_IDS.length;
  const target = ITEM_IDS.indexOf(outcome);
  const steps = count * 2 + ((target - start + count) % count);
  const path: number[] = [];
  for (let i = 1; i <= steps; i++) path.push((start + i) % count);
  return path;
}

/** When each step of the spin lights up, in ms: steady at first, slowing at the end, the last one at totalMs. */
export function spinDelays(steps: number, totalMs: number): number[] {
  const weights = Array.from({ length: steps }, (_, i) => {
    const remaining = steps - i;
    return remaining > 8 ? 1 : 1 + (9 - remaining) * 0.65;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  let passed = 0;
  return weights.map((weight, i) => {
    passed += weight;
    return i === steps - 1 ? totalMs : Math.round((passed / sum) * totalMs);
  });
}

export function formatCoins(value: number): string {
  const amount = Math.max(0, Number(value) || 0);
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(amount % 1_000_000_000 === 0 ? 0 : 1)}B`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(amount % 1_000_000 === 0 ? 0 : 1)}M`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(amount % 1_000 === 0 ? 0 : 1)}K`;
  return Math.round(amount).toLocaleString("en-US");
}

export function chipLabel(value: number): string {
  return `${value / 1000}K`;
}
