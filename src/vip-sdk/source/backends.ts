// Where the screen gets the member's data and sends purchases. Browser-only.
//   1. bridge — the screen runs inside the app's WebView and talks to native code (see bridge.ts).
//   2. http   — VITE_VIP_API_URL is set; the screen calls the server directly with the token from ?token=...
//   3. demo   — nothing connected; in-memory sample data so the design can be previewed.
import { z } from "zod";
import { applyPurchase, type Wallet } from "./rules";
import { detectHost, hostNotify, hostRequest, type HostKind } from "./bridge";
import type { PurchaseResponse, VipBackend, VipSession } from "./types";

const membershipSchema = z.object({ level: z.number().int().min(1).max(6), expiresAt: z.string().min(1) });
const sessionSchema = z.object({
  user: z.object({
    id: z.union([z.string(), z.number()]).transform(String),
    name: z.string().min(1).max(60),
    displayId: z.union([z.string(), z.number()]).transform(String).nullish().transform((v) => v ?? null),
    avatarUrl: z.string().url().nullish().transform((v) => v ?? null),
  }),
  balance: z.number().finite().min(0),
  vip: membershipSchema.nullish().transform((v) => v ?? null),
});
const purchaseSchema = z.union([
  z.object({ ok: z.literal(true), kind: z.enum(["buy", "renew", "upgrade"]), balance: z.number().finite().min(0), vip: membershipSchema }),
  z.object({ ok: z.literal(false), reason: z.enum(["insufficient_balance", "lower_level", "unknown_level", "error"]), missing: z.number().optional() }),
]);

function parsePurchase(raw: unknown): PurchaseResponse {
  const parsed = purchaseSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "error" };
  const value = parsed.data;
  if (value.ok) return value;
  if (value.reason === "insufficient_balance" && value.missing !== undefined) return { ok: false, reason: value.reason, missing: value.missing };
  return { ok: false, reason: value.reason };
}

function bridgeBackend(host: HostKind): VipBackend {
  return {
    mode: "bridge",
    getSession: async () => sessionSchema.parse(await hostRequest(host, "getSession")),
    purchase: async (level) => {
      try { return parsePurchase(await hostRequest(host, "purchase", { level })); } catch { return { ok: false, reason: "error" }; }
    },
    close: () => { hostNotify(host, "close"); return true; },
    openRecharge: () => { hostNotify(host, "openRecharge"); return true; },
  };
}

function httpBackend(baseUrl: string, token: string | null): VipBackend {
  const call = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    return (await response.json()) as unknown;
  };
  return {
    mode: "http",
    getSession: async () => sessionSchema.parse(await call("/vip/me")),
    purchase: async (level) => {
      try { return parsePurchase(await call("/vip/purchase", { method: "POST", body: JSON.stringify({ level }) })); } catch { return { ok: false, reason: "error" }; }
    },
    close: () => false,
    openRecharge: () => false,
  };
}

/** Sample member used only when no app or server is connected. */
export const DEMO_SESSION: VipSession = {
  user: { id: "demo", name: "محمد", displayId: null, avatarUrl: null },
  balance: 50_000_000,
  vip: null,
};

function demoBackend(): VipBackend {
  let wallet: Wallet = { balance: DEMO_SESSION.balance, vip: DEMO_SESSION.vip };
  return {
    mode: "demo",
    getSession: async () => ({ user: DEMO_SESSION.user, ...wallet }),
    purchase: async (level) => {
      const outcome = applyPurchase(wallet, level, new Date());
      if (outcome.ok) wallet = { balance: outcome.balance, vip: outcome.vip };
      return outcome;
    },
    close: () => false,
    openRecharge: () => false,
  };
}

export function createVipBackend(): VipBackend {
  const host = detectHost();
  if (host) return bridgeBackend(host);
  const apiUrl: unknown = import.meta.env["VITE_VIP_API_URL"];
  if (typeof apiUrl === "string" && apiUrl.length > 0) {
    return httpBackend(apiUrl, new URLSearchParams(window.location.search).get("token"));
  }
  return demoBackend();
}
