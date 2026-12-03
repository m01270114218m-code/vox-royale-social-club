export type VipUser = { id: string; name: string; displayId: string | null; avatarUrl: string | null };
export type VipSession = { user: VipUser; balance: number; vip: import("./rules").VipMembership | null };
export type PurchaseResponse = import("./rules").PurchaseOutcome | { ok: false; reason: "error" };
export type VipBackendMode = "supabase";
