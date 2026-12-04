import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization");
  if (!url || !anon || !service || !authorization?.startsWith("Bearer ")) return new Response(JSON.stringify({ error: "Missing configuration or authentication" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });
  const { data: isAdmin, error: roleError } = await userClient.rpc("is_app_admin");
  if (roleError || isAdmin !== true) return new Response(JSON.stringify({ error: "Application administrator only" }), { status: 403, headers: { ...cors, "Content-Type": "application/json" } });
  const adminClient = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await adminClient.storage.updateBucket("app-assets", { fileSizeLimit: 104857600, allowedMimeTypes: null });
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  return new Response(JSON.stringify({ ok: true, bucket: "app-assets", maxFileSizeBytes: 104857600, allowedMimeTypes: null, data }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
});