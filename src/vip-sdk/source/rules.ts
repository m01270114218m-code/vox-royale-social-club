// Purchase rules. Pure functions: the server must run these (never trust the client), the screen uses them for labels.
import { VIP_PERIOD_DAYS, vipLevelInfo } from "./catalog";

export type VipMembership = { level: number; expiresAt: string };
export type Wallet = { balance: number; vip: VipMembership | null };
export type PurchaseKind = "buy" | "renew" | "upgrade";
export type PurchaseFailure = "insufficient_balance" | "lower_level" | "unknown_level";
export type PurchaseOutcome =
  | { ok: true; kind: PurchaseKind; balance: number; vip: VipMembership }
  | { ok: false; reason: PurchaseFailure; missing?: number };

const DAY_MS = 86_400_000;

/** The membership if it has not expired yet, otherwise null. */
export function activeVip(vip: VipMembership | null, now: Date): VipMembership | null {
  if (!vip) return null;
  return new Date(vip.expiresAt).getTime() > now.getTime() ? vip : null;
}

export function daysLeft(vip: VipMembership | null, now: Date): number {
  const active = activeVip(vip, now);
  return active ? Math.ceil((new Date(active.expiresAt).getTime() - now.getTime()) / DAY_MS) : 0;
}

/** What buying `level` would be for this member; "blocked" when a higher level is still active. */
export function purchaseKind(vip: VipMembership | null, level: number, now: Date): PurchaseKind | "blocked" {
  const active = activeVip(vip, now);
  if (!active) return "buy";
  if (level === active.level) return "renew";
  return level > active.level ? "upgrade" : "blocked";
}

/**
 * Buy: 30 days from now. Renew (same level): 30 days added to the current expiry.
 * Upgrade (higher level): new level for 30 days from now, full price. Lower level while a higher one is active: refused.
 */
export function applyPurchase(wallet: Wallet, level: number, now: Date): PurchaseOutcome {
  const info = vipLevelInfo(level);
  if (!info) return { ok: false, reason: "unknown_level" };
  const kind = purchaseKind(wallet.vip, level, now);
  if (kind === "blocked") return { ok: false, reason: "lower_level" };
  if (wallet.balance < info.price) return { ok: false, reason: "insufficient_balance", missing: info.price - wallet.balance };
  const active = activeVip(wallet.vip, now);
  const start = kind === "renew" && active ? new Date(active.expiresAt).getTime() : now.getTime();
  return {
    ok: true,
    kind,
    balance: wallet.balance - info.price,
    vip: { level, expiresAt: new Date(start + VIP_PERIOD_DAYS * DAY_MS).toISOString() },
  };
}
