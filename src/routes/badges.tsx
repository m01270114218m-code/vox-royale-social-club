import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { SubHeader } from "@/components/app/AppShell";
import { badgeArt } from "@/components/app/data";
import { useCloud } from "@/components/app/cloud";
import { Media } from "@/components/app/ui";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/badges")({
  head: () => ({ meta: [{ title: "شاراتي | صدى شات" }, { name: "description", content: "الشارات التي يملكها الحساب وإنجازاته الفعلية" }, { property: "og:title", content: "شاراتي | صدى شات" }, { property: "og:description", content: "الشارات التي يملكها الحساب وإنجازاته الفعلية" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Badges,
});

type Achievement = { k: string; n: string; img: string; how: string; earned: boolean };

function Badges() {
  const { data } = useCloud();
  const profile = data?.profile;
  const profileId = profile?.id;

  // Sum the signed-in user's actual gift ledger entries. The cloud overview only
  // keeps the latest 50 ledger rows, which is not enough for lifetime badges.
  const giftSpend = useQuery({
    queryKey: ["badge-gift-spend", profileId],
    enabled: !!profileId,
    staleTime: 120_000,
    queryFn: async () => {
      if (!profileId) return 0;
      let total = 0;
      for (let offset = 0; ; offset += 500) {
        const { data: rows, error } = await supabase
          .from("coin_ledger")
          .select("amount")
          .eq("sender_id", profileId)
          .eq("kind", "gift")
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + 499);
        if (error) throw error;
        const page = rows ?? [];
        total += page.reduce((sum, row) => sum + Math.max(0, Number(row.amount) || 0), 0);
        if (page.length < 500) return total;
      }
    },
  });

  const ownedBadges = (data?.items ?? [])
    .filter(item => item.user_id === profileId)
    .flatMap(item => {
      const catalog = data?.catalog.find(entry => entry.id === item.catalog_id && entry.kind === "badge");
      if (!catalog) return [];
      const expires = item.expires_at ? Date.parse(item.expires_at) : Number.POSITIVE_INFINITY;
      if (expires <= Date.now()) return [];
      const asset = catalog.asset_id ? data?.assets?.find(entry => entry.id === catalog.asset_id) : undefined;
      return [{ item, catalog, asset }];
    });

  const achievements: Achievement[] = [
    { k: "vip", n: "شارة VIP", img: badgeArt.vip, how: "اشترك في VIP", earned: Number(profile?.vip ?? 0) > 0 },
    { k: "lv10", n: "المستوى 10", img: badgeArt.level, how: "وصل للمستوى 10", earned: Number(profile?.level ?? 1) >= 10 },
    { k: "owner", n: "مالك غرفة", img: badgeArt.owner, how: "امتلك غرفة خاصة", earned: !!profileId && (data?.rooms ?? []).some(room => room.owner_id === profileId) },
    { k: "sid", n: "صاحب ID مميز", img: badgeArt.id, how: "امتلك رقماً مميزاً", earned: !!profile?.special_id },
    { k: "gift", n: "داعم ذهبي", img: badgeArt.gift, how: "أرسل هدايا بقيمة 10,000", earned: giftSpend.isSuccess && giftSpend.data >= 10_000 },
    { k: "rocket", n: "داعم أسطوري", img: badgeArt.rocket, how: "أرسل هدايا بقيمة 100,000", earned: giftSpend.isSuccess && giftSpend.data >= 100_000 },
    { k: "host", n: "مضيف نشيط", img: badgeArt.host, how: "ساعة على المايك", earned: Number(profile?.mic_seconds ?? 0) >= 3_600 },
    { k: "charm", n: "نجم الكاريزما", img: badgeArt.charm, how: "استلم هدايا بقيمة 5,000", earned: Number(profile?.gift_value ?? 0) >= 5_000 },
    { k: "agent", n: "وكيل معتمد", img: badgeArt.admin, how: "يُفعّل من الإدارة", earned: (data?.roles ?? []).includes("host_agent") },
    { k: "bd", n: "BD", img: badgeArt.castle, how: "يُفعّل من الإدارة", earned: (data?.roles ?? []).includes("bd") },
    { k: "fan", n: "صديق الجميع", img: badgeArt.fan, how: "تابع 5 أشخاص", earned: (data?.follows ?? []).filter((follow: { follower_id: string }) => follow.follower_id === profileId).length >= 5 },
    { k: "wealth", n: "الثري", img: badgeArt.wealth, how: "رصيد 1,000,000 عملة", earned: Number(profile?.coins ?? 0) >= 1_000_000 },
  ];
  const got = achievements.filter(badge => badge.earned);
  const giftMetricLoading = giftSpend.isLoading;
  const giftMetricError = giftSpend.isError;

  return (
    <div className="min-h-screen bg-night pb-6 text-night-foreground">
      <SubHeader title="شاراتي" dark />
      <div className="space-y-3 px-3.5">
        <section>
          <div className="vip-card mb-3 flex items-center justify-between rounded-2xl border border-gold/50 px-4 py-3">
            <div><p className="text-gold-grad text-[26px] font-black leading-none">{ownedBadges.length}</p><p className="mt-1 text-[11px] opacity-80">شارة فعلية في حسابك</p></div>
            <div className="flex -space-x-2 space-x-reverse">
              {ownedBadges.slice(0, 4).map(({ item, catalog, asset }) => <span key={item.id} className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-night-foreground/10 p-1">{catalog.url || asset?.url ? <Media src={String(catalog.url || asset?.url || "")} mime={catalog.mime || asset?.mime} alt={catalog.name} className="h-full w-full object-contain" /> : <span className="text-[9px] font-bold">{catalog.name}</span>}</span>)}
            </div>
          </div>
          {ownedBadges.length ? (
            <div className="grid grid-cols-3 gap-2.5">
              {ownedBadges.map(({ item, catalog, asset }) => (
                <div key={item.id} className="flex min-w-0 flex-col items-center rounded-2xl border border-gold/50 bg-gold/10 px-1 py-3 text-center">
                  <div className="grid h-14 w-full place-items-center">{catalog.url || asset?.url ? <Media src={String(catalog.url || asset?.url || "")} mime={catalog.mime || asset?.mime} alt={catalog.name} className="h-14 w-full object-contain" /> : <span className="text-[11px] font-bold">{catalog.name}</span>}</div>
                  <p className="mt-1.5 w-full truncate text-[12px] font-bold">{catalog.name}</p>
                  <p className="text-[9.5px] opacity-65">{item.expires_at ? "شارة مؤقتة" : "شارة دائمة"}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-night-foreground/10 bg-night-foreground/5 px-3 py-5 text-center text-[11px] opacity-65">لا توجد شارات مُضافة إلى حقيبتك حتى الآن</p>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[14px] font-black">إنجازات الحساب</h2>
            <span className="text-gold-grad text-[13px] font-black">{got.length}/{achievements.length}</span>
          </div>
          <div className="vip-card mb-3 flex items-center justify-between rounded-2xl border border-gold/50 px-4 py-3">
            <div><p className="text-gold-grad text-[26px] font-black leading-none">{got.length}/{achievements.length}</p><p className="mt-1 text-[11px] opacity-80">إنجاز تم تحقيقه</p></div>
            <div className="flex -space-x-2 space-x-reverse">{got.slice(0, 4).map(b => <img key={b.k} src={b.img} alt="" className="h-10 w-10 drop-shadow-lg" />)}</div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {achievements.map(b => (
              <div key={b.k} className={`flex flex-col items-center rounded-2xl border px-1 py-3 text-center ${b.earned ? "border-gold/60 bg-gold/10" : "border-night-foreground/10 bg-night-foreground/5"}`}>
                <img src={b.img} alt="" className={`h-14 w-14 ${b.earned ? "drop-shadow-[0_0_10px_var(--gold)]" : "opacity-35 grayscale"}`} />
                <p className="mt-1.5 text-[12px] font-bold">{b.n}</p>
                <p className="text-[9.5px] opacity-60">{b.earned ? "تم الحصول عليها" : (b.k === "gift" || b.k === "rocket") && giftMetricLoading ? "جارٍ التحقق من سجل الهدايا" : (b.k === "gift" || b.k === "rocket") && giftMetricError ? "تعذّر التحقق من سجل الهدايا" : b.how}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
