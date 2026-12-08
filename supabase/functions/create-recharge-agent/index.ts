import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return reply(500, { error: "Server configuration is incomplete" });

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return reply(401, { error: "Authentication required" });

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await caller.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "Invalid session" });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: roles, error: roleError } = await admin
    .from("user_roles").select("role").eq("user_id", authData.user.id);
  if (roleError) return reply(500, { error: roleError.message });
  if (!(roles || []).some((row: { role: string }) => row.role === "admin")) {
    return reply(403, { error: "Admin permission required" });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: "Invalid JSON body" }); }

  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const password = String(body.password || "");
  const displayName = String(body.display_name || "").trim();
  const agentNumber = String(body.agent_number || "").trim().toUpperCase();
  const agencyId = body.agency_id ? String(body.agency_id) : null;
  const availableCoins = Math.max(0, Math.floor(Number(body.available_coins || 0)));
  const dailyLimit = Math.max(0, Math.floor(Number(body.daily_limit_coins || 0)));
  const monthlyLimit = Math.max(0, Math.floor(Number(body.monthly_limit_coins || 0)));
  const commission = Math.max(0, Math.min(100, Number(body.commission_percent || 0)));
  const contactPhone = String(body.contact_phone || phone).trim();
  const whatsappUrl = String(body.whatsapp_url || "").trim();
  const pageUrl = String(body.page_url || "").trim();

  if (!email && !phone) return reply(400, { error: "Enter an email address or phone number" });
  if (password.length < 8) return reply(400, { error: "Password must contain at least 8 characters" });
  if (!displayName || !agentNumber) return reply(400, { error: "Agent name and unique agent number are required" });

  if (agencyId) {
    const { data: agency, error: agencyError } = await admin
      .from("recharge_agencies").select("id,status,max_agents").eq("id", agencyId).maybeSingle();
    if (agencyError) return reply(500, { error: agencyError.message });
    if (!agency || agency.status !== "active") return reply(400, { error: "Selected recharge agency is not active" });
    const { count, error: countError } = await admin
      .from("recharge_agents").select("id", { count: "exact", head: true }).eq("agency_id", agencyId).eq("status", "active");
    if (countError) return reply(500, { error: countError.message });
    if ((count || 0) >= Number(agency.max_agents || 20)) return reply(400, { error: "Recharge agency agent limit reached" });
  }

  const createPayload: Record<string, unknown> = {
    password,
    user_metadata: { display_name: displayName, name: displayName, role: "recharge_agent" },
    app_metadata: { provisioned_by: authData.user.id },
  };
  if (email) { createPayload.email = email; createPayload.email_confirm = true; }
  if (phone) { createPayload.phone = phone; createPayload.phone_confirm = true; }

  const { data: created, error: createError } = await admin.auth.admin.createUser(createPayload as any);
  if (createError || !created.user) return reply(400, { error: createError?.message || "Unable to create login account" });

  try {
    const userId = created.user.id;
    const { error: roleInsertError } = await admin.from("user_roles")
      .upsert({ user_id: userId, role: "recharge_agent" }, { onConflict: "user_id,role" });
    if (roleInsertError) throw roleInsertError;

    const { data: agent, error: agentError } = await admin.from("recharge_agents").insert({
      user_id: userId,
      agent_number: agentNumber,
      display_name: displayName,
      contact_phone: contactPhone,
      whatsapp_url: whatsappUrl,
      page_url: pageUrl,
      available_coins: availableCoins,
      daily_limit_coins: dailyLimit,
      monthly_limit_coins: monthlyLimit,
      commission_percent: commission,
      agency_id: agencyId,
      status: "active",
      can_recharge: true,
      visible_in_wallet: true,
      created_by: authData.user.id,
    }).select("id,agent_number,user_id").single();
    if (agentError) throw agentError;

    return reply(200, {
      ok: true,
      user_id: userId,
      agent_id: agent.id,
      agent_number: agent.agent_number,
      login_email: email || null,
      login_phone: phone || null,
    });
  } catch (error) {
    await admin.auth.admin.deleteUser(created.user.id);
    return reply(400, { error: error instanceof Error ? error.message : "Unable to provision recharge agent" });
  }
});
