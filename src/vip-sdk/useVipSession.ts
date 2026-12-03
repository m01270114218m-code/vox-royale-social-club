import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { PurchaseResponse, VipSession } from "./types";

export function useVipSession() {
  const [session, setSession] = useState<VipSession | null>(null);
  const [failed, setFailed] = useState(false);
  const [tiers, setTiers] = useState<Record<string, Record<string, unknown>>>({});
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error("not_authenticated");
      const { data: row, error } = await supabase.from("profiles").select("*").eq("id", auth.user.id).single();
      if (error || !row) throw error ?? new Error("profile_not_found");
      const p = row as typeof row & { display_name?: string | null; username?: string | null; avatar?: string | null };
      const { data: setting } = await supabase.from("app_settings").select("value").eq("key", "vip_tiers").maybeSingle();
      const settingValue = setting?.value && typeof setting.value === "object" && !Array.isArray(setting.value) ? setting.value as Record<string, unknown> : {};
      const tierValue = settingValue["tiers"] && typeof settingValue["tiers"] === "object" && !Array.isArray(settingValue["tiers"]) ? settingValue["tiers"] as Record<string, Record<string, unknown>> : {};
      setTiers(tierValue);
      const expiresAt = p.vip_until;
      const vip = Number(p.vip) > 0 && expiresAt && Date.parse(expiresAt) > Date.now()
        ? { level: Math.min(6, Number(p.vip)), expiresAt }
        : null;
      setSession({
        user: {
          id: p.id,
          name: p.display_name?.trim() || p.name?.trim() || p.username?.trim() || "عضو",
          displayId: p.special_id ? String(p.special_id) : null,
          avatarUrl: p.avatar_url || p.avatar || null,
        },
        balance: Number(p.coins ?? 0),
        vip,
      });
    } catch (error) {
      console.error("[VIP] session load failed", error);
      setFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const purchase = useCallback(async (level: number): Promise<PurchaseResponse> => {
    try {
      const { data, error } = await (supabase as any).rpc("purchase_vip", { p_level: level });
      if (error) {
        const message = String(error.message ?? "").toLowerCase();
        if (message.includes("رصيد") || message.includes("insufficient")) return { ok: false, reason: "insufficient_balance" };
        if (message.includes("أقل") || message.includes("lower")) return { ok: false, reason: "lower_level" };
        return { ok: false, reason: "error" };
      }
      const result = data as { ok?: boolean; kind?: "buy" | "renew" | "upgrade"; balance?: number; vip?: { level: number; expiresAt: string } };
      if (!result?.ok || !result.vip || typeof result.balance !== "number") return { ok: false, reason: "error" };
      const success = { ok: true as const, kind: result.kind ?? "buy", balance: result.balance, vip: result.vip };
      setSession(current => current ? { ...current, balance: success.balance, vip: success.vip } : current);
      return success;
    } catch {
      return { ok: false, reason: "error" };
    }
  }, []);

  const close = useCallback(() => { window.history.back(); return true; }, []);
  const openRecharge = useCallback(() => { void navigate({ to: "/wallet" }); return true; }, [navigate]);
  return { session, mode: "supabase" as const, failed, purchase, close, openRecharge, tiers };
}
