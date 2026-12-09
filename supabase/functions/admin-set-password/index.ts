import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!url || !anonKey || !serviceKey) return json({ error: "خدمة تغيير كلمة المرور غير مهيأة" }, 500);
    if (!token) return json({ error: "يجب تسجيل الدخول بحساب إداري" }, 401);

    const callerClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
    if (callerError || !callerData.user) return json({ error: "يجب تسجيل الدخول بحساب إداري" }, 401);

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: role, error: roleError } = await admin.from("user_roles")
      .select("role").eq("user_id", callerData.user.id).eq("role", "admin").maybeSingle();
    if (roleError) throw roleError;
    if (!role) return json({ error: "ليس لديك صلاحية تغيير كلمات المرور" }, 403);

    const body = await req.json();
    const userId = String(body?.userId ?? "").trim();
    const password = String(body?.password ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "معرّف المستخدم غير صحيح" }, 400);
    if (password.length < 8 || password.length > 128) return json({ error: "كلمة المرور يجب أن تكون من 8 إلى 128 حرفًا" }, 400);

    const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password });
    if (updateError) return json({ error: updateError.message }, 400);
    return json({ success: true, message: "تم تحديث كلمة مرور الحساب" });
  } catch (error) {
    console.error("[admin-set-password]", error);
    return json({ error: error instanceof Error ? error.message : "تعذر تغيير كلمة المرور" }, 500);
  }
});
