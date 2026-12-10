import type { PurchaseOutcome, VipMembership } from "./rules";

export type VipUser = {
  id: string;
  name: string;
  /** The public ID shown on the VIP card, e.g. "88886". */
  displayId: string | null;
  avatarUrl: string | null;
};

export type VipSession = { user: VipUser; balance: number; vip: VipMembership | null };

/** "error" = the host or server could not be reached or answered with something unusable. */
export type PurchaseResponse = PurchaseOutcome | { ok: false; reason: "error" };

export type VipBackendMode = "bridge" | "http" | "demo";

export interface VipBackend {
  mode: VipBackendMode;
  getSession(): Promise<VipSession>;
  purchase(level: number): Promise<PurchaseResponse>;
  /** Ask the host app to close the VIP screen. Returns false when there is no host to ask. */
  close(): boolean;
  /** Ask the host app to open its coin top-up screen. Returns false when there is no host to ask. */
  openRecharge(): boolean;
}
