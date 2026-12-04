import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { Chrome, ShieldCheck, KeyRound, Link2 } from "lucide-react";
import { ChevronLeft } from "lucide-react";
import { toast } from "@/components/app/toast";
import { SubHeader } from "@/components/app/AppShell";
import { meAsUser, setProfile, useProfile } from "@/components/app/profile";
import { setActiveRoom, signOut } from "@/components/app/session";
import { Avatar, Sheet, SpecialId } from "@/components/app/ui";
import { Toggle } from "@/components/app/centers";
import { icons, ui } from '@/components/app/data';
import { Button } from '@/components/ui/button';
import { useCloudState } from '@/components/app/cloud-state';
import { canAdmin } from '@/components/app/control-rules';
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "الإعدادات | الوحدة العربية" }, { name: "description", content: "الخصوصية والإشعارات وإدارة الحساب" }, { property: "og:title", content: "الإعدادات | الوحدة العربية" }, { property: "og:description", content: "الخصوصية والإشعارات وإدارة الحساب" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Settings,
});

function Row({ icon, label, value, onClick, danger, right }: { icon: string; label: string; value?: string; onClick?: () => void; danger?: boolean; right?: React.ReactNode }) {
  const content=<>
      <img src={icon} alt="" className="h-9 w-9 shrink-0 object-contain"/>
      <span className={`flex-1 text-[14px] font-semibold ${danger ? "text-destructive" : "text-navy"}`}>{label}</span>
      {value && <span className="text-[12px] text-muted-foreground">{value}</span>}
      {right ?? <ChevronLeft className="h-4 w-4 text-muted-foreground" />}
    </>;
  const cls='flex min-h-[56px] w-full items-center gap-3 px-1 text-start';
  return onClick?<Button variant="ghost" onClick={onClick} className={`${cls} h-auto whitespace-normal py-3`}>{content}</Button>:<div className={cls}>{content}</div>;
}

