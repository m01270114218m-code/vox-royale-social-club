import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useCloud, useCloudActions } from './cloud';
import { Media, Sheet } from './ui';
import { stillValid } from './daily';
import { toast } from './toast';

const TABS = [
  { id: 'all', label: 'الكل' }, { id: 'frame', label: 'الإطارات' },
  { id: 'entry', label: 'الدخوليات' }, { id: 'bubble', label: 'الفقاعات' },
  { id: 'seat', label: 'المقاعد' }, { id: 'vip', label: 'VIP' },
  { id: 'badge', label: 'الشارات' }, { id: 'level', label: 'بطاقات المستوى' },
] as const;
const KIND_LABEL: Record<string, string> = {
  frame: 'إطار', entry: 'دخولية', bubble: 'فقاعة', seat: 'مقعد',
  vip: 'VIP', badge: 'شارة', level: 'بطاقة مستوى',
};

export function Wardrobe({ iconSrc }: { iconSrc?: string }) {
  const { data } = useCloud();
  const act = useCloudActions();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const now = Date.now();
  const me = data?.profile?.id;
  const inventory = useMemo(() => {
    const rows = (data?.items ?? [])
      .filter(item => item.user_id === me)
      .flatMap(item => {
        const catalog = data?.catalog.find(c => c.id === item.catalog_id);
        return catalog && ['frame','entry','bubble','seat','vip','badge','level'].includes(catalog.kind)
          ? [{ item, catalog }] : [];
      });
    const groups = new Map<string, { key: string; item: typeof rows[number]['item']; catalog: typeof rows[number]['catalog']; rows: typeof rows }>();
    for (const row of rows) {
      const key = `${row.catalog.kind}:${row.catalog.asset_id || row.catalog.id}`;
      const current = groups.get(key);
      if (current) current.rows.push(row);
      else groups.set(key, { key, item: row.item, catalog: row.catalog, rows: [row] });
    }
    return [...groups.values()].map(group => {
      group.rows.sort((a, b) => Number(b.item.equipped) - Number(a.item.equipped) || Date.parse(b.item.expires_at ?? '9999-12-31') - Date.parse(a.item.expires_at ?? '9999-12-31'));
      const primary = group.rows[0]!;
      const permanent = group.rows.some(row => row.item.expires_at === null);
      const days = permanent ? null : group.rows.reduce((sum, row) => sum + Math.max(0, Math.ceil((Date.parse(row.item.expires_at ?? '') - now) / 86400000)), 0);
      return { ...group, item: primary.item, catalog: primary.catalog, itemIds: group.rows.map(row => row.item.id), daysRemaining: days, expired: !permanent && days === 0 };
    }).sort((a, b) => Number(b.item.equipped) - Number(a.item.equipped));
  }, [data?.items, data?.catalog, me, now]);
  const visible = inventory.filter(row => tab === 'all' || row.catalog.kind === tab);
  const chosen = inventory.find(row => row.key === selected);
  const expired = (row: (typeof inventory)[number]) => row.expired;
  const unavailable = (row: (typeof inventory)[number]) => !row.catalog.enabled || !stillValid(row.catalog.publish_until, now);
  const toggle = async (row: (typeof inventory)[number]) => {
    if (busy || (!row.item.equipped && (expired(row) || unavailable(row)))) return;
    if (row.catalog.kind === 'badge' || row.catalog.kind === 'level') { toast('هذا الأصل للعرض فقط ولا يحتاج إلى تفعيل'); return; }
    setBusy(row.key);
    try {
      const action = row.item.equipped ? 'unequip' : 'equip';
      const ok = await act(action, { id: row.catalog.id }, row.item.equipped ? 'تم خلع العنصر' : 'تم تفعيل العنصر');
      if (ok) setSelected(null);
    } finally { setBusy(null); }
  };
  const discard = async (row: (typeof inventory)[number]) => {
    if (busy || !window.confirm('حذف هذا العنصر من حقيبتك نهائياً؟')) return;
    setBusy(row.key);
    try {
      let ok = true;
      for (const id of row.itemIds) { if (!await act('discard_item', { id }, '')) { ok = false; break; } }
      if (ok) setSelected(null);
    } finally { setBusy(null); }
  };
  return (
    <><button type="button" onClick={() => setOpen(true)} className="surface press flex w-full items-center justify-between px-3.5 py-3 text-right"><span className="flex min-w-0 flex-1 items-center gap-3">{iconSrc && <img src={iconSrc} alt="" className="h-9 w-9 shrink-0 object-contain" />}<span><span className="block text-[15px] font-black text-navy">حقيبتي</span><span className="block text-[11px] text-muted-foreground">اضغط لعرض مقتنياتك وإدارة تفعيلها</span></span></span><span className="flex items-center gap-2"><span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{inventory.length} عنصر</span><span className="text-muted-foreground">›</span></span></button><Sheet open={open} onClose={() => setOpen(false)} title="حقيبتي"><section className="surface overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-3">
        <div><h2 className="text-[15px] font-black text-navy">حقيبتي</h2><p className="text-[11px] text-muted-foreground">كل العناصر التي امتلكها وإدارة تفعيلها</p></div>
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{inventory.length} عنصر</span>
      </div>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-3">
        {TABS.map(item => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`chip press shrink-0 ${tab === item.id ? 'chip-active' : ''}`}>{item.label}</button>)}
      </div>
      {!me ? <p className="px-3 py-8 text-center text-[12px] text-muted-foreground">سجّل الدخول لعرض حقيبتك</p>
      : !visible.length ? <p className="px-3 py-8 text-center text-[12px] text-muted-foreground">{inventory.length ? 'لا توجد عناصر في هذا القسم' : 'حقيبتك فارغة حالياً. العناصر التي تشتريها أو تستلمها ستظهر هنا.'}</p>
      : <div className="grid grid-cols-3 gap-2 px-3 pb-3">
        {visible.map((row) => { const { item, catalog } = row;
          const isExpired = row.expired;
          const isUnavailable = !catalog.enabled || !stillValid(catalog.publish_until, now);
          return <button key={row.key} type="button" onClick={() => setSelected(row.key)} className="surface press flex min-w-0 flex-col items-center gap-1.5 p-2 text-center">
            <span className="grid h-[76px] w-full place-items-center">{catalog.url ? <Media src={catalog.url} mime={catalog.mime} alt={catalog.name} className="h-[72px] w-full object-contain" /> : <span className="text-[12px] font-black text-navy">{catalog.name}</span>}</span>
            <span className="w-full truncate text-[11.5px] font-bold text-navy">{catalog.name}</span>
            <span className={`text-[10px] ${isExpired || isUnavailable ? 'text-destructive' : 'text-muted-foreground'}`}>{isExpired ? 'منتهي' : isUnavailable ? 'غير متاح حالياً' : row.daysRemaining === null ? 'دائم' : `${row.daysRemaining} يوم`}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.equipped ? 'bg-primary/10 text-primary' : 'bg-muted text-navy'}`}>{item.equipped ? 'مُفعّل' : 'غير مُفعّل'}</span>
          </button>;
        })}
      </div>}
      <Sheet open={!!chosen} onClose={() => setSelected(null)} title={chosen?.catalog.name ?? 'العنصر'}>
        {chosen && <div className="space-y-3 px-4 pb-4 pt-2">
          <div className="grid h-36 place-items-center">{chosen.catalog.url ? <Media src={chosen.catalog.url} mime={chosen.catalog.mime} alt={chosen.catalog.name} controls={chosen.catalog.kind === 'entry'} className="h-32 w-full object-contain" /> : <p className="font-black text-navy">{chosen.catalog.name}</p>}</div>
          <p className="text-center text-[12px] text-muted-foreground">{KIND_LABEL[chosen.catalog.kind] ?? 'عنصر'} · {(chosen.daysRemaining === null ? 'دائم' : `${chosen.daysRemaining} يوم`)}</p>
          {chosen.catalog.kind === 'badge' || chosen.catalog.kind === 'level'
            ? <p className="text-center text-[11px] text-muted-foreground">هذا الأصل محفوظ في حسابك ويُعرض تلقائياً في مواضعه</p>
            : !chosen.item.equipped && (expired(chosen) || unavailable(chosen))
              ? <p className="text-center text-[11px] text-destructive">{expired(chosen) ? 'انتهت صلاحية هذا العنصر' : 'هذا العنصر لم يعد منشوراً أو متاحاً'}</p>
              : <Button disabled={!!busy} className="h-11 w-full font-black" variant={chosen.item.equipped ? 'outline' : 'default'} onClick={() => void toggle(chosen)}>{busy === chosen.key ? 'جارٍ الحفظ…' : chosen.item.equipped ? 'إلغاء التفعيل / خلع العنصر' : 'تفعيل / ارتداء العنصر'}</Button>}
          {chosen.catalog.kind !== 'badge' && chosen.catalog.kind !== 'level' && <Button disabled={!!busy} variant="destructive" className="h-10 w-full font-bold" onClick={() => void discard(chosen)}>{busy === chosen.key ? 'جارٍ الحذف…' : 'حذف من حقيبتي'}</Button>}
        </div>}
      </Sheet>
    </section></Sheet>
    </>
  );
}
