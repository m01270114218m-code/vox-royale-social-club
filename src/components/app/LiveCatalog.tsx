import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from './toast';
import { useRef, useState, type ReactNode } from 'react';
import { useCloud, useCloudActions } from './cloud';
import { Coin } from './AppShell';
import { avatars } from './data';
import { Sheet, Media, VipChip, mediaKind } from './ui';
import { remainingLabel, stillValid } from './daily';
import { BannerCarousel } from './BannerCarousel';

const OWN = ['frame', 'entry', 'bubble', 'sid', 'seat', 'badge', 'vip'];
function TapToPlayVideo({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  return <video
    ref={ref}
    src={src}
    muted
    playsInline
    preload="auto"
    controls={false}
    className={className}
    onLoadedData={event => {
      const video = event.currentTarget;
      video.pause();
    }}
    onClick={() => {
      const video = ref.current;
      if (!video) return;
      if (video.paused) {
        void video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
      } else {
        video.pause();
        setPlaying(false);
      }
    }}
    onEnded={() => setPlaying(false)}
    aria-label={playing ? "إيقاف معاينة الفيديو" : "تشغيل معاينة الفيديو"}
  />;
}

function CatalogPreviewMedia({ src, mime, alt, className }: { src: string; mime?: string | null; alt: string; className: string }) {
  const kind = mediaKind(src, mime);
  if (kind === "video") return <TapToPlayVideo src={src} className={className} />;
  if (kind === "image") return <img src={src} alt={alt} loading="eager" decoding="async" className={`object-contain ${className}`} onError={event => { event.currentTarget.style.visibility = "hidden"; }} />;
  return <Media src={src} mime={mime} alt={alt} loop controls={false} className={className} />;
}

/** Items published by the administration: store goods, banners, events. */
export function LiveCatalog({ kind, home = false, empty }: { kind?: string; home?: boolean; empty?: ReactNode }) {
  const { data } = useCloud();
  const act = useCloudActions();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const me = data?.profile?.id;
  const now = Date.now();
  const ownedOf = (id: string) => data?.items.find(i => i.user_id === me && i.catalog_id === id);
  const list = data?.catalog.filter(c => c.enabled && stillValid(c.publish_until, now) && (kind ? c.kind === kind : home ? c.home : OWN.includes(c.kind) && c.kind !== 'vip') && (home || !OWN.includes(c.kind) || c.in_store)) ?? [];
  const sel = data?.catalog.find(c => c.id === selected);
  const ownedItem = sel ? ownedOf(sel.id) : undefined;
  const applyImmediateEquip = (catalogId: string, kind: string, expiresAt: string | null, confirmedBalance?: number) => {
    if (!me) return;
    const optimisticId = `optimistic:${me}:${catalogId}`;
    qc.setQueriesData({ queryKey: ['cloud'] }, (previous: any) => {
      if (!previous) return previous;
      const sameKind = new Set((previous.catalog ?? []).filter((item: any) => item.kind === kind).map((item: any) => item.id));
      const items = (previous.items ?? []).map((item: any) =>
        item.user_id === me && sameKind.has(item.catalog_id) ? { ...item, equipped: item.catalog_id === catalogId } : item
      );
      if (!items.some((item: any) => item.user_id === me && item.catalog_id === catalogId)) {
        items.push({ id: optimisticId, user_id: me, catalog_id: catalogId, equipped: true, expires_at: expiresAt, created_at: new Date().toISOString(), quantity: 1 });
      }
      const equippedItems = (previous.equippedItems ?? []).filter((item: any) =>
        !(item.user_id === me && sameKind.has(item.catalog_id))
      );
      equippedItems.push({ id: optimisticId, user_id: me, catalog_id: catalogId, equipped: true, expires_at: expiresAt });
      const hasBalance = Number.isFinite(Number(confirmedBalance));
      const profile = hasBalance ? { ...previous.profile, coins: Number(confirmedBalance) } : previous.profile;
      const profiles = hasBalance
        ? (previous.profiles ?? []).map((person: any) => person.id === me ? { ...person, coins: Number(confirmedBalance) } : person)
        : previous.profiles;
      return { ...previous, profile, profiles, items, equippedItems };
    });
  };
  if (!list.length) return <>{empty ?? null}</>;
  const purchase = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      if (ownedItem || sel.kind === "vip") {
        if (await act(ownedItem ? "equip" : "buy", { id: sel.id }, ownedItem ? "تم الارتداء" : "تم الشراء")) {
          if (ownedItem) applyImmediateEquip(sel.id, sel.kind, ownedItem.expires_at);
          setSelected(null);
        }
        return;
      }
      const { data: result, error } = await (supabase as any).rpc("purchase_catalog_item_with_vip_discount", { p_catalog_id: sel.id });
      if (error) throw new Error(error.message);
      if (!result?.ok) throw new Error("لم يؤكد الخادم إتمام الشراء");
      // The server RPC has already equipped the purchased frame. Publish the
      // confirmed item into the local query snapshot immediately so the profile
      // frame changes on this render; reconcile the full cloud snapshot later.
      applyImmediateEquip(sel.id, sel.kind, result.expires_at ?? null, Number(result.balance));
      setSelected(null);
      const discount = Number(result.discount_percent ?? 0);
      toast.success(discount > 0 ? "تم الشراء بخصم VIP " + discount + "%" : "تم الشراء بنجاح");
      void qc.invalidateQueries({ queryKey: ["cloud"] }).catch(error => console.warn("[store] background refresh failed:", error));
    } catch (error) { toast(error instanceof Error ? error.message : "تعذّر إتمام الشراء"); }
    finally { setBusy(false); }
  };
  if (home || kind === 'banner') return <BannerCarousel slides={list} variant={home ? "home" : "compact"} />;
  const wide = kind === 'event';
  return <><div className={wide ? 'space-y-3' : 'grid grid-cols-3 gap-2'}>{list.map(c => {
    const owned = ownedOf(c.id);
    const link = c.link && /^https:\/\//.test(c.link) ? c.link : '';
    if (wide) {
      const inner = <>{c.url && <Media src={c.url} mime={c.mime} alt={c.name} className="aspect-[2.6/1] w-full object-cover" />}{(c.description || !c.url) && <div className="px-3 py-2"><p className="text-[13px] font-black text-navy">{c.name}</p>{c.description && <p className="mt-0.5 text-[11.5px] text-muted-foreground">{c.description}</p>}</div>}</>;
      return link ? <a key={c.id} href={link} target="_blank" rel="noopener noreferrer" className="surface press block overflow-hidden">{inner}</a> : <div key={c.id} className="surface overflow-hidden">{inner}</div>;
    }
    return <button type="button" key={c.id} onClick={() => setSelected(c.id)} className="surface press flex min-w-0 flex-col items-center gap-1 p-2 text-center">
      <span className="grid h-20 w-full place-items-center">{c.kind === 'vip' ? <span className="scale-[2.7]"><VipChip vip={c.rank} /></span> : c.url && <Media src={c.url} mime={c.mime} alt={c.name} preview={c.kind === 'entry'} className="h-20 w-full" />}</span>
      <span className="w-full truncate text-[12px] font-bold text-navy">{c.name}</span>
      <span className="text-[10px] text-muted-foreground">{owned ? remainingLabel(owned.expires_at, now) : c.duration_days ? `${c.duration_days} يوم` : 'دائم'}</span>
      {owned ? <span className={`rounded-full px-2 text-[10.5px] font-bold ${owned.equipped ? 'bg-primary/10 text-primary' : 'bg-muted text-navy'}`}>{owned.equipped ? 'مُرتدى' : 'ارتداء'}</span> : <Coin n={c.price} className="text-[11.5px] text-navy" />}
    </button>;
  })}</div><Sheet open={!!sel} onClose={() => setSelected(null)} title={sel?.name ?? ''}>{sel && <div className="space-y-4 px-4 pt-3"><div className="relative mx-auto flex h-44 w-full max-w-[300px] items-center justify-center overflow-hidden rounded-xl bg-muted/30">
    {sel.kind === 'frame' && <div className="relative grid h-36 w-36 shrink-0 place-items-center">
      <img src={data?.profile?.avatar_url || data?.profile?.avatar || avatars[0]} alt={data?.profile?.name || 'صورة المستخدم'} loading="eager" decoding="async" className="absolute z-0 h-24 w-24 rounded-full object-cover" />
      {sel.url && <CatalogPreviewMedia src={sel.url} mime={sel.mime} alt={sel.name} className="absolute inset-0 z-10 h-full w-full object-contain" />}
    </div>}
    {sel.kind === 'entry' && <div className="relative grid h-40 w-full max-w-[260px] place-items-center">
      <img src={data?.profile?.avatar_url || data?.profile?.avatar || avatars[0]} alt={data?.profile?.name || 'صورة المستخدم'} loading="eager" decoding="async" className="absolute z-0 h-24 w-24 rounded-full object-cover" />
      {sel.url && <CatalogPreviewMedia src={sel.url} mime={sel.mime} alt={sel.name} className="absolute inset-0 z-10 h-full w-full object-contain" />}
    </div>}
    {sel.kind !== 'frame' && sel.kind !== 'entry' && sel.kind === 'vip' && <span className="scale-[4]"><VipChip vip={sel.rank} /></span>}
    {sel.kind !== 'frame' && sel.kind !== 'entry' && sel.kind !== 'vip' && sel.url && <CatalogPreviewMedia src={sel.url} mime={sel.mime} alt={sel.name} className="h-40 w-64 object-contain" />}
    {sel.kind === 'bubble' && <p className="absolute inset-x-6 z-20 text-center text-[13px] font-semibold text-navy">أهلاً بالجميع، نورتوا الغرفة</p>}
  </div>{(sel.kind === 'frame' || sel.kind === 'entry') && <p className="text-center text-[11px] font-bold text-navy">{data?.profile?.name || 'حساب المستخدم'} · معاينة مباشرة على صورتك</p>}
    {sel.description && <p className="text-center text-[12px] text-muted-foreground">{sel.description}</p>}
    <p className="text-center text-[12px] font-bold text-navy">{ownedItem ? `المتبقي: ${remainingLabel(ownedItem.expires_at, now)}` : `المدة: ${sel.duration_days ? `${sel.duration_days} يوم` : 'دائم'}`}</p>
    {OWN.includes(sel.kind) && <Button disabled={!data?.profile || busy || ownedItem?.equipped} className="h-11 w-full font-black" onClick={() => void purchase()}>{ownedItem?.equipped ? 'مُرتدى' : ownedItem ? 'ارتداء' : <>شراء <Coin n={sel.price} /></>}</Button>}</div>}</Sheet></>;
}
