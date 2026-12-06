import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, Check, MessageCircle, Gift as GiftIcon, Pencil } from "lucide-react";
import { toast } from "@/components/app/toast";
import { SubHeader } from "@/components/app/AppShell";
import { images, gifts, frames, entries, bubbles } from "@/components/app/data";
import { findUser, useProfile } from "@/components/app/profile";
import { Avatar, GenderChip, LevelChip, SpecialId, VipChip, UserBadges, UserName, Media } from "@/components/app/ui";
import { useCloud } from '@/components/app/cloud';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute("/user/$id")({
  head: () => ({ meta: [{ title: "الملف الشخصي | الوحدة العربية" }, { name: "description", content: "الملف الشخصي للعضو: المستوى والهدايا والزينات" }, { property: "og:title", content: "الملف الشخصي | الوحدة العربية" }, { property: "og:description", content: "الملف الشخصي للعضو: المستوى والهدايا والزينات" }, { property: "og:type", content: "profile" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: UserPage,
});

function UserPage() {
  const {data}=useCloud();
  const queryClient=useQueryClient();
  const { id } = Route.useParams();
  const p = useProfile();
  const u = findUser(id, p);
  if (!u) return <div><SubHeader title="الملف الشخصي" /><p className="p-6 text-center text-muted-foreground">المستخدم غير موجود</p></div>;
  const vipSettingsRaw = data?.settings.find((row: { key?: string }) => row.key === "vip_tiers")?.value;
  const vipSettings = vipSettingsRaw && typeof vipSettingsRaw === "object" && !Array.isArray(vipSettingsRaw) ? vipSettingsRaw as Record<string, unknown> : {};
  const vipTierMap = vipSettings["tiers"] && typeof vipSettings["tiers"] === "object" && !Array.isArray(vipSettings["tiers"]) ? vipSettings["tiers"] as Record<string, unknown> : {};
  const vipTierRaw = vipTierMap[String(u.vip)];
  const vipTier = vipTierRaw && typeof vipTierRaw === "object" && !Array.isArray(vipTierRaw) ? vipTierRaw as Record<string, unknown> : {};
  const vipProfile = data?.profiles.find((profile) => profile.id === u.id || String(profile.uid) === String(u.uid));
  const vipActive = u.vip > 0 && (!vipProfile?.vip_until || Date.parse(vipProfile.vip_until) > Date.now());
  const profileCardAssetId = vipActive ? String(vipTier["profile_card_asset_id"] ?? "") : "";
  const profileCardAsset = profileCardAssetId ? data?.assets.find((asset: { id: string; url?: string }) => asset.id === profileCardAssetId && asset.url) : undefined;
  const self = id === "me";
  const following = (data?.follows ?? []).some((f: { follower_id: string; following_id: string }) => f.follower_id === data?.profile?.id && f.following_id === u.id);
  const cloudItem = (value: string | null, kind: string) => value?.startsWith("cloud-") ? data?.catalog.find(item => item.id === value.slice(6) && item.kind === kind && item.enabled) : undefined;
  const cloudFrame = cloudItem(u.frame, "frame"), cloudEntry = cloudItem(u.entry, "entry"), cloudBubble = cloudItem(u.bubble, "bubble");
  const items = [
    cloudFrame?.url ? { l: "إطار", img: cloudFrame.url, n: cloudFrame.name } : u.frame && frames[u.frame] && { l: "إطار", img: frames[u.frame]?.img ?? '', n: frames[u.frame]?.n ?? '' },
    cloudEntry?.url ? { l: "دخولية", img: cloudEntry.url, n: cloudEntry.name } : u.entry && entries[u.entry] && { l: "دخولية", img: entries[u.entry]?.img ?? '', n: entries[u.entry]?.n ?? '' },
    cloudBubble?.url ? { l: "فقاعة", img: cloudBubble.url, n: cloudBubble.name } : u.bubble !== "none" && bubbles[u.bubble] && { l: "فقاعة", img: bubbles[u.bubble]?.img ?? '', n: bubbles[u.bubble]?.n ?? '' },
  ].filter((x): x is { l: string; img: string; n: string } => !!x);
  return (
    <div className="pb-20">
      <div className="relative h-[190px]">
        <img src={images.ice} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background" />
        <div className="relative"><SubHeader title="" transparent /></div>
      </div>
      <div className="relative isolate mx-3 -mt-20 overflow-hidden rounded-2xl">
        {profileCardAsset?.url && <Media src={profileCardAsset.url} mime={profileCardAsset.mime ?? ""} alt="" className="pointer-events-none absolute inset-0 z-0 h-full w-full object-fill" />}
        {profileCardAsset?.url && <div className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-b from-black/20 via-transparent to-white/35" />}
        <div className={`relative z-[1] mx-2 mt-2 flex flex-col items-center rounded-2xl px-3 pb-3 pt-1 text-center ${profileCardAsset?.url ? "border border-white/20 bg-slate-950/80 shadow-xl backdrop-blur-[2px]" : ""}`}>
        <Avatar img={u.avatar} frame={u.frame} size={96} className="mx-6 mb-5 mt-2" ring="border-2 border-secondary shadow-lg" />
        <h1 className={`flex max-w-full items-center justify-center gap-1 rounded-full px-3 py-1 text-[19px] font-black shadow-sm ${profileCardAsset?.url ? "bg-black/65 text-white" : "bg-white/85 text-slate-950"}`}><UserName uid={u.uid} name={u.name} className={profileCardAsset?.url ? "text-white" : "text-slate-950"}/><span className="text-[14px]">{u.flag}</span></h1>
        <button onClick={() => { navigator.clipboard?.writeText(u.sid ?? u.uid); toast("تم نسخ ID"); }} className={`mt-1 flex items-center gap-1 rounded-full px-3 py-1 shadow-sm ${profileCardAsset?.url ? "bg-black/65 text-white" : "bg-white/90 text-slate-950"}`}><SpecialId uid={u.uid} sid={u.sid} /><Copy className="h-3.5 w-3.5 opacity-70" /></button>
        <div className={profileCardAsset?.url ? "mt-1 rounded-xl bg-black/45 px-2 py-1" : ""}><UserBadges userId={id==='me'?data?.profile?.id ?? '':u.id}/></div>
        <div className={`mt-1.5 flex items-center gap-1 rounded-full px-2 py-1 shadow-sm ${profileCardAsset?.url ? "bg-black/65 text-white" : "bg-white/85"}`}><GenderChip g={u.gender} /><LevelChip level={u.level} /><VipChip vip={u.vip} uid={u.uid} /></div>
        {u.bio && <p className={`mt-2 max-w-full rounded-xl px-3 py-1.5 text-[12.5px] font-semibold shadow-sm ${profileCardAsset?.url ? "bg-black/65 text-white" : "bg-white/85 text-slate-900"}`}>{u.bio}</p>}
        </div>
        <div className="relative z-[1] px-3.5 pb-3 pt-2">
        <div className={`grid grid-cols-3 rounded-xl py-2 text-center ${profileCardAsset?.url ? "border border-white/15 bg-slate-950/85 shadow-lg" : "surface"}`}>
          {[["المتابعون", u.fans], ["المتابَعون", u.following], ["الكاريزما", u.charm]].map(([l, n]) => <div key={l as string}><p className={`text-[16px] font-black ${profileCardAsset?.url ? "text-white" : "text-navy"}`}>{(n as number).toLocaleString("en")}</p><p className={`text-[11px] ${profileCardAsset?.url ? "text-white/80" : "text-muted-foreground"}`}>{l}</p></div>)}
        </div>
        </div>
      </div>
      <div className="space-y-3 px-3.5 pt-3">
        <div className="surface p-2.5">
          <p className="mb-2 text-[13px] font-extrabold text-navy">جدار الهدايا</p>
          <div className="grid grid-cols-4 gap-2">
            {u.gifts.map(([gi, c]) => <div key={gi} className="flex flex-col items-center rounded-xl bg-gradient-to-b from-accent/60 to-transparent py-1.5"><img src={gifts[gi]!.img} alt="" className="h-10 w-10" /><span className="text-[10.5px] font-bold text-navy">{gifts[gi]!.n}</span><span className="text-[10px] text-muted-foreground">×{c}</span></div>)}
          </div>
        </div>
        <div className="surface p-2.5">
          <p className="mb-2 text-[13px] font-extrabold text-navy">المقتنيات</p>
          {items.length ? <div className="grid grid-cols-3 gap-2">{items.map((d) => <div key={d.l} className="flex flex-col items-center rounded-xl bg-gradient-to-b from-accent/60 to-transparent py-1.5"><img src={d.img} alt="" className="h-11 w-14 object-contain" /><span className="text-[10px] text-muted-foreground">{d.l}</span><span className="w-full truncate px-1 text-[11px] font-bold text-navy">{d.n}</span></div>)}</div> : <p className="text-center text-[12px] text-muted-foreground">لا توجد مقتنيات بعد</p>}
        </div>
      </div>
      <div className="fixed bottom-0 left-1/2 z-40 grid w-full max-w-[440px] -translate-x-1/2 grid-cols-3 gap-2 border-t bg-background/95 px-3 py-2.5 backdrop-blur">
        {self ? (
          <Link to="/me/edit" className="press col-span-3 flex items-center justify-center gap-1 rounded-full gold-bg py-2.5 text-[14px] font-black text-navy"><Pencil className="h-4 w-4" />تعديل الملف الشخصي</Link>
        ) : (
          <>
            <button onClick={async () => {
              if (!data?.profile?.id) { toast("سجّل الدخول أولاً"); return; }
              const request = following
                ? await (supabase as any).from("follows").delete().eq("follower_id", data.profile.id).eq("following_id", u.id)
                : await (supabase as any).from("follows").insert({ follower_id: data.profile.id, following_id: u.id });
              if (request.error) toast(request.error.message || "تعذّرت مزامنة المتابعة");
              else { await queryClient.invalidateQueries({ queryKey: ["cloud"] }); toast(following ? "تم إلغاء المتابعة" : "تمت المتابعة"); }
            }} className={`press flex items-center justify-center gap-1 rounded-full py-2.5 text-[13px] font-bold ${following ? "bg-secondary text-muted-foreground" : "bg-primary text-primary-foreground"}`}>{following ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{following ? "متابَع" : "متابعة"}</button>
            <Link to="/messages" search={{ chat: id }} className="press flex items-center justify-center gap-1 rounded-full bg-secondary py-2.5 text-[13px] font-bold text-navy"><MessageCircle className="h-4 w-4" />رسالة</Link>
            <button onClick={() => toast("أرسل الهدية من داخل الغرفة")} className="press flex items-center justify-center gap-1 rounded-full gold-bg py-2.5 text-[13px] font-black text-navy"><GiftIcon className="h-4 w-4" />هدية</button>
          </>
        )}
      </div>
    </div>
  );
}
