import { useCallback, useEffect, useRef, useState } from "react";
import { createVipBackend } from "./backends";
import type { PurchaseResponse, VipBackend, VipBackendMode, VipSession } from "./types";

/** Loads the member from the connected app or server and exposes purchase, close and top-up actions. */
export function useVipSession() {
  const backend = useRef<VipBackend | null>(null);
  const [session, setSession] = useState<VipSession | null>(null);
  const [mode, setMode] = useState<VipBackendMode | null>(null);
  const [failed, setFailed] = useState(false);

  // The backend depends on window (WebView bridge, URL token), so it can only be created after mount.
  useEffect(() => {
    let cancelled = false;
    const created = createVipBackend();
    backend.current = created;
    setMode(created.mode);
    created.getSession().then(
      (loaded) => { if (!cancelled) setSession(loaded); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, []);

  const purchase = useCallback(async (level: number): Promise<PurchaseResponse> => {
    if (!backend.current) return { ok: false, reason: "error" };
    const result = await backend.current.purchase(level);
    if (result.ok) setSession((current) => (current ? { ...current, balance: result.balance, vip: result.vip } : current));
    return result;
  }, []);

  const close = useCallback(() => backend.current?.close() ?? false, []);
  const openRecharge = useCallback(() => backend.current?.openRecharge() ?? false, []);

  return { session, mode, failed, purchase, close, openRecharge };
}
