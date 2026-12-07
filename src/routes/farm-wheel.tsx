import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { SubHeader } from "@/components/app/AppShell";
import { useCloud } from "@/components/app/cloud";
import { useProfile } from "@/components/app/profile";

export const Route = createFileRoute("/farm-wheel")({
  head: () => ({
    meta: [
      { title: "عجلة المزرعة | VOX ROYALE" },
      { name: "description", content: "معاينة عجلة المزرعة داخل التطبيق" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FarmWheelPreview,
});

function FarmWheelPreview() {
  const { data } = useCloud();
  const profile = useProfile();
  const playerId = data?.profile?.uid ? String(data.profile.uid) : "";
  const gameUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (playerId) params.set("player_id", playerId);
    if (profile.name) params.set("player_name", profile.name);
    return `https://vox-royale-farm-wheel.vercel.app/?${params.toString()}`;
  }, [playerId, profile.name]);

  return (
    <section className="flex min-h-[calc(100dvh-48px)] flex-col bg-[#14233d]">
      <SubHeader title="عجلة المزرعة" dark />
      <div className="mx-3 mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-center text-[11px] font-bold leading-5 text-amber-100">
        معاينة تجريبية — الرصيد والرهانات هنا غير متصلين بمحفظة التطبيق حتى اكتمال الربط الآمن
      </div>
      <div className="mx-auto mt-2 flex w-full max-w-[440px] flex-1 flex-col overflow-hidden rounded-t-2xl bg-[#14233d]">
        <iframe
          key={gameUrl}
          title="معاينة عجلة المزرعة"
          src={gameUrl}
          className="min-h-[760px] w-full flex-1 border-0"
          allow="autoplay; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    </section>
  );
}
