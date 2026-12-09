import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Copy, Plus, Check, MessageCircle, Gift as GiftIcon, Pencil } from "lucide-react";
import { toast } from "@/components/app/toast";
import { SubHeader } from "@/components/app/AppShell";
import { images, gifts, frames, entries, bubbles, avatarAt, type User } from "@/components/app/data";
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
  const settings = data?.settings ?? [];
  const profiles = data?.profiles ?? [];
  const assets = data?.assets ?? [];
  const catalog = data?.catalog ?? [];
  const follows = data?.follows ?? [];
  const queryClient=useQueryClient();
  const { id } = Route.useParams();
  const p = useProfile();
  const cachedUser = findUser(id, p);
  const [loadedUser, setLoadedUser] = useState<User | null>(null);
  useEffect(() => {
    let active = true;
    setLoadedUser(null);
    if (cachedUser || id === "me") return () => { active = false; };
    (async () => {
      // The profile cache can be incomplete immediately after opening a room.
      // Resolve the route ID directly from Supabase instead of treating a cache miss
      // as a missing route (which previously made the app fall back to Home).
      let result = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
      if (!result.data && /^\d+$/.test(id)) {
        result = await supabase.from("profiles").select("*").eq("uid", id).maybeSingle();
      }
      if (!result.data) {
        result = await supabase.from("profiles").select("*").eq("special_id", id).maybeSingle();
      }
      const row = result.data as Record<string, unknown> | null;
      if (!active || !row) return;
      const displayName = String(row["display_name"] ?? row["name"] ?? row["username"] ?? `مستخدم ${id}`);
      const avatar = String(row["avatar_url"] ?? row["avatar"] ?? avatarAt(0));
      const level = Number(row["level"] ?? 1) || 1;
      const vip = Number(row["vip"] ?? row["vip_level"] ?? 0) || 0;
      const resolveEquippedAsset = (raw: unknown, kind: "frame" | "entry"): string | null => {
        const value = String(raw ?? "").trim();
        if (!value || value === "none") return null;
        if (value.startsWith("asset-") || value.startsWith("cloud-")) return value;
        const catalogItem = catalog.find(item => item.id === value && item.kind === kind);
        if (catalogItem) return `cloud-${catalogItem.id}`;
        const directAsset = assets.find((item: any) => item.id === value || item.asset_key === value);
        if (directAsset) return `asset-${directAsset.id}`;
        return value;
      };
      const frame = resolveEquippedAsset(row["frame"] ?? row["frame_id"] ?? row["equipped_frame"] ?? row["frame_asset_id"], "frame") as User["frame"];
      const entry = resolveEquippedAsset(row["entry"] ?? row["entry_id"] ?? row["equipped_entry"] ?? row["entry_asset_id"], "entry") as User["entry"];
      setLoadedUser({
        id: String(row["id"] ?? id),
        uid: String(row["uid"] ?? id),
        name: displayName,
        avatar,
        frame,
        bubble: "none",
        entry,
        sid: row["special_id"] == null ? null : String(row["special_id"]),
        level,
        vip,
        gender: row["gender"] === "f" ? "f" : "m",
        flag: String(row["country"] ?? ""),
        bio: String(row["bio"] ?? ""),
        fans: 0,
        following: 0,
        charm: Number(row["gift_value"] ?? row["charm"] ?? 0) || 0,
        wealth: Number(row["coins"] ?? 0) || 0,
        gifts: [],
      });
    })().catch((error) => console.error("[UserProfile] profile lookup failed", error));
    return () => { active = false; };
  }, [id, cachedUser]);
  const u = cachedUser ?? loadedUser;
  if (!u) return <div><SubHeader title="الملف الشخصي" /><p className="p-6 text-center text-muted-foreground">جاري تحميل الملف الشخصي…</p></div>;
  const vipSettingsRaw = settings.find((row: { key?: string }) => row.key === "vip_tiers")?.value;
  const vipSettings = vipSettingsRaw && typeof vipSettingsRaw === "object" && !Array.isArray(vipSettingsRaw) ? vipSettingsRaw as Record<string, unknown> : {};
  const vipTierMap = vipSettings["tiers"] && typeof vipSettings["tiers"] === "object" && !Array.isArray(vipSettings["tiers"]) ? vipSettings["tiers"] as Record<string, unknown> : {};
  const vipTierRaw = vipTierMap[String(u.vip)];
  const vipTier = vipTierRaw && typeof vipTierRaw === "object" && !Array.isArray(vipTierRaw) ? vipTierRaw as Record<string, unknown> : {};
  const vipProfile = profiles.find((profile) => profile.id === u.id || String(profile.uid) === String(u.uid));
  const vipActive = u.vip > 0 && (!vipProfile?.vip_until || Date.parse(vipProfile.vip_until) > Date.now());
  const userCardSettingRaw = data?.settings.find((setting: { key?: string }) => setting.key === "user_profile_cards")?.value;
  const userCardSetting = userCardSettingRaw && typeof userCardSettingRaw === "object" && !Array.isArray(userCardSettingRaw) ? userCardSettingRaw as Record<string, unknown> : {};
  const userCardMap = userCardSetting["by_user"] && typeof userCardSetting["by_user"] === "object" && !Array.isArray(userCardSetting["by_user"]) ? userCardSetting["by_user"] as Record<string, unknown> : {};
  const assignedProfileCardId = String(userCardMap[u.uid] ?? (u.sid ? userCardMap[u.sid] : undefined) ?? userCardMap[u.id] ?? "").trim();
  const assignedProfileCard = assignedProfileCardId ? assets.find((asset: { id: string; asset_key?: string; url?: string }) => (asset.id === assignedProfileCardId || asset.asset_key === assignedProfileCardId) && !!asset.url) : undefined;
  const vipProfileCardAssetId = vipActive ? String(vipTier["profile_card_asset_id"] ?? "") : "";
  const vipProfileCard = vipProfileCardAssetId ? data?.assets.find((asset: { id: string; url?: string }) => asset.id === vipProfileCardAssetId && asset.url) : undefined;
  const profileCardAsset = assignedProfileCard || vipProfileCard;
  const self = id === "me";
  const following = follows.some((f: { follower_id: string; following_id: string }) => f.follower_id === data?.profile?.id && f.following_id === u.id);
  const cloudItem = (value: string | null, kind: string) => value?.startsWith("cloud-") ? catalog.find(item => item.id === value.slice(6) && item.kind === kind && item.enabled) : undefined;
  const directAsset = (value: string | null, kind: string) => {
    if (!value) return undefined;
    const key = value.startsWith("asset-") ? value.slice(6) : value;
    return assets.find((asset: any) => (asset.id === key || asset.asset_key === key) && asset.url && (asset.category === kind || asset.kind === kind || value.startsWith("asset-")));
  };
  const cloudFrame = cloudItem(u.frame, "frame"), cloudEntry = cloudItem(u.entry, "entry"), cloudBubble = cloudItem(u.bubble, "bubble");
  const directFrame = directAsset(u.frame, "frame"), directEntry = directAsset(u.entry, "entry");
  const items = [
    directFrame?.url ? { l: "إطار", img: directFrame.url, mime: directFrame.mime, n: directFrame.name || "إطار" } : cloudFrame?.url ? { l: "إطار", img: cloudFrame.url, mime: cloudFrame.mime, n: cloudFrame.name } : u.frame && frames[u.frame] && { l: "إطار", img: frames[u.frame]?.img ?? '', n: frames[u.frame]?.n ?? '' },
    directEntry?.url ? { l: "دخولية", img: directEntry.url, mime: directEntry.mime, n: directEntry.name || "دخولية" } : cloudEntry?.url ? { l: "دخولية", img: cloudEntry.url, mime: cloudEntry.mime, n: cloudEntry.name } : u.entry && entries[u.entry] && { l: "دخولية", img: entries[u.entry]?.img ?? '', n: entries[u.entry]?.n ?? '' },
    cloudBubble?.url ? { l: "فقاعة", img: cloudBubble.url, mime: cloudBubble.mime, n: cloudBubble.name } : u.bubble !== "none" && bubbles[u.bubble] && { l: "فقاعة", img: bubbles[u.bubble]?.img ?? '', n: bubbles[u.bubble]?.n ?? '' },
  ].filter((x): x is { l: string; img: string; n: string; mime?: string } => !!x);
  return (
    <div className="pb-20">
      <div className="relative h-[190px]">
        <img src={images.ice} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background" />
        <div className="relative"><SubHeader title="" transparent /></div>
      </div>
      <section
        className={`profile-card-shell relative isolate mx-3 -mt-20 h-[432px] min-h-[432px] max-h-[432px] overflow-hidden rounded-2xl ${profileCardAsset?.url ? "bg-transparent" : "bg-white"}`}
        style={profileCardAsset?.url ? {
          backgroundImage: `url("${profileCardAsset.url.replace(/"/g, "%22")}")`,
          backgroundSize: "100% 100%",
          backgroundPosition: "center center",
          backgroundRepeat: "no-repeat",
        } : undefined}
      >
        {/* The selected VIP artwork is a background only; the content uses fixed slots so its layout never moves with the artwork. */}
        <div className="relative z-10 grid grid-rows-[108px_38px_34px_38px_38px_52px_64px] gap-1.5 px-3 py-3 text-center">
          <div className="flex min-w-0 items-center justify-center">
            <Avatar img={u.avatar} frame={u.frame} size={96} className="shrink-0" ring="border-2 border-white shadow-[0_3px_12px_rgba(0,0,0,.45)]" />
          </div>
          <div className="flex min-w-0 items-center justify-center">
            <h1 className={`flex h-[34px] max-w-full min-w-0 items-center justify-center gap-1 rounded-full px-3 text-[17px] font-black text-slate-950 ${profileCardAsset ? "border-0 bg-transparent shadow-none" : "border border-slate-300 bg-white/95 shadow-md"}`}>
              <span className="min-w-0 truncate"><UserName uid={u.uid} name={u.name} className="!text-slate-950" /></span>
              <span className="shrink-0 text-[14px]">{u.flag}</span>
            </h1>
          </div>
          <div className="flex min-w-0 items-center justify-center">
            <button type="button" aria-label="نسخ رقم المستخدم" onClick={() => { navigator.clipboard?.writeText(u.sid ?? u.uid); toast("تم نسخ ID"); }} className={`inline-flex h-[30px] max-w-full items-center justify-center gap-1 rounded-full px-3 text-slate-950 ${profileCardAsset ? "border-0 bg-transparent shadow-none" : "border border-slate-300 bg-white/95 shadow-md"}`}>
              <SpecialId uid={u.uid} sid={u.sid} />
              <Copy className="h-3.5 w-3.5 shrink-0 opacity-70" />
            </button>
          </div>
          <div className={`flex min-w-0 items-center justify-center overflow-x-auto overflow-y-hidden rounded-xl px-2 ${profileCardAsset ? "border-0 bg-transparent shadow-none" : "border border-slate-200 bg-white/95 shadow-md"}`}>
            <UserBadges userId={id === "me" ? data?.profile?.id ?? "" : u.id} nowrap />
          </div>
          <div className={`flex min-w-0 items-center justify-center gap-1 overflow-hidden rounded-full px-2 text-slate-950 ${profileCardAsset ? "border-0 bg-transparent shadow-none" : "border border-slate-200 bg-white/95 shadow-md"}`}>
            <GenderChip g={u.gender} />
            <LevelChip level={u.level} />
            <VipChip vip={u.vip} uid={u.uid} />
          </div>
          <div className={`flex min-w-0 items-center justify-center overflow-hidden rounded-xl px-3 py-1.5 text-slate-900 ${profileCardAsset ? "border-0 bg-transparent shadow-none" : "border border-slate-200 bg-white/95 shadow-md"}`}>
            <p className="line-clamp-2 w-full break-words text-[12px] font-semibold leading-[18px]">{u.bio?.trim() || "لا توجد نبذة تعريفية"}</p>
          </div>
          <div className={`grid min-w-0 grid-cols-3 items-center divide-x divide-x-reverse divide-slate-200 rounded-xl px-1 py-1 text-center ${profileCardAsset ? "border-0 bg-transparent shadow-none" : "border border-slate-200 bg-white/95 shadow-md"}`}>
            {[
              { label: "المتابعون", value: u.fans },
              { label: "المتابَعون", value: u.following },
              { label: "الكاريزما", value: u.charm },
            ].map((stat) => (
              <div key={stat.label} className="flex min-w-0 flex-col items-center justify-center gap-0.5 px-1">
                <p className="max-w-full truncate text-[15px] font-black leading-5 tabular-nums text-slate-950">{Number(stat.value ?? 0).toLocaleString("en")}</p>
                <p className="max-w-full truncate text-[10px] font-bold leading-4 text-slate-600">{stat.label}</p>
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
          {u.gifts.some(([gi]) => !!gifts[gi]) ? (
            <div className="grid grid-cols-4 gap-2">
              {u.gifts.filter(([gi]) => !!gifts[gi]).map(([gi, c]) => <div key={gi} className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-border/60 bg-secondary/70 px-1 py-2">
                <img src={gifts[gi]?.img ?? ""} alt="" loading="lazy" decoding="async" className="h-11 w-11 object-contain" />
                <span className="w-full truncate text-center text-[10px] font-bold text-navy">{gifts[gi]?.n ?? "هدية"}</span>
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
                <Media src={d.img} mime={d.mime ?? ""} alt="" className="h-12 w-14 object-contain" />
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
