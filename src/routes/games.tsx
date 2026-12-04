import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const frame = useRef<HTMLIFrameElement>(null);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const sendSession = useCallback(async () => {
    if (!auth?.userId || !frame.current?.contentWindow) return;
    const { data: sessionData, error } = await supabase.auth.getSession();
    const session = sessionData.session;
    if (error || !session?.access_token || session.user.id !== auth.userId) return;
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name,name,avatar,avatar_url")
      .eq("id", session.user.id)
      .maybeSingle();
    frame.current.contentWindow.postMessage({
      type: "VOX_ROULETTE_AUTH",
      accessToken: session.access_token,
      user: {
        id: session.user.id,
        name: profile?.display_name || profile?.name || session.user.email?.split("@")[0] || "لاعب",
        avatar: profile?.avatar || profile?.avatar_url || "",
      },
    }, GAME_ORIGIN);
  }, [auth?.userId]);

  useEffect(() => {
    void sendSession();
    const { data } = supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => { void sendSession(); }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [sendSession]);

  return (
    <div className="fixed inset-0 z-10 overflow-hidden bg-transparent" dir="rtl">
      <iframe
        ref={frame}
        title="Roulette 77"
        src={GAME_URL}
        onLoad={() => { setFrameLoaded(true); void sendSession(); }}
        allow="autoplay; fullscreen"
        referrerPolicy="strict-origin"
        className="absolute inset-0 h-[100dvh] w-full border-0 bg-transparent"
        style={{ background: "transparent" }}
      />
      {!frameLoaded && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-transparent text-sm font-bold text-white">جارٍ تحميل اللعبة…</div>}
    </div>
  );
}
