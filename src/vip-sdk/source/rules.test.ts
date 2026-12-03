import { describe, expect, it } from "vitest";
import { hasPrivilege, privilegeMinLevel } from "./catalog";
import { applyPurchase, daysLeft, purchaseKind } from "./rules";

const now = new Date("2026-12-03T00:00:00.000Z");
const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

describe("VIP purchase rules", () => {
  it("buying VIP1 costs 800,000 coins and lasts 30 days", () => {
    expect(applyPurchase({ balance: 1_000_000, vip: null }, 1, now)).toEqual({
      ok: true, kind: "buy", balance: 200_000, vip: { level: 1, expiresAt: inDays(30) },
    });
  });
  it("buying VIP6 costs 30,000,000 coins", () => {
    const result = applyPurchase({ balance: 30_000_000, vip: null }, 6, now);
    expect(result).toMatchObject({ ok: true, balance: 0 });
  });
  it("refuses a purchase the balance cannot cover and charges nothing", () => {
    expect(applyPurchase({ balance: 1_500_000, vip: null }, 2, now)).toEqual({ ok: false, reason: "insufficient_balance", missing: 500_000 });
  });
  it("renewing the same level adds 30 days to the remaining time", () => {
    const result = applyPurchase({ balance: 5_000_000, vip: { level: 3, expiresAt: inDays(10) } }, 3, now);
    expect(result).toMatchObject({ ok: true, kind: "renew", vip: { level: 3, expiresAt: inDays(40) } });
  });
  it("upgrading starts the higher level for 30 days from now", () => {
    const result = applyPurchase({ balance: 20_000_000, vip: { level: 2, expiresAt: inDays(10) } }, 5, now);
    expect(result).toMatchObject({ ok: true, kind: "upgrade", balance: 2_000_000, vip: { level: 5, expiresAt: inDays(30) } });
  });
  it("refuses a lower level while a higher one is active", () => {
    expect(applyPurchase({ balance: 99_000_000, vip: { level: 4, expiresAt: inDays(5) } }, 2, now)).toEqual({ ok: false, reason: "lower_level" });
  });
  it("treats an expired membership as no membership", () => {
    const expired = { level: 6, expiresAt: inDays(-1) };
    expect(purchaseKind(expired, 1, now)).toBe("buy");
    expect(daysLeft(expired, now)).toBe(0);
  });
});

describe("VIP privileges", () => {
  it("unlocks anti-ban only at VIP6 and the birthday gift from VIP1", () => {
    expect(privilegeMinLevel("anti_ban")).toBe(6);
    expect(hasPrivilege(5, "anti_ban")).toBe(false);
    expect(hasPrivilege(1, "birthday_gift")).toBe(true);
  });
  it("gives non-members no privileges", () => {
    expect(hasPrivilege(0, "frame")).toBe(false);
  });
  it("unlocks kick guard from VIP4", () => {
    expect(hasPrivilege(3, "kick_guard")).toBe(false);
    expect(hasPrivilege(4, "kick_guard")).toBe(true);
  });
});
