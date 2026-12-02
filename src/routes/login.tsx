import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Chrome } from "lucide-react";
import { signIn } from "@/components/app/session";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/app/session";
import { toast } from "@/components/app/toast";
import { loginMedia, ui, brandLogo, appName } from "@/components/app/data";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "تسجيل الدخول | الوحدة العربية" }, { name: "description", content: "سجّل دخولك إلى الوحدة العربية وانضم لغرف الدردشة الصوتية" }, { property: "og:title", content: "تسجيل الدخول | الوحدة العربية" }, { property: "og:description", content: "سجّل دخولك إلى الوحدة العربية وانضم لغرف الدردشة الصوتية" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Login,
});

function deviceIdentity() {
  const key = "sada-chat-device-v1";
  let value = localStorage.getItem(key);
  if (!value) {
    value = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `sada-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(key, value);
  }
  return value;
}

function Login() {
  const nav = useNavigate();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => { if (auth?.userId) void nav({ to: "/", replace: true }); }, [auth, nav]);

  const run = async () => {
    setBusy(true);
    setNotice("");
    try {
      const normalized = email.trim().toLowerCase();
      if (!normalized) throw new Error("أدخل البريد الإلكتروني");
      if (!password) throw new Error("أدخل كلمة المرور");
      const { error } = await supabase.auth.signInWithPassword({ email: normalized, password });
      if (error) throw new Error("البريد الإلكتروني أو كلمة المرور غير صحيحة");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      console.error("[Login] authentication failed", error);
      toast(message || "تعذّر إكمال العملية، حاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  };

  const field = "h-12 w-full rounded-xl border border-border bg-secondary/90 px-4 text-[14px] text-navy";
  return <div dir="rtl" className="relative mx-auto h-[100dvh] max-w-[440px] overflow-hidden bg-night text-night-foreground">
    <video className="absolute inset-0 h-full w-full object-cover" src={loginMedia.video} poster={loginMedia.poster} autoPlay muted loop playsInline />
    <div className="login-scrim absolute inset-0" />
    <div className="relative flex h-full flex-col items-center px-5 pb-5 pt-12">
      <div className="auth-option relative grid h-[92px] w-[92px] place-items-center rounded-full login-glass gold-ring"><img src={brandLogo} alt={appName} className="h-20 w-20 rounded-2xl object-contain drop-shadow-xl" /></div>
      <h1 className="auth-option mt-4 text-[30px] leading-none font-black text-gold">{appName}</h1>
      <p className="auth-option mt-2 flex items-center gap-2 text-[13px] font-bold tracking-wide opacity-90"><span className="h-px w-7 bg-gold/60" />{appName}<span className="h-px w-7 bg-gold/60" /></p>
      <p className="auth-option mt-1.5 text-[11.5px] opacity-70">غرف صوتية، هدايا فاخرة وأصدقاء جدد</p>
      <div className="flex-1" />
      <div className="auth-option w-full space-y-3 rounded-3xl login-glass p-4">
        <p className="text-center text-[15px] font-black">تسجيل الدخول</p>
        <p className="text-center text-[11.5px] opacity-70">اختر طريقة الدخول إلى حسابك الحالي</p>
        {emailOpen && <>
          <input aria-label="البريد الإلكتروني" type="email" required dir="ltr" autoComplete="email" placeholder="البريد الإلكتروني" className={field} value={email} onChange={e => setEmail(e.target.value)} disabled={busy} />
          <input aria-label="كلمة المرور" type="password" required dir="ltr" autoComplete="current-password" placeholder="كلمة المرور" className={field} value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
          {notice && <p role="status" className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-center text-[11.5px] font-bold leading-relaxed text-night-foreground">{notice}</p>}
          <Button type="button" disabled={busy} onClick={() => void run()} className="h-12 w-full rounded-xl text-[14px] font-bold">{busy ? "جارٍ..." : "دخول"}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEmailOpen(false); setPassword(""); setNotice(""); }} className="h-10 w-full text-[12px]">رجوع</Button>
        </>}
        {!emailOpen && <Button type="button" variant="outline" disabled={busy} onClick={() => setEmailOpen(true)} className="h-12 w-full rounded-xl border-white/25 bg-white/10 text-night-foreground text-[14px] font-bold hover:bg-white/15">دخول عبر البريد</Button>}
        {!emailOpen && <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signIn({ method: "google", at: new Date().toISOString() })
              .catch((error) => {
                console.error("[Login] Google authentication failed", error);
                toast(error instanceof Error ? error.message : "تعذر تسجيل الدخول عبر Google");
              })
              .finally(() => setBusy(false));
          }}
          className="h-12 w-full rounded-xl border-white/20 bg-white/95 text-[#202124] text-[14px] font-bold hover:bg-white"
        >
          <Chrome className="me-2 h-5 w-5" />
          تسجيل الدخول عبر Google
        </Button>}
      </div>
      <p className="mt-3 text-center text-[10.5px] leading-relaxed opacity-60">بمتابعتك أنت توافق على شروط الاستخدام وسياسة الخصوصية</p>
    </div>
  </div>;
}