function Settings() {
  const p = useProfile();
  const cloudState = useCloudState();
  const admin = canAdmin(cloudState.roles);
  const user=meAsUser(p);
  const authUserId = cloudState.profile?.id ?? null;
  const nav = useNavigate();
  const [sheet, setSheet] = useState<"delete" | "privacy" | "about" | null>(null);
  const [confirm, setConfirm] = useState("");
  const [hideOnline, setHideOnline] = useState(false);
  const [privacySettings, setPrivacySettings] = useState<Record<string, unknown>>({});
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [hideOutsideEffects, setHideOutsideEffects] = useState(false);
  useEffect(() => { try { setHideOutsideEffects(localStorage.getItem(`vox-hide-outside-effects:${user.id}`) === "true"); } catch { setHideOutsideEffects(false); } }, [user.id]);
  useEffect(() => {
    if (!authUserId) { setPrivacySettings({}); return; }
    let alive = true;
    void (supabase as any).from("user_settings").select("settings").eq("user_id", authUserId).maybeSingle().then(({ data, error }: { data: { settings?: unknown } | null; error: { message: string } | null }) => {
      if (!alive) return;
      if (error) { console.warn("[settings] privacy settings unavailable", error.message); return; }
      setPrivacySettings(data?.settings && typeof data.settings === "object" && !Array.isArray(data.settings) ? data.settings as Record<string, unknown> : {});
    });
    return () => { alive = false; };
  }, [authUserId]);
  const vipLevel = Number(cloudState.profile?.vip ?? 0);
  const vipActive = vipLevel > 0 && !!cloudState.profile?.vip_until && Date.parse(cloudState.profile.vip_until) > Date.now();
  const vipRootRaw = cloudState.settings.find(row => row.key === "vip_tiers")?.value;
  const vipRoot = vipRootRaw && typeof vipRootRaw === "object" && !Array.isArray(vipRootRaw) ? vipRootRaw as Record<string, unknown> : {};
  const vipTiers = vipRoot["tiers"] && typeof vipRoot["tiers"] === "object" && !Array.isArray(vipRoot["tiers"]) ? vipRoot["tiers"] as Record<string, unknown> : {};
  const vipTier = vipTiers[String(vipLevel)] && typeof vipTiers[String(vipLevel)] === "object" && !Array.isArray(vipTiers[String(vipLevel)]) ? vipTiers[String(vipLevel)] as Record<string, unknown> : {};
  const vipPrivileges = vipTier["privileges"] && typeof vipTier["privileges"] === "object" && !Array.isArray(vipTier["privileges"]) ? vipTier["privileges"] as Record<string, unknown> : {};
  const canRejectStrangers = vipActive && vipPrivileges["block_stranger_calls"] === true;
  const canUseStealth = vipActive && vipPrivileges["stealth"] === true;
  const stealthUntil = typeof privacySettings["stealth_session_until"] === "string" ? String(privacySettings["stealth_session_until"]) : null;
  const stealthEnabled = privacySettings["stealth_session"] === true && (!stealthUntil || Date.parse(stealthUntil) > Date.now());
  const stealthDay = new Date().toISOString().slice(0, 10);
  const stealthUsedToday = privacySettings["stealth_session_day"] === stealthDay ? Math.max(0, Number(privacySettings["stealth_session_uses"] ?? 0)) : 0;
  const stealthDailyLimit = Math.max(1, Math.min(100, Number(vipTier["stealth_daily_limit"] ?? 1) || 1));
  const saveStealthSession = async (enabled: boolean) => {
    if (savingPrivacy || !authUserId) return;
    setSavingPrivacy(true);
    try {
      const { data, error } = await (supabase as any).rpc(enabled ? "start_stealth_session" : "stop_stealth_session");
      if (error) throw new Error(error.message);
      if (enabled) {
        const result = data as { duration_minutes?: number; used_today?: number; daily_limit?: number; expires_at?: string };
        const next = { ...privacySettings, stealth_session: true, stealth_session_until: result.expires_at ?? new Date(Date.now() + Math.max(1, Number(result.duration_minutes ?? 60)) * 60000).toISOString(), stealth_session_day: stealthDay, stealth_session_uses: Number(result.used_today ?? stealthUsedToday + 1) };
        setPrivacySettings(next);
        toast("تم تفعيل الجلسة الغامضة · المتبقي اليوم " + Math.max(0, Number(result.daily_limit ?? stealthDailyLimit) - Number(result.used_today ?? stealthUsedToday + 1)));
      } else {
        setPrivacySettings({ ...privacySettings, stealth_session: false, stealth_session_until: null });
        toast("تم إيقاف الجلسة الغامضة");
      }
    } catch (error) { toast(error instanceof Error ? error.message : "تعذّر حفظ إعداد الجلسة الغامضة"); }
    finally { setSavingPrivacy(false); }
  };
  const savePrivacySetting = async (key: string, value: boolean) => {
    if (savingPrivacy || !authUserId) return;
    setSavingPrivacy(true);
    const next = { ...privacySettings, [key]: value };
    try {
      const { error } = await (supabase as any).from("user_settings").upsert({ user_id: authUserId, settings: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) throw new Error(error.message);
      setPrivacySettings(next);
      toast(value ? "تم تفعيل إعداد الخصوصية" : "تم إيقاف إعداد الخصوصية");
    } catch (error) { toast(error instanceof Error ? error.message : "تعذّر حفظ إعداد الخصوصية"); }
    finally { setSavingPrivacy(false); }
  };
  const [accountEmail, setAccountEmail] = useState("");
  const [googleLinked, setGoogleLinked] = useState(false);
  const [passwordReady, setPasswordReady] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const refreshAccount = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return;
    const identities = data.user.identities ?? [];
    const providers = (data.user.app_metadata?.providers ?? []) as string[];
    setAccountEmail(data.user.email ?? "");
    setGoogleLinked(identities.some(identity => identity.provider === "google"));
    setPasswordReady(identities.some(identity => identity.provider === "email") || providers.includes("email"));
  };
  useEffect(() => {
    void refreshAccount();
    const { data } = supabase.auth.onAuthStateChange(() => { window.setTimeout(() => void refreshAccount(), 0); });
    const onVisible = () => { if (document.visibilityState === "visible") void refreshAccount(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refreshAccount);
    return () => { data.subscription.unsubscribe(); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", refreshAccount); };
  }, []);
  const linkGoogle = async () => {
    if (googleLinked || linkingGoogle) return;
    setLinkingGoogle(true);
    try {
      const native = Capacitor.isNativePlatform();
      const redirectTo = native ? "com.sadachat.app://login-callback" : window.location.origin;
      localStorage.setItem("vox-google-link-email-v1", JSON.stringify({ email: accountEmail.trim().toLowerCase(), at: Date.now() }));
      const { data, error } = await supabase.auth.linkIdentity({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;
      if (!data.url) throw new Error("لم يتم إنشاء رابط ربط Google");
      if (native) await Browser.open({ url: data.url });
      else window.location.assign(data.url);
    } catch (error) {
      localStorage.removeItem("vox-google-link-email-v1");
      console.error("[Settings] Google identity linking failed", error);
      const detail = error instanceof Error ? error.message : "";
      toast(/manual linking is disabled/i.test(detail)
        ? "ربط Google بحساب موجود غير مفعّل في Supabase. يلزم تفعيل Allow manual linking من Authentication ثم General Configuration."
        : detail || "تعذر ربط حساب Google");
    } finally { setLinkingGoogle(false); }
  };
  const saveEmailPassword = async () => {
    if (!googleLinked) { toast("اربط حساب Google أولاً"); return; }
    if (newPassword.length < 8) { toast("كلمة المرور يجب ألا تقل عن 8 أحرف"); return; }
    if (passwordReady && !oldPassword) { toast("أدخل كلمة المرور القديمة أولاً"); return; }
    setSavingPassword(true);
    try {
      if (passwordReady) {
        const { error: verifyError } = await supabase.auth.signInWithPassword({ email: accountEmail, password: oldPassword });
        if (verifyError) throw new Error("كلمة المرور القديمة غير صحيحة");
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setOldPassword("");
      setNewPassword("");
      setPasswordReady(true);
      toast(passwordReady ? "تم تغيير كلمة المرور بنجاح" : "تم تعيين كلمة المرور لنفس حساب Google والبريد");
    } catch (error) {
      console.error("[Settings] password update failed", error);
      toast(error instanceof Error ? error.message : "تعذر حفظ كلمة المرور");
    } finally { setSavingPassword(false); }
  };
  const logout = () => { setActiveRoom(null); signOut(); void nav({ to: "/login", replace: true }); };
  const del = () => { toast('حذف الحساب الحقيقي غير متاح حاليًا؛ لم يتم حذف بياناتك'); };
  return (
    <div className="pb-8">
      <SubHeader title="الإعدادات" />
      <div className="space-y-3 px-3.5">
        <Link to="/me/edit" className="flex items-center gap-4 border-b border-border py-4"><Avatar img={user.avatar} frame={p.frame} size={54} className="m-2"/><div className="min-w-0 flex-1"><h1 className="user-name text-[17px] font-black text-navy">{user.name}</h1><SpecialId uid={user.uid} sid={user.sid}/></div><ChevronLeft className="h-4 w-4 shrink-0"/></Link>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <h2 className="flex items-center gap-2 text-[14px] font-black text-navy"><ShieldCheck className="h-4 w-4 text-emerald-600"/> أمان وربط الحساب</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">اربط حساب Google بنفس الحساب الحالي أولاً. بعد الربط يمكنك استخدام البريد نفسه وكلمة المرور للدخول إلى الحساب ذاته.</p>
          <div className="mt-3 rounded-xl bg-secondary px-3 py-2.5 text-[12px] font-semibold text-navy" dir="ltr">{accountEmail || "جارٍ التحقق من البريد..."}</div>
          {!googleLinked ? (
            <Button type="button" onClick={() => void linkGoogle()} disabled={linkingGoogle || !accountEmail} className="mt-3 h-11 w-full rounded-xl bg-white text-[#202124] hover:bg-white/90">
              <Chrome className="me-2 h-4 w-4"/> {linkingGoogle ? "جارٍ ربط Google..." : "ربط حساب Google"}
            </Button>
          ) : (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-[12px] font-bold text-emerald-700"><Link2 className="h-4 w-4"/> حساب Google مرتبط بنجاح</div>
          )}
          {googleLinked && <div className="mt-3 space-y-2.5">
            <div className="flex items-center gap-2 text-[12px] font-bold text-navy"><KeyRound className="h-4 w-4"/> {passwordReady ? "تغيير كلمة المرور" : "تعيين كلمة مرور للحساب"}</div>
            {passwordReady && <input aria-label="كلمة المرور القديمة" type="password" autoComplete="current-password" value={oldPassword} onChange={e => setOldPassword(e.target.value)} placeholder="كلمة المرور القديمة" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-navy" disabled={savingPassword}/>}
            <input aria-label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-navy" disabled={savingPassword}/>
            <Button type="button" onClick={() => void saveEmailPassword()} disabled={savingPassword || !accountEmail || newPassword.length < 8 || (passwordReady && !oldPassword)} className="h-11 w-full rounded-xl text-[13px] font-bold">{savingPassword ? "جارٍ الحفظ..." : passwordReady ? "تأكيد تغيير كلمة المرور" : "حفظ كلمة المرور"}</Button>
          </div>}
        </div>
        <div className="divide-y divide-border border-b border-border pb-3">
          <Row icon={icons.badge} label="الخصوصية" onClick={() => setSheet("privacy")} />
          <Row icon={ui.mail} label="الإشعارات" right={<Toggle label="الإشعارات" on={p.notify} onChange={(v) => { setProfile({ notify: v }); toast(v ? "تم تشغيل الإشعارات" : "تم إيقاف الإشعارات"); }} />} />
          <Row icon={icons.host} label="اللغة" value="العربية" onClick={() => toast("العربية هي اللغة الحالية")} />
        </div>
        <div className="divide-y divide-border border-b border-border pb-3">
          {admin && <Link to="/admin" className="block"><Row icon={icons.bd} label="لوحة التحكم" /></Link>}
          <Row icon={icons.hostAgent} label="الدعم والمساعدة" onClick={() => toast("تواصل مع إدارة التطبيق")} />
          <Row icon={icons.task} label="شروط الاستخدام وسياسة الخصوصية" onClick={() => setSheet("about")} />
          <Row icon={ui.castle} label="عن التطبيق" value="الإصدار 1.0.0" onClick={() => setSheet("about")} />
        </div>
        <div className="divide-y divide-border">
          <Row icon={icons.id} label="تسجيل الخروج" onClick={logout} right={<span />} />
          <Row icon={icons.host} label="حذف حسابي" danger onClick={() => setSheet("delete")} />
        </div>
      </div>

      <Sheet open={sheet === "privacy"} onClose={() => setSheet(null)} title="الخصوصية">
        <div className="px-4">
          <div className="flex items-center justify-between py-3"><span className="text-[14px] font-bold text-navy">إخفاء حالة الاتصال</span><Toggle label="إخفاء حالة الاتصال" on={hideOnline} onChange={setHideOnline} /></div>
          <div className="flex items-center justify-between py-3"><span className="text-[14px] font-bold text-navy">إخفاء التأثيرات خارج الغرف</span><Toggle label="إخفاء التأثيرات خارج الغرف" on={hideOutsideEffects} onChange={v => { setHideOutsideEffects(v); try { localStorage.setItem(`vox-hide-outside-effects:${user.id}`, String(v)); } catch { /* storage may be unavailable */ } }} /></div>
          <div className="flex items-center justify-between py-3"><span className="text-[14px] font-bold text-navy">قائمة الحظر</span><span className="text-[12px] text-muted-foreground">فارغة</span></div>
          {canRejectStrangers && <div className="flex items-center justify-between gap-3 py-3"><span className="text-[14px] font-bold text-navy">رفض الرسائل من الآخرين</span><Toggle label="رفض الرسائل من الآخرين" on={privacySettings["reject_stranger_messages"] === true} onChange={v => void savePrivacySetting("reject_stranger_messages", v)} /></div>}
          {!canRejectStrangers && vipActive && <p className="py-2 text-[10.5px] text-muted-foreground">ميزة رفض رسائل الغرباء غير مفعّلة لهذا المستوى من VIP.</p>}
          {canUseStealth && <div className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><span className="block text-[14px] font-bold text-navy">الجلسة الغامضة</span><span className="text-[10px] text-muted-foreground">تخفي وجودك عن الأعضاء ومشرفي الغرف، ولا يراك إلا مسؤول التطبيق. تتوقف تلقائيًا عند الكتابة أو الصعود للمايك.</span><span className="mt-1 block text-[10px] font-bold text-primary">المدة: {Math.max(1, Number(vipTier["stealth_duration_minutes"] ?? 60))} دقيقة · الفرص اليوم: {stealthUsedToday}/{stealthDailyLimit}</span></div><Toggle label="الجلسة الغامضة" on={stealthEnabled} onChange={v => void saveStealthSession(v)} /></div>}
        </div>
      </Sheet>

      <Sheet open={sheet === "about"} onClose={() => setSheet(null)} title="الوحدة العربية">
        <p className="px-4 text-[12.5px] leading-relaxed text-muted-foreground">الوحدة العربية: غرف دردشة صوتية عربية. باستخدامك التطبيق فأنت توافق على الالتزام بقواعد المجتمع وعدم نشر أي محتوى مسيء. الإصدار 1.0.0</p>
      </Sheet>

      <Sheet open={sheet === "delete"} onClose={() => { setSheet(null); setConfirm(""); }} title="حذف حسابي">
        <div className="space-y-3 px-4">
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">سيتم حذف رصيدك وزيناتك ومتابعاتك وكل بياناتك نهائياً ولا يمكن استرجاعها. اكتب <b className="text-destructive">حذف</b> للتأكيد.</p>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="حذف" className="h-11 w-full rounded-xl bg-secondary px-3 text-center text-[15px] text-navy outline-none ring-1 ring-border" />
          <button disabled={confirm.trim() !== "حذف"} onClick={del} className="press h-11 w-full rounded-full bg-destructive text-[14px] font-black text-destructive-foreground disabled:opacity-40">حذف الحساب نهائياً</button>
        </div>
      </Sheet>
    </div>
  );
}
