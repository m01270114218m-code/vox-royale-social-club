// Reference server logic, framework-agnostic. Plug `VipStore` into your database and call the two
// handlers from your routes:  GET /vip/me  -> getMe(store, userId)   POST /vip/purchase -> purchaseVip(store, userId, level)
//
// SECURITY: userId must come from your verified login token on the server, never from the request body.
// The price is read from catalog.ts on the server; the client only sends the level.
import { hasPrivilege, type PrivilegeKey } from "../../src/vip-sdk/catalog";
import { activeVip, applyPurchase, type PurchaseOutcome, type VipMembership } from "../../src/vip-sdk/rules";

export type Member = { id: string; name: string; displayId: string | null; avatarUrl: string | null };

export interface VipStore {
  getMember(userId: string): Promise<Member>;
  /**
   * Run `work` inside ONE database transaction that has locked this user's wallet row
   * (SELECT ... FOR UPDATE), so two purchases cannot spend the same coins.
   */
  withLockedWallet<T>(userId: string, work: (tx: WalletTx) => Promise<T>): Promise<T>;
  readWallet(userId: string): Promise<{ balance: number; vip: VipMembership | null }>;
}

export interface WalletTx {
  read(): Promise<{ balance: number; vip: VipMembership | null }>;
  setBalance(balance: number): Promise<void>;
  setVip(vip: VipMembership): Promise<void>;
  recordPurchase(row: { level: number; kind: string; priceCoins: number; balanceAfter: number; expiresAt: string }): Promise<void>;
}

/** GET /vip/me — exactly the JSON the screen expects from getSession. */
export async function getMe(store: VipStore, userId: string) {
  const [user, wallet] = await Promise.all([store.getMember(userId), store.readWallet(userId)]);
  return { user, balance: wallet.balance, vip: activeVip(wallet.vip, new Date()) };
}

/** POST /vip/purchase { level } — exactly the JSON the screen expects from purchase. */
export async function purchaseVip(store: VipStore, userId: string, level: unknown): Promise<PurchaseOutcome> {
  if (typeof level !== "number" || !Number.isInteger(level)) return { ok: false, reason: "unknown_level" };
  return store.withLockedWallet(userId, async (tx) => {
    const wallet = await tx.read();
    const outcome = applyPurchase(wallet, level, new Date());
    if (!outcome.ok) return outcome;
    await tx.setBalance(outcome.balance);
    await tx.setVip(outcome.vip);
    await tx.recordPurchase({
      level, kind: outcome.kind, priceCoins: wallet.balance - outcome.balance,
      balanceAfter: outcome.balance, expiresAt: outcome.vip.expiresAt,
    });
    return outcome;
  });
}

/** Use on the server before allowing a privileged action (kick guard, rename, megaphone, ...). */
export async function memberHasPrivilege(store: VipStore, userId: string, key: PrivilegeKey): Promise<boolean> {
  const wallet = await store.readWallet(userId);
  return hasPrivilege(activeVip(wallet.vip, new Date())?.level ?? 0, key);
}
