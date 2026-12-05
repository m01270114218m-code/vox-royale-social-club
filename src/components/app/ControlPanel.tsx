import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, Pin, Armchair, Award, BadgeDollarSign, Bell, Building2, CalendarDays, ChevronLeft, CircleDashed, Coins, Crown, DoorOpen, FlaskConical, FolderUp, Gift, Hash, Image as ImageIcon, MessageCircle, Music2, Volume2, Palette, PartyPopper, Rocket, ScrollText, Search, Send, ShieldCheck, SquareDashed, Trash2, TrendingUp, Upload, Users, Wallet, Wrench, SlidersHorizontal, CheckCircle2, XCircle, Loader2, KeyRound, type LucideIcon } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { images, avatarAt } from './data';
import { SubHeader, Coin } from './AppShell';
import { useCloud, useCloudActions, type CatalogInsert, type CloudData } from './cloud';
import { canAdmin } from './control-rules';
import { toast } from './toast';
import { Sheet, Media, SpecialId, UserName } from './ui';
import { remainingLabel } from './daily';
import { SPLASH_SECONDS } from './splash';
import { ACCEPT, ASSET_SECTIONS, AssetPicker, Block, Button, DurationPicker, Empty, Field, Input, MAX_UPLOAD_MB, Pills, UserPick, assetType, fieldClass, findProfile, isOwnable, sectionName, uploadAsset } from './admin-kit';

type Sec = { k: string; n: string; i: LucideIcon };
const groups: { n: string; items: Sec[] }[] = [
  { n: 'المالية', items: [{ k: 'recharge_packages', n: 'فئات شحن الرصيد', i: Wallet }, { k: 'recharge_requests', n: 'طلبات الشحن', i: Wallet }, { k: 'coins', n: 'العملات', i: Coins }, { k: 'recharge', n: 'وكلاء الشحن', i: BadgeDollarSign }] },
  { n: 'المستخدمون', items: [{ k: 'users', n: 'المستخدمون', i: Users }, { k: 'account_requests', n: 'طلبات الحسابات', i: ShieldCheck }, { k: 'grants', n: 'إرسال مباشر', i: Send }, { k: 'roles', n: 'الصلاحيات', i: ShieldCheck }, { k: 'style', n: 'ألوان الاسم', i: Palette }, { k: 'agencies', n: 'الوكالات', i: Building2 }, { k: 'notifications', n: 'الرسائل', i: Bell }] },
  { n: 'المحتوى والمتجر', items: [{ k: 'assets', n: 'مكتبة الأصول', i: FolderUp }, { k: 'gift_bars', n: 'شرائط الهدايا', i: Gift }, { k: 'daily_rewards', n: 'مكافآت الدخول اليومي', i: Gift }, { k: 'room_assets', n: 'أصول الغرفة والأزرار', i: ImageIcon }, { k: 'gift', n: 'الهدايا', i: Gift }, { k: 'entry', n: 'الدخوليات', i: Rocket }, { k: 'frame', n: 'الإطارات', i: CircleDashed }, { k: 'bubble', n: 'الفقاعات', i: MessageCircle }, { k: 'seat', n: 'المايكات', i: Armchair }, { k: 'badge', n: 'الشارات', i: Award }, { k: 'sid', n: 'أرقام مميزة', i: Hash }, { k: 'vip', n: 'VIP', i: Crown }, { k: 'level', n: 'المستويات', i: TrendingUp }, { k: 'music', n: 'أغاني الغرف', i: Music2 }, { k: 'asset_sounds', n: 'أصوات الأصول', i: Volume2 }] },
  { n: 'واجهة التطبيق', items: [{ k: 'page_assets', n: 'أصول الواجهات والأزرار', i: ImageIcon }, { k: 'banner', n: 'البنرات', i: ImageIcon }, { k: 'event', n: 'الفعاليات', i: CalendarDays }, { k: 'welcome', n: 'الترحيب', i: PartyPopper }, { k: 'room_frame', n: 'إطارات الغرف', i: SquareDashed }, { k: 'asset_display', n: 'مظهر الأصول والحركة', i: SlidersHorizontal }, { k: 'typography', n: 'زخرفة الكتابة', i: Palette }, { k: 'rooms', n: 'الغرف', i: DoorOpen }] },
  { n: 'النظام', items: [{ k: 'policy', n: 'سياسة التطبيق', i: ShieldCheck }, { k: 'updates', n: 'الصيانة والتحديث', i: Wrench }, { k: 'development', n: 'تشغيل الميزات', i: FlaskConical }, { k: 'audit', n: 'سجل الإدارة', i: ScrollText }] },
];
const allSections = groups.flatMap(g => g.items);
const catalogKinds = ['gift', 'entry', 'frame', 'sid', 'bubble', 'seat', 'badge', 'level', 'welcome', 'banner', 'vip', 'room_frame', 'event', 'music'];
const roleNames: Record<string, string> = { admin: 'مسؤول التطبيق', moderator: 'مشرف', bd: 'BD', recharge_agent: 'وكيل شحن', host_agent: 'وكيل مضيفين', host: 'مضيف' };
const giftTypes = [{ k: 'static', n: 'عادية' }, { k: 'animated', n: 'فاخرة' }, { k: 'lucky', n: 'حظ' }] as const;
const kindNames = [{ k: 'notification', n: 'إشعار' }, { k: 'official', n: 'رسمي' }, { k: 'reward', n: 'مكافأة' }] as const;
const when = (s: string) => new Date(s).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' });
const obj = (v: Json | undefined): Record<string, Json> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {});

type Save = (fn: () => PromiseLike<{ error: { message: string } | null }>, ok?: string) => Promise<boolean>;
type P = { d: CloudData; busy: boolean; save: Save; action: ReturnType<typeof useCloudActions>; uid: string; setUid: (v: string) => void; go: (k: string) => void; refresh: () => Promise<void> };

export function ControlPanel() {
  const q = useCloud();
  const d = q.data;
  const qc = useQueryClient();
  const nav = useNavigate();
  const action = useCloudActions();
  const [section, setSection] = useState('overview');
  const [uid, setUid] = useState('');
  const [busy, setBusy] = useState(false);
  const admin = canAdmin(d?.roles ?? []);
  useEffect(() => { if (d && !admin) void nav({ to: '/', replace: true }); }, [d, admin, nav]);
  if (!d || !admin) return <div className="grid min-h-screen place-items-center">{q.isError ? <Button onClick={() => void q.refetch()}>إعادة المحاولة</Button> : <Loader2 className="h-6 w-6 animate-spin text-primary" />}</div>;
  const refresh = () => qc.invalidateQueries({ queryKey: ['cloud'] });
  const save: Save = async (fn, ok = 'تم الحفظ') => {
    setBusy(true);
    try { const { error } = await fn(); if (error) throw new Error(error.message); await refresh(); toast.success(ok); return true; }
    catch (e) { toast(e instanceof Error ? e.message : 'تعذّر الحفظ'); return false; }
    finally { setBusy(false); }
  };
  const p: P = { d, busy, save, action, uid, setUid, go: setSection, refresh };
  const current = allSections.find(s => s.k === section);
  return <div className="pb-8">
    <SubHeader title={current?.n ?? 'لوحة التحكم'} right={section !== 'overview' ? <Button variant="ghost" size="sm" className="text-[12px] font-bold text-primary" onClick={() => setSection('overview')}>الرئيسية</Button> : undefined} />
    <div className="space-y-3 px-3.5">
      {section === 'overview' && <Overview {...p} />}
      {section === 'assets' && <Assets {...p} />}
      {section === 'gift_bars' && <GiftBarsSettings {...p} />}
      {section === 'daily_rewards' && <DailyRewardsSettings {...p} />}
      {section === 'room_assets' && <RoomAssetsSettings {...p} />}
      {section === 'typography' && <TypographySettings {...p} />}
      {section === 'policy' && <PolicySettings {...p} />}
      {section === 'asset_sounds' && <AssetSounds {...p} />}
      {catalogKinds.includes(section) && <Catalog key={section} kind={section} {...p} />}
      {section === 'users' && <UsersList {...p} />}
      {section === 'account_requests' && <AccountRequests />}
      {section === 'grants' && <><DirectSend {...p} /><SpecialIdSend {...p} /><Levels {...p} /></>}
      {section === 'coins' && <CoinsSec {...p} />}
      {section === 'recharge_packages' && <RechargePackages {...p} />}
      {section === 'recharge_requests' && <Recharge {...p} />}
      {section === 'page_assets' && <PageAssetsSettings {...p} />}
      {section === 'recharge' && <RoleToggle role="recharge_agent" title="تفعيل وكالة شحن للمستخدم" {...p} />}
      {section === 'roles' && <Roles {...p} />}
      {section === 'style' && <Style {...p} />}
      {section === 'agencies' && <Agencies {...p} />}
      {section === 'rooms' && <Rooms {...p} />}
      {section === 'asset_display' && <AssetDisplay {...p} />}
      {section === 'updates' && <Updates {...p} />}
      {section === 'development' && <Development {...p} />}
      {section === 'notifications' && <Notify {...p} />}
      {section === 'audit' && <Block title="آخر العمليات">{d.audit.map(a => <div key={a.id} className="flex items-center justify-between border-b border-border/60 py-2 text-[11.5px] last:border-0"><b className="text-navy">{a.action}</b><span className="text-muted-foreground">{when(a.created_at)}</span></div>)}{!d.audit.length && <Empty text="لا توجد عمليات مسجلة" />}</Block>}
    </div>
  </div>;
}

type AccountRegistrationRequest = { id: string; display_name: string; email: string; status: string; created_at: string };

