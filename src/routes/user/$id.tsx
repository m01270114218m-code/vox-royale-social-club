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
  const self = id === "me";
  const following = (data?.follows ?? []).some((f: { follower_id: string; following_id: string }) => f.follower_id === data?.profile?.id && f.following_id === u.id);
  const cloudItem = (value: string | null, kind: string) => value?.startsWith("cloud-") ? data?.catalog.find(item => item.id === value.slice(6) && item.kind === kind) : undefined;
  const cloudFrame = cloudItem(u.frame, "frame"), cloudEntry = cloudItem(u.entry, "entry"), cloudBubble = cloudItem(u.bubble, "bubble");
  const entryMeta = (cloudEntry?.metadata ?? {}) as Record<string, unknown>;
  const entryPresentation = cloudEntry?.asset_id ? data?.assetPresentation?.find((item: { asset_id: string | null }) => item.asset_id === cloudEntry.asset_id) : undefined;
  const entryAudioKey = typeof entryMeta["audio_asset_key"] === "string" ? entryMeta["audio_asset_key"] : "";
  const entrySoundUrl = data?.assets?.find((asset: { id: string }) => asset.id === (entryPresentation as any)?.audio_asset_id)?.url
    || data?.assets?.find((asset: { asset_key?: string }) => asset.asset_key === entryAudioKey)?.url;
  const vipProtectionRaw = data?.settings?.find((setting: { key?: string }) => setting.key === "vip_protection")?.value;
  const vipProtection = vipProtectionRaw && typeof vipProtectionRaw === "object" && !Array.isArray(vipProtectionRaw) ? vipProtectionRaw as Record<string, unknown> : {};
  const vipTierRaw = data?.settings?.find((setting: { key?: string }) => setting.key === "vip_tiers")?.value;
  const vipTierRoot = vipTierRaw && typeof vipTierRaw === "object" && !Array.isArray(vipTierRaw) ? vipTierRaw as Record<string, unknown> : {};
  const vipTiers = vipTierRoot["tiers"] && typeof vipTierRoot["tiers"] === "object" && !Array.isArray(vipTierRoot["tiers"]) ? vipTierRoot["tiers"] as Record<string, unknown> : {};
  const vipTierRawCfg = vipTiers[String(u.vip)];
  const vipTierCfg = vipTierRawCfg && typeof vipTierRawCfg === "object" && !Array.isArray(vipTierRawCfg) ? vipTierRawCfg as Record<string, unknown> : {};
  const tierCardId = vipTierCfg["profile_card_enabled"] === false ? "" : String(vipTierCfg["profile_card_asset_id"] ?? "");
  const vipCardId = tierCardId || String(vipProtection["vip_profile_card_asset_id"] ?? "");
  const vipCardAsset = vipCardId ? data?.assets?.find((asset: { id: string; url?: string }) => asset.id === vipCardId) : undefined;
  const profileRow = data?.profiles?.find((row: { id: string }) => row.id === u.id);
  const vipActive = u.vip > 0 && (!profileRow?.vip_until || Date.parse(profileRow.vip_until) > Date.now());
  const items = [
    cloudFrame?.url ? { l: "إطار", img: cloudFrame.url, mime: cloudFrame.mime, n: cloudFrame.name } : u.frame && (u.frame.startsWith("/") || u.frame.startsWith("http")) ? { l: "إطار VIP", img: u.frame, mime: undefined, n: "VIP" + u.vip } : u.frame && frames[u.frame] && { l: "إطار", img: frames[u.frame]?.img ?? '', mime: undefined, n: frames[u.frame]?.n ?? '' },
    cloudEntry?.url ? { l: "دخولية", img: cloudEntry.url, mime: cloudEntry.mime, n: cloudEntry.name } : u.entry && (u.entry.startsWith("/") || u.entry.startsWith("http")) ? { l: "دخولية VIP", img: u.entry, mime: undefined, n: "VIP" + u.vip } : u.entry && entries[u.entry] && { l: "دخولية", img: entries[u.entry]?.img ?? '', mime: undefined, n: entries[u.entry]?.n ?? '' },
    cloudBubble?.url ? { l: "فقاعة", img: cloudBubble.url, mime: cloudBubble.mime, n: cloudBubble.name } : typeof u.bubble === "string" && (u.bubble.startsWith("/") || u.bubble.startsWith("http")) ? { l: "فقاعة VIP", img: u.bubble, mime: undefined, n: "VIP" + u.vip } : u.bubble !== "none" && bubbles[u.bubble] && { l: "فقاعة", img: bubbles[u.bubble]?.img ?? '', mime: undefined, n: bubbles[u.bubble]?.n ?? '' },
  ].filter(Boolean) as Array<{ l: string; img: string; mime?: string; n: string }>;
  return (
    <div className="pb-20">
      <div className="relative h-[190px]">
        <img src={images.ice} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background" />
        <div className="relative"><SubHeader title="" transparent /></div>
      </div>
      <div className={`-mt-20 flex flex-col items-center rounded-2xl px-4 pb-3 text-center ${vipActive && vipCardAsset?.url ? "border border-gold/60" : ""}`} style={vipActive && vipCardAsset?.url ? { backgroundImage: `url("${vipCardAsset.url}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
        <Avatar img={u.avatar} frame={u.frame} size={96} className="mx-6 mb-6 mt-3" ring="border-2 border-secondary shadow-lg" />
        <h1 className="flex items-center gap-1 text-[19px] font-black text-navy"><UserName uid={u.uid} name={u.name}/><span className="text-[14px]">{u.flag}</span></h1>
        <button onClick={() => { navigator.clipboard?.writeText(u.sid ?? u.uid); toast("تم نسخ ID"); }} className="mt-1 flex items-center gap-1 text-navy"><SpecialId uid={u.uid} sid={u.sid} /><Copy className="h-3.5 w-3.5 opacity-60" /></button>
        <UserBadges userId={id==='me'?data?.profile?.id ?? '':u.id}/>
        <div className="mt-1.5 flex items-center gap-1"><GenderChip g={u.gender} /><LevelChip level={u.level} /><VipChip vip={u.vip} /></div>
        <p className="mt-2 text-[12.5px] text-muted-foreground">{u.bio}</p>
      </div>
      <div className="space-y-3 px-3.5 pt-3">
        <div className="surface grid grid-cols-3 py-2 text-center">
          {[["المتابعون", u.fans], ["المتابَعون", u.following], ["الكاريزما", u.charm]].map(([l, n]) => <div key={l as string}><p className="text-[16px] font-black text-navy">{(n as number).toLocaleString("en")}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>)}
        </div>
        <div className="surface p-2.5">
          <p className="mb-2 text-[13px] font-extrabold text-navy">جدار الهدايا</p>
          <div className="grid grid-cols-4 gap-2">
            {u.gifts.map(([gi, c]) => <div key={gi} className="flex flex-col items-center rounded-xl bg-gradient-to-b from-accent/60 to-transparent py-1.5"><img src={gifts[gi]!.img} alt="" className="h-10 w-10" /><span className="text-[10.5px] font-bold text-navy">{gifts[gi]!.n}</span><span className="text-[10px] text-muted-foreground">×{c}</span></div>)}
          </div>
        </div>
        <div className="surface p-2.5">
          <p className="mb-2 text-[13px] font-extrabold text-navy">المقتنيات</p>
          {items.length ? <div className="grid grid-cols-3 gap-2">{items.map((d) => <div key={d.l} className="flex flex-col items-center rounded-xl bg-gradient-to-b from-accent/60 to-transparent py-1.5">{d.mime ? <Media src={d.img} mime={d.mime} controls={d.l === "دخولية" && /^video\//i.test(d.mime)} className="h-11 w-14 object-contain" /> : <img src={d.img} alt="" className="h-11 w-14 object-contain" />}{d.l === "دخولية" && entrySoundUrl && <button type="button" onClick={() => { const audio = new Audio(entrySoundUrl); audio.volume = 0.9; void audio.play().catch(() => toast("تعذّر تشغيل صوت الدخولية")); }} className="mt-1 rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-bold text-primary">تشغيل الصوت</button>}<span className="text-[10px] text-muted-foreground">{d.l}</span><span className="w-full truncate px-1 text-[11px] font-bold text-navy">{d.n}</span></div>)}</div> : <p className="text-center text-[12px] text-muted-foreground">لا توجد مقتنيات بعد</p>}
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
