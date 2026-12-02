import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check, Chrome } from "lucide-react";
import { signIn } from "@/components/app/session";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/app/session";
import { toast } from "@/components/app/toast";
import { loginMedia } from "@/components/app/data";
import { useCloud } from "@/components/app/cloud";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "تسجيل الدخول | الوحدة العربية" }, { name: "description", content: "سجّل دخولك إلى الوحدة العربية وانضم لغرف الدردشة الصوتية" }, { property: "og:title", content: "تسجيل الدخول | الوحدة العربية" }, { property: "og:description", content: "سجّل دخولك إلى الوحدة العربية وانضم لغرف الدردشة الصوتية" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Login,
});

function Login() {
  const nav = useNavigate();
  const auth = useAuth();
  const { data: cloud } = useCloud();
  const [busy, setBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const policyRow = cloud?.settings?.find((item: { key?: string }) => item.key === "privacy_policy");
  const policyValue = policyRow?.value && typeof policyRow.value === "object" && !Array.isArray(policyRow.value) ? policyRow.value as Record<string, unknown> : {};
  const policyText = String(policyValue["text"] ?? policyValue["policy"] ?? "باستخدامك التطبيق، فإنك توافق على شروط الاستخدام وسياسة الخصوصية، وعلى معالجة بيانات الحساب اللازمة لتقديم خدمات التطبيق.");
  const requirePolicy = () => {
    if (policyAccepted) return true;
    setPolicyOpen(true);
    toast("بما أنك تريد تسجيل الدخول، يلزم قبول سياسة التطبيق والخصوصية أولاً");
    return false;
  };

  useEffect(() => { if (auth?.userId) void nav({ to: "/", replace: true }); }, [auth, nav]);

  const run = async () => {
    if (!requirePolicy()) return;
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
      <div className="flex-1" />
      <div className="auth-option w-full space-y-2.5">
        {emailOpen && <>
          <input aria-label="البريد الإلكتروني" type="email" required dir="ltr" autoComplete="email" placeholder="البريد الإلكتروني" className={field} value={email} onChange={e => setEmail(e.target.value)} disabled={busy} />
          <input aria-label="كلمة المرور" type="password" required dir="ltr" autoComplete="current-password" placeholder="كلمة المرور" className={field} value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
          {notice && <p role="status" className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-center text-[11.5px] font-bold leading-relaxed text-night-foreground">{notice}</p>}
          <Button type="button" disabled={busy} onClick={() => void run()} className="h-11 w-full rounded-xl text-[13px] font-bold">{busy ? "جارٍ..." : "دخول بالبريد"}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEmailOpen(false); setPassword(""); setNotice(""); }} className="h-10 w-full text-[12px]">رجوع</Button>
        </>}
        {!emailOpen && <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (!requirePolicy()) return;
            setBusy(true);
            void signIn({ method: "google", at: new Date().toISOString() })
              .catch((error) => {
                console.error("[Login] Google authentication failed", error);
                toast(error instanceof Error ? error.message : "تعذر تسجيل الدخول عبر Google");
              })
              .finally(() => setBusy(false));
          }}
          className="h-11 w-full rounded-xl border-white/20 bg-white/95 text-[#202124] text-[13px] font-bold hover:bg-white"
        >
          <Chrome className="me-2 h-4 w-4" />
          الدخول عبر Google
        </Button>}
        {!emailOpen && <Button type="button" variant="outline" disabled={busy} onClick={() => setEmailOpen(true)} className="h-11 w-full rounded-xl border-white/25 bg-white/10 text-night-foreground text-[13px] font-bold hover:bg-white/15">دخول عبر البريد</Button>}
        <button type="button" role="checkbox" aria-checked={policyAccepted} onClick={() => setPolicyAccepted(v => !v)} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl px-2 text-[12px] font-bold text-white">
          <span className={`grid h-5 w-5 place-items-center rounded-md border ${policyAccepted ? "border-emerald-300 bg-emerald-500 text-white" : "border-white/80 bg-white/10"}`}>{policyAccepted && <Check className="h-4 w-4" />}</span>
          قبول سياسة التطبيق والخصوصية
        </button>
      </div>
      {policyOpen && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-3" onClick={() => setPolicyOpen(false)}>
        <section role="dialog" aria-modal="true" aria-label="سياسة التطبيق والخصوصية" onClick={e => e.stopPropagation()} className="w-full max-w-[420px] rounded-3xl border border-white/15 bg-[#101a30] p-4 text-white shadow-2xl">
          <h2 className="mb-2 text-[15px] font-black">سياسة التطبيق والخصوصية</h2>
          <div className="max-h-[42dvh] overflow-y-auto whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-[12px] leading-7 text-white/90">{policyText}</div>
          <p className="mt-3 text-[11px] leading-relaxed text-white/75">بمتابعة تسجيل الدخول، تؤكد موافقتك على السياسة والشروط الموضحة أعلاه.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setPolicyOpen(false)} className="h-10 border-white/25 bg-white/5 text-white hover:bg-white/10">إغلاق</Button>
            <Button type="button" onClick={() => { setPolicyAccepted(true); setPolicyOpen(false); }} className="h-10">أوافق وأتابع</Button>
          </div>
        </section>
      </div>}
    </div>
  </div>;
}