function AccountRequests() {
  const [items, setItems] = useState<AccountRegistrationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const load = async () => {
    setLoading(true);
    const { data, error } = await (supabase as any).from("account_registration_requests")
      .select("id,display_name,email,status,created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) toast(error.message);
    else setItems((data ?? []) as AccountRegistrationRequest[]);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);
  const decide = async (item: AccountRegistrationRequest, status: "approved" | "rejected") => {
    setBusyId(item.id);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw new Error("انتهت جلسة المشرف، سجّل الدخول مرة أخرى");
      const { error } = await (supabase as any).from("account_registration_requests")
        .update({ status, reviewed_by: authData.user.id, reviewed_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("status", "pending");
      if (error) throw error;
      toast.success(status === "approved" ? "تمت الموافقة على الطلب" : "تم رفض الطلب");
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "تعذر تحديث الطلب");
    } finally {
      setBusyId("");
    }
  };
  return <Block title="طلبات إنشاء الحسابات">
    <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">تظهر هنا الحسابات الإضافية التي تحتاج موافقة. بعد الموافقة، يعيد المستخدم التسجيل بنفس البريد وكلمة المرور التي اختارها؛ كلمة المرور لا تُحفظ في لوحة الإدارة.</p>
    <div className="mb-3 flex justify-end"><Button size="sm" variant="outline" onClick={() => void load()} disabled={loading || !!busyId}>تحديث الطلبات</Button></div>
    {loading ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div> : items.length ? <div className="space-y-2">
      {items.map(item => <div key={item.id} className="surface space-y-2.5 p-3">
        <div className="flex items-start gap-2">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Users className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-black text-navy">{item.display_name}</p><p dir="ltr" className="truncate text-start text-[11px] text-muted-foreground">{item.email}</p><p className="mt-1 text-[10px] text-muted-foreground">طلب بتاريخ {when(item.created_at)} · جهاز أو شبكة سبق التسجيل منها</p></div>
          <span className="rounded-full bg-gold/20 px-2 py-1 text-[10px] font-bold text-navy">قيد المراجعة</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" disabled={!!busyId} onClick={() => void decide(item, "approved")}>{busyId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} موافقة</Button>
          <Button size="sm" variant="outline" disabled={!!busyId} onClick={() => void decide(item, "rejected")}>{busyId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />} رفض</Button>
        </div>
      </div>)}
    </div> : <Empty text="لا توجد طلبات حسابات معلقة" />}
  </Block>;
}

function Overview({ d, go }: P) {
  const [search, setSearch] = useState('');
  const pendingRecharge = d.recharges.filter(r => r.status === 'pending').length;
  const pendingAgencies = d.agencies.filter(a => a.status === 'pending').length;
  const badge: Record<string, number> = { recharge_requests: pendingRecharge, agencies: pendingAgencies };
  const stats = [
    { n: 'المستخدمون', v: d.profiles.length }, { n: 'الغرف', v: d.roomList.length }, { n: 'عناصر منشورة', v: d.catalog.filter(c => c.enabled).length },
    { n: 'الأصول', v: d.assets.length }, { n: 'محظورون', v: d.profiles.filter(x => x.banned).length }, { n: 'عملات الأعضاء', v: d.profiles.reduce((s, x) => s + x.coins, 0) },
  ];
  return <>
    <div className="vip-banner relative overflow-hidden rounded-2xl p-4 shadow-lg">
      <img src={images.ice} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
      <div className="relative flex items-center gap-3">
        <img src={d.profile?.avatar || avatarAt(0)} alt="" className="h-12 w-12 rounded-full border-2 border-gold object-cover" />
        <div className="min-w-0 flex-1"><p className="text-[10.5px] font-bold opacity-80">صدى شات · لوحة التحكم</p><h2 className="truncate text-[18px] font-black leading-tight">{d.profile?.name}</h2><p className="text-[10.5px] opacity-80" dir="ltr">ID {d.profile?.uid} · مسؤول التطبيق</p></div>
      </div>
      <div className="relative mt-3 grid grid-cols-3 gap-2">{stats.map(x => <div key={x.n} className="night-glass rounded-xl px-1 py-2 text-center"><b className="block text-[16px] font-black leading-tight">{x.v.toLocaleString('en')}</b><span className="text-[9.5px] opacity-85">{x.n}</span></div>)}</div>
    </div>
    {(pendingRecharge > 0 || pendingAgencies > 0) && <Block title="بانتظار قرارك">
      {pendingRecharge > 0 && <button onClick={() => go('recharge_requests')} className="press flex w-full items-center gap-2.5 rounded-xl bg-primary/10 px-3 py-2.5 text-start"><Wallet className="h-5 w-5 text-primary" /><span className="flex-1 text-[12.5px] font-bold text-navy">طلبات شحن جديدة</span><span className="rounded-full bg-badge px-2 text-[11px] font-black text-primary-foreground">{pendingRecharge}</span><ChevronLeft className="h-4 w-4 text-muted-foreground" /></button>}
      {pendingAgencies > 0 && <button onClick={() => go('agencies')} className="press flex w-full items-center gap-2.5 rounded-xl bg-primary/10 px-3 py-2.5 text-start"><Building2 className="h-5 w-5 text-primary" /><span className="flex-1 text-[12.5px] font-bold text-navy">طلبات وكالات</span><span className="rounded-full bg-badge px-2 text-[11px] font-black text-primary-foreground">{pendingAgencies}</span><ChevronLeft className="h-4 w-4 text-muted-foreground" /></button>}
    </Block>}
    <div className="relative"><Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="البحث في أقسام الإدارة" placeholder="ابحث عن قسم" className={`${fieldClass} pr-9`} value={search} onChange={e => setSearch(e.target.value)} /></div>
    {groups.map(g => { const items = g.items.filter(s => s.n.includes(search.trim())); return items.length ? <section key={g.n}><h3 className="mb-1.5 px-1 text-[11.5px] font-black text-muted-foreground">{g.n}</h3><div className="grid grid-cols-3 gap-2">{items.map(s => <button key={s.k} onClick={() => go(s.k)} className="surface press relative flex h-[84px] flex-col items-center justify-center gap-1.5 px-1 text-center"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><s.i className="h-[18px] w-[18px]" /></span><span className="text-[11px] font-bold leading-tight text-navy">{s.n}</span>{(badge[s.k] ?? 0) > 0 && <span className="absolute left-2 top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-badge px-1 text-[10px] font-black text-primary-foreground">{badge[s.k]}</span>}</button>)}</div></section> : null; })}
  </>;
}

type QueueItem = { name: string; state: 'wait' | 'up' | 'ok' | 'err'; error?: string };
function Assets({ d, busy, save, refresh }: P) {
  const [target, setTarget] = useState('gift');
  const [filter, setFilter] = useState('all');
  const [type, setType] = useState('all');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [working, setWorking] = useState(false);
  const [drag, setDrag] = useState(false);
  const [preScale, setPreScale] = useState("1");
  const [preSpeed, setPreSpeed] = useState("1");
  const input = useRef<HTMLInputElement>(null);
  const uploadMany = async (files: File[]) => {
    if (!files.length || working) return;
    setWorking(true);
    setQueue(files.map(f => ({ name: f.name, state: 'wait' })));
    let ok = 0;
    for (const [i, file] of files.entries()) {
      setQueue(list => list.map((x, j) => j === i ? { ...x, state: 'up' } : x));
      try {
        const assetId = await uploadAsset(file, target, d.profile?.id ?? '');
        await (supabase as any).from('asset_presentation_controls').upsert({
          asset_id: assetId,
          display_scale: Math.max(.5, Math.min(5, Number(preScale) || 1)),
          animation_speed: Math.max(.25, Math.min(5, Number(preSpeed) || 1)),
          updated_by: d.profile?.id ?? null,
        });
        ok++;
        setQueue(list => list.map((x, j) => j === i ? { ...x, state: 'ok' } : x));
      }
      catch (e) { const error = e instanceof Error ? e.message : 'تعذّر الرفع'; setQueue(list => list.map((x, j) => j === i ? { ...x, state: 'err', error } : x)); }
    }
    await refresh();
    setWorking(false); setFilter(target);
    toast(ok === files.length ? `تم رفع ${ok} ملف إلى ${sectionName(target)}` : `تم رفع ${ok} من ${files.length}`);
  };
  const savePresentation = async (assetId: string, patch: Record<string, unknown>) => {
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== ''));
    await save(() => supabase.from('asset_presentation_controls').upsert({ asset_id: assetId, ...clean, updated_by: d.profile?.id ?? null }), 'تم حفظ إعدادات العرض');
  };
  const shown = d.assets.filter(a => (filter === 'all' || a.section === filter) && (type === 'all' || assetType(a.mime ?? '') === type));
  const count = (k: string) => d.assets.filter(a => k === 'all' || a.section === k).length;
  return <>
    <Block title="رفع ملفات جديدة">
      <Field label="قسم الأصل" hint="الملفات تُحفظ في القسم المختار وتظهر عند إضافة عنصر في نفس القسم."><select className={fieldClass} value={target} onChange={e => setTarget(e.target.value)}>{ASSET_SECTIONS.map(s => <option key={s.k} value={s.k}>{s.n}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم العرض من لحظة الرفع" hint="1.00 = الحجم الحالي. هذا الإعداد يُحفظ مع الأصل ويُستخدم في كل مكان يعرضه."><Input type="number" min=".01" step=".1" className={fieldClass} value={preScale} onChange={e => setPreScale(e.target.value)} /></Field>
        <Field label="سرعة الحركة من لحظة الرفع" hint="1.00 = السرعة الحالية. GIF/SVGA/فيديو تستفيد منه عند العرض."><Input type="number" min=".01" step=".1" className={fieldClass} value={preSpeed} onChange={e => setPreSpeed(e.target.value)} /></Field>
      </div>
      <input ref={input} aria-label="اختيار ملفات للرفع" className="sr-only" type="file" multiple accept={ACCEPT} onChange={e => { void uploadMany(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <button type="button" disabled={working} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); void uploadMany(Array.from(e.dataTransfer.files)); }} className={`press flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-3 py-5 text-center transition ${drag ? 'border-primary bg-primary/15' : 'border-primary/50 bg-primary/5'}`}>
        <span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground">{working ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}</span>
        <span className="text-[13.5px] font-black text-navy">{working ? 'جارٍ الرفع…' : `اختر ملفات لرفعها إلى ${sectionName(target)}`}</span>
        <span className="text-[10.5px] text-muted-foreground">صور · GIF · WebP · SVGA · فيديو · أغاني وأصوات — حتى {MAX_UPLOAD_MB}MB للملف</span>
      </button>
      {queue.length > 0 && <div className="space-y-1">{queue.map((x, i) => <div key={`${x.name}${i}`} className="flex items-center gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-[11px]">{x.state === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : x.state === 'err' ? <XCircle className="h-4 w-4 shrink-0 text-destructive" /> : <Loader2 className={`h-4 w-4 shrink-0 text-muted-foreground ${x.state === 'up' ? 'animate-spin' : ''}`} />}<span className="min-w-0 flex-1 truncate font-bold text-navy" dir="ltr">{x.name}</span>{x.error && <span className="shrink-0 text-destructive">{x.error}</span>}</div>)}</div>}
    </Block>
    <Pills value={filter} onChange={setFilter} options={[{ k: 'all', n: `الكل (${count('all')})` }, ...ASSET_SECTIONS.filter(s => count(s.k) > 0).map(s => ({ k: s.k, n: `${s.n} (${count(s.k)})` }))]} />
    <Pills value={type} onChange={setType} options={[{ k: 'all', n: 'كل الأنواع' }, { k: 'image', n: 'صور' }, { k: 'gif', n: 'GIF' }, { k: 'svga', n: 'SVGA' }, { k: 'video', n: 'فيديو' }, { k: 'audio', n: 'صوت' }]} />
    <div className="grid grid-cols-2 gap-2">{shown.map(a => { const used = d.catalog.some(c => c.asset_id === a.id); return <div key={a.id} className="surface min-w-0 space-y-1.5 p-2">
      <div className="grid h-28 place-items-center overflow-hidden rounded-xl bg-muted"><Media src={a.url} mime={a.mime} alt={a.name} controls={['audio','video'].includes(assetType(a.mime ?? ''))} className="max-h-28 w-full" /></div>
      <p className="truncate text-[11.5px] font-bold text-navy">{a.name}</p>
      <div className="flex items-center gap-1 text-[9.5px]"><span className="rounded-full bg-primary/10 px-1.5 font-bold uppercase text-primary" dir="ltr">{assetType(a.mime ?? '')}</span>{used && <span className="rounded-full bg-gold/25 px-1.5 font-bold text-navy">مستخدم</span>}</div>
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        <select aria-label={`قسم ${a.name}`} disabled={busy} className={`${fieldClass} h-8 min-w-0 px-1.5 text-[11px]`} value={a.section} onChange={e => void save(() => supabase.from('app_assets').update({ section: e.target.value }).eq('id', a.id), 'تم نقل الأصل')}>{ASSET_SECTIONS.map(s => <option key={s.k} value={s.k}>{s.n}</option>)}</select>
        <Button variant="ghost" size="icon" aria-label={`حذف ${a.name}`} title={used ? 'مستخدم في عنصر منشور' : 'حذف'} className="h-8 w-8 shrink-0 text-destructive" disabled={busy || used || a.path.startsWith('bundled/')} onClick={() => { if (window.confirm('حذف هذا الأصل نهائيًا؟')) void save(async () => { const result = await supabase.from('app_assets').delete().eq('id', a.id); if (!result.error) await supabase.storage.from('app-assets').remove([a.path]); return result; }, 'تم الحذف'); }}><Trash2 className="h-4 w-4" /></Button>
      </div>
      <AssetPresentationEditor asset={a} save={savePresentation} />    </div>; })}</div>
    {!shown.length && <Empty text="لا توجد أصول في هذا القسم" />}
  </>;
}

function AssetPresentationEditor({ asset, save }: { asset: any; save: (id: string, patch: Record<string, unknown>) => Promise<void> }) {
  const current = asset.presentation ?? {};
  const [scale, setScale] = useState(String(current.display_scale ?? 1));
  const [speed, setSpeed] = useState(String(current.animation_speed ?? 1));
  const [duration, setDuration] = useState(String(Number(current.duration_ms ?? 0) / 1000));
  const [frame, setFrame] = useState(String(current.frame_size ?? 1));
  const [entry, setEntry] = useState(String(current.entry_size ?? 1));
  const commit = (key: string, raw: string, min = 0.1, max = 10) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    if (key === 'duration_ms') {
      void save(asset.id, { duration_ms: Math.round(Math.max(0, Math.min(60.11, value)) * 1000) });
      return;
    }
    void save(asset.id, { [key]: Math.max(min, Math.min(max, value)) });
  };
  return <div className="rounded-xl bg-secondary/60 p-2">
    <p className="mb-1 text-[10px] font-black text-navy">حجم · مدة · سرعة · الإطار · الدخولية</p>
    <div className="grid grid-cols-2 gap-1.5">
      <label className="text-[9px] font-bold text-muted-foreground">الحجم<input type="number" step="0.1" min="0.1" max="60.11" className={fieldClass} value={scale} onChange={e=>setScale(e.target.value)} onBlur={()=>commit('display_scale',scale,0.1,60.11)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">السرعة<input type="number" step="0.1" min="0.1" max="10" className={fieldClass} value={speed} onChange={e=>setSpeed(e.target.value)} onBlur={()=>commit('animation_speed',speed)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">مدة العرض (ثانية)<input dir="ltr" inputMode="decimal" type="number" step="0.1" min="0" max="60.11" className={fieldClass} value={duration} onChange={e=>setDuration(e.target.value)} onBlur={()=>commit('duration_ms',duration,0,60)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">حجم الإطار<input type="number" step="0.1" min="0.1" max="60.11" className={fieldClass} value={frame} onChange={e=>setFrame(e.target.value)} onBlur={()=>commit('frame_size',frame,0.1,60.11)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">حجم الدخولية<input type="number" step="0.1" min="0.1" max="60.11" className={fieldClass} value={entry} onChange={e=>setEntry(e.target.value)} onBlur={()=>commit('entry_size',entry,0.1,60.11)} /></label>
    </div>
  </div>;
}

function PolicySettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('privacy_policy');
  const [value, setValue] = useState(String(cfg['text'] ?? ''));
  useEffect(() => setValue(String(cfg['text'] ?? '')), [cfg['text']]);
  return <Block title="شروط الاستخدام وسياسة الخصوصية">
    <p className="text-[11px] leading-relaxed text-muted-foreground">يظهر هذا النص في البطاقة العائمة قبل تسجيل الدخول. لن يسمح التطبيق بتسجيل الدخول حتى يفعّل المستخدم مربع الموافقة.</p>
    <Field label="نص السياسة والشروط"><textarea rows={12} maxLength={8000} className="w-full rounded-xl border border-border bg-secondary px-3 py-2.5 text-[12px] leading-6 text-navy outline-none focus:border-primary" value={value} onChange={e => setValue(e.target.value)} /></Field>
    <Button className="w-full" disabled={p.busy} onClick={() => void update('privacy_policy', { text: value.trim() })}>حفظ ونشر السياسة</Button>
  </Block>;
}

function TypographySettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('app_typography');
  const fonts = p.d.assets.filter((a: any) => /^font\//.test(String(a.mime ?? '')) || /\.(ttf|otf|woff2?)($|\?)/i.test(String(a.url ?? a.name ?? '')));
  const fontId = String(cfg['font_asset_id'] ?? '');
  const size = Math.max(12, Math.min(18, Number(cfg['font_size'] ?? 13.5)));
  const weight = Math.max(400, Math.min(900, Number(cfg['font_weight'] ?? 600)));
  const style = cfg['font_style'] === 'italic' ? 'italic' : 'normal';
  const decoration = String(cfg['decoration'] ?? 'soft');
  return <Block title="زخرفة وتنسيق كتابة التطبيق">
    <p className="text-[11px] leading-relaxed text-muted-foreground">يُطبّق الخط على واجهات التطبيق كلها. ارفع ملف الخط من مكتبة الأصول ثم اختره هنا.</p>
    <Field label="ملف الخط المرفوع إلى Supabase">
      <select className={fieldClass} value={fontId} onChange={e => void update('app_typography', { font_asset_id: e.target.value || null })}>
        <option value="">خط التطبيق الحالي (Cairo)</option>
        {fonts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </Field>
    <div className="grid grid-cols-2 gap-2">
      <Field label="حجم الكتابة"><Input type="number" min="12" max="18" step=".5" className={fieldClass} defaultValue={String(size)} onBlur={e => void update('app_typography', { font_size: Math.max(12, Math.min(18, Number(e.target.value) || 13.5)) })}/></Field>
      <Field label="سُمك الخط"><select className={fieldClass} value={String(weight)} onChange={e => void update('app_typography', { font_weight: Number(e.target.value) })}><option value="400">رفيع</option><option value="500">متوسط</option><option value="600">عريض قليلاً</option><option value="700">عريض</option><option value="800">عريض جداً</option><option value="900">ثقيل</option></select></Field>
      <Field label="ميل الكتابة"><select className={fieldClass} value={style} onChange={e => void update('app_typography', { font_style: e.target.value })}><option value="normal">عادي</option><option value="italic">مائل</option></select></Field>
      <Field label="زخرفة الكتابة"><select className={fieldClass} value={decoration} onChange={e => void update('app_typography', { decoration: e.target.value })}><option value="none">بدون</option><option value="soft">ظل خفيف</option><option value="glow">توهج ناعم</option></select></Field>
    </div>
    <div className="rounded-xl bg-muted px-3 py-3 text-center text-navy" style={{ fontSize: size, fontWeight: weight, fontStyle: style, textShadow: decoration === 'none' ? 'none' : decoration === 'glow' ? '0 0 7px currentColor' : '0 1px 1px rgba(0,0,0,.16)' }}>معاينة شكل الكتابة في التطبيق</div>
    <p className="text-[10.5px] text-muted-foreground">لرفع خط جديد: افتح مكتبة الأصول واختر قسم «الخطوط»، ثم ارجع واختر الملف هنا.</p>
  </Block>;
}

function GiftBarsSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('room_gift_bars');
  const media = p.d.assets.filter((a: any) => String(a.mime ?? '').startsWith('image/'));
  const sounds = p.d.assets.filter((a: any) => String(a.mime ?? '').startsWith('audio/'));
  const selectAsset = (key: string, label: string) => <Field label={label}><select className={fieldClass} value={String(cfg[key] ?? '')} onChange={e => void update('room_gift_bars', { [key]: e.target.value || null })}><option value="">استخدم التصميم الحالي</option>{media.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>;
  const numberField = (label: string, key: string, min: number, max: number, step = 1) => <Field label={label}><Input type="number" min={min} max={max} step={step} className={fieldClass} defaultValue={String(cfg[key] ?? (key.includes('height') ? 104 : key.includes('width') ? 260 : key.includes('speed') ? 1 : 76))} onBlur={e => void update('room_gift_bars', { [key]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })}/></Field>;
  const fields = [{k:'gift_image',n:'صورة الهدية'},{k:'sender',n:'اسم المرسل'},{k:'gift_count',n:'عدد الهدايا'}];
  const toggles = (key: string) => {
    const current = Array.isArray(cfg[key]) ? (cfg[key] as Json[]).filter((x): x is string => typeof x === 'string') : ['gift_image','sender',...(!key.includes('lucky')?['gift_count']:[])];
    return <div className="grid grid-cols-2 gap-2">{fields.map(f => <label key={f.k} className="flex items-center gap-2 rounded-lg bg-muted px-2 py-2 text-[11px] font-bold text-navy"><input type="checkbox" checked={current.includes(f.k)} onChange={e => { const next = e.target.checked ? [...current,f.k] : current.filter(x=>x!==f.k); void update('room_gift_bars',{[key]:next}); }}/>{f.n}</label>)}</div>;
  };
  return <>
    <Block title="شريط هدايا الحظ">
      <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>تفعيل الشريط</span><Switch checked={cfg['lucky_bar_enabled'] !== false} onCheckedChange={v => void update('room_gift_bars',{lucky_bar_enabled:v})}/></div>
      {selectAsset('lucky_bar_asset_id','أصل خلفية شريط الحظ')}
      {selectAsset('lucky_frame_asset_id','أصل إطار شريط الحظ')}
      <Field label="صوت الشريط"><select className={fieldClass} value={String(cfg['lucky_bar_sound_asset_key'] ?? '')} onChange={e => void update('room_gift_bars',{lucky_bar_sound_asset_key:e.target.value || null})}><option value="">بدون صوت</option>{sounds.map((a:any)=><option key={a.id} value={a.asset_key}>{a.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-2">{numberField('ارتفاع الشريط','lucky_bar_height',36,260)}{numberField('عرض الشريط','lucky_bar_width',120,420)}{numberField('سرعة الحركة','lucky_bar_speed',.25,4,.25)}{numberField('ارتفاع العملات المتطايرة','lucky_coin_height',0,700)}</div>
      <Field label="مكان الشريط على الشاشة"><select className={fieldClass} value={String(cfg['lucky_bar_position'] ?? 'top')} onChange={e => void update('room_gift_bars',{lucky_bar_position:e.target.value})}><option value="top">أعلى الشاشة</option><option value="center">منتصف الشاشة</option><option value="bottom">أسفل الشاشة</option></select></Field>
      <p className="text-[11px] font-bold text-navy">المعلومات المعروضة داخل الشريط</p>
      <div className="grid grid-cols-2 gap-2">{fields.filter(f => f.k !== 'gift_count').map(f => <label key={f.k} className="flex items-center gap-2 rounded-lg bg-muted px-2 py-2 text-[11px] font-bold text-navy"><input type="checkbox" checked={(Array.isArray(cfg['lucky_bar_fields']) ? (cfg['lucky_bar_fields'] as Json[]) : ['gift_image','sender']).includes(f.k)} onChange={e => { const current = (Array.isArray(cfg['lucky_bar_fields']) ? (cfg['lucky_bar_fields'] as Json[]) : ['gift_image','sender']).filter((x): x is string => typeof x === 'string' && x !== 'lucky_percent' && x !== 'return_percent'); const next = e.target.checked ? [...current,f.k] : current.filter(x=>x!==f.k); void update('room_gift_bars',{lucky_bar_fields:next}); }}/>{f.n}</label>)}</div>
      <label className="flex items-center gap-2 text-[11px] font-bold text-navy"><input type="checkbox" checked={cfg['lucky_coin_rain'] !== false} onChange={e => void update('room_gift_bars',{lucky_coin_rain:e.target.checked})}/>إظهار عملات متطايرة عند الفوز</label>
    </Block>
    <Block title="شريط نتائج الألعاب">
      {selectAsset('game_bar_asset_id','أصل خلفية شريط نتائج الألعاب')}
      {selectAsset('game_frame_asset_id','أصل إطار شريط نتائج الألعاب')}
      <div className="grid grid-cols-3 gap-2">
        {selectAsset('game_melon_asset_id','صورة البطيخ')}
        {selectAsset('game_olive_asset_id','صورة الزيتون')}
        {selectAsset('game_77_asset_id','صورة 77')}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="الحد الأدنى للمكسب لعرض الشريط (عملة)">
          <Input dir="ltr" inputMode="numeric" type="number" min="0" step="100000" className={fieldClass} defaultValue={String(cfg['game_bar_min_payout'] ?? 1000000)} onBlur={e => void update('room_gift_bars', { game_bar_min_payout: Math.max(0, Math.min(1000000000000, Number(e.target.value) || 0)) })} />
        </Field>
        <Field label="مدة ظهور الشريط (ثانية)">
          <Input dir="ltr" inputMode="decimal" type="number" min="1.5" max="60" step=".5" className={fieldClass} defaultValue={String(Number(cfg['game_bar_duration_ms'] ?? 5000) / 1000)} onBlur={e => void update('room_gift_bars', { game_bar_duration_ms: Math.max(1500, Math.min(60000, Math.round((Number(e.target.value) || 5) * 1000))) })} />
        </Field>
      </div>
      <p className="text-[10.5px] text-muted-foreground">يظهر في جميع الغرف عند وصول المكسب إلى الحد المحدد أو تجاوزه، ويعرض صورة الفائز ورمز النتيجة نفسه المستخدم داخل اللعبة (بطيخ أو زيتون أو 77) والمبلغ الفعلي. القيمة الافتراضية مليون عملة والمدة خمس ثوانٍ.</p>
    </Block>
    <Block title="شريط الهدايا الفاخرة">
      <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>تفعيل الشريط</span><Switch checked={cfg['luxury_bar_enabled'] !== false} onCheckedChange={v => void update('room_gift_bars',{luxury_bar_enabled:v})}/></div>
      {selectAsset('luxury_bar_asset_id','أصل خلفية شريط الهدايا الفاخرة')}
      {selectAsset('luxury_frame_asset_id','أصل إطار شريط الهدايا الفاخرة')}
      <div className="grid grid-cols-2 gap-2">{numberField('ارتفاع الشريط','luxury_bar_height',36,260)}{numberField('عرض الشريط','luxury_bar_width',120,420)}{numberField('سرعة الحركة','luxury_bar_speed',.25,4,.25)}</div>
      <Field label="مكان الشريط على الشاشة"><select className={fieldClass} value={String(cfg['luxury_bar_position'] ?? 'top')} onChange={e => void update('room_gift_bars',{luxury_bar_position:e.target.value})}><option value="top">أعلى الشاشة</option><option value="center">منتصف الشاشة</option><option value="bottom">أسفل الشاشة</option></select></Field>
      <p className="text-[11px] font-bold text-navy">المعلومات المعروضة داخل الشريط</p>{toggles('luxury_bar_fields')}
    </Block>
    <p className="px-1 text-[10.5px] leading-relaxed text-muted-foreground">يظهر الشريط في واجهات التطبيق كلها، بينما صوت الشريط يُشغّل فقط للمستخدم الموجود في نفس الغرفة التي أُرسلت منها الهدية. يمكن رفع صور وفيديو وصوت الشريط من مكتبة الأصول.</p>
  </>;
}

function RoomAssetsSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('room_ui_assets');
  const meCfg = read('me_ui_assets');
  const media = p.d.assets.filter((a: any) => String(a.mime ?? '').startsWith('image/'));
  const groups = [
    { title: 'الشريط السفلي للغرفة', items: [
      ['dock_games', 'زر الألعاب'], ['dock_gift', 'زر صندوق الهدايا'], ['dock_tools', 'زر أدوات الغرفة'], ['dock_mic', 'زر الميكروفون'], ['dock_emoji', 'زر الإيموجي'],
    ] },
    { title: 'إعادة إرسال الهدية', items: [['combo_repeat', 'أصل زر إعادة إرسال الهدية']] },
    { title: 'أدوات الغرفة', items: [
      ['tool_songs', 'الأغاني'], ['tool_members', 'المتواجدون'], ['tool_banned', 'المطرودون'], ['tool_messages', 'الرسائل'],
      ['tool_menu', 'قائمة أدوات الغرفة'], ['tool_share', 'مشاركة'], ['tool_edit', 'تعديل الغرفة'], ['tool_clear_chat', 'مسح الدردشة'],
      ['tool_lock_seats', 'قفل المقاعد'], ['tool_unlock_seats', 'فتح المقاعد'],
      ['tool_mute_all', 'كتم الجميع'], ['tool_unmute_all', 'إلغاء الكتم'],
    ] },
  ] as const;
  const preview = (id: string) => {
    const a = p.d.assets.find((x: any) => x.id === id);
    return a ? <div className="mt-1 flex items-center gap-2 rounded-lg bg-muted p-2"><Media src={a.url} mime={a.mime} className="h-10 w-10 object-contain" /><span className="min-w-0 truncate text-[10px] text-muted-foreground">{a.name}</span></div> : null;
  };
  return <>
    <Block title="تبديل أصول أزرار الغرفة">
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">ارفع الأصول أولاً من مكتبة الأصول، ثم اختر أصلاً لكل زر. الأصل المختار يُستخدم في كل الغرف وكل موضع يعرض الزر نفسه. ترك الاختيار فارغاً يعيد الأيقونة الافتراضية.</p>
      {groups.map(group => <section key={group.title} className="space-y-2 border-b border-border/60 pb-3 last:border-0">
        <h3 className="text-[12px] font-black text-navy">{group.title}</h3>
        <div className="grid grid-cols-2 gap-2">
          {group.items.map(([key, label]) => <Field key={key} label={label}>
            <select className={fieldClass} value={String(cfg[key] ?? '')} onChange={e => void update('room_ui_assets', { [key]: e.target.value || null })}>
              <option value="">الأصل الافتراضي</option>
              {media.map((a: any) => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}
            </select>
            {preview(String(cfg[key] ?? ''))}
          </Field>)}
        </div>
      </section>)}
    </Block>
    <Block title="موجات الصوت">
      <p className="text-[11px] text-muted-foreground">إعداد موجات الصوت موجود ضمن «مظهر الأصول والحركة» ويُستخدم عند ظهور حالة التحدث على المايك في الغرف.</p>
      <Button variant="outline" className="w-full" onClick={() => p.go('asset_display')}>فتح إعداد موجات الصوت</Button>
    </Block>
    <Block title="أصول قسم أنا">
      <p className="text-[11px] leading-relaxed text-muted-foreground">اختر أصلًا من مكتبة Supabase لكل بطاقة وزر في صفحة أنا. ينعكس التغيير على جميع المستخدمين في الصفحة.</p>
      <div className="grid grid-cols-2 gap-2">
        {([
          ["vip_banner","بطاقة VIP"],["shop","المتجر"],["badges","الشارات"],["level","المستوى"],["special_id","ID مميز"],["inventory","حقيبتي"],["recharge_agent","وكيل الشحن"],["host_agent","وكيل المضيفين"],["daily_reward","أيقونة الدخول اليومي"],["daily_card_asset_id","صورة بطاقة الدخول اليومي"],["wallet","المحفظة"],["host_center","مركز المضيف"],["admin_panel","لوحة التحكم"],
        ] as const).map(([key,label]) => <Field key={key} label={label}><select className={fieldClass} value={String(meCfg[key] ?? "")} onChange={e => void update("me_ui_assets",{[key]:e.target.value || null})}><option value="">الأصل الافتراضي</option>{media.map((asset:any)=><option key={asset.id} value={asset.id}>{asset.section} · {asset.name}</option>)}</select></Field>)}
      </div>
    </Block>

  </>;
}

function DailyRewardsSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('daily_rewards');
  const defaults = [
    { coins: 15000, vip: 0, vip_days: 1, frame_id: '', entry_id: '' },
    { coins: 20000, vip: 0, vip_days: 1, frame_id: '', entry_id: '' },
    { coins: 0, vip: 2, vip_days: 1, frame_id: '', entry_id: '' },
    { coins: 0, vip: 3, vip_days: 1, frame_id: '', entry_id: '' },
    { coins: 15000, vip: 3, vip_days: 1, frame_id: '', entry_id: '' },
    { coins: 0, vip: 5, vip_days: 1, frame_id: '', entry_id: '' },
    { coins: 20000, vip: 5, vip_days: 1, frame_id: '', entry_id: '' },
  ];
  const configured = Array.isArray(cfg['days']) ? cfg['days'] as any[] : [];
  const [days, setDays] = useState(defaults.map((d, i) => ({ ...d, ...(configured[i] ?? {}) })));
  useEffect(() => setDays(defaults.map((d, i) => ({ ...d, ...(configured[i] ?? {}) }))), [cfg['days']]);
  const configuredFrameIds = new Set(days.map((day: any) => String(day.frame_id ?? '')).filter(Boolean));
  const configuredEntryIds = new Set(days.map((day: any) => String(day.entry_id ?? '')).filter(Boolean));
  const frames = p.d.catalog.filter((x: any) => x.kind === 'frame' && (x.enabled || configuredFrameIds.has(x.id)));
  const entries = p.d.catalog.filter((x: any) => x.kind === 'entry' && (x.enabled || configuredEntryIds.has(x.id)));
  const hasDisabledReward = days.some((day: any) => [day.frame_id, day.entry_id].some(id => {
    if (!id) return false;
    const item = p.d.catalog.find((entry: any) => entry.id === id);
    return !item || !item.enabled;
  }));
  const patch = (index: number, values: Record<string, unknown>) => setDays(current => current.map((day, i) => i === index ? { ...day, ...values } : day));
  return <Block title="مكافآت الدخول اليومي · 7 أيام">
    <p className="text-[11px] leading-relaxed text-muted-foreground">حدد لكل يوم العملات أو مستوى VIP ومدته، ويمكن إضافة إطار أو دخولية من المتجر. يتم منح المكافأة من الخادم مرة واحدة كل 24 ساعة. إذا كان لدى المستخدم مستوى VIP أعلى من مكافأة اليوم، فلن يمدد الخادم مدة المستوى الأعلى.</p>
    {hasDisabledReward && <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] font-bold text-destructive">يوجد إطار أو دخولية موقوفة ضمن المكافآت الحالية. استبدلها أو أزلها؛ الخادم لن يمنح مكافأة مرتبطة بأصل موقوف.</p>}
    {days.map((day: any, i) => <div key={i} className="space-y-2 rounded-xl border border-border p-3">
      <p className="text-[12px] font-black text-navy">اليوم {i + 1}</p>
      <div className="grid grid-cols-3 gap-2">
        <Field label="العملات"><Input dir="ltr" type="number" min="0" step="1" className={fieldClass} value={String(day.coins ?? 0)} onChange={e => patch(i,{coins:Math.max(0,Number(e.target.value)||0)})} /></Field>
        <Field label="مستوى VIP"><Input dir="ltr" type="number" min="0" max="6" step="1" className={fieldClass} value={String(day.vip ?? 0)} onChange={e => patch(i,{vip:Math.max(0,Math.min(6,Number(e.target.value)||0))})} /></Field>
        <Field label="مدة VIP بالأيام"><Input dir="ltr" type="number" min="1" max="365" step="1" className={fieldClass} value={String(day.vip_days ?? 1)} onChange={e => patch(i,{vip_days:Math.max(1,Math.min(365,Number(e.target.value)||1))})} /></Field>
      </div>
      <Field label="إطار المكافأة"><select className={fieldClass} value={String(day.frame_id ?? '')} onChange={e=>patch(i,{frame_id:e.target.value})}><option value="">بدون إطار</option>{frames.map((x:any)=><option key={x.id} value={x.id}>{x.name}{x.enabled ? '' : ' (موقوف - أزل من المكافأة)'}</option>)}</select></Field>
      <Field label="الدخولية"><select className={fieldClass} value={String(day.entry_id ?? '')} onChange={e=>patch(i,{entry_id:e.target.value})}><option value="">بدون دخولية</option>{entries.map((x:any)=><option key={x.id} value={x.id}>{x.name}{x.enabled ? '' : ' (موقوف - أزل من المكافأة)'}</option>)}</select></Field>
    </div>)}
    <Button className="w-full" disabled={p.busy || hasDisabledReward} onClick={()=>void update('daily_rewards',{days})}>حفظ مكافآت الأيام السبعة</Button>
  </Block>;
}

function LuckySettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('room_gift_bars');
  const enabled = cfg['lucky_enabled'] !== false;
  const chance = Math.max(0, Math.min(100, Number(cfg['lucky_chance_percent'] ?? 70)));
  const rtp = Math.max(0, Math.min(100, Number(cfg['lucky_return_percent'] ?? cfg['lucky_rtp'] ?? 30)));
  const multipliers = Array.isArray(cfg['lucky_multipliers']) ? cfg['lucky_multipliers'].map(Number).filter(n => Number.isFinite(n) && n >= 1 && n <= 500).map(n => Math.floor(n)) : [1, 2, 5, 10, 50, 500];
  const [chanceText, setChanceText] = useState(String(chance));
  const [rtpText, setRtpText] = useState(String(rtp));
  const [multiText, setMultiText] = useState(multipliers.join(', '));
  const [soundKey, setSoundKey] = useState(String(cfg['lucky_bar_sound_asset_key'] ?? ''));
  useEffect(() => {
    setChanceText(String(chance));
    setRtpText(String(rtp));
    setMultiText(multipliers.join(', '));
    setSoundKey(String(cfg['lucky_bar_sound_asset_key'] ?? ''));
  }, [chance, rtp, JSON.stringify(multipliers), cfg['lucky_bar_sound_asset_key']]);
  const commitNumber = (key: 'lucky_chance_percent' | 'lucky_return_percent', raw: string) => {
    const value = Math.max(0, Math.min(100, Number(raw) || 0));
    void update('room_gift_bars', { [key]: value, lucky_rtp: key === 'lucky_return_percent' ? value : rtp });
  };
  const commitMultipliers = (raw: string) => {
    const values = [...new Set(raw.split(',').map(v => Math.floor(Number(v.trim()))).filter(v => Number.isFinite(v) && v >= 1 && v <= 500))].slice(0, 12);
    if (!values.length) return;
    void update('room_gift_bars', { lucky_multipliers: values });
  };
  return <Block title="إعدادات شريط هدايا الحظ">
    <div className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>تشغيل نظام الحظ</span><Switch checked={enabled} onCheckedChange={v => void update('room_gift_bars', { lucky_enabled: v })} /></div>
    <div className="grid grid-cols-2 gap-2">
      <Field label="نسبة الحظ %"><Input type="number" min="0" max="100" className={fieldClass} value={chanceText} onChange={e => setChanceText(e.target.value)} onBlur={() => commitNumber('lucky_chance_percent', chanceText)} /></Field>
      <Field label="نسبة المردود %"><Input type="number" min="0" max="100" className={fieldClass} value={rtpText} onChange={e => setRtpText(e.target.value)} onBlur={() => commitNumber('lucky_return_percent', rtpText)} /></Field>
    </div>
    <Field label="صوت شريط هدايا الحظ" hint="ارفع الصوت من مكتبة الأصول، ثم اختره هنا. يُشغّل عند ظهور شريط الحظ.">
      <select className={fieldClass} value={soundKey} onChange={e => { const value = e.target.value; setSoundKey(value); void update('room_gift_bars', { lucky_bar_sound_asset_key: value || null }); }}>
        <option value="">بدون صوت</option>
        {p.d.assets.filter((a: any) => String(a.mime ?? '').startsWith('audio/')).map((a: any) => <option key={a.id} value={a.asset_key}>{a.name}</option>)}
      </select>
    </Field>
    <p className="text-[10.5px] text-muted-foreground">تُستخدم نسبة المردود في حساب ربح الحظ داخليًا، ولا تُعرض داخل شريط الحظ. التعديل من هنا يُقرأ من Supabase ويظهر للمستخدمين تلقائيًا بدون تحديث التطبيق.</p>
  </Block>;
}

function VipProtectionSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('vip_protection');
  const tierSettings = read('vip_tiers');
  const tiers = obj(tierSettings['tiers']);
  const [selectedTier, setSelectedTier] = useState(1);
  const [minVip, setMinVip] = useState(String(Math.max(1, Number(cfg['min_vip'] ?? 10) || 10)));
  useEffect(() => setMinVip(String(Math.max(1, Number(cfg['min_vip'] ?? 10) || 10))), [cfg['min_vip']]);
  const saveNum = () => void update('vip_protection', { min_vip: Math.max(1, Math.min(100, Number(minVip) || 10)) });
  const vipCatalog = (kind: string) => p.d.catalog.filter(c => c.kind === kind && c.enabled);
  const sel = (key: string) => String(cfg[key] ?? '');
  const tierCfg = obj(tiers[String(selectedTier)]);
  const tierCatalog = p.d.catalog.find(item => item.kind === 'vip' && item.rank === selectedTier);
  const saveTier = (patch: Record<string, Json>) => void update('vip_tiers', { tiers: { ...tiers, [String(selectedTier)]: { ...tierCfg, ...patch } } as Json });
  const tierValue = (key: string) => String(tierCfg[key] ?? '');
  const [priceText, setPriceText] = useState(String(tierCfg['price_coins'] ?? tierCatalog?.price ?? selectedTier * 30000));
  const [durationText, setDurationText] = useState(String(tierCfg['duration_days'] ?? tierCatalog?.duration_days ?? 30));
  useEffect(() => {
    setPriceText(String(tierCfg['price_coins'] ?? tierCatalog?.price ?? selectedTier * 30000));
    setDurationText(String(tierCfg['duration_days'] ?? tierCatalog?.duration_days ?? 30));
  }, [selectedTier, p.d.settings, p.d.catalog]);
  const tierBool = (key: string) => {
    if (tierCfg[key] !== undefined) return tierCfg[key] !== false;
    const protection = ['protect_kick','protect_ban','protect_mute','protect_down'].includes(key);
    return (!protection || selectedTier >= Math.max(1, Number(minVip) || 10)) && cfg[key] !== false;
  };
  const tierGiftIds = Array.isArray(tierCfg['vip_gift_catalog_ids']) ? (tierCfg['vip_gift_catalog_ids'] as Json[]).filter((x): x is string => typeof x === 'string') : [];
  const assetList = p.d.assets.filter(a => a.is_active !== false);
  return <>
    <Block title="صلاحيات VIP العامة">
      <Field label="أصل بطاقة الملف الشخصي لـ VIP" hint="تظهر خلف بيانات صاحب الحساب عند فتح ملفه من الغرفة.">
        <select className={fieldClass} value={String(cfg['vip_profile_card_asset_id'] ?? '')} onChange={e => void update('vip_protection',{vip_profile_card_asset_id:e.target.value || null})}>
          <option value="">التصميم الافتراضي</option>
          {assetList.map(asset => <option key={asset.id} value={asset.id}>{asset.name || asset.title}</option>)}
        </select>
      </Field>
      <Field label="أقل مستوى VIP للحماية">
        <Input type="number" min="1" max="100" className={fieldClass} value={minVip} onChange={e => setMinVip(e.target.value)} onBlur={saveNum} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {([
          ['protect_kick','منع الطرد'],
          ['protect_ban','منع الحظر'],
          ['protect_mute','منع الكتم'],
          ['protect_down','منع الإنزال من المايك'],
          ['force_frame','إطار VIP تلقائي'],
          ['force_entry','دخولية VIP تلقائية'],
          ['force_bubble','فقاعة VIP تلقائية'],
          ['force_special_id','ID VIP تلقائي'],
          ['special_seat','مقعد VIP مميز'],
          ['exclusive_gifts','هدايا VIP حصرية'],
        ] as const).map(([key,label]) => <label key={key} className="flex items-center justify-between rounded-lg bg-secondary px-2 py-2 text-[10.5px] font-bold text-navy"><span>{label}</span><Switch checked={cfg[key] !== false} onCheckedChange={v => void update('vip_protection', { [key]: v })} /></label>)}
      </div>
      <p className="mt-2 text-[10px] font-bold text-muted-foreground">هذه إعدادات افتراضية عامة، ويمكن تخصيص كل مستوى VIP بشكل مستقل أدناه.</p>
    </Block>
    <Block title="تخصيص كل مستوى VIP وأصوله">
      <Field label="اختر مستوى VIP">
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: 12 }, (_, i) => i + 1).map(n => <button type="button" key={n} onClick={() => setSelectedTier(n)} className={`chip press justify-center ${selectedTier === n ? 'chip-active' : ''}`}>VIP {n}</button>)}
        </div>
      </Field>
      <p className="text-[10.5px] font-bold text-muted-foreground">كل مستوى له أصول وصلاحيات وسعر ومدة منفصلة. إذا تركت أصلًا فارغًا، يستخدم الإعداد العام أو الأصل العام.</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="سعر VIP بالعملات">
          <Input type="number" min="0" className={fieldClass} value={priceText} onChange={e => setPriceText(e.target.value)} onBlur={() => saveTier({ price_coins: Math.max(0, Math.floor(Number(priceText) || 0)) })} />
        </Field>
        <Field label="مدة الاشتراك بالأيام">
          <Input type="number" min="1" max="3650" className={fieldClass} value={durationText} onChange={e => setDurationText(e.target.value)} onBlur={() => saveTier({ duration_days: Math.max(1, Math.min(3650, Math.floor(Number(durationText) || 30))) })} />
        </Field>
      </div>
      <div className="mt-2 space-y-2">
        <Field label={`شارة VIP ${selectedTier}`}>
          <select className={fieldClass} value={tierValue('badge_catalog_id')} onChange={e => saveTier({ badge_catalog_id: e.target.value || null })}>
            <option value="">استخدم شارة VIP الافتراضية</option>
            {vipCatalog('vip').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <Field label="إطار الصورة">
          <select className={fieldClass} value={tierValue('frame_catalog_id')} onChange={e => saveTier({ frame_catalog_id: e.target.value || null })}><option value="">استخدم الإطار العام</option>{vipCatalog('frame').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        <Field label="دخولية المستخدم">
          <select className={fieldClass} value={tierValue('entry_catalog_id')} onChange={e => saveTier({ entry_catalog_id: e.target.value || null })}><option value="">استخدم الدخولية العامة</option>{vipCatalog('entry').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        <Field label="فقاعة الدردشة">
          <select className={fieldClass} value={tierValue('bubble_catalog_id')} onChange={e => saveTier({ bubble_catalog_id: e.target.value || null })}><option value="">استخدم الفقاعة العامة</option>{vipCatalog('bubble').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        <Field label="شكل الميك / المقعد الخاص">
          <select className={fieldClass} value={tierValue('seat_catalog_id')} onChange={e => saveTier({ seat_catalog_id: e.target.value || null })}><option value="">استخدم شكل الميك العام</option>{vipCatalog('seat').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        <Field label="رقم ID المميز لهذا المستوى">
          <select className={fieldClass} value={tierValue('sid_catalog_id')} onChange={e => saveTier({ sid_catalog_id: e.target.value || null })}><option value="">بدون رقم مميز خاص</option>{vipCatalog('sid').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        <Field label="هدايا VIP الحصرية (يمكن اختيار أكثر من هدية)">
          <select multiple size={4} className={fieldClass} value={tierGiftIds} onChange={e => saveTier({ vip_gift_catalog_ids: Array.from(e.target.selectedOptions).map(o => o.value) })}>{vipCatalog('gift').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        <Field label="إطار ID">
          <select className={fieldClass} value={tierValue('vip_id_frame_asset_id')} onChange={e => saveTier({ vip_id_frame_asset_id: e.target.value || null })}><option value="">استخدم إطار ID العام</option>{assetList.map(x => <option key={x.id} value={x.id}>{x.name || x.title}</option>)}</select>
        </Field>
        <Field label="لون ID">
          <Input type="text" dir="ltr" className={fieldClass} value={tierValue('vip_id_color') || String(cfg['vip_id_color'] ?? '#FFD54A')} onChange={e => saveTier({ vip_id_color: e.target.value })} placeholder="#FFD54A" />
        </Field>
      </div>
      <Field label={`رقم بداية ID الخاص بـ VIP ${selectedTier}`} hint="هذا العداد مستقل عن باقي مستويات VIP. مثال: VIP 1 يبدأ 10002، وVIP 2 يبدأ 20002.">
        <Input dir="ltr" inputMode="numeric" type="text" className={fieldClass} value={String(tierCfg['vip_id_start'] ?? (selectedTier * 10000 + 1))} onChange={e => saveTier({ vip_id_start: e.target.value.replace(/[^0-9]/g, '').slice(0, 18) })} />
      </Field>
      <Block title={`تنسيق ID وتسلسله لـ VIP ${selectedTier}`}>
        <p className="mb-2 text-[10.5px] text-muted-foreground">يُنشأ ID فريد تلقائياً من عدّاد مستقل لهذا المستوى عند شراء VIP. كل مستوى له رقم بداية خاص به. استخدم {'{level}'} لإظهار رقم VIP داخل البادئة أو اللاحقة.</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="بادئة ID">
            <Input dir="ltr" className={fieldClass} value={String(tierCfg['vip_id_prefix'] ?? 'VIP{level}-')} onChange={e => saveTier({ vip_id_prefix: e.target.value.slice(0, 18) })} placeholder="VIP{level}-" />
          </Field>
          <Field label="لاحقة ID (اختياري)">
            <Input dir="ltr" className={fieldClass} value={String(tierCfg['vip_id_suffix'] ?? '')} onChange={e => saveTier({ vip_id_suffix: e.target.value.slice(0, 12) })} placeholder="-ROYAL" />
          </Field>
          <Field label="عدد خانات التسلسل">
            <select className={fieldClass} value={String(tierCfg['vip_id_digits'] ?? 6)} onChange={e => saveTier({ vip_id_digits: Number(e.target.value) })}>
              {[4,5,6,7,8,9,10,11,12].map(n => <option key={n} value={n}>{n} خانات</option>)}
            </select>
          </Field>
        </div>
        <div className="rounded-lg bg-muted px-3 py-2 text-center text-[11px] font-black text-navy" dir="ltr">
          {String(tierCfg['vip_id_prefix'] ?? 'VIP{level}-').replaceAll('{level}', String(selectedTier))}{String(tierCfg['vip_id_start'] ?? (selectedTier * 10000 + 1)).padStart(Number(tierCfg['vip_id_digits'] ?? 6), '0')}{String(tierCfg['vip_id_suffix'] ?? '')}
        </div>
        <p className="text-[10px] text-muted-foreground">الرقم المعروض هو أول رقم لهذا المستوى؛ كل عملية شراء لاحقة تزيده واحداً دون التأثير على بقية المستويات.</p>
      </Block>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {([
          ['protect_kick','حماية من الطرد'], ['protect_ban','حماية من الحظر'],
          ['protect_mute','حماية من الكتم'], ['protect_down','حماية من إنزال الميك'],
          ['force_frame','تفعيل إطار المستوى'], ['force_entry','تفعيل دخولية المستوى'],
          ['force_bubble','تفعيل فقاعة المستوى'], ['force_special_id','تفعيل ID المستوى'],
          ['special_seat','تفعيل شكل الميك الخاص'], ['exclusive_gifts','تفعيل هدايا VIP الحصرية'],
        ] as const).map(([key,label]) => <label key={key} className="flex items-center justify-between gap-2 rounded-lg bg-secondary px-2 py-2 text-[10.5px] font-bold text-navy"><span>{label}</span><Switch checked={tierBool(key)} onCheckedChange={v => saveTier({ [key]: v })} /></label>)}
      </div>
      <p className="mt-2 text-[10px] font-bold text-muted-foreground">كل مفتاح يحفظ داخل إعداد VIP المحدد فقط. صلاحيات الحماية تُطبّق من قاعدة البيانات، والأصول تظهر حسب المستوى الفعلي للمستخدم.</p>
    </Block>
  </>;
}

function Catalog({ kind, ...p }: P & { kind: string }) {
  const { d, busy, save, refresh } = p;
  const [editor, setEditor] = useState<CatalogInsert | null>(null);
  const [publishDays, setPublishDays] = useState(-1);
  const name = allSections.find(s => s.k === kind)?.n ?? kind;
  const list = d.catalog.filter(c => c.kind === kind);
  const ranked = kind === 'vip' || kind === 'level';
  const own = isOwnable(kind);
  const meta = obj(editor?.metadata);
  const open = (value: CatalogInsert) => { setPublishDays(-1); setEditor(value); };
  const now = Date.now();
  const submit = () => {
    if (!editor) return;
    if (kind === 'frame' && editor.asset_id) {
      const duplicate = d.catalog.find(item => item.kind === 'frame' && item.asset_id === editor.asset_id && item.id !== editor.id);
      if (duplicate) {
        toast(`هذا الملف مستخدم بالفعل في إطار «${duplicate.name}». ارفع صورة إطار مستقلة أو اختر ملفًا مختلفًا حتى لا تظهر الإطارات الجديدة بنفس الشكل.`);
        return;
      }
    }
    const row: CatalogInsert = { ...editor, name: editor.name.trim(), ...(publishDays >= 0 ? { publish_until: publishDays === 0 ? null : new Date(Date.now() + publishDays * 86400000).toISOString() } : {}) };
    void save(async () => { const result = await supabase.from('app_catalog').upsert(row); if (!result.error) setEditor(null); return result; }, 'تم الحفظ والنشر');
  };
  return <>
    <Button className="h-11 w-full text-[13.5px] font-black" onClick={() => open({ kind, name: '', price: 0, rank: ranked ? 1 : 0, description: '', link: '', enabled: true, home: kind === 'banner', position: list.length, duration_days: own ? 7 : 0, in_store: true, metadata: kind === 'gift' ? { type: 'static', banner_style: 'luxury', duration_ms: 0, display_scale: 1, animation_speed: 1 } : {} })}>إضافة إلى {name}</Button>
    {kind === 'gift' && <LuckySettings {...p} />}
    {kind === 'vip' && <VipProtectionSettings {...p} />}
    <div className="space-y-2">{list.map(c => { const expired = !!c.publish_until && Date.parse(c.publish_until) <= now; return <div key={c.id} className="surface flex items-center gap-3 p-2.5">
      <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted">{c.url ? <Media src={c.url} mime={c.mime} className="h-14 w-14" /> : <Hash className="h-5 w-5 text-muted-foreground" />}</div>
      <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-black text-navy">{c.name}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[9.5px] font-bold">
          <span className={`rounded-full px-1.5 ${c.enabled && !expired ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{expired ? 'انتهى النشر' : c.enabled ? 'منشور' : 'مخفي'}</span>
          {own && !c.in_store && <span className="rounded-full bg-gold/25 px-1.5 text-navy">خاص · خارج المتجر</span>}
          {own && <span className="rounded-full bg-muted px-1.5 text-muted-foreground">{c.duration_days ? `${c.duration_days} يوم` : 'دائم'}</span>}
          {c.publish_until && !expired && <span className="rounded-full bg-muted px-1.5 text-muted-foreground">النشر: {remainingLabel(c.publish_until, now)}</span>}
          {kind === 'gift' && <span className="rounded-full bg-muted px-1.5 text-muted-foreground">{giftTypes.find(t => t.k === obj(c.metadata)['type'])?.n ?? 'عادية'}</span>}
        </div>
        {(own || kind === 'gift') && <Coin n={c.price} className="mt-0.5 text-[11px] text-navy" />}
      </div>
      <Button size="sm" variant="outline" onClick={() => { const { url, mime, ...value } = c; void url; void mime; open(value); }}>تعديل</Button>
    </div>; })}</div>
    {!list.length && <Empty text="لا توجد عناصر مضافة بعد" />}
    {own && <DirectSend kind={kind} {...p} />}
    <Sheet open={!!editor} onClose={() => setEditor(null)} title={editor?.id ? `تعديل · ${name}` : `إضافة · ${name}`}><div className="space-y-3 px-4 pt-2">{editor && <>
      <Field label={kind === 'sid' ? 'رقم ID المميز' : 'الاسم'}><Input className={fieldClass} value={editor.name} onChange={e => setEditor({ ...editor, name: e.target.value })} /></Field>
      <AssetPicker assets={d.assets} section={kind} value={editor.asset_id} onChange={asset_id => setEditor({ ...editor, asset_id })} userId={d.profile?.id ?? ''} onUploaded={refresh} />
      {editor.asset_id && <div className="grid place-items-center rounded-xl bg-muted p-2"><Media src={d.assets.find(a => a.id === editor.asset_id)?.url ?? ''} mime={d.assets.find(a => a.id === editor.asset_id)?.mime} controls className="max-h-40 w-full" /></div>}
      {kind === 'gift' && <><Field label="نوع الهدية"><div className="grid grid-cols-3 gap-1.5">{giftTypes.map(t => <button type="button" key={t.k} onClick={() => setEditor({ ...editor, metadata: { ...meta, type: t.k } })} className={`chip press justify-center ${(meta['type'] ?? 'static') === t.k ? 'chip-active' : ''}`}>{t.n}</button>)}</div></Field>
        <Field label="شكل شريط الهدية عند الإرسال"><div className="grid grid-cols-2 gap-1.5">{([['luxury','فاخر'],['glass','شفاف'],['minimal','بسيط'],['neon','نيون']] as const).map(([k,n]) => <button type="button" key={k} onClick={() => setEditor({ ...editor, metadata: { ...meta, banner_style: k } })} className={`chip press justify-center ${(meta['banner_style'] ?? 'luxury') === k ? 'chip-active' : ''}`}>{n}</button>)}</div></Field>
        <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>عرض بملء الشاشة عند الإرسال</span><Switch checked={meta['full'] === true} onCheckedChange={full => setEditor({ ...editor, metadata: { ...meta, full } })} /></div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="مدة عرض الهدية (ثانية)" hint="0 = استخدام المدة الأصلية. القيم العشرية مسموحة حتى 60 ثانية؛ عند زيادة المدة يستمر تشغيل الأصل المتحرك بالتكرار دون توقف."><Input dir="ltr" inputMode="decimal" type="number" min="0" max="60" step="0.1" className={fieldClass} value={String(Number(meta['duration_ms'] ?? 0) / 1000)} onChange={e => setEditor({ ...editor, metadata: { ...meta, duration_ms: Math.round(Math.max(0, Math.min(60.11, Number(e.target.value) || 0)) * 1000) } })} /></Field>
          <Field label="سرعة حركة ملف الهدية"><Input type="number" step=".1" className={fieldClass} value={String(meta['animation_speed'] ?? 1)} onChange={e => setEditor({ ...editor, metadata: { ...meta, animation_speed: Number(e.target.value) || 1 } })} /></Field>
          <Field label="حجم عرض الهدية"><Input type="number" step=".1" className={fieldClass} value={String(meta['display_scale'] ?? 1)} onChange={e => setEditor({ ...editor, metadata: { ...meta, display_scale: Number(e.target.value) || 1 } })} /></Field>
        </div></>}
      {(kind === 'gift' || kind === 'entry') && <Field label="صوت اختياري للهدية / الدخولية" hint="ارفع ملف الصوت أولاً في مكتبة الأصول ضمن نفس القسم، ثم اختره هنا."><select className={fieldClass} value={String(meta['audio_asset_key'] ?? '')} onChange={e => setEditor({ ...editor, metadata: { ...meta, audio_asset_key: e.target.value || null } })}><option value="">بدون صوت</option>{d.assets.filter(a => String(a.mime ?? a.mime_type ?? '').startsWith('audio/')).map(a => <option key={a.asset_key} value={a.asset_key}>{a.name}</option>)}</select>{meta['audio_asset_key'] && <audio className="mt-2 w-full" controls preload="none" src={d.assets.find(a => a.asset_key === meta['audio_asset_key'])?.url} />}</Field>}
      <div className="grid grid-cols-2 gap-2">
        {(own || kind === 'gift') && <Field label="السعر بالعملات"><Input type="number" min="0" inputMode="numeric" className={fieldClass} value={editor.price ?? 0} onChange={e => setEditor({ ...editor, price: Math.max(0, Number(e.target.value)) })} /></Field>}
        <Field label={ranked ? 'رقم المستوى' : 'ترتيب العرض'}><Input type="number" min="0" inputMode="numeric" className={fieldClass} value={ranked ? editor.rank ?? 0 : editor.position ?? 0} onChange={e => setEditor({ ...editor, [ranked ? 'rank' : 'position']: Number(e.target.value) })} /></Field>
      </div>
      {own && <DurationPicker label="مدة الامتلاك بعد الشراء" value={editor.duration_days ?? 0} onChange={duration_days => setEditor({ ...editor, duration_days })} />}
      <Field label="مدة النشر" hint={editor.publish_until ? `ينتهي النشر الحالي: ${when(editor.publish_until)}` : 'بدون تاريخ انتهاء حالياً'}><div className="flex flex-wrap gap-1.5">{[{ k: -1, n: 'بدون تغيير' }, { k: 0, n: 'دائم' }, { k: 1, n: 'يوم' }, { k: 7, n: '7 أيام' }, { k: 30, n: '30 يوماً' }].map(o => <button type="button" key={o.k} onClick={() => setPublishDays(o.k)} className={`chip press ${publishDays === o.k ? 'chip-active' : ''}`}>{o.n}</button>)}</div></Field>
      <Field label={kind === 'vip' ? 'الامتيازات' : kind === 'welcome' ? 'رسالة الترحيب' : 'الوصف'}><textarea className={`${fieldClass} h-20 py-2`} value={editor.description ?? ''} onChange={e => setEditor({ ...editor, description: e.target.value })} /></Field>
      {(kind === 'banner' || kind === 'event') && <Field label="رابط عند الضغط (اختياري)"><Input className={fieldClass} dir="ltr" type="url" placeholder="https://" value={editor.link ?? ''} onChange={e => setEditor({ ...editor, link: e.target.value })} /></Field>}
      <div className="space-y-2.5 rounded-xl bg-muted px-3 py-2.5 text-[12px] font-bold text-navy">
        <div className="flex items-center justify-between"><span>منشور</span><Switch checked={editor.enabled ?? true} onCheckedChange={enabled => setEditor({ ...editor, enabled })} /></div>
        {own && <div className="flex items-center justify-between"><span>يظهر في المتجر</span><Switch checked={editor.in_store ?? true} onCheckedChange={in_store => setEditor({ ...editor, in_store })} /></div>}
        {kind === 'banner' && <div className="flex items-center justify-between"><span>عرض في الصفحة الرئيسية</span><Switch checked={editor.home ?? false} onCheckedChange={home => setEditor({ ...editor, home })} /></div>}
      </div>
      <Button className="h-11 w-full font-black" disabled={busy || !editor.name.trim() || (!editor.asset_id && kind !== 'sid') || (!!editor.link && !/^https:\/\//.test(editor.link))} onClick={submit}>حفظ ونشر</Button>
      {editor.id && <Button variant="destructive" disabled={busy} className="w-full" onClick={() => { const id = editor.id; if (id && window.confirm('حذف العنصر؟')) void save(async () => { const result = await supabase.from('app_catalog').delete().eq('id', id); if (!result.error) setEditor(null); return { error: result.error ? { message: 'لا يمكن حذف عنصر يملكه مستخدمون؛ اجعله مخفياً بدلاً من ذلك' } : null }; }, 'تم الحذف'); }}>حذف العنصر</Button>}
    </>}</div></Sheet>
  </>;
}

// Optional audio for catalog gifts and entry effects is stored by asset key.
const privateKinds = ['frame', 'entry', 'bubble', 'seat', 'badge'];
/** Send an item to one user only: from the store, or a private asset that never appears in the store. */
function DirectSend({ d, busy, action, uid, setUid, refresh, kind }: P & { kind?: string }) {
  const [mode, setMode] = useState<'store' | 'private'>('store');
  const [item, setItem] = useState('');
  const [days, setDays] = useState(7);
  const [pKind, setPKind] = useState(kind && privateKinds.includes(kind) ? kind : 'badge');
  const [pName, setPName] = useState('');
  const [asset, setAsset] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const user = findProfile(d.profiles, uid);
  const items = d.catalog.filter(c => isOwnable(c.kind) && (!kind || c.kind === kind));
  const chosen = items.find(c => c.id === item);
  const canPrivate = !kind || privateKinds.includes(kind);
  const sendPrivate = async () => {
    if (!asset || !user) return;
    setWorking(true);
    try {
      const { data, error } = await supabase.from('app_catalog').insert({ kind: pKind, name: pName.trim() || d.assets.find(a => a.id === asset)?.name || 'هدية خاصة', asset_id: asset, price: 0, enabled: true, in_store: false, duration_days: days }).select('id').single();
      if (error) throw new Error(error.message);
      if (await action('grant', { uid, id: data.id, days }, `تم الإرسال إلى ${user.name} فقط`)) { setAsset(null); setPName(''); }
    } catch (e) { toast(e instanceof Error ? e.message : 'تعذّر الإرسال'); }
    finally { setWorking(false); }
  };
  return <Block title="إرسال مباشر لمستخدم واحد">
    <p className="text-[11px] text-muted-foreground">يصل للمستخدم صاحب الـ ID فقط مع رسالة في قسم «مكافأة»، ولا يُرسل لأي شخص آخر.</p>
    <UserPick uid={uid} setUid={setUid} profiles={d.profiles} />
    {canPrivate && <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">{([['store', 'عنصر من القائمة'], ['private', 'أصل خاص خارج المتجر']] as const).map(([k, n]) => <button type="button" key={k} onClick={() => setMode(k)} className={`h-8 rounded-lg text-[11.5px] font-bold ${mode === k ? 'bg-secondary text-primary shadow-sm' : 'text-muted-foreground'}`}>{n}</button>)}</div>}
    {mode === 'store' || !canPrivate ? <>
      <Field label="العنصر"><select className={fieldClass} value={item} onChange={e => { setItem(e.target.value); setDays(items.find(c => c.id === e.target.value)?.duration_days ?? 7); }}><option value="">اختيار عنصر</option>{items.map(c => <option key={c.id} value={c.id}>{kind ? '' : `${sectionName(c.kind)} · `}{c.name}{c.in_store ? '' : ' (خاص)'}</option>)}</select></Field>
      {chosen?.url && <div className="grid h-24 place-items-center rounded-xl bg-muted"><Media src={chosen.url} mime={chosen.mime} className="h-20 w-full" /></div>}
    </> : <>
      {!kind && <Field label="نوع العنصر"><Pills value={pKind} onChange={v => { setPKind(v); setAsset(null); }} options={privateKinds.map(k => ({ k, n: sectionName(k) }))} /></Field>}
      <Field label="الاسم (اختياري)"><Input className={fieldClass} value={pName} onChange={e => setPName(e.target.value)} /></Field>
      <AssetPicker assets={d.assets} section={pKind} value={asset} onChange={setAsset} userId={d.profile?.id ?? ''} onUploaded={refresh} />
    </>}
    <DurationPicker label="مدة العنصر عند المستخدم" value={days} onChange={setDays} />
    {mode === 'store' || !canPrivate
      ? <Button className="h-11 w-full font-black" disabled={busy || !item || !user} onClick={() => void action('grant', { uid, id: item, days }, `تم الإرسال إلى ${user?.name ?? ''}`)}>إرسال إلى {user?.name ?? 'المستخدم'}</Button>
      : <Button className="h-11 w-full font-black" disabled={working || !asset || !user} onClick={() => void sendPrivate()}>{working ? 'جارٍ الإرسال…' : `إرسال خاص إلى ${user?.name ?? 'المستخدم'}`}</Button>}
  </Block>;
}

function SpecialIdSend({ d, uid, setUid, refresh }: P) {
  const [specialId, setSpecialId] = useState('');
  const [working, setWorking] = useState(false);
  const target = findProfile(d.profiles, uid);
  const previousOwner = d.profiles.find(profile => profile.special_id === specialId.trim());
  const send = async () => {
    if (!target || !specialId.trim()) return;
    setWorking(true);
    try {
      const { error } = await (supabase as any).rpc('admin_send_special_id', { p_target_uid: target.uid, p_special_id: specialId.trim() });
      if (error) throw error;
      toast.success('تم إرسال الإيدي المميز للمستخدم');
      setSpecialId('');
      await refresh();
    } catch (error) { toast(error instanceof Error ? error.message : 'تعذّر نقل الإيدي المميز'); }
    finally { setWorking(false); }
  };
  return <Block title="إرسال إيدي مميز">
    <p className="text-[11px] text-muted-foreground">يتم إرسال الإيدي مباشرةً للمستخدم المحدد ويستبدل إيديه الحالي إن كان لديه إيدي آخر.</p>
    <UserPick uid={uid} setUid={setUid} profiles={d.profiles} label="المستخدم المستلم" />
    <Field label="الإيدي المميز المراد إرساله"><Input dir="auto" className={fieldClass} value={specialId} onChange={e => setSpecialId(e.target.value)} placeholder="اكتب الإيدي المميز" /></Field>
    {specialId.trim() && <p className="text-[10.5px] text-muted-foreground">{previousOwner ? 'المالك الحالي: ' + previousOwner.name + ' · سيتم إرساله للمستخدم المحدد.' : 'هذا الإيدي غير مسجل حاليًا؛ سيتم إرساله للمستخدم المحدد.'}</p>}
    <Button className="h-11 w-full font-black" disabled={working || !target || !specialId.trim()} onClick={() => void send()}>{working ? 'جارٍ الإرسال…' : 'إرسال الإيدي إلى ' + (target?.name ?? 'المستخدم')}</Button>
  </Block>;
}
function Levels({ d, action, uid, setUid }: P) {
  const user = findProfile(d.profiles, uid);
  const { read, update } = useSetting({ d, action, uid, setUid } as P);
  const levelCfg = read('gift_level_system');
  const [xpStep, setXpStep] = useState(String(levelCfg['xp_per_level'] ?? '10000'));
  useEffect(() => setXpStep(String(levelCfg['xp_per_level'] ?? '10000')), [levelCfg['xp_per_level']]);
  const [level, setLevel] = useState('1');
  const [vip, setVip] = useState('0');
  const [days, setDays] = useState(0);
  useEffect(() => { if (user) { setLevel(String(user.level)); setVip(String(user.vip)); } }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Block title="المستوى و VIP">
    <UserPick uid={uid} setUid={setUid} profiles={d.profiles} />
    {user?.vip_until && <p className="text-[11px] font-bold text-primary">VIP الحالي ينتهي بعد {remainingLabel(user.vip_until, Date.now())}</p>}
    <div className="grid grid-cols-2 gap-2"><Field label="المستوى"><Input type="number" min="1" max="100" className={fieldClass} value={level} onChange={e => setLevel(e.target.value)} /></Field><Field label="VIP"><Input type="number" min="0" max="12" className={fieldClass} value={vip} onChange={e => setVip(e.target.value)} /></Field></div>
    <DurationPicker label="مدة VIP" value={days} onChange={setDays} />
    <Field label="XP المطلوب لكل مستوى من الهدايا" hint="الإرسال والاستلام يضيفان XP حقيقيًا. يقبل أي عدد صحيح مهما كان عدد الخانات، ويُنقل المستخدم للمستوى التالي تلقائيًا عند بلوغ الحد.">
      <Input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        className={fieldClass}
        value={xpStep}
        onChange={e => setXpStep(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={() => {
          const value = xpStep.replace(/^0+(?=\d)/, '');
          if (/^[1-9]\d*$/.test(value)) {
            setXpStep(value);
            void update('gift_level_system', { xp_per_level: value, max_level: 100 });
          } else {
            setXpStep(String(levelCfg['xp_per_level'] ?? '10000'));
          }
        }}
      />
    </Field>
    <Button disabled={!user} className="h-11 w-full font-black" onClick={() => void action('levels', { uid, level: Number(level), vip: Number(vip), days })}>حفظ</Button>
  </Block>;
}

function UsersList({ d, action, setUid, go, refresh }: P) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [newUid, setNewUid] = useState('');
  const [newActivity, setNewActivity] = useState('');
  const [activityActive, setActivityActive] = useState(false);
  const [savingUid, setSavingUid] = useState('');
  const [savingActivity, setSavingActivity] = useState('');
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState('');
  const term = search.trim();
  const list = d.profiles.filter(u => !term || u.name.includes(term) || String(u.uid).includes(term) || (u.special_id ?? '').includes(term));
  const jump = (uid: number, k: string) => { setUid(String(uid)); go(k); };
  const editUid = (u: CloudData['profiles'][number]) => {
    setEditing(u.id);
    setNewUid(String(u.uid));
    setNewActivity(String(u.app_seconds ?? 0));
    setActivityActive(Boolean(u.last_app_at && Date.now() - new Date(u.last_app_at).getTime() < 120000));
  };
  const saveActivity = async (u: CloudData['profiles'][number]) => {
    const value = Number(newActivity);
    if (!Number.isSafeInteger(value) || value < 0) { toast('اكتب مدة نشاط صحيحة بالثواني'); return; }
    setSavingActivity(u.id);
    try {
      const { error } = await (supabase as any).rpc('admin_set_user_activity', { p_user_id: u.id, p_app_seconds: value, p_active: activityActive });
      if (error) throw new Error(error.message);
      toast.success('تم تعديل نشاط المستخدم');
      await refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'تعذّر تعديل النشاط'); }
    finally { setSavingActivity(''); }
  };
  const saveUid = async (u: CloudData['profiles'][number]) => {
    const value = Number(newUid);
    if (!Number.isSafeInteger(value) || value < 1) { toast('اكتب ID رقمي صحيح'); return; }
    setSavingUid(u.id);
    try {
      const { error } = await (supabase as any).rpc('admin_set_user_uid', { p_user_id: u.id, p_new_uid: value });
      if (error) throw new Error(error.message);
      toast.success('تم تعيين ID الجديد');
      setEditing(null);
      await refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'تعذّر تغيير ID'); }
    finally { setSavingUid(''); }
  };
  const resetUserPassword = async (u: CloudData['profiles'][number]) => {
    if (adminPassword.length < 8) { toast('كلمة المرور يجب ألا تقل عن 8 أحرف'); return; }
    setSavingPassword(u.id);
    try {
      const { data, error } = await supabase.functions.invoke('admin-set-password', { body: { userId: u.id, password: adminPassword } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'تعذر تحديث كلمة المرور');
      toast.success('تم تغيير كلمة مرور المستخدم');
      setAdminPassword('');
      setPasswordFor(null);
    } catch (e) { toast(e instanceof Error ? e.message : 'تعذّر تغيير كلمة المرور'); }
    finally { setSavingPassword(''); }
  };
  return <>
    <div className="relative"><Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="الاسم أو ID" className={`${fieldClass} pr-9`} /></div>
    <p className="px-1 text-[11px] text-muted-foreground">{list.length} مستخدم</p>
    {list.map(u => { const roles = d.allRoles.filter(r => r.user_id === u.id); return <div key={u.id} className="surface space-y-2 p-3">
      <div className="flex items-center gap-2.5"><img src={u.avatar || avatarAt(0)} alt="" className="h-11 w-11 rounded-full object-cover" />
        <div className="min-w-0 flex-1"><p className="truncate text-[13.5px] font-black text-navy">{u.name}{u.banned && <span className="ms-1.5 rounded-full bg-destructive/10 px-1.5 text-[9.5px] text-destructive">محظور</span>}</p><p dir="ltr" className="text-start text-[10.5px] text-muted-foreground">ID {u.uid} · Lv {u.level} · VIP {u.vip}{u.vip_until ? ` (${remainingLabel(u.vip_until, Date.now())})` : ''}</p></div>
        <Coin n={u.coins} className="text-[12px] text-navy" /></div>
      {editing === u.id ? <div className="space-y-2 rounded-xl bg-muted p-2.5">
        <div className="flex items-center gap-2">
          <Input dir="ltr" inputMode="numeric" type="number" min="1" className={fieldClass} value={newUid} onChange={e => setNewUid(e.target.value.replace(/\D/g, ''))} placeholder="ID جديد" />
          <Button size="sm" className="h-10 shrink-0 px-3" disabled={savingUid === u.id} onClick={() => void saveUid(u)}>{savingUid === u.id ? 'جارٍ...' : 'حفظ ID'}</Button>
        </div>
        <p className="text-[10px] text-muted-foreground">سيصبح هذا هو الـ ID الكتابي الجديد للمستخدم في كل التطبيق.</p>
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Field label="نشاط التطبيق بالثواني" hint="يمكن تعديل إجمالي مدة النشاط يدويًا.">
            <Input dir="ltr" inputMode="numeric" type="number" min="0" className={fieldClass} value={newActivity} onChange={e => setNewActivity(e.target.value.replace(/\D/g, ''))} placeholder="مثال: 3600" />
          </Field>
          <Button size="sm" variant="outline" className="h-10" disabled={savingActivity === u.id} onClick={() => void saveActivity(u)}>{savingActivity === u.id ? 'جارٍ...' : 'حفظ النشاط'}</Button>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-border/60 bg-background/50 px-2.5 py-2">
          <span className="text-[11px] font-bold text-navy">يظهر نشطًا الآن</span>
          <Switch checked={activityActive} onCheckedChange={setActivityActive} />
        </div>
      </div> : null}
      {roles.length > 0 && <div className="flex flex-wrap gap-1">{roles.map(r => <span key={r.id} className="rounded-full bg-primary/10 px-2 text-[10px] font-bold text-primary">{roleNames[r.role] ?? r.role}</span>)}</div>}
      {passwordFor === u.id && <div className="space-y-2 rounded-xl border border-border bg-muted/60 p-2.5">
        <p className="text-[11px] font-bold text-navy">تعيين كلمة مرور جديدة لهذا الحساب</p>
        <Input type="password" autoComplete="new-password" value={adminPassword} onChange={e => setAdminPassword(e.target.value)} placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)" className={fieldClass} disabled={savingPassword === u.id}/>
        <Button size="sm" className="h-9 w-full text-[11px] font-bold" disabled={savingPassword === u.id || adminPassword.length < 8} onClick={() => void resetUserPassword(u)}>{savingPassword === u.id ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}</Button>
      </div>}
      <div className="grid grid-cols-3 gap-1.5">
        <Button variant="secondary" size="sm" className="h-8 px-1 text-[10.5px]" onClick={() => jump(u.uid, 'coins')}>شحن</Button>
        <Button variant="secondary" size="sm" className="h-8 px-1 text-[10.5px]" onClick={() => jump(u.uid, 'grants')}>إرسال</Button>
        <Button variant="secondary" size="sm" className="h-8 px-1 text-[10.5px]" onClick={() => jump(u.uid, 'roles')}>صلاحيات</Button>
        <Button variant="outline" size="sm" className="h-8 px-1 text-[10.5px]" onClick={() => editUid(u)}>{editing === u.id ? 'إغلاق' : 'تعديل ID'}</Button>
        <Button variant="outline" size="sm" className="h-8 px-1 text-[10.5px]" onClick={() => { setPasswordFor(passwordFor === u.id ? null : u.id); setAdminPassword(''); }}><KeyRound className="me-1 h-3 w-3"/>كلمة مرور</Button>
        <Button variant={u.banned ? 'outline' : 'destructive'} size="sm" className="h-8 px-1 text-[10.5px]" disabled={u.id === d.profile?.id} onClick={() => { if (window.confirm(u.banned ? 'إلغاء حظر المستخدم؟' : 'حظر هذا المستخدم؟')) void action('ban', { uid: String(u.uid), enabled: !u.banned }); }}>{u.banned ? 'فك الحظر' : 'حظر'}</Button>
      </div>
    </div>; })}
    {!list.length && <Empty text="لا يوجد مستخدمون" />}
  </>;
}

function CoinsSec({ d, action, uid, setUid }: P) {
  const [amount, setAmount] = useState('');
  const user = findProfile(d.profiles, uid);
  const label: Record<string, string> = { credit: 'شحن إداري', recharge: 'طلب شحن', transfer: 'تحويل وكيل', gift: 'هدية', lucky: 'ربح حظ', daily: 'دخول يومي' };
  return <>
    <Block title="شحن حساب مباشرة"><UserPick uid={uid} setUid={setUid} profiles={d.profiles} />
      <Field label="عدد العملات"><Input type="number" min="1" inputMode="numeric" className={fieldClass} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
      <div className="grid grid-cols-4 gap-1.5">{[10000, 50000, 100000, 1000000].map(n => <button type="button" key={n} onClick={() => setAmount(String(n))} className={`chip press justify-center ${Number(amount) === n ? 'chip-active' : ''}`}>{n >= 1000000 ? `${n / 1000000}M` : `${n / 1000}K`}</button>)}</div>
      <Button disabled={!user || Number(amount) <= 0} className="h-11 w-full font-black" onClick={() => { if (window.confirm(`شحن ${Number(amount).toLocaleString('en')} عملة إلى ${user?.name}؟`)) void action('credit', { uid, amount: Number(amount) }); }}>إضافة العملات</Button></Block>
    <Block title="آخر حركات العملات">{d.ledger.map(t => <div key={t.id} className="flex items-center justify-between border-b border-border/60 py-2 text-[11.5px] last:border-0"><span className="min-w-0"><b className="block truncate text-navy">{d.profiles.find(x => x.id === t.recipient_id)?.name ?? 'مستخدم'}</b><span className="text-muted-foreground">{label[t.kind] ?? t.kind} · {when(t.created_at)}</span></span><Coin n={t.amount} className="text-navy" /></div>)}{!d.ledger.length && <Empty text="لا توجد حركات" />}</Block>
  </>;
}


type RechargePackage = { id: string; coins: number; price: string; bonus?: string; enabled: boolean; asset_id?: string | null };
function RechargePackages(p: P) {
  const { read, update } = useSetting(p);
  const config = read('recharge_packages');
  const defaults: RechargePackage[] = [
    { id: 'pack-8000', coins: 8000, price: '$1', enabled: true },
    { id: 'pack-42000', coins: 42000, price: '$5', bonus: '+5%', enabled: true },
    { id: 'pack-88000', coins: 88000, price: '$10', bonus: '+10%', enabled: true },
    { id: 'pack-450000', coins: 450000, price: '$50', bonus: '+12%', enabled: true },
    { id: 'pack-920000', coins: 920000, price: '$100', bonus: '+15%', enabled: true },
    { id: 'pack-1900000', coins: 1900000, price: '$200', bonus: '+20%', enabled: true },
  ];
  const configured = Array.isArray(config['items']) ? config['items'] as unknown as RechargePackage[] : defaults;
  const [items, setItems] = useState<RechargePackage[]>(configured);
  useEffect(() => setItems(configured), [config['items']]);
  const media = p.d.assets.filter((asset: any) => String(asset.mime ?? '').startsWith('image/'));
  const patch = (id: string, values: Partial<RechargePackage>) => setItems(current => current.map(item => item.id === id ? { ...item, ...values } : item));
  const saveItems = () => {
    const clean = items.map((item, index) => ({
      id: item.id || `pack-${index + 1}`,
      coins: Math.max(1, Math.min(100000000, Math.floor(Number(item.coins) || 0))),
      price: String(item.price ?? '').trim().slice(0, 40),
      bonus: String(item.bonus ?? '').trim().slice(0, 20),
      enabled: item.enabled !== false,
      asset_id: item.asset_id || null,
    })).filter(item => item.coins > 0 && item.price);
    if (!clean.length) { toast('يجب نشر فئة شحن واحدة على الأقل'); return; }
    void update('recharge_packages', { items: clean as unknown as Json });
  };
  return <>
    <Block title="إدارة فئات شحن الرصيد">
      <p className="text-[11px] leading-relaxed text-muted-foreground">تُحفظ الفئات في Supabase وتظهر للمستخدمين بعد النشر. حذف فئة لا يحذف طلبات الشحن القديمة أو سجل المعاملات.</p>
      {items.map((item, index) => <div key={item.id} className="space-y-2 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between"><b className="text-[12px] text-navy">فئة الشحن {index + 1}</b><button type="button" className="text-[11px] font-bold text-destructive" onClick={() => setItems(current => current.filter(x => x.id !== item.id))}>حذف الفئة</button></div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="عدد العملات"><Input type="number" min="1" max="100000000" className={fieldClass} value={String(item.coins)} onChange={e => patch(item.id, { coins: Number(e.target.value) })} /></Field>
          <Field label="السعر"><Input className={fieldClass} value={item.price} onChange={e => patch(item.id, { price: e.target.value })} placeholder="$5" /></Field>
          <Field label="شارة العرض (اختياري)"><Input className={fieldClass} value={item.bonus ?? ''} onChange={e => patch(item.id, { bonus: e.target.value })} placeholder="+10%" /></Field>
          <Field label="حالة النشر"><select className={fieldClass} value={String(item.enabled)} onChange={e => patch(item.id, { enabled: e.target.value === 'true' })}><option value="true">منشورة</option><option value="false">مخفية</option></select></Field>
        </div>
        <Field label="أصل بطاقة الفئة (اختياري)"><select className={fieldClass} value={item.asset_id ?? ''} onChange={e => patch(item.id, { asset_id: e.target.value || null })}><option value="">التصميم الأصلي</option>{media.map((asset: any) => <option key={asset.id} value={asset.id}>{asset.section} · {asset.name}</option>)}</select></Field>
      </div>)}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => setItems(current => [...current, { id: crypto.randomUUID(), coins: 10000, price: '$1', bonus: '', enabled: true }])}>إضافة فئة جديدة</Button>
        <Button disabled={p.busy} onClick={saveItems}>حفظ ونشر الفئات</Button>
      </div>
    </Block>
  </>;
}

type PageAssetSlot = { key: string; label: string; section: string };
const PAGE_ASSET_GROUPS: { title: string; slots: PageAssetSlot[] }[] = [
  { title: 'الرئيسية والغرف التي أزورها', slots: [{ key: 'home.background', label: 'خلفية رأس الرئيسية', section: 'general' }, { key: 'mine.background', label: 'خلفية رأس غرفتي', section: 'general' }, { key: 'global.destination_bar', label: 'أصل شريط الوجهات المشترك', section: 'banner' }, { key: 'home.destination_bar', label: 'شريط الوجهات في الرئيسية', section: 'banner' }, { key: 'home.room_card', label: 'بطاقة الغرفة', section: 'general' }] },
  { title: 'الغرف', slots: [{ key: 'room.background', label: 'خلفية الغرفة', section: 'room_frame' }, { key: 'room.dock', label: 'شريط أزرار الغرفة', section: 'general' }, { key: 'room.gift_button', label: 'زر الهدايا', section: 'general' }, { key: 'room.mic_button', label: 'زر الميكروفون', section: 'seat' }] },
  { title: 'الرسائل', slots: [{ key: 'messages.background', label: 'خلفية الرسائل', section: 'general' }, { key: 'messages.card', label: 'بطاقة المحادثة', section: 'general' }, { key: 'messages.icon', label: 'أيقونة الرسائل', section: 'general' }] },
  { title: 'أنا والملف الشخصي', slots: [{ key: 'me.background', label: 'خلفية صفحة أنا', section: 'general' }, { key: 'profile.background', label: 'خلفية الملف الشخصي', section: 'general' }, { key: 'me.service_card', label: 'بطاقات الخدمات', section: 'general' }, { key: 'me.wallet_button', label: 'زر المحفظة', section: 'general' }] },
  { title: 'المحفظة والشحن', slots: [{ key: 'wallet.background', label: 'خلفية المحفظة', section: 'general' }, { key: 'wallet.balance_card', label: 'بطاقة الرصيد', section: 'general' }, { key: 'wallet.recharge_card', label: 'بطاقة فئة الشحن', section: 'general' }, { key: 'wallet.destination_bar', label: 'شريط أعلى المحفظة', section: 'banner' }] },
  { title: 'المتجر والمستوى والشارات', slots: [{ key: 'store.background', label: 'خلفية المتجر', section: 'general' }, { key: 'store.card', label: 'بطاقة المتجر', section: 'general' }, { key: 'level.background', label: 'خلفية المستوى', section: 'general' }, { key: 'badges.background', label: 'خلفية الشارات', section: 'general' }] },
];
function PageAssetsSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('page_ui_assets');
  const media = p.d.assets.filter((asset: any) => String(asset.mime ?? '').startsWith('image/'));
  const selected = (key: string) => String(cfg[key] ?? '');
  return <>
    <Block title="استبدال أصول الواجهات والعناصر">
      <p className="text-[11px] leading-relaxed text-muted-foreground">اختيار الأصل لا يغيّر مقاسات العنصر أو مكانه أو وظيفة الزر. يُستبدل المحتوى المرئي داخل نفس المساحة. لا يُحذف الأصل الأصلي من المكتبة عند إلغاء الاختيار.</p>
      {PAGE_ASSET_GROUPS.map(group => <section key={group.title} className="space-y-2 border-b border-border/60 pb-3 last:border-0">
        <h3 className="text-[12px] font-black text-navy">{group.title}</h3>
        <div className="grid grid-cols-2 gap-2">
          {group.slots.map(slot => <Field key={slot.key} label={slot.label}>
            <select className={fieldClass} value={selected(slot.key)} onChange={e => void update('page_ui_assets', { [slot.key]: e.target.value || null })}>
              <option value="">الأصل الافتراضي</option>
              {media.filter((a: any) => a.section === slot.section || slot.section === 'general').map((asset: any) => <option key={asset.id} value={asset.id}>{asset.section} · {asset.name}</option>)}
            </select>
          </Field>)}
        </div>
      </section>)}
    </Block>
  </>;
}

function Recharge({ d, action }: P) {
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [working, setWorking] = useState('');
  const list = d.recharges.filter(r => tab === 'pending' ? r.status === 'pending' : r.status !== 'pending');
  const decide = async (id: string, status: 'approved' | 'rejected') => { setWorking(id); await action('recharge_decide', { id, status, message: notes[id] ?? '' }, status === 'approved' ? 'تم القبول وإضافة العملات' : 'تم الرفض وإبلاغ المستخدم'); setWorking(''); };
  return <>
    <Pills value={tab} onChange={setTab} options={[{ k: 'pending', n: `بانتظار القرار (${d.recharges.filter(r => r.status === 'pending').length})` }, { k: 'done', n: 'تمت معالجتها' }]} />
    {list.map(r => { const u = d.profiles.find(x => x.id === r.user_id); return <div key={r.id} className="surface space-y-2.5 p-3">
      <div className="flex items-center gap-2.5"><img src={u?.avatar || avatarAt(0)} alt="" className="h-10 w-10 rounded-full object-cover" />
        <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-black text-navy">{u?.name ?? 'مستخدم'}</p><p className="text-[10.5px] text-muted-foreground"><span dir="ltr">ID {u?.uid ?? '—'}</span> · {when(r.created_at)}</p></div>
        <div className="text-end"><Coin n={r.coins} className="text-[14px] text-navy" />{r.price && <p className="text-[11px] font-bold text-primary" dir="ltr">{r.price}</p>}</div></div>
      {r.note && <p className="rounded-lg bg-muted px-2.5 py-1.5 text-[11.5px] text-navy">{r.note}</p>}
      {r.status === 'pending' ? <>
        <Input aria-label="رسالة للمستخدم" className={fieldClass} placeholder="رسالة للمستخدم (اختياري)" value={notes[r.id] ?? ''} onChange={e => setNotes({ ...notes, [r.id]: e.target.value })} />
        <div className="grid grid-cols-2 gap-2"><Button disabled={working === r.id} className="h-10 font-black" onClick={() => void decide(r.id, 'approved')}>قبول وشحن</Button><Button disabled={working === r.id} variant="outline" className="h-10 border-destructive font-black text-destructive" onClick={() => void decide(r.id, 'rejected')}>رفض</Button></div>
      </> : <p className={`text-[11.5px] font-bold ${r.status === 'approved' ? 'text-primary' : 'text-destructive'}`}>{r.status === 'approved' ? 'تم القبول' : 'تم الرفض'}{r.admin_note ? ` · ${r.admin_note}` : ''}</p>}
    </div>; })}
    {!list.length && <Empty text={tab === 'pending' ? 'لا توجد طلبات شحن جديدة' : 'لا توجد طلبات سابقة'} />}
  </>;
}

function RoleToggle({ d, action, uid, setUid, role, title }: P & { role: string; title: string }) {
  const user = findProfile(d.profiles, uid);
  const on = !!user && d.allRoles.some(r => r.user_id === user.id && r.role === role);
  const holders = d.profiles.filter(u => d.allRoles.some(r => r.user_id === u.id && r.role === role));
  return <><Block title={title}><UserPick uid={uid} setUid={setUid} profiles={d.profiles} />
    {user && <p className={`text-[12px] font-bold ${on ? 'text-primary' : 'text-muted-foreground'}`}>{on ? 'مفعّلة لهذا المستخدم' : 'غير مفعّلة'}</p>}
    <div className="grid grid-cols-2 gap-2"><Button disabled={!user || on} onClick={() => void action('role', { uid, role, enabled: true })}>تفعيل</Button><Button variant="outline" disabled={!user || !on} onClick={() => void action('role', { uid, role, enabled: false })}>إيقاف</Button></div></Block>
    <Block title={`${roleNames[role] ?? role} (${holders.length})`}>{holders.map(u => <button key={u.id} onClick={() => setUid(String(u.uid))} className="flex w-full items-center justify-between border-b border-border/60 py-2 text-[12px] last:border-0"><b className="text-navy">{u.name}</b><span className="text-muted-foreground" dir="ltr">ID {u.uid}</span></button>)}{!holders.length && <Empty text="لا يوجد" />}</Block></>;
}
function Roles(p: P) {
  const [role, setRole] = useState('moderator');
  return <><Pills value={role} onChange={setRole} options={Object.entries(roleNames).map(([k, n]) => ({ k, n }))} /><RoleToggle key={role} role={role} title={`صلاحية: ${roleNames[role]}`} {...p} /></>;
}

function Style({ d, action, uid, setUid }: P) {
  const [nameColor, setNameColor] = useState('#f5c542');
  const [idColor, setIdColor] = useState('#4fc3f7');
  const user = findProfile(d.profiles, uid);
  return <Block title="تلوين الاسم والـ ID"><UserPick uid={uid} setUid={setUid} profiles={d.profiles} />
    <div className="grid grid-cols-2 gap-2"><Field label="لون الاسم"><input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={nameColor} onChange={e => setNameColor(e.target.value)} /></Field><Field label="لون الـ ID"><input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={idColor} onChange={e => setIdColor(e.target.value)} /></Field></div>
    <div className="flex flex-col items-center gap-2 rounded-xl bg-muted py-4"><b className="name-tinted text-[16px]" style={{ ['--nc' as string]: nameColor }}>{user?.name ?? 'اسم المستخدم'}</b><span className="id-glass inline-flex rounded-full px-3 text-[12px] font-black leading-[22px]" style={{ ['--idc' as string]: idColor }} dir="ltr">ID {user?.uid ?? '0000'}</span></div>
    <div className="grid grid-cols-2 gap-2"><Button disabled={!user} onClick={() => void action('style', { uid, name_color: nameColor, id_color: idColor })}>نشر الألوان</Button><Button variant="outline" disabled={!user} onClick={() => void action('style', { uid, name_color: '', id_color: '' })}>إزالة الألوان</Button></div>
    {user && <p className="text-center text-[11px] text-muted-foreground">الحالي: <UserName uid={String(user.uid)} name={user.name} /> · <SpecialId uid={String(user.uid)} sid={user.special_id} /></p>}
  </Block>;
}

function Agencies({ d, action, uid, setUid }: P) {
  const [name, setName] = useState('');
  const user = findProfile(d.profiles, uid);
  return <><Block title="فتح وكالة مضيفين بالـ ID"><UserPick uid={uid} setUid={setUid} profiles={d.profiles} /><Field label="اسم الوكالة"><Input className={fieldClass} value={name} onChange={e => setName(e.target.value)} /></Field><Button className="w-full" disabled={!user} onClick={() => void action('create_agency', { uid, name })}>تفعيل الوكالة</Button></Block>
    <Block title="الوكالات والطلبات">{d.agencies.map(a => { const owner = d.profiles.find(x => x.id === a.owner_id); return <div key={a.id} className="space-y-2 border-b border-border/60 py-2.5 last:border-0"><div className="flex items-center justify-between"><div><p className="text-[13px] font-black text-navy">{a.name || owner?.name || 'طلب وكالة'}</p><p dir="ltr" className="text-start text-[10.5px] text-muted-foreground">ID {owner?.uid}</p></div><span className={`rounded-full px-2 text-[10.5px] font-bold ${a.status === 'approved' ? 'bg-primary/10 text-primary' : a.status === 'pending' ? 'bg-gold/25 text-navy' : 'bg-destructive/10 text-destructive'}`}>{a.status === 'pending' ? 'بانتظار القرار' : a.status === 'approved' ? 'مفعّلة' : 'مرفوضة'}</span></div><div className="grid grid-cols-2 gap-2"><Button size="sm" disabled={a.status === 'approved'} onClick={() => void action('agency_decide', { id: a.id, status: 'approved' })}>قبول</Button><Button variant="outline" size="sm" disabled={a.status === 'rejected'} onClick={() => void action('agency_decide', { id: a.id, status: 'rejected' })}>رفض / إيقاف</Button></div></div>; })}{!d.agencies.length && <Empty text="لا توجد وكالات" />}</Block></>;
}

function AssetSounds({ d, save }: P) {
  const [assetId, setAssetId] = useState('');
  const [soundId, setSoundId] = useState('');
  const selected = d.assets.find(a => a.id === assetId);
  const presentation = d.assetPresentation.find((x: any) => x.asset_id === assetId) as any;
  useEffect(() => { setSoundId(String(presentation?.audio_asset_id ?? '')); }, [assetId, presentation?.audio_asset_id]);
  const sounds = d.assets.filter(a => (a.mime ?? '').startsWith('audio/'));
  const sound = sounds.find(a => a.id === soundId);
  const saveSound = () => {
    if (!assetId) return;
    void save(() => supabase.from('asset_presentation_controls').upsert({
      asset_id: assetId,
      audio_asset_id: soundId || null,
      updated_by: d.profile?.id ?? null,
    } as any), soundId ? 'تم ربط الصوت بالأصل' : 'تم حفظ الأصل بدون صوت');
  };
  return <>
    <Block title="ربط صوت بأي أصل">
      <Field label="اختيار الأصل المرئي">
        <select className={fieldClass} value={assetId} onChange={e => setAssetId(e.target.value)}>
          <option value="">اختر أصلاً</option>
          {d.assets.filter(a => !(a.mime ?? '').startsWith('audio/')).map(a => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}
        </select>
      </Field>
      {selected && <div className="grid h-28 place-items-center overflow-hidden rounded-xl bg-muted p-2"><Media src={selected.url} mime={selected.mime} className="max-h-24 w-full" /></div>}
      <Field label="الصوت المرتبط">
        <select className={fieldClass} value={soundId} onChange={e => setSoundId(e.target.value)}>
          <option value="">بدون صوت</option>
          {sounds.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      {sound && <div className="rounded-xl bg-muted p-2"><p className="mb-1 text-[11px] font-bold text-navy">{sound.name}</p><Media src={sound.url} mime={sound.mime} controls className="w-full" /></div>}
      <Button className="h-11 w-full font-black" disabled={!assetId} onClick={saveSound}>حفظ ربط الصوت</Button>
      <p className="text-[10.5px] text-muted-foreground">اختر صوتاً للأصل أو اتركه «بدون صوت». لا يتم تعديل الملف الأصلي. يتم تشغيل الصوت المرتبط عند عرض الدخولية أو إرسال الهدية.</p>
    </Block>
    <Block title={`الأصول التي لها أصوات (${d.assetPresentation.filter((x: any) => x.audio_asset_id).length})`}>
      {d.assets.filter(a => (d.assetPresentation as any[]).some(x => x.asset_id === a.id && x.audio_asset_id)).map(a => {
        const row = (d.assetPresentation as any[]).find(x => x.asset_id === a.id);
        const audio = sounds.find(x => x.id === row?.audio_asset_id);
        return <button key={a.id} type="button" onClick={() => setAssetId(a.id)} className="flex w-full items-center gap-2 border-b border-border/60 py-2 text-start last:border-0">
          <span className="min-w-0 flex-1"><b className="block truncate text-[12px] text-navy">{a.name}</b><span className="text-[10px] text-muted-foreground">{audio?.name ?? 'الصوت غير متاح'}</span></span>
          <span className="text-[10px] font-bold text-primary">تعديل</span>
        </button>;
      })}
    </Block>
  </>;
}

function AssetDisplay({ d, save, refresh }: P) {
  const { read, update } = useSetting({ d, save });
  const [assetId, setAssetId] = useState('');
  const [frameSize, setFrameSize] = useState('1');
  const [entrySize, setEntrySize] = useState('1');
  const [waveSize, setWaveSize] = useState('1');
  const [speed, setSpeed] = useState('1');
  const [color, setColor] = useState('#000000');
  const [tolerance, setTolerance] = useState('18');
  const [overlay, setOverlay] = useState('');
  const [overlayX, setOverlayX] = useState('50');
  const [overlayY, setOverlayY] = useState('50');
  const [overlayScale, setOverlayScale] = useState('1');

  const selected = d.assets.find(a => a.id === assetId);
  const load = (id: string) => {
    setAssetId(id);
    const row = d.assetPresentation?.find((x: any) => x.asset_id === id) as any;
    setFrameSize(String(row?.frame_size ?? 1));
    setEntrySize(String(row?.entry_size ?? 1));
    setWaveSize(String(row?.wave_size ?? 1));
    setSpeed(String(row?.animation_speed ?? 1));
    setColor(String(row?.transparent_color ?? '#000000'));
    setTolerance(String(row?.color_tolerance ?? 18));
    setOverlay(String(row?.overlay_text ?? ''));
    setOverlayX(String(row?.overlay_x ?? 50));
    setOverlayY(String(row?.overlay_y ?? 50));
    setOverlayScale(String(row?.overlay_scale ?? 1));
  };

  const saveAsset = async () => {
    if (!assetId) return;
    await save(() => supabase.from('asset_presentation_controls').upsert({
      asset_id: assetId,
      display_scale: Number(frameSize) || 1,
      animation_speed: Math.max(.25, Math.min(3, Number(speed) || 1)),
      frame_size: Math.max(.5, Math.min(2.5, Number(frameSize) || 1)),
      entry_size: Math.max(.5, Math.min(2.5, Number(entrySize) || 1)),
      wave_size: Math.max(.5, Math.min(2.5, Number(waveSize) || 1)),
      transparent_color: color || null,
      color_tolerance: Math.max(0, Math.min(80, Number(tolerance) || 18)),
      overlay_text: overlay || null,
      overlay_x: Math.max(0, Math.min(100, Number(overlayX) || 50)),
      overlay_y: Math.max(0, Math.min(100, Number(overlayY) || 50)),
      overlay_scale: Math.max(.5, Math.min(3, Number(overlayScale) || 1)),
      updated_by: d.profile?.id ?? null,
    } as any), 'تم حفظ إعدادات الأصل');
  };

  const giftDisplay = read('gift_display');
  const setGiftDisplay = (patch: Record<string, Json>) => void update('gift_display', { ...giftDisplay, ...patch });
  const wave = read('voice_wave');
  const waveAssetId = typeof wave['asset_id'] === 'string' ? String(wave['asset_id']) : '';
  return <>
    <Block title="حجم صور المستخدمين والإطارات في التطبيق">
      <p className="mb-2 text-[11px] text-muted-foreground">تحكم مركزي في الحجم النسبي لصورة المستخدم والإطار حولها في واجهات التطبيق، مع الحفاظ على التصميم الحالي.</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم صورة المستخدم">
          <Input type="number" min=".7" max="1.5" step=".05" className={fieldClass} defaultValue={String(giftDisplay['user_avatar_scale'] ?? 1)}
            onBlur={e => setGiftDisplay({ user_avatar_scale: Math.max(.7, Math.min(1.5, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label="حجم إطار المستخدم">
          <Input type="number" min=".7" max="1.6" step=".05" className={fieldClass} defaultValue={String(giftDisplay['user_frame_scale'] ?? 1)}
            onBlur={e => setGiftDisplay({ user_frame_scale: Math.max(.7, Math.min(1.6, Number(e.target.value) || 1)) })} />
        </Field>
      </div>
      <p className="mt-2 text-[10.5px] text-muted-foreground">1.00 = الحجم الحالي. التغيير يُحفظ في قاعدة البيانات ويصبح متاحًا للتطبيق بدون تحديث APK.</p>
    </Block>
    <Block title="عرض الهدايا والإطارات على الشاشة">
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم عرض الهدايا">
          <Input type="number" step=".1" className={fieldClass} defaultValue={String(giftDisplay['gift_scale'] ?? 1)}
            onBlur={e => setGiftDisplay({ gift_scale: Number(e.target.value) || 1 })} />
        </Field>
        <Field label="حجم عرض الإطارات">
          <Input type="number" step=".1" className={fieldClass} defaultValue={String(giftDisplay['frame_scale'] ?? 1)}
            onBlur={e => setGiftDisplay({ frame_scale: Number(e.target.value) || 1 })} />
        </Field>
        <Field label="مدة عرض الهدية (ثانية · 0 = مدة الأصل)">
          <Input dir="ltr" inputMode="decimal" type="number" min="0" max="60.11" step="0.1" className={fieldClass} defaultValue={String(Number(giftDisplay['gift_duration_ms'] ?? 0) / 1000)}
            onBlur={e => setGiftDisplay({ gift_duration_ms: Math.round(Math.max(0, Math.min(60.11, Number(e.target.value) || 0)) * 1000) })} />
        </Field>
        <Field label="مدة التصغير ونسخ الهدية قبل التوزيع (ثانية)">
          <Input dir="ltr" inputMode="decimal" type="number" min="0" max="60.11" step="0.1" className={fieldClass} defaultValue={String(Number(giftDisplay['gift_shrink_ms'] ?? 2000) / 1000)}
            onBlur={e => setGiftDisplay({ gift_shrink_ms: Math.round(Math.max(0, Math.min(60.11, Number(e.target.value) || 0)) * 1000) })} />
        </Field>
        <Field label="مدة التوزيع إلى صور المستلمين (ثانية)">
          <Input dir="ltr" inputMode="decimal" type="number" min="0" max="60.11" step="0.1" className={fieldClass} defaultValue={String(Number(giftDisplay['gift_fly_ms'] ?? 2500) / 1000)}
            onBlur={e => setGiftDisplay({ gift_fly_ms: Math.round(Math.max(0, Math.min(60.11, Number(e.target.value) || 0)) * 1000) })} />
        </Field>
        <Field label="مدة ظهور الهدية فوق صورة المستلم (ثانية)">
          <Input dir="ltr" inputMode="decimal" type="number" min="0" max="60.11" step="0.1" className={fieldClass} defaultValue={String(Number(giftDisplay['gift_avatar_ms'] ?? 2000) / 1000)}
            onBlur={e => setGiftDisplay({ gift_avatar_ms: Math.round(Math.max(0, Math.min(60.11, Number(e.target.value) || 0)) * 1000) })} />
        </Field>
        <Field label="سرعة تشغيل ملف الهدية">
          <Input type="number" step=".1" className={fieldClass} defaultValue={String(giftDisplay['gift_speed'] ?? 1)}
            onBlur={e => setGiftDisplay({ gift_speed: Number(e.target.value) || 1 })} />
        </Field>
      </div>
      <Field label="عرض الإطار/الدخولية">
        <select className={fieldClass} defaultValue={String(giftDisplay['fullscreen'] !== false)}
          onChange={e => setGiftDisplay({ fullscreen: e.target.value === 'true' })}>
          <option value="true">ملء مساحة الشاشة مع الحفاظ على النسبة</option>
          <option value="false">الحجم الطبيعي</option>
        </select>
      </Field>
      <p className="text-[10.5px] text-muted-foreground">التسلسل: الهدية الأصلية تظهر في المنتصف، ثم تتصغر وتُنسخ لمدة الإعداد، وبعدها تتحرك النسخ ببطء إلى جميع المستلمين في نفس الوقت، وتغطي صورة كل مستلم للمدة المحددة ثم تختفي. لا توجد حدود دنيا أو عليا لهذه القيم.</p>
    </Block>
    <Block title="خلفية زخرفية خلف رقم الـ ID">
      <p className="mb-2 text-[11px] text-muted-foreground">اختر صورة أو GIF من مكتبة الأصول لتظهر خلف رقم الـ ID في الملف الشخصي وبطاقات المستخدمين والغرف. لا تُضاف إلى الحقيبة ولا تُشترى بشكل منفصل.</p>
      <Field label="أصل خلفية الـ ID">
        <select className={fieldClass} value={String(read('special_id_frame')['asset_id'] ?? '')} onChange={e => void update('special_id_frame', { asset_id: e.target.value || null })}>
          <option value="">الخلفية الافتراضية</option>
          {d.assets.filter(a => /^(image\/|image\/gif)/i.test(a.mime ?? '')).map(a => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}
        </select>
      </Field>
      {d.assets.find(a => a.id === String(read('special_id_frame')['asset_id'] ?? '')) && <div className="flex justify-center rounded-xl bg-muted p-3"><Media src={d.assets.find(a => a.id === String(read('special_id_frame')['asset_id'] ?? ''))!.url} mime={d.assets.find(a => a.id === String(read('special_id_frame')['asset_id'] ?? ''))!.mime} className="h-12 w-48 rounded-full object-cover" /></div>}
      <p className="text-[10.5px] text-muted-foreground">التغيير يُحفظ في Supabase ويظهر للمستخدمين دون تحديث التطبيق.</p>
    </Block>
    <Block title="شارة ID عامة لكل المستخدمين">
      <p className="mb-2 text-[11px] text-muted-foreground">اختر أصلاً واحداً فقط ليظهر بجوار رقم الـID الأصلي عند جميع المستخدمين. عند تفعيل الشارة العامة تُعرض بدلاً من شارة ID الخاصة بمستوى VIP حتى لا تتكرر الشارات. يمكن تغييرها أو إخفاؤها من هنا دون تحديث التطبيق.</p>
      <AssetPicker
        assets={d.assets}
        section="badge"
        value={typeof read('special_id_badge')['asset_id'] === 'string' ? String(read('special_id_badge')['asset_id']) : null}
        onChange={id => {
          const asset = id ? d.assets.find(a => a.id === id) : undefined;
          void update('special_id_badge', {
            asset_id: id ?? null,
            url: asset?.url ?? null,
            mime: asset?.mime ?? null,
          });
        }}
        userId={d.profile?.id ?? ''}
        onUploaded={refresh}
      />
      {d.assets.find(a => a.id === String(read('special_id_badge')['asset_id'] ?? '')) && <div className="flex items-center justify-center gap-2 rounded-xl bg-muted p-3">
        <span className="text-[12px] font-black text-navy" dir="ltr">123456</span>
        <Media src={d.assets.find(a => a.id === String(read('special_id_badge')['asset_id'] ?? ''))!.url} mime={d.assets.find(a => a.id === String(read('special_id_badge')['asset_id'] ?? ''))!.mime} className="h-[22px] w-[22px]" />
      </div>}
    </Block>
    <Block title="موجات الصوت في الغرف">
      <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-[11px] font-bold text-navy">
        <span>تفعيل أصل موجة الصوت بدل الموجات الافتراضية</span>
        <Switch checked={wave['enabled'] !== false} onCheckedChange={enabled => void update('voice_wave', { enabled })} />
      </div>
      <AssetPicker assets={d.assets} section="general" value={waveAssetId || null} onChange={id => void update('voice_wave', { asset_id: id ?? null, enabled: true })} userId={d.profile?.id ?? ''} onUploaded={refresh} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم الموجة"><Input type="number" min=".5" max="2.5" step=".1" className={fieldClass} defaultValue={String(wave['size'] ?? 1)} onBlur={e => void update('voice_wave', { size: Math.max(.5, Math.min(2.5, Number(e.target.value) || 1)) })} /></Field>
        <Field label="سرعة الحركة"><Input type="number" min=".25" max="3" step=".1" className={fieldClass} defaultValue={String(wave['speed'] ?? 1)} onBlur={e => void update('voice_wave', { speed: Math.max(.25, Math.min(3, Number(e.target.value) || 1)) })} /></Field>
      </div>
    </Block>
    <Block title="حجم وحركة الأصل + الاسم المزخرف">
      <Field label="اختيار الأصل"><select className={fieldClass} value={assetId} onChange={e => load(e.target.value)}><option value="">اختر أصلاً</option>{d.assets.map(a => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}</select></Field>
      {selected && <div className="grid place-items-center rounded-xl bg-muted p-3"><Media
        src={selected.url}
        mime={selected.mime}
        className="max-h-32 w-full"
        transparentColor={color}
        colorTolerance={Number(tolerance) || 18}
      /></div>}
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم الإطار"><Input type="number" min=".5" max="2.5" step=".1" className={fieldClass} value={frameSize} onChange={e => setFrameSize(e.target.value)} /></Field>
        <Field label="حجم الدخولية"><Input type="number" min=".5" max="2.5" step=".1" className={fieldClass} value={entrySize} onChange={e => setEntrySize(e.target.value)} /></Field>
        <Field label="حجم الموجة"><Input type="number" min=".5" max="2.5" step=".1" className={fieldClass} value={waveSize} onChange={e => setWaveSize(e.target.value)} /></Field>
        <Field label="سرعة الحركة"><Input type="number" min=".25" max="3" step=".1" className={fieldClass} value={speed} onChange={e => setSpeed(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="اللون الذي يُعامل كشفاف"><input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={color} onChange={e => setColor(e.target.value)} /></Field>
        <Field label="درجة التسامح"><Input type="number" min="0" max="80" className={fieldClass} value={tolerance} onChange={e => setTolerance(e.target.value)} /></Field>
      </div>
      <Field label="اسم مزخرف/نص على الأصل"><Input className={fieldClass} value={overlay} onChange={e => setOverlay(e.target.value)} placeholder="مثال: VIP 10 · اسم الإطار" /></Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="X %"><Input type="number" min="0" max="100" className={fieldClass} value={overlayX} onChange={e => setOverlayX(e.target.value)} /></Field>
        <Field label="Y %"><Input type="number" min="0" max="100" className={fieldClass} value={overlayY} onChange={e => setOverlayY(e.target.value)} /></Field>
        <Field label="حجم النص"><Input type="number" min=".5" max="3" step=".1" className={fieldClass} value={overlayScale} onChange={e => setOverlayScale(e.target.value)} /></Field>
      </div>
      <Button className="h-11 w-full font-black" disabled={!assetId} onClick={() => void saveAsset()}>حفظ إعدادات الأصل</Button>
      <p className="text-[10.5px] text-muted-foreground">إعدادات اللون والتسامح تُحفظ مع الأصل لاستخدامها عند معالجة نسخة شفافة منه؛ لا يتم تغيير التصميم الحالي أو استبدال الأصل الأصلي تلقائياً.</p>
    </Block>
  </>;
}

function Rooms({ d, busy, save }: P) {
  const all = d.roomList;
  const { read, update } = useSetting({ d, save });
  const display = read('room_display_order');
  const pinned = Array.isArray(display['pinned']) ? display['pinned'].filter((x): x is string => typeof x === 'string') : [];
  const order = Array.isArray(display['order']) ? display['order'].filter((x): x is string => typeof x === 'string') : [];
  const persist = (nextPinned: string[], nextOrder: string[]) => update('room_display_order', { pinned: nextPinned, order: nextOrder });
  const move = (id: string, delta: number) => { const ids = [...(order.length ? order : all.map(r => r.id))]; const index = ids.indexOf(id); const target = index + delta; if (index < 0 || target < 0 || target >= ids.length) return; [ids[index], ids[target]] = [ids[target]!, ids[index]!]; void persist(pinned, ids); };
  const frames = d.catalog.filter(c => c.kind === 'room_frame' || c.kind === 'frame').map(c => ({ id: c.asset_id, name: c.name })).filter((c): c is { id: string; name: string } => Boolean(c.id) && d.assets.some(a => a.id === c.id));
  return <Block title={`الغرف (${all.length})`}><p className="mb-2 text-[11px] text-muted-foreground">ثبّت الغرف المهمة بالأعلى، واستخدم السهمين لتحديد ترتيب ظهورها في الصفحة الرئيسية. التغييرات تُحفظ مباشرة.</p>{all.map(r => { const roomDbId = r.dbId; if (!roomDbId) return null; const control = d.roomControls.find(c => c.room_id === roomDbId); const isPinned = pinned.includes(r.id); const ids = order.length ? order : all.map(x => x.id); const pos = ids.indexOf(r.id); return <div key={r.id} className="space-y-2 border-b border-border/60 py-2.5 last:border-0">
    <div className="flex items-center gap-2.5"><img src={r.img} alt="" className="h-11 w-11 rounded-xl object-cover" /><div className="min-w-0 flex-1"><p className="truncate text-[13px] font-black text-navy">{r.name}</p><p className="text-start text-[10.5px] text-muted-foreground" dir="ltr">ID {r.id}</p></div>
      <Button variant={isPinned ? 'default' : 'outline'} disabled={busy} size="sm" className="h-8 px-2 text-[11px]" onClick={() => void persist(isPinned ? pinned.filter(x => x !== r.id) : [...pinned, r.id], ids)}><Pin className="me-1 h-3.5 w-3.5" />{isPinned ? 'مثبتة' : 'تثبيت'}</Button>
      <Button variant="outline" disabled={busy || pos <= 0} size="icon" className="h-8 w-8" aria-label="رفع ترتيب الغرفة" onClick={() => move(r.id, -1)}><ArrowUp className="h-4 w-4" /></Button>
      <Button variant="outline" disabled={busy || pos < 0 || pos >= ids.length - 1} size="icon" className="h-8 w-8" aria-label="خفض ترتيب الغرفة" onClick={() => move(r.id, 1)}><ArrowDown className="h-4 w-4" /></Button>
      <Button variant={control?.banned ? 'outline' : 'destructive'} disabled={busy} size="sm" className="h-8 text-[11px]" onClick={() => void save(() => supabase.from('room_controls').upsert({ room_id: roomDbId, banned: !control?.banned, frame_id: control?.frame_id && d.assets.some(a => a.id === control.frame_id) ? control.frame_id : null }))}>{control?.banned ? 'فك الحظر' : 'حظر'}</Button></div>
    <select aria-label={`إطار ${r.name}`} disabled={busy} className={fieldClass} value={control?.frame_id ?? ''} onChange={e => void save(() => supabase.from('room_controls').upsert({ room_id: roomDbId, frame_id: e.target.value && d.assets.some(a => a.id === e.target.value) ? e.target.value : null, banned: control?.banned ?? false }))}><option value="">بدون إطار</option>{frames.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
  </div>; })}</Block>;
}
function useSetting({ d, save }: Pick<P, 'd' | 'save'>) {
  const read = (key: string) => obj(d.settings.find(s => s.key === key)?.value);
  const update = (key: string, patch: Record<string, Json>) => save(() => supabase.from('app_settings').upsert({ key, setting_key: key, value: { ...read(key), ...patch } } as any));
  return { read, update };
}
function Updates(p: P) {
  const { read, update } = useSetting(p);
  const splash = read('splash');
  const updateCfg = read('update');
  const adId = typeof splash['asset_id'] === 'string' ? splash['asset_id'] : null;
  const [minimum, setMinimum] = useState(String(updateCfg['minimum'] ?? '1'));
  const [updateUrl, setUpdateUrl] = useState(String(updateCfg['url'] ?? ''));
  useEffect(() => {
    setMinimum(String(updateCfg['minimum'] ?? '1'));
    setUpdateUrl(String(updateCfg['url'] ?? ''));
  }, [updateCfg['minimum'], updateCfg['url']]);

  const saveMinimum = (raw: string) => {
    const value = raw.trim();
    if (/^\d+(?:\.\d+){0,2}$/.test(value)) {
      setMinimum(value);
      void update('update', { minimum: value });
    } else {
      setMinimum(String(updateCfg['minimum'] ?? '1'));
    }
  };
  const saveUrl = (raw: string) => {
    const value = raw.trim();
    if (!value || /^https:\/\//.test(value)) {
      setUpdateUrl(value);
      void update('update', { url: value });
    } else {
      setUpdateUrl(String(updateCfg['url'] ?? ''));
    }
  };

  return <><Block title="إعلان فتح التطبيق" right={<Switch aria-label="تشغيل إعلان الفتح" checked={splash['enabled'] === true} disabled={!adId} onCheckedChange={enabled => void update('splash', { enabled })} />}>
      <p className="text-[11px] text-muted-foreground">صورة أو فيديو يراه المستخدم عند فتح التطبيق لمدة {SPLASH_SECONDS} ثوانٍ مع زر تخطي بالأعلى.</p>
      <AssetPicker assets={p.d.assets} section="splash" value={adId} onChange={id => void update('splash', id ? { asset_id: id } : { asset_id: null, enabled: false })} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} />
    </Block><Block title="وضع الصيانة"><div className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>إيقاف التطبيق للصيانة</span><Switch checked={read('maintenance')['enabled'] === true} onCheckedChange={enabled => void update('maintenance', { enabled })} /></div><Field label="رسالة الصيانة"><Input className={fieldClass} defaultValue={String(read('maintenance')['message'] ?? '')} onBlur={e => void update('maintenance', { message: e.target.value })} /></Field></Block>
    <Block title="التحديث الإجباري"><div className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>إجبار التحديث</span><Switch checked={updateCfg['forced'] === true} onCheckedChange={forced => void update('update', { forced })} /></div><Field label="أقل إصدار مسموح (مثال: 3 أو 3.0.1)" hint="يُقارن برقم الإصدار المثبت فعليًا على جهاز المستخدم، وليس برقم ثابت داخل التطبيق."><Input className={fieldClass} type="text" inputMode="decimal" placeholder="3 أو 3.0.1" value={minimum} onChange={e => setMinimum(e.target.value)} onBlur={e => saveMinimum(e.target.value)} /></Field><Field label="رابط تحميل التطبيق"><Input className={fieldClass} dir="ltr" type="url" placeholder="https://" value={updateUrl} onChange={e => setUpdateUrl(e.target.value)} onBlur={e => saveUrl(e.target.value)} /></Field></Block></>;
}
function Development(p: P) {
  const { read, update } = useSetting(p);
  return <Block title="تشغيل وإيقاف الميزات">{[{ k: 'gifts', n: 'الهدايا' }, { k: 'store', n: 'المتجر' }, { k: 'agency_requests', n: 'طلبات الوكالات' }].map(x => <div key={x.k} className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>{x.n}</span><Switch checked={read('features')[x.k] !== false} onCheckedChange={v => void update('features', { [x.k]: v })} /></div>)}</Block>;
}

function Notify({ d, action, uid, setUid, refresh }: P) {
  const [kind, setKind] = useState<'notification' | 'official' | 'reward'>('official');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [coins, setCoins] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const user = findProfile(d.profiles, uid);
  const send = async () => { if (await action('notify', { ...(uid ? { uid } : {}), title, body, kind, ...(kind === 'reward' && Number(coins) > 0 ? { coins: Number(coins) } : {}) }, uid ? `تم الإرسال إلى ${user?.name ?? ''}` : 'تم الإرسال للجميع')) { setTitle(''); setBody(''); setCoins(''); } };
  const deleteKind = async (targetKind: 'notification' | 'official' | 'reward') => {
    const label = kindNames.find(item => item.k === targetKind)?.n ?? targetKind;
    if (!window.confirm(`تأكيد مسح جميع رسائل قسم «${label}» لكل المستخدمين؟ لا يمكن التراجع عن المسح.`)) return;
    setDeleting(targetKind);
    try {
      const { data: result, error } = await (supabase as any).rpc('admin_delete_app_notifications', { p_kind: targetKind });
      if (error) throw new Error(error.message);
      await refresh();
      const deleted = Number((result as { deleted?: number } | null)?.deleted ?? 0);
      toast.success(`تم مسح ${deleted.toLocaleString('en')} رسالة من قسم ${label}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذّر مسح الرسائل');
    } finally {
      setDeleting(null);
    }
  };
  return <>
    <Block title="إرسال رسالة">
      <Field label="القسم الذي تظهر فيه عند المستخدم"><div className="grid grid-cols-3 gap-1.5">{kindNames.map(k => <button type="button" key={k.k} onClick={() => setKind(k.k)} className={`chip press justify-center ${kind === k.k ? 'chip-active' : ''}`}>{k.n}</button>)}</div></Field>
      <UserPick uid={uid} setUid={setUid} profiles={d.profiles} label="ID المستخدم · اتركه فارغاً للإرسال للجميع" />
      <Field label="العنوان"><Input className={fieldClass} maxLength={80} value={title} onChange={e => setTitle(e.target.value)} /></Field>
      <Field label="نص الرسالة"><textarea className={`${fieldClass} h-24 py-2`} maxLength={600} value={body} onChange={e => setBody(e.target.value)} /></Field>
      {kind === 'reward' && <Field label="عملات مع المكافأة (اختياري)" hint="تُضاف للمستخدم المحدد فقط."><Input type="number" min="0" inputMode="numeric" className={fieldClass} value={coins} onChange={e => setCoins(e.target.value)} /></Field>}
      <Button disabled={!title.trim() || !body.trim() || (!!uid && !user) || (Number(coins) > 0 && !user)} className="h-11 w-full font-black" onClick={() => void send()}>{uid ? `إرسال إلى ${user?.name ?? '…'}` : 'إرسال للجميع'}</Button>
    </Block>
    <Block title="إدارة ومسح الرسائل">
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">المسح يحذف رسائل القسم المختار من صندوق جميع المستخدمين، ولا يمس القسمين الآخرين أو أرصدة المكافآت المستلمة سابقًا.</p>
      <div className="grid grid-cols-1 gap-2">
        {kindNames.map(item => {
          const count = d.notifications.filter(note => note.kind === item.k).length;
          return <div key={item.k} className="flex items-center gap-2 rounded-xl border border-border/60 p-2.5">
            <div className="min-w-0 flex-1"><b className="block text-[12px] text-navy">{item.n}</b><span className="text-[10.5px] text-muted-foreground">{count.toLocaleString('en')} رسالة ظاهرة في آخر تحميل</span></div>
            <Button size="sm" variant="outline" disabled={!!deleting} onClick={() => void deleteKind(item.k)}>{deleting === item.k ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} مسح القسم</Button>
          </div>;
        })}
      </div>
    </Block>
    <Block title="المرسلة سابقًا">{d.notifications.map(n => { const to = d.profiles.find(x => x.id === n.user_id); return <div key={n.id} className="border-b border-border/60 py-2 text-[11.5px] last:border-0"><div className="flex items-center gap-1.5"><span className="rounded-full bg-primary/10 px-1.5 text-[9.5px] font-bold text-primary">{kindNames.find(k => k.k === n.kind)?.n ?? 'رسمي'}</span><b className="min-w-0 flex-1 truncate text-navy">{n.title}</b></div><p className="mt-0.5 text-navy/80">{n.body}</p><p className="text-[10.5px] text-muted-foreground">{n.user_id ? `إلى ${to?.name ?? 'مستخدم'} · ID ${to?.uid ?? ''}` : 'للجميع'} · {when(n.created_at)}</p></div>; })}{!d.notifications.length && <Empty text="لا توجد رسائل مرسلة" />}</Block>
  </>;
}
