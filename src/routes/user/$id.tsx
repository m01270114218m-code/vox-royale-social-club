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
  const cardDisplayRaw = data?.settings.find((row: { key?: string }) => row.key === "profile_card_display")?.value;
  const cardDisplay = cardDisplayRaw && typeof cardDisplayRaw === "object" && !Array.isArray(cardDisplayRaw) ? cardDisplayRaw as Record<string, unknown> : {};
  const cardFontScale = Math.max(.9, Math.min(1.4, Number(cardDisplay["font_scale"] ?? 1.12) || 1.12));
  // Dark translucent reading surfaces preserve the selected artwork while keeping every text row legible.
  const cardPanelOpacity = Math.max(.5, Math.min(.85, Number(cardDisplay["panel_opacity"] ?? .72) || .72));
  const configuredCardTextColor = /^#[0-9a-fA-F]{6}$/.test(String(cardDisplay["text_color"] ?? "")) ? String(cardDisplay["text_color"]) : "#FFFFFF";
  const cardTextColorValue = Number.parseInt(configuredCardTextColor.slice(1), 16);
  const cardTextLuminance = (0.2126 * ((cardTextColorValue >> 16) & 255)) + (0.7152 * ((cardTextColorValue >> 8) & 255)) + (0.0722 * (cardTextColorValue & 255));
  const cardTextColor = cardTextLuminance < 145 ? "#FFFFFF" : configuredCardTextColor;
  const cardPanelStyle = {
    backgroundColor: `rgba(8, 14, 28, ${cardPanelOpacity})`, color: cardTextColor,
    borderColor: "rgba(255,255,255,.42)",
    boxShadow: "0 3px 12px rgba(0,0,0,.42), inset 0 1px 0 rgba(255,255,255,.12)",
    textShadow: "0 1px 3px rgba(0,0,0,.9)", WebkitTextStroke: "0.2px rgba(0,0,0,.55)", backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)",
  };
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
  const cardDisplayUsers = cardDisplay["user_cards"] && typeof cardDisplay["user_cards"] === "object" && !Array.isArray(cardDisplay["user_cards"])
    ? cardDisplay["user_cards"] as Record<string, unknown> : {};
  const userSpecificCardAssetId = vipProfile?.id ? String(cardDisplayUsers[vipProfile.id] ?? "") : "";
  const profileCardAssetId = userSpecificCardAssetId || (vipActive ? String(vipTier["profile_card_asset_id"] ?? "") : "");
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
      <section className="profile-card-shell relative isolate mx-3 -mt-20 h-[432px] min-h-[432px] overflow-hidden rounded-2xl" style={!profileCardAsset?.url ? { backgroundColor: "#FFFFFF", border: "1px solid rgba(148,163,184,.55)" } : undefined}>
        {profileCardAsset?.url && <Media src={profileCardAsset.url} mime={profileCardAsset.mime ?? ""} alt="" className="profile-card-art pointer-events-none absolute inset-0 z-0 h-full w-full !object-fill" />}
        {/* The selected VIP artwork is a background only; the content uses fixed slots so its layout never moves with the artwork. */}
        <div className="relative z-10 grid grid-rows-[108px_38px_34px_38px_38px_52px_64px] gap-1.5 px-3 py-3 text-center">
          <div className="flex min-w-0 items-center justify-center">
            <Avatar img={u.avatar} frame={u.frame} size={96} className="shrink-0" ring="border-2 border-white shadow-[0_3px_12px_rgba(0,0,0,.45)]" />
          </div>
          <div className="flex min-w-0 items-center justify-center">
            <h1 style={{ ...cardPanelStyle, fontSize: `${17 * cardFontScale}px` }} className="flex h-[34px] max-w-full min-w-0 items-center justify-center gap-1 rounded-full border border-slate-300 px-3 font-black shadow-md">
              <span className="min-w-0 truncate" style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,.9))" }}><UserName uid={u.uid} name={u.name} /></span>
              <span className="shrink-0 text-[14px]">{u.flag}</span>
            </h1>
          </div>
          <div className="flex min-w-0 items-center justify-center">
            <button type="button" aria-label="نسخ رقم المستخدم" onClick={() => { navigator.clipboard?.writeText(u.sid ?? u.uid); toast("تم نسخ ID"); }} style={cardPanelStyle} className="inline-flex h-[30px] max-w-full items-center justify-center gap-1 rounded-full border border-slate-300 px-3 shadow-md">
              <span style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,.9))" }}><SpecialId uid={u.uid} sid={u.sid} /></span>
              <Copy className="h-3.5 w-3.5 shrink-0 opacity-70" />
            </button>
          </div>
          <div style={cardPanelStyle} className="flex min-w-0 items-center justify-center overflow-x-auto overflow-y-hidden rounded-xl border border-slate-200 px-2 shadow-md">
            <UserBadges userId={id === "me" ? data?.profile?.id ?? "" : u.id} nowrap />
          </div>
          <div style={cardPanelStyle} className="flex min-w-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-slate-200 px-2 shadow-md">
            <GenderChip g={u.gender} />
            <LevelChip level={u.level} />
            <VipChip vip={u.vip} uid={u.uid} />
          </div>
          <div style={cardPanelStyle} className="flex min-w-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 px-3 py-1.5 shadow-md">
            <p style={{ fontSize: `${12 * cardFontScale}px`, lineHeight: `${18 * cardFontScale}px`, color: cardTextColor, textShadow: "0 1px 3px rgba(0,0,0,.9)" }} className="line-clamp-2 w-full break-words font-bold">{u.bio?.trim() || "لا توجد نبذة تعريفية"}</p>
          </div>
          <div style={cardPanelStyle} className="grid min-w-0 grid-cols-3 items-center divide-x divide-x-reverse divide-slate-200 rounded-xl border border-slate-200 px-1 py-1 text-center shadow-md">
            {[
              { label: "المتابعون", value: u.fans },
              { label: "المتابَعون", value: u.following },
              { label: "الكاريزما", value: u.charm },
            ].map((stat) => (
              <div key={stat.label} className="flex min-w-0 flex-col items-center justify-center gap-0.5 px-1">
                <p style={{ fontSize: `${15 * cardFontScale}px`, color: cardTextColor, textShadow: "0 1px 3px rgba(0,0,0,.9)" }} className="max-w-full truncate font-black leading-5 tabular-nums">{Number(stat.value ?? 0).toLocaleString("en")}</p>
                <p style={{ fontSize: `${10 * cardFontScale}px`, color: cardTextColor, opacity: 1, textShadow: "0 1px 3px rgba(0,0,0,.9)" }} className="max-w-full truncate font-bold leading-4">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div className="space-y-3 px-3.5 pt-3">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[13px] font-extrabold text-navy">جدار الهدايا</p>
            <span className="text-[10px] font-semibold text-muted-foreground">{u.gifts.length} هدية</span>
          </div>
          {u.gifts.length ? (
            <div className="grid grid-cols-4 gap-2">
              {u.gifts.map(([gi, c]) => <div key={gi} className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-border/60 bg-secondary/70 px-1 py-2">
                <img src={gifts[gi]!.img} alt="" loading="lazy" decoding="async" className="h-11 w-11 object-contain" />
                <span className="w-full truncate text-center text-[10px] font-bold text-navy">{gifts[gi]!.n}</span>
                <span className="rounded-full bg-background px-2 py-0.5 text-[10px] font-black tabular-nums text-muted-foreground">×{c}</span>
              </div>)}
            </div>
          ) : <p className="rounded-xl bg-secondary/60 px-3 py-4 text-center text-[12px] text-muted-foreground">لا توجد هدايا بعد</p>}
        </section>
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
          <p className="mb-3 text-[13px] font-extrabold text-navy">المقتنيات</p>
          {items.length ? (
            <div className="grid grid-cols-3 gap-2">
              {items.map((d) => <div key={d.l} className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-border/60 bg-secondary/70 px-1 py-2">
                <img src={d.img} alt="" loading="lazy" decoding="async" className="h-12 w-14 object-contain" />
                <span className="text-[10px] font-semibold text-muted-foreground">{d.l}</span>
                <span className="w-full truncate px-1 text-center text-[11px] font-bold text-navy">{d.n}</span>
              </div>)}
            </div>
          ) : <p className="rounded-xl bg-secondary/60 px-3 py-4 text-center text-[12px] text-muted-foreground">لا توجد مقتنيات بعد</p>}
        </section>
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
