import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { buildRoomCardMeta, IceHeader, PartyTabs, RoomCard } from "@/components/app/AppShell";
import { ui } from "@/components/app/data";
import { LiveCatalog } from "@/components/app/LiveCatalog";
import { useCloud } from "@/components/app/cloud";
import { meAsUser, useProfile } from "@/components/app/profile";
import { useAuth } from "@/components/app/session";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "الحفلات | الوحدة العربية" }, { name: "description", content: "اكتشف أقوى غرف الدردشة الصوتية العربية" }, { property: "og:title", content: "الحفلات | الوحدة العربية" }, { property: "og:description", content: "اكتشف أقوى غرف الدردشة الصوتية العربية" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Home,
});

const countries = [{ k: "all", l: "شائع", f: "❄️" }, { k: "🇪🇬", l: "مصر", f: "🇪🇬" }, { k: "🇾🇪", l: "اليمن", f: "🇾🇪" }, { k: "🇸🇦", l: "السعودية", f: "🇸🇦" }, { k: "🇦🇪", l: "الإمارات", f: "🇦🇪" }, { k: "🇯🇴", l: "الأردن", f: "🇯🇴" }, { k: "🇲🇦", l: "المغرب", f: "🇲🇦" }];

function Home() {
  const nav = useNavigate();
  const auth = useAuth();
  const profile = useProfile();
  useEffect(() => {
    if (auth === null) void nav({ to: "/login", replace: true });
  }, [auth, nav]);
  const { data, refetch, isFetching } = useCloud();
  const touchStartY = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onPullStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 0 && !isFetching) touchStartY.current = event.touches[0]?.clientY ?? null;
  };
  const onPullMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null || window.scrollY > 0 || isFetching) return;
    const distance = Math.max(0, Math.min(84, (event.touches[0]?.clientY ?? touchStartY.current) - touchStartY.current));
    if (distance > 6) event.preventDefault();
    setPullDistance(distance);
  };
  const onPullEnd = async () => {
    const shouldRefresh = pullDistance >= 58 && !isFetching;
    touchStartY.current = null;
    setPullDistance(0);
    if (!shouldRefresh) return;
    setRefreshing(true);
    try { await refetch(); } finally { setRefreshing(false); }
  };
  const liveList = data?.roomList ?? [];
  const roomCardMeta = useMemo(() => buildRoomCardMeta(data?.roomControls ?? [], data?.assets ?? []), [data?.roomControls, data?.assets]);
  const [c, setC] = useState("all");
  const allUsers = [meAsUser(profile)];
  const topWealth = [...allUsers].sort((a, b) => b.wealth - a.wealth).slice(0, 2).map((u) => u.avatar);
  const topRooms = [...liveList].sort((a, b) => b.online - a.online).slice(0, 2).map((r) => profile.roomMedia[r.id]?.cover || r.img);
  const topCharm = [...allUsers].sort((a, b) => b.charm - a.charm).slice(0, 2).map((u) => u.avatar);
  const ranks = [
    { k: "wealth" as const, l: "الثروة", i: ui.wealth, gold: true, imgs: topWealth },
    { k: "room" as const, l: "الغرفة", i: ui.room, gold: false, imgs: topRooms },
    { k: "charm" as const, l: "الكاريزما", i: ui.charm, gold: false, imgs: topCharm },
  ];
  const roomDisplay = (() => {
    const row = data?.settings?.find((x: { key?: string }) => x.key === 'room_display_order');
    const value = row?.value && typeof row.value === 'object' && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
    return {
      pinned: Array.isArray(value['pinned']) ? value['pinned'].filter((x): x is string => typeof x === 'string') : [],
      order: Array.isArray(value['order']) ? value['order'].filter((x): x is string => typeof x === 'string') : [],
    };
  })();
  const rank = (id: string) => { const i = roomDisplay.order.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
  const list = liveList.filter((r) => c === "all" || r.flag === c).slice().sort((a, b) => {
    const ap = roomDisplay.pinned.includes(a.id), bp = roomDisplay.pinned.includes(b.id);
    if (ap !== bp) return ap ? -1 : 1;
    const ar = rank(a.id), br = rank(b.id);
    if (ar !== br) return ar - br;
    return b.online - a.online;
  });
  return (
    <div>
      <IceHeader><PartyTabs active="party" /></IceHeader>
      <div className="space-y-3 px-3.5 pt-2">
        <LiveCatalog home />

        <div className="grid grid-cols-3 gap-2">
          {ranks.map((r) => (
            <Link
              key={r.k}
              to="/rankings"
              search={{ tab: r.k }}
              className={`press relative flex flex-col items-center overflow-hidden rounded-2xl px-2 py-2.5 text-center ${r.gold ? "gold-bg shadow-md" : "glass-card"}`}
            >
              <div className="flex items-center gap-1">
                <img src={r.i} alt="" className="h-5 w-5 shrink-0 drop-shadow" />
                <span className="text-[12.5px] font-black text-navy">{r.l}</span>
              </div>
              <div className="mt-2 flex -space-x-2 space-x-reverse">
                {r.imgs.map((src, idx) => (
                  <img key={idx} src={src} alt="" className="h-7 w-7 rounded-full border-2 border-secondary object-cover shadow-sm" />
                ))}
              </div>
            </Link>
          ))}
        </div>

        <div className="no-scrollbar -mx-3.5 flex gap-2 overflow-x-auto px-3.5">
          {countries.map((x) => <button key={x.k} onClick={() => setC(x.k)} className={`chip press ${c === x.k ? "chip-active" : ""}`}><span className="text-sm">{x.f}</span>{x.l}</button>)}
        </div>

        <div className="space-y-2.5 pb-3">
          {list.map((r) => <RoomCard key={r.id} r={r} meta={r.dbId ? roomCardMeta.get(r.dbId) : undefined} roomMedia={profile.roomMedia} />)}
          {!list.length && <p className="py-10 text-center text-muted-foreground">لا توجد غرف في هذه الدولة الآن</p>}
        </div>
      </div>
    </div>
  );
}
