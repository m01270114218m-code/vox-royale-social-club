import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Gamepad2, ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/app/session";

const GAME_URL = "https://vox-royale-roulette-77-voice-play.vercel.app";
const GAME_ORIGIN = new URL(GAME_URL).origin;

export const Route = createFileRoute("/games")({
  head: () => ({ meta: [{ title: "الألعاب | VOX ROYALE" }, { name: "description", content: "ألعاب VOX ROYALE" }] }),
  component: Games,
});

function Games() {
  const auth = useAuth();
  const popupRef = useRef<Window | null>(null);
  const timersRef = useRef<number[]>([]);
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState("");

  const openRoulette = async () => {
    if (!auth?.userId) {
      setMessage("سجّل الدخول إلى التطبيق أولاً.");
      return;
    }
    const popup = window.open(GAME_URL, "_blank");
    if (!popup) {
      setMessage("تعذّر فتح نافذة اللعبة. اسمح بفتح النوافذ المنبثقة ثم حاول مرة أخرى.");
      return;
    }
    popupRef.current = popup;
    setOpening(true);
    setMessage("جارٍ ربط حسابك ومحفظتك باللعبة…");
    timersRef.current.forEach(window.clearTimeout);
    timersRef.current = [];
    try {
      const { data, error } = await supabase.auth.getSession();
      const session = data.session;
      if (error || !session?.access_token || session.user.id !== auth.userId) {
        throw new Error("تعذّر قراءة جلسة تسجيل الدخول. أعد تسجيل الدخول وحاول مرة أخرى.");
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name,name,avatar,avatar_url")
        .eq("id", session.user.id)
        .maybeSingle();
      const payload = {
        type: "VOX_ROULETTE_AUTH",
        accessToken: session.access_token,
        user: {
          id: session.user.id,
          name: profile?.display_name || profile?.name || session.user.email?.split("@")[0] || "لاعب",
          avatar: profile?.avatar || profile?.avatar_url || "",
        },
      };
      let attempts = 0;
      const send = () => {
        if (popup.closed || attempts >= 30) {
          setOpening(false);
          if (!popup.closed && attempts >= 30) setMessage("اللعبة مفتوحة، لكن لم يكتمل ربط الحساب. أغلقها وحاول مرة أخرى.");
          return;
        }
        attempts += 1;
        popup.postMessage(payload, GAME_ORIGIN);
        timersRef.current.push(window.setTimeout(send, 400));
      };
      send();
      setMessage("تم فتح اللعبة. ستظهر محفظتك بعد اكتمال الربط.");
      setOpening(false);
    } catch (error) {
      setOpening(false);
      setMessage(error instanceof Error ? error.message : "فشل فتح اللعبة.");
    }
  };

  return (
    <main dir="rtl" className="min-h-[100dvh] bg-[#101827] px-4 py-6 text-white">
      <div className="mx-auto max-w-[440px]">
        <h1 className="mb-5 text-xl font-black">الألعاب</h1>
        <button type="button" onClick={() => void openRoulette()} disabled={opening} className="flex w-full items-center gap-4 rounded-3xl border border-amber-300/30 bg-gradient-to-l from-amber-950/80 to-slate-900 p-4 text-start shadow-xl disabled:opacity-60">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-600 text-4xl shadow-lg"><Gamepad2 className="h-9 w-9 text-amber-950"/></span>
          <span className="min-w-0 flex-1"><b className="block text-base">روليت 77</b><span className="mt-1 block text-xs text-white/65">افتح اللعبة والعب برصيد محفظة صدى شات</span></span>
          <ArrowUpRight className="h-5 w-5 shrink-0 text-amber-300"/>
        </button>
        {message && <p role="status" className="mt-4 rounded-xl bg-white/10 p-3 text-center text-sm">{message}</p>}
        <p className="mt-4 text-center text-xs text-white/45">تُفتح اللعبة في نافذة مستقلة لتفادي رفض الاتصال داخل الإطار.</p>
      </div>
    </main>
  );
}
