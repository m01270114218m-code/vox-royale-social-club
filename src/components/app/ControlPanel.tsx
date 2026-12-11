import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, Pin, Armchair, Award, BadgeDollarSign, Bell, Building2, CalendarDays, ChevronLeft, CircleDashed, Coins, Crown, DoorOpen, FlaskConical, FolderUp, Gift, Hash, Image as ImageIcon, MessageCircle, Music2, Volume2, Palette, PartyPopper, Rocket, ScrollText, Search, Send, ShieldCheck, SquareDashed, Trash2, TrendingUp, Upload, Users, Wallet, Wrench, SlidersHorizontal, CheckCircle2, XCircle, Loader2, KeyRound, Smile, type LucideIcon } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { images, avatarAt } from './data';
import { SubHeader, Coin } from './AppShell';
import { signMany, useCloud, useCloudActions, type CatalogInsert, type CloudData } from './cloud';
import { canAdmin } from './control-rules';
import { toast } from './toast';
import { Sheet, Media, SpecialId, UserName } from './ui';
import { remainingLabel } from './daily';
import { SupervisorPanel } from './SupervisorPanel';
import { HostCommerceAdmin } from './HostCommerceAdmin';
import { SPLASH_SECONDS } from './splash';
import { formatCompactNumber } from '@/lib/utils';
import { ACCEPT, ASSET_SECTIONS, AssetPicker, Block, Button, DurationPicker, Empty, Field, Input, MAX_UPLOAD_MB, Pills, UserPick, assetType, fieldClass, findProfile, isOwnable, sectionName, uploadAsset, prepareUploadFile } from './admin-kit';

type Sec = { k: string; n: string; i: LucideIcon };
const groups: { n: string; items: Sec[] }[] = [
  { n: 'المالية', items: [{ k: 'recharge_requests', n: 'طلبات الشحن', i: Wallet }, { k: 'coins', n: 'العملات', i: Coins }, { k: 'coin_reset', n: 'تصفير كوينز التطبيق', i: Coins }, { k: 'reset_data', n: 'إعادة ضبط بيانات المستخدمين', i: Trash2 }, { k: 'daily_gifts', n: 'تسجيل الدخول اليومي', i: Gift }, { k: 'recharge', n: 'وكلاء الشحن', i: BadgeDollarSign }, { k: 'host_commerce', n: 'نظام الوكالات والشحن والأرباح', i: Building2 }] },
  { n: 'المستخدمون والإدارة', items: [{ k: 'users', n: 'المستخدمون', i: Users }, { k: 'user_revoke', n: 'سحب عناصر وامتيازات', i: ShieldCheck }, { k: 'account_requests', n: 'طلبات الحسابات', i: ShieldCheck }, { k: 'grants', n: 'إرسال مباشر', i: Send }, { k: 'roles', n: 'الصلاحيات', i: ShieldCheck }, { k: 'agencies', n: 'الوكالات', i: Building2 }, { k: 'notifications', n: 'الرسائل', i: Bell }, { k: 'style', n: 'ألوان الاسم', i: Palette }] },
  { n: 'المعرفات والشارات', items: [{ k: 'sid', n: 'أرقام مميزة', i: Hash }, { k: 'badge', n: 'الشارات', i: Award }, { k: 'level', n: 'المستويات', i: TrendingUp }] },
  { n: 'VIP والمقتنيات', items: [{ k: 'vip', n: 'VIP', i: Crown }, { k: 'frame', n: 'الإطارات', i: CircleDashed }, { k: 'entry', n: 'الدخوليات', i: Rocket }, { k: 'bubble', n: 'الفقاعات', i: MessageCircle }, { k: 'seat', n: 'المايكات', i: Armchair }, { k: 'gift', n: 'الهدايا', i: Gift }, { k: 'emoji', n: 'الإيموجي المتحرك', i: Smile }] },
  { n: 'شرائط الهدايا', items: [{ k: 'gift_bars', n: 'إدارة شرائط الهدايا', i: Gift }] },
  { n: 'الصوت وموجات الحركة', items: [{ k: 'voice_wave', n: 'موجات الصوت', i: Volume2 }, { k: 'music', n: 'أغاني الغرف', i: Music2 }, { k: 'asset_sounds', n: 'أصوات الأصول', i: Volume2 }] },
  { n: 'واجهة التطبيق ومكتبة الأصول', items: [{ k: 'assets', n: 'مكتبة الأصول', i: FolderUp }, { k: 'room_assets', n: 'أصول الغرفة', i: DoorOpen }, { k: 'profile_card', n: 'بطاقة ملف تعريف المستخدم', i: ImageIcon }, { k: 'banner', n: 'البنرات', i: ImageIcon }, { k: 'event', n: 'الفعاليات', i: CalendarDays }, { k: 'welcome', n: 'الترحيب', i: PartyPopper }, { k: 'room_frame', n: 'إطارات الغرف', i: SquareDashed }, { k: 'asset_display', n: 'مظهر الأصول والحركة', i: SlidersHorizontal }, { k: 'typography', n: 'زخرفة الكتابة', i: Palette }, { k: 'rooms', n: 'الغرف', i: DoorOpen }] },
  { n: 'الألعاب', items: [{ k: 'room_games', n: 'بطاقة زر الألعاب وخلفيتها', i: CircleDashed }, { k: 'roulette', n: 'إعدادات روليت 77', i: CircleDashed }, { k: 'farm_wheel', n: 'إعدادات عجلة المزرعة', i: CircleDashed }] },
  { n: 'النظام', items: [{ k: 'policy', n: 'سياسة التطبيق', i: ShieldCheck }, { k: 'updates', n: 'الصيانة والتحديث', i: Wrench }, { k: 'development', n: 'تشغيل الميزات', i: FlaskConical }, { k: 'audit', n: 'سجل الإدارة', i: ScrollText }] },
];
const allSections = groups.flatMap(g => g.items);
const catalogKinds = ['gift', 'entry', 'frame', 'sid', 'bubble', 'seat', 'badge', 'level', 'welcome', 'banner', 'vip', 'room_frame', 'event', 'music'];
const roleNames: Record<string, string> = { admin: 'مسؤول التطبيق', supervisor: 'مشرف لوحة التحكم', moderator: 'مشرف غرفة', bd: 'BD', recharge_agent: 'وكيل شحن', host_agent: 'وكيل مضيفين', host: 'مضيف' };
const giftTypes = [{ k: 'static', n: 'عادية' }, { k: 'animated', n: 'فاخرة' }, { k: 'lucky', n: 'حظ' }] as const;
const kindNames = [{ k: 'notification', n: 'إشعار' }, { k: 'official', n: 'رسمي' }, { k: 'reward', n: 'مكافأة' }] as const;
const when = (s: string) => new Date(s).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' });
const obj = (v: Json | undefined): Record<string, Json> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {});

type Save = (fn: () => PromiseLike<{ error: { message: string } | null }>, ok?: string) => Promise<boolean>;
type P = { d: CloudData; assets: CloudData['assets']; busy: boolean; save: Save; action: ReturnType<typeof useCloudActions>; uid: string; setUid: (v: string) => void; go: (k: string) => void; refresh: () => Promise<void> };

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
  const catalogAssetsQuery = useQuery({
    queryKey: ['admin-catalog-assets', d?.profile?.id],
    enabled: !!d?.profile?.id && admin && (catalogKinds.includes(section) || ['room_assets', 'asset_sounds', 'voice_wave', 'asset_display', 'updates', 'typography', 'profile_card'].includes(section)),
    staleTime: 60000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const rows: any[] = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from('app_assets').select('*')
          .order('created_at', { ascending: false }).range(offset, offset + pageSize - 1);
        if (error) throw error;
        rows.push(...(data ?? []));
        if ((data ?? []).length < pageSize) break;
      }
      return rows;
    },
  });
  const catalogAssets = useMemo(() => {
    const live = new Map((d?.assets ?? []).map(asset => [asset.id, asset]));
    return (catalogAssetsQuery.data ?? d?.assets ?? []).map((asset: any) => {
      const current = live.get(asset.id);
      return { ...asset, url: current?.url ?? '', mime: current?.mime ?? asset.mime ?? asset.mime_type ?? '' };
    }) as CloudData['assets'];
  }, [catalogAssetsQuery.data, d?.assets]);
  const supervisor = !!d?.roles.includes('supervisor') && !admin;
  const [supervisorPermissions, setSupervisorPermissions] = useState<Record<string, boolean>>({});
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  useEffect(() => {
    if (!supervisor || !d?.profile?.id) { setSupervisorPermissions({}); setPermissionsLoaded(true); return; }
    let active = true;
    setPermissionsLoaded(false);
    void (supabase as any).rpc('get_my_supervisor_permissions').then(({ data, error }: { data: unknown; error: { message: string } | null }) => {
      if (!active) return;
      if (error) toast(error.message);
      setSupervisorPermissions(data && typeof data === 'object' ? data as Record<string, boolean> : {});
      setPermissionsLoaded(true);
    });
    return () => { active = false; };
  }, [supervisor, d?.profile?.id]);
  useEffect(() => {
    if (d && !admin && !supervisor) void nav({ to: '/', replace: true });
    if (supervisor && permissionsLoaded) setSection(supervisorPermissions['send_items'] ? 'supervisor_items' : supervisorPermissions['send_notifications'] ? 'supervisor_notifications' : 'none');
  }, [d, admin, supervisor, nav, permissionsLoaded, supervisorPermissions['send_items'], supervisorPermissions['send_notifications']]);
  if (!d || (!admin && !supervisor) || (supervisor && !permissionsLoaded)) return <div className="grid min-h-screen place-items-center">{q.isError ? <Button onClick={() => void q.refetch()}>إعادة المحاولة</Button> : <Loader2 className="h-6 w-6 animate-spin text-primary" />}</div>;
  const refresh = async () => {
    // Wait for the admin asset catalog before returning from an upload, so the
    // newly-created row is immediately selectable instead of leaving the old one.
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-catalog-assets', d.profile?.id] }),
      qc.invalidateQueries({ queryKey: ['admin-assets', d.profile?.id] }),
    ]);
    // App-wide signed media refresh stays in the background; do not block the
    // admin UI on reloading unrelated profile, wallet, and room data.
    void qc.invalidateQueries({ queryKey: ['cloud'] }).catch(error => console.warn('[admin] cloud refresh failed:', error));
  };
  const save: Save = async (fn, ok = 'تم الحفظ') => {
    setBusy(true);
    try { const { error } = await fn(); if (error) throw new Error(error.message); void refresh().catch(error => console.warn('[admin] background refresh failed:', error)); toast.success(ok); return true; }
    catch (e) { toast(e instanceof Error ? e.message : 'تعذّر الحفظ'); return false; }
    finally { setBusy(false); }
  };
  const p: P = { d, assets: catalogAssets, busy, save, action, uid, setUid, go: setSection, refresh };
  const supervisorSections: Sec[] = [
    ...(supervisorPermissions['send_items'] ? [{ k: 'supervisor_items', n: 'إرسال العناصر', i: Send }] : []),
    ...(supervisorPermissions['send_notifications'] ? [{ k: 'supervisor_notifications', n: 'إرسال الرسائل', i: Bell }] : []),
  ];
  const current = [...allSections, ...supervisorSections].find(s => s.k === section);
  if (supervisor && !supervisorSections.some(s => s.k === section)) return <div className='p-4'><SubHeader title='المهام المسموحة' /><Block title='لا توجد صلاحية لهذا القسم'><Empty text='هذا القسم غير متاح لحساب المشرف.' /></Block></div>;
  return <div className="pb-8">
    <SubHeader title={current?.n ?? 'لوحة التحكم'} right={section !== 'overview' ? <Button variant="ghost" size="sm" className="text-[12px] font-bold text-primary" onClick={() => setSection(supervisor ? (supervisorSections[0]?.k ?? 'none') : 'overview')}>الرئيسية</Button> : undefined} />
    <div className="space-y-3 px-3.5">
      {section === 'overview' && admin && <Overview {...p} />}
      {supervisor && supervisorSections.length > 0 && <div className='grid grid-cols-2 gap-2'>{supervisorSections.map(item => <Button key={item.k} variant={section === item.k ? 'default' : 'outline'} onClick={() => setSection(item.k)}>{item.n}</Button>)}</div>}
      {section === 'supervisor_items' && supervisor && supervisorPermissions['send_items'] && <SupervisorPanel mode="items" />}
      {section === 'supervisor_notifications' && supervisor && supervisorPermissions['send_notifications'] && <SupervisorPanel mode="notifications" canSendCoins={!!supervisorPermissions['send_coins']} />}
      {supervisor && supervisorSections.length === 0 && <Block title="صلاحيات المشرف"><Empty text="لم يتم تعيين أي صلاحية إرسال لهذا الحساب بعد." /></Block>}
      {section === 'assets' && <Assets {...p} />}
      {section === 'room_assets' && <RoomAssetsSettings {...p} />}
      {section === 'room_games' && <RoomGamesSettings {...p} />}
      {section === 'emoji' && <AnimatedEmojiSettings {...p} />}
      {section === 'gift_bars' && <GiftBarsSettings {...p} />}
      {section === 'typography' && <TypographySettings {...p} />}
      {section === 'policy' && <PolicySettings {...p} />}
      {section === 'asset_sounds' && <AssetSounds {...p} />}
      {catalogKinds.includes(section) && <Catalog key={section} kind={section} {...p} />}
      {section === 'users' && <UsersList {...p} />}
      {section === 'account_requests' && <AccountRequests />}
      {section === 'grants' && <><DirectSend {...p} /><SpecialIdSend {...p} /><Levels {...p} /></>}
      {section === 'coins' && <CoinsSec {...p} />}
      {section === 'coin_reset' && <ResetAllCoins />}
      {section === 'reset_data' && <ResetUserProgress {...p} />}
      {section === 'user_revoke' && <RevokeUserValue {...p} />}
      {section === 'daily_gifts' && <DailyGiftSettings {...p} />}
      {section === 'recharge_requests' && <Recharge {...p} />}
      {section === 'recharge' && <RoleToggle role="recharge_agent" title="تفعيل وكالة شحن للمستخدم" {...p} />}
      {section === 'roles' && <Roles {...p} />}
      {section === 'style' && <Style {...p} />}
      {section === 'agencies' && <Agencies {...p} />}
      {section === 'host_commerce' && <HostCommerceAdmin />}
      {section === 'rooms' && <Rooms {...p} />}
      {section === 'asset_display' && <AssetDisplay {...p} />}
      {section === 'profile_card' && <ProfileCardSettings {...p} />}
      {section === 'voice_wave' && <VoiceWaveSettings {...p} />}
      {section === 'updates' && <Updates {...p} />}
      {section === 'development' && <Development {...p} />}
      {section === 'roulette' && <RouletteSettings {...p} />}
      {section === 'farm_wheel' && <FarmWheelSettings {...p} />}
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
    <div className="vip-card relative overflow-hidden rounded-2xl p-4 text-primary-foreground shadow-lg">
      <img src={images.ice} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
      <div className="relative flex items-center gap-3">
        <img src={d.profile?.avatar || avatarAt(0)} alt="" className="h-12 w-12 rounded-full border-2 border-gold object-cover" />
        <div className="min-w-0 flex-1"><p className="text-[10.5px] font-bold opacity-80">الوحدة العربية · لوحة التحكم</p><h2 className="truncate text-[18px] font-black leading-tight">{d.profile?.name}</h2><p className="text-[10.5px] opacity-80" dir="ltr">ID {d.profile?.special_id ?? d.profile?.uid} · مسؤول التطبيق</p></div>
      </div>
      <div className="relative mt-3 grid grid-cols-3 gap-2">{stats.map(x => <div key={x.n} className="night-glass rounded-xl px-1 py-2 text-center"><b className="block text-[16px] font-black leading-tight">{formatCompactNumber(x.v)}</b><span className="text-[9.5px] opacity-85">{x.n}</span></div>)}</div>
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
function RoomGamesSettings({ d, busy, save, refresh }: P) {
  const cfg = obj(d.settings.find(row => row.key === 'room_games')?.value);
  const [name, setName] = useState(String(cfg['name'] ?? 'روليت 77'));
  const [enabled, setEnabled] = useState(cfg['enabled'] !== false);
  const [imageId, setImageId] = useState(String(cfg['image_asset_id'] ?? ''));
  const [backgroundId, setBackgroundId] = useState(String(cfg['background_asset_id'] ?? ''));
  useEffect(() => {
    setName(String(cfg['name'] ?? 'روليت 77'));
    setEnabled(cfg['enabled'] !== false);
    setImageId(String(cfg['image_asset_id'] ?? ''));
    setBackgroundId(String(cfg['background_asset_id'] ?? ''));
  }, [d.settings]);
  const imagesOnly = d.assets.filter(asset => asset.is_active !== false && /^image\//i.test(String(asset.mime || asset.mime_type || '')));
  const preview = imagesOnly.find(asset => asset.id === imageId);
  const background = imagesOnly.find(asset => asset.id === backgroundId);
  const persist = () => save(() => supabase.from('app_settings').upsert({
    key: 'room_games', setting_key: 'room_games',
    value: { name: name.trim() || 'روليت 77', enabled, image_asset_id: imageId || null, background_asset_id: backgroundId || null },
  } as any), 'تم تحديث بطاقة الألعاب');
  return <Block title="تغيير أصل بطاقة زر الألعاب وخلفيتها">
    <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">غيّر اسم اللعبة وصورة اللعبة والخلفية التي تظهر خلف صورة بطاقة زر الألعاب داخل الغرفة. اختر الأصول من مكتبة Supabase، وتظهر التغييرات تلقائيًا دون تحديث التطبيق.</p>
    <Field label="اسم اللعبة"><Input value={name} onChange={e => setName(e.target.value)} placeholder="روليت 77" /></Field>
    <Field label="صورة اللعبة"><select className={fieldClass} value={imageId} onChange={e => setImageId(e.target.value)}><option value="">أيقونة افتراضية</option>{imagesOnly.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></Field>
    <Field label="الخلفية خلف بطاقة زر الألعاب"><select className={fieldClass} value={backgroundId} onChange={e => setBackgroundId(e.target.value)}><option value="">خلفية افتراضية</option>{imagesOnly.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></Field>
    <label className="flex items-center justify-between rounded-xl bg-secondary px-3 py-2 text-[12px] font-bold"><span>إظهار اللعبة داخل الغرف</span><Switch checked={enabled} onCheckedChange={setEnabled} /></label>
    <div className="flex items-center justify-center gap-3 rounded-xl bg-slate-950 p-3">
      <div className="w-36 rounded-xl border border-primary/40 bg-slate-900 p-2 text-center">
        <div className="relative aspect-square overflow-hidden rounded-lg" style={background?.url ? { backgroundImage: `url("${background.url}")`, backgroundSize: 'cover' } : undefined}>
          {preview?.url ? <img src={preview.url} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-3xl text-primary">🎲</div>}
        </div>
        <p className="mt-2 truncate text-xs font-black text-white">{name || 'روليت 77'}</p>
      </div>
    </div>
    <Button disabled={busy || !name.trim()} className="w-full" onClick={() => void persist()}>حفظ بطاقة اللعبة</Button>
    <p className="text-[10px] text-muted-foreground">لرفع صورة جديدة: افتح «مكتبة الأصول»، وارفعها ضمن قسم عام أو بنرات، ثم اخترها هنا.</p>
  </Block>;
}


const ROOM_UI_ASSET_SLOTS = [
  { k: 'gift', n: 'زر الهدايا' },
  { k: 'mic_on', n: 'زر فتح الميك' },
  { k: 'mic_off', n: 'زر كتم الميك' },
  { k: 'emoji', n: 'زر الإيموجي' },
  { k: 'chat_bar', n: 'خلفية شريط الكتابة' },
  { k: 'bottom_bar_bg', n: 'خلفية الشريط السفلي بالكامل' },
  { k: 'tools_card_bg', n: 'خلفية بطاقة أدوات الغرفة' },
  { k: 'gift_box_bg', n: 'خلفية صندوق الهدايا' },
  { k: 'music', n: 'زر تشغيل الأغاني' },
  { k: 'games', n: 'زر الألعاب' },
  { k: 'menu', n: 'زر قائمة أدوات الغرفة' },
  { k: 'members', n: 'زر المتواجدين' },
  { k: 'bans', n: 'زر المطرودين' },
  { k: 'messages', n: 'زر الرسائل' },
  { k: 'share', n: 'زر مشاركة الغرفة' },
  { k: 'edit', n: 'زر تعديل الغرفة' },
  { k: 'clear_chat', n: 'زر مسح الدردشة' },
  { k: 'lock_seats', n: 'زر قفل المقاعد' },
  { k: 'unlock_seats', n: 'زر فتح المقاعد' },
  { k: 'mute_all', n: 'زر كتم الجميع' },
  { k: 'unmute_all', n: 'زر إلغاء كتم الجميع' },
  { k: 'exit', n: 'زر الخروج' },
  { k: 'minimize', n: 'زر تصغير الغرفة' },
  { k: 'close', n: 'زر إغلاق الغرفة' },
  { k: 'send', n: 'زر إرسال الرسالة' },
  { k: 'resend', n: 'أصل زر إعادة إرسال الهدية' },
  { k: 'megaphone', n: 'زر بوق الخادم' },
] as const;

function RoomAssetsSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('room_ui_assets');
  const [group, setGroup] = useState<'main' | 'more'>('main');
  const imageAssets = p.assets.filter(a => {
    const mime = String(a.mime || a.mime_type || '').toLowerCase();
    return mime.startsWith('image/') || mime.startsWith('video/') || mime.includes('svga');
  });
  const groups = [
    { id: 'main' as const, title: 'القسم الأول · الأزرار الأساسية', slots: ROOM_UI_ASSET_SLOTS.slice(0, 12) },
    { id: 'more' as const, title: 'القسم الثاني · بقية أصول الغرفة', slots: ROOM_UI_ASSET_SLOTS.slice(12) },
  ];
  const active = groups.find(item => item.id === group)!;
  return <>
    <Block title="استبدال أصول وأزرار الغرفة">
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">قسّمنا الأصول إلى قسمين لتقليل الحمل. افتح القسم المطلوب فقط، وابحث باسم الأصل بدل تحميل وعرض كل الملفات مرة واحدة.</p>
      <div className="grid grid-cols-2 gap-2">
        {groups.map(item => <button key={item.id} type="button" onClick={() => setGroup(item.id)} className={`rounded-xl border px-3 py-2.5 text-xs font-black ${group === item.id ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-secondary text-navy'}`}>
          {item.title}<span className="mt-1 block text-[10px] font-medium opacity-70">{item.slots.length} عنصر</span>
        </button>)}
      </div>
      <div className="space-y-3">
        {active.slots.map(slot => {
          const value = typeof cfg[slot.k] === 'string' ? String(cfg[slot.k]) : null;
          return <div key={slot.k} className="rounded-xl border border-border/70 p-2.5">
            <Field label={slot.n}>
              <AssetPicker includeAll assets={imageAssets} section="general" value={value} onChange={asset_id => void update('room_ui_assets', { [slot.k]: asset_id })} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} />
            </Field>
            {value && <button type="button" disabled={p.busy} onClick={() => void update('room_ui_assets', { [slot.k]: null })} className="mt-1 text-[10.5px] font-bold text-destructive">إلغاء الاستبدال والعودة للأصل الافتراضي</button>}
          </div>;
        })}
      </div>
    </Block>
    <Block title="طريقة الاستبدال">
      <p className="text-[11px] leading-relaxed text-muted-foreground">الأصل المختار يحل محل الأصل القديم في مكانه. لا يحذف تغيير الربط الملف من التخزين، ويظل سلوك الزر كما هو.</p>
    </Block>
  </>;
}

function Assets({ d, busy, save, refresh }: P) {
  const qc = useQueryClient();
  const libraryQuery = useQuery({
    queryKey: ['admin-assets', d.profile?.id],
    enabled: !!d.profile?.id,
    staleTime: 120000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const rows: any[] = [];
      const presentations: any[] = [];
      const assignments: any[] = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from('app_assets').select('*')
          .order('created_at', { ascending: false }).range(offset, offset + pageSize - 1);
        if (error) throw error;
        rows.push(...(data ?? []));
        if ((data ?? []).length < pageSize) break;
      }
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from('asset_presentation_controls').select('*')
          .order('asset_id').range(offset, offset + pageSize - 1);
        if (error) throw error;
        presentations.push(...(data ?? []));
        if ((data ?? []).length < pageSize) break;
      }
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await (supabase as any).from('asset_section_assignments').select('asset_id,section')
          .order('section').range(offset, offset + pageSize - 1);
        if (error) throw error;
        assignments.push(...(data ?? []));
        if ((data ?? []).length < pageSize) break;
      }
      return { rows, presentations, assignments };
    },
  });
  const libraryAssets = useMemo(() => {
    const live = new Map(d.assets.map(asset => [asset.id, asset]));
    const source = libraryQuery.data?.rows ?? d.assets;
    const presentations = new Map((libraryQuery.data?.presentations ?? d.assetPresentation).map((row: any) => [row.asset_id, row]));
    const assignments = new Map<string, string[]>();
    for (const row of libraryQuery.data?.assignments ?? []) assignments.set(row.asset_id, [...(assignments.get(row.asset_id) ?? []), row.section]);
    return source.map((asset: any) => {
      const current = live.get(asset.id);
      const presentation = current?.presentation ?? presentations.get(asset.id);
      return { ...asset, sections: assignments.get(asset.id) ?? current?.sections ?? [asset.section || 'general'], url: current?.url ?? '', mime: current?.mime ?? asset.mime ?? asset.mime_type ?? '', presentation };
    });
  }, [libraryQuery.data, d.assets, d.assetPresentation]);
  const saveLibrary: Save = async (fn, ok) => {
    const saved = await save(fn, ok);
    if (saved) void qc.invalidateQueries({ queryKey: ['admin-assets', d.profile?.id] });
    return saved;
  };
  const deleteLibraryAsset = async (asset: any) => {
    if (!window.confirm(`حذف الأصل «${asset.name}» نهائيًا؟ سيتم فصل أي عناصر أو إعدادات مرتبطة به حتى لا تبقى روابط مكسورة.`)) return;
    setBusy(true);
    try {
      const id = asset.id;
      // Detach every nullable live reference first. Historical reward rows keep
      // their transaction data; only the optional artwork pointer is cleared.
      const detachments = await Promise.all([
        (supabase as any).from('app_catalog').update({ asset_id: null }).eq('asset_id', id),
        (supabase as any).from('room_controls').update({ frame_id: null }).eq('frame_id', id),
        (supabase as any).from('gift_reward_ledger').update({ gift_asset_id: null }).eq('gift_asset_id', id),
        (supabase as any).from('gift_reward_policies').update({ heart_icon_asset_id: null }).eq('heart_icon_asset_id', id),
        (supabase as any).from('host_events').update({ cover_asset_id: null }).eq('cover_asset_id', id),
        (supabase as any).from('payment_methods').update({ logo_asset_id: null }).eq('logo_asset_id', id),
        (supabase as any).from('recharge_agencies').update({ logo_asset_id: null }).eq('logo_asset_id', id),
        (supabase as any).from('recharge_banners').update({ image_asset_id: null }).eq('image_asset_id', id),
        (supabase as any).from('recharge_packages').update({ image_asset_id: null }).eq('image_asset_id', id),
        (supabase as any).from('asset_presentation_controls').update({ audio_asset_id: null }).eq('audio_asset_id', id),
        (supabase as any).from('user_vip_asset_entitlements').delete().eq('asset_id', id),
        (supabase as any).from('asset_section_assignments').delete().eq('asset_id', id),
        (supabase as any).from('asset_presentation_controls').delete().eq('asset_id', id),
      ]);
      const failed = detachments.find((result: any) => result.error);
      if (failed?.error) throw new Error(failed.error.message);
      const storagePath = String(asset.storage_path || asset.path || '');
      if (storagePath) {
        const { error } = await supabase.storage.from('app-assets').remove([storagePath]);
        if (error) throw new Error(error.message);
      }
      const removed = await supabase.from('app_assets').delete().eq('id', id);
      if (removed.error) throw new Error(removed.error.message);
      setPreviewAsset((current: any) => current?.id === id ? null : current);
      setAssetPreviewUrls(current => { const next = { ...current }; delete next[id]; return next; });
      toast.success('تم حذف الأصل وفصل ارتباطاته وملفه من التخزين');
      await refresh();
      await libraryQuery.refetch();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذّر حذف الأصل');
    } finally {
      setBusy(false);
    }
  };

  const cancelAssetUsage = async (asset: any) => {
    if (!window.confirm(`إلغاء ربط الأصل «${asset.name}» من كل أماكن استخدامه داخل التطبيق؟ سيظل الملف محفوظًا في مكتبة الأصول ولن يُحذف.`)) return;
    setBusy(true);
    try {
      const id = String(asset.id);
      const detachments = await Promise.all([
        (supabase as any).from('app_catalog').update({ asset_id: null }).eq('asset_id', id),
        (supabase as any).from('room_controls').update({ frame_id: null }).eq('frame_id', id),
        (supabase as any).from('gift_reward_ledger').update({ gift_asset_id: null }).eq('gift_asset_id', id),
        (supabase as any).from('gift_reward_policies').update({ heart_icon_asset_id: null }).eq('heart_icon_asset_id', id),
        (supabase as any).from('host_events').update({ cover_asset_id: null }).eq('cover_asset_id', id),
        (supabase as any).from('payment_methods').update({ logo_asset_id: null }).eq('logo_asset_id', id),
        (supabase as any).from('recharge_agencies').update({ logo_asset_id: null }).eq('logo_asset_id', id),
        (supabase as any).from('recharge_banners').update({ image_asset_id: null }).eq('image_asset_id', id),
        (supabase as any).from('recharge_packages').update({ image_asset_id: null }).eq('image_asset_id', id),
        (supabase as any).from('asset_presentation_controls').update({ audio_asset_id: null }).eq('audio_asset_id', id),
      ]);
      const failed = detachments.find((result: any) => result.error);
      if (failed?.error) throw new Error(failed.error.message);

      const settingsResult = await supabase.from('app_settings').select('key,value');
      if (settingsResult.error) throw new Error(settingsResult.error.message);
      const clearId = (value: any): { value: any; changed: boolean } => {
        if (value === id) return { value: null, changed: true };
        if (Array.isArray(value)) {
          const mapped = value.map(clearId);
          const next = mapped.filter(item => item.value !== null).map(item => item.value);
          return { value: next, changed: mapped.some(item => item.changed) || next.length !== value.length };
        }
        if (value && typeof value === 'object') {
          let changed = false;
          const next: Record<string, unknown> = { ...value };
          for (const [key, child] of Object.entries(value)) {
            const result = clearId(child);
            if (result.changed) { next[key] = result.value; changed = true; }
          }
          return { value: next, changed };
        }
        return { value, changed: false };
      };
      for (const row of settingsResult.data ?? []) {
        if (!JSON.stringify(row.value ?? null).includes(id)) continue;
        const cleaned = clearId(row.value);
        if (!cleaned.changed) continue;
        const { error } = await supabase.from('app_settings').update({ value: cleaned.value as Json }).eq('key', row.key);
        if (error) throw new Error(error.message);
      }
      const { error: deactivateError } = await supabase.from('app_assets').update({ is_active: false }).eq('id', id);
      if (deactivateError) throw new Error(deactivateError.message);
      setPreviewAsset((current: any) => current?.id === id ? { ...current, is_active: false } : current);
      toast.success('تم إيقاف الأصل من التطبيق مع الاحتفاظ به في المكتبة');
      await refresh();
      await libraryQuery.refetch();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذّر إلغاء ربط الأصل');
    } finally {
      setBusy(false);
    }
  };

  const [target, setTarget] = useState('gift');
  const [replaceCatalogId, setReplaceCatalogId] = useState('');
  const replaceableCatalog = useMemo(() => d.catalog.filter(item => item.kind === target).sort((a, b) => a.name.localeCompare(b.name)), [d.catalog, target]);
  const [filter, setFilter] = useState('all');
  const [type, setType] = useState('all');
  const [assetSearch, setAssetSearch] = useState('');
  const [visibleAssets, setVisibleAssets] = useState(12);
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
        const assetId = await uploadAsset(await prepareUploadFile(file), target, d.profile?.id ?? '');
        await (supabase as any).from('asset_presentation_controls').upsert({
          asset_id: assetId,
          display_scale: Math.max(.5, Math.min(5, Number(preScale) || 1)),
          animation_speed: Math.max(.25, Math.min(5, Number(preSpeed) || 1)),
          updated_by: d.profile?.id ?? null,
        });
        // If an existing catalog item was selected, bind the first uploaded
        // file to that exact item so it replaces the old artwork immediately.
        if (replaceCatalogId && i === 0) {
          const { data: linked, error: linkError } = await supabase.from('app_catalog')
            .update({ asset_id: assetId })
            .eq('id', replaceCatalogId)
            .select('id')
            .single();
          if (linkError) throw new Error(linkError.message);
          if (!linked?.id) throw new Error('لم يتم ربط الأصل بالعنصر المحدد؛ لم يتم اعتبار الاستبدال ناجحًا');
          setReplaceCatalogId('');
        }
        ok++;
        setQueue(list => list.map((x, j) => j === i ? { ...x, state: 'ok' } : x));
      }
      catch (e) { const error = e instanceof Error ? e.message : 'تعذّر الرفع'; setQueue(list => list.map((x, j) => j === i ? { ...x, state: 'err', error } : x)); }
    }
    await refresh();
    void qc.invalidateQueries({ queryKey: ['admin-assets', d.profile?.id] });
    setWorking(false); setFilter(target);
    toast(ok === files.length ? `تم رفع ${ok} ملف إلى ${sectionName(target)}` : `تم رفع ${ok} من ${files.length}`);
  };
  const savePresentation = async (assetId: string, patch: Record<string, unknown>) => {
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== ''));
    await save(() => supabase.from('asset_presentation_controls').upsert({ asset_id: assetId, ...clean, updated_by: d.profile?.id ?? null }), 'تم حفظ إعدادات العرض');
    void qc.invalidateQueries({ queryKey: ['admin-assets', d.profile?.id] });
  };
  const shown = useMemo(() => libraryAssets.filter(a => (filter === 'all' || (a.sections ?? [a.section]).includes(filter))
    && (type === 'all' || assetType(a.mime || a.mime_type || '') === type)
    && (!assetSearch.trim() || a.name.toLocaleLowerCase().includes(assetSearch.trim().toLocaleLowerCase()))), [libraryAssets, filter, type, assetSearch]);
  const sectionCounts = useMemo(() => libraryAssets.reduce<Record<string, number>>((counts, asset) => {
    for (const section of asset.sections ?? [asset.section]) counts[section] = (counts[section] ?? 0) + 1;
    return counts;
  }, {}), [libraryAssets]);
  const reactivateAsset = async (asset: any) => {
    const id = String(asset.id);
    setBusy(true);
    try {
      const { error } = await supabase.from('app_assets').update({ is_active: true }).eq('id', id);
      if (error) throw new Error(error.message);
      setPreviewAsset((current: any) => current?.id === id ? { ...current, is_active: true } : current);
      toast.success('تم تفعيل الأصل في المكتبة؛ اختره من إعدادات القسم لربطه مجددًا');
      await refresh();
      await libraryQuery.refetch();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذّر تفعيل الأصل');
    } finally {
      setBusy(false);
    }
  };

  const [assetPreviewUrls, setAssetPreviewUrls] = useState<Record<string, string | null>>({});
  const [previewAsset, setPreviewAsset] = useState<any | null>(null);
  useEffect(() => {
    const pending = shown.slice(0, visibleAssets).filter(a => !a.url && !(a.id in assetPreviewUrls) && !!a.path);
    if (!pending.length) return;
    let active = true;
    void signMany(pending.map(a => a.path)).then(resolve => {
      const next: Record<string, string | null> = {};
      for (const asset of pending) next[asset.id] = resolve(asset.path) || null;
      if (active) setAssetPreviewUrls(current => ({ ...current, ...next }));
    }).catch(() => {
      if (active) setAssetPreviewUrls(current => ({ ...current, ...Object.fromEntries(pending.map(a => [a.id, null])) }));
    });
    return () => { active = false; };
  }, [libraryAssets, filter, type, assetSearch, visibleAssets, assetPreviewUrls]);
  const count = (k: string) => k === 'all' ? libraryAssets.length : (sectionCounts[k] ?? 0);
  return <>
    <Block title="رفع ملفات جديدة">
      <Field label="قسم الأصل" hint="الملفات تُحفظ في القسم المختار وتظهر عند إضافة عنصر في نفس القسم."><select className={fieldClass} value={target} onChange={e => { setTarget(e.target.value); setReplaceCatalogId(''); }}>{ASSET_SECTIONS.map(s => <option key={s.k} value={s.k}>{s.n}</option>)}</select></Field>
      {replaceableCatalog.length > 0 && <Field label="استبدال أصل عنصر منشور" hint="اختياري: اختر هدية أو إطارًا أو عنصرًا موجودًا؛ أول ملف ترفعه سيحل مكان أصله القديم مباشرة."><select className={fieldClass} value={replaceCatalogId} onChange={e => setReplaceCatalogId(e.target.value)}><option value="">رفع للمكتبة فقط — بدون ربط</option>{replaceableCatalog.map(item => <option key={item.id} value={item.id}>{item.name}{item.asset_id ? ' · استبدال الحالي' : ' · لا يوجد أصل مربوط'}</option>)}</select></Field>}
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم العرض من لحظة الرفع" hint="1.00 = الحجم الحالي. هذا الإعداد يُحفظ مع الأصل ويُستخدم في كل مكان يعرضه."><Input type="number" min=".01" step=".1" className={fieldClass} value={preScale} onChange={e => setPreScale(e.target.value)} /></Field>
        <Field label="سرعة الحركة من لحظة الرفع" hint="1.00 = السرعة الحالية. GIF/SVGA/فيديو تستفيد منه عند العرض."><Input type="number" min=".01" step=".1" className={fieldClass} value={preSpeed} onChange={e => setPreSpeed(e.target.value)} /></Field>
      </div>
      <input ref={input} aria-label="اختيار ملفات للرفع" className="sr-only" type="file" disabled={working} multiple accept={ACCEPT} onChange={e => { void uploadMany(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <button type="button" disabled={working} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); void uploadMany(Array.from(e.dataTransfer.files)); }} className={`press flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-3 py-5 text-center transition ${drag ? 'border-primary bg-primary/15' : 'border-primary/50 bg-primary/5'}`}>
        <span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground">{working ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}</span>
        <span className="text-[13.5px] font-black text-navy">{working ? 'جارٍ الرفع…' : `اختر ملفات لرفعها إلى ${sectionName(target)}`}</span>
        <span className="text-[10.5px] text-muted-foreground">صور · GIF · WebP · SVGA · فيديو · أغاني وأصوات — حتى {MAX_UPLOAD_MB}MB للملف</span>
      </button>
      {queue.length > 0 && <div className="space-y-1">{queue.map((x, i) => <div key={`${x.name}${i}`} className="flex items-center gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-[11px]">{x.state === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : x.state === 'err' ? <XCircle className="h-4 w-4 shrink-0 text-destructive" /> : <Loader2 className={`h-4 w-4 shrink-0 text-muted-foreground ${x.state === 'up' ? 'animate-spin' : ''}`} />}<span className="min-w-0 flex-1 truncate font-bold text-navy" dir="ltr">{x.name}</span>{x.error && <span className="shrink-0 text-destructive">{x.error}</span>}</div>)}</div>}
    </Block>
    <Pills value={filter} onChange={v => { setFilter(v); setVisibleAssets(12); }} options={[{ k: 'all', n: `الكل (${count('all')})` }, ...ASSET_SECTIONS.filter(s => count(s.k) > 0).map(s => ({ k: s.k, n: `${s.n} (${count(s.k)})` }))]} />
    <Pills value={type} onChange={v => { setType(v); setVisibleAssets(12); }} options={[{ k: 'all', n: 'كل الأنواع' }, { k: 'image', n: 'صور' }, { k: 'gif', n: 'GIF' }, { k: 'svga', n: 'SVGA' }, { k: 'video', n: 'فيديو' }, { k: 'audio', n: 'صوت' }]} />
    <Input value={assetSearch} onChange={e => { setAssetSearch(e.target.value); setVisibleAssets(12); }} placeholder="ابحث عن أصل بالاسم..." className="h-9 text-xs" />
    <p className="text-[10px] text-muted-foreground">يتم عرض 12 أصلًا فقط في كل دفعة. المعاينات المتحركة لا تعمل تلقائيًا حتى لا تستهلك ذاكرة ومعالج الهاتف.</p>
    <div className="grid grid-cols-2 gap-2">{shown.slice(0, visibleAssets).map(a => { const used = d.catalog.some(c => c.asset_id === a.id); const active = a.is_active !== false; return <div key={a.id} className="surface min-w-0 space-y-1.5 p-2">
      <button type="button" onClick={() => setPreviewAsset(a)} className="grid h-28 w-full place-items-center overflow-hidden rounded-xl bg-muted">
        <span className="text-[11px] font-black text-muted-foreground">معاينة</span>
      </button>
      <p className="truncate text-[11.5px] font-bold text-navy">{a.name}</p>
      <div className="flex items-center gap-1 text-[9.5px]"><span className="rounded-full bg-primary/10 px-1.5 font-bold uppercase text-primary" dir="ltr">{assetType(a.mime || a.mime_type || '')}</span><span className={active ? "rounded-full bg-primary/10 px-1.5 font-bold text-primary" : "rounded-full bg-destructive/10 px-1.5 font-bold text-destructive"}>{active ? "نشط" : "متوقف"}</span>{used && <span className="rounded-full bg-gold/25 px-1.5 font-bold text-navy">مستخدم</span>}</div>
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-1">
          {(a.sections ?? [a.section]).map((assigned: string) => <button key={assigned} type="button" disabled={busy} title={`إزالة من ${sectionName(assigned)} فقط`} onClick={() => { if (window.confirm(`إزالة هذا الأصل من قسم ${sectionName(assigned)} فقط؟ سيظل في بقية الأقسام.`)) void saveLibrary(() => (supabase as any).from('asset_section_assignments').delete().eq('asset_id', a.id).eq('section', assigned), `تمت الإزالة من ${sectionName(assigned)}`); }} className="rounded-md bg-primary/10 px-1.5 py-1 text-[9px] font-bold text-primary">{sectionName(assigned)} ×</button>)}
        </div>
        <select aria-label={`إضافة ${a.name} إلى قسم آخر`} disabled={busy} className={`${fieldClass} h-8 min-w-0 px-1.5 text-[11px]`} value="" onChange={e => { const next = e.target.value; if (next) void saveLibrary(() => (supabase as any).from('asset_section_assignments').insert({ asset_id: a.id, section: next, created_by: d.profile?.id ?? null }), `تمت الإضافة إلى ${sectionName(next)}`); }}>
          <option value="">+ إضافة إلى قسم آخر</option>
          {ASSET_SECTIONS.filter(option => !(a.sections ?? [a.section]).includes(option.k)).map(option => <option key={option.k} value={option.k}>{option.n}</option>)}
        </select>
        <button type="button" disabled={busy} title="حذف الأصل وفصل ارتباطاته من التطبيق" onClick={() => void deleteLibraryAsset(a)} className="flex w-full items-center justify-center gap-1 rounded-lg border border-destructive/40 px-2 py-1.5 text-[10px] font-bold text-destructive disabled:opacity-40">
          <Trash2 className="h-3.5 w-3.5" /> حذف الأصل نهائيًا
        </button>
      </div>
      <AssetPresentationEditor asset={a} save={savePresentation} />    </div>; })}</div>
    {shown.length > visibleAssets && <button type="button" className="w-full rounded-xl bg-secondary py-2 text-xs font-bold text-navy" onClick={() => setVisibleAssets(n => n + 12)}>عرض 12 أصلًا إضافيًا ({shown.length - visibleAssets} متبقية)</button>}
    {!shown.length && <Empty text="لا توجد أصول في هذا القسم" />}
    <Sheet open={!!previewAsset} onClose={() => setPreviewAsset(null)} title={previewAsset?.name ?? 'معاينة الأصل'}>
      {previewAsset && <div className="space-y-3 px-4 py-3">
        <div className="grid min-h-48 place-items-center overflow-hidden rounded-xl bg-slate-950 p-3">
          {(() => {
            const url = previewAsset.url || assetPreviewUrls[previewAsset.id] || '';
            const kind = assetType(previewAsset.mime || previewAsset.mime_type || '');
            if (!url) return <span className="text-xs font-bold text-white">جارٍ تجهيز المعاينة…</span>;
            if (kind === 'audio') return <Media src={url} mime={previewAsset.mime || previewAsset.mime_type || ''} autoPlay className="w-full" />;
            if (kind === 'other') return <span className="text-xs font-bold text-white">لا تتوفر معاينة لهذا النوع</span>;
            if (previewAsset.section === 'frame' || previewAsset.category === 'frame') return <div className="flex flex-col items-center gap-2">
              <div className="relative grid h-36 w-36 place-items-center">
                <span className="absolute inset-[18px] overflow-hidden rounded-full"><img src={d.profile?.avatar_url || d.profile?.avatar || avatarAt(0)} alt="صورة حساب المستخدم" className="h-full w-full object-cover" /></span>
                {kind === 'video' ? <Media src={url} mime={previewAsset.mime || previewAsset.mime_type || ''} muted={false} loop autoPlay className="pointer-events-none absolute inset-0 h-full w-full object-contain" /> : kind === 'image' || kind === 'gif' ? <img src={url} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" /> : <Media src={url} mime={previewAsset.mime || previewAsset.mime_type || ''} muted loop className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
              </div>
              <div className="text-center"><p className="text-xs font-black text-white">{d.profile?.display_name || d.profile?.name || d.profile?.username || 'حساب المستخدم'}</p><div className="mt-1"><SpecialId uid="me" sid={d.profile?.special_id ?? null} /></div></div>
            </div>;
            if (previewAsset.section === 'entry' || previewAsset.category === 'entrance') return <div className="relative grid h-56 w-full place-items-center overflow-hidden rounded-xl bg-gradient-to-b from-slate-900 to-slate-800">
              <img src={d.profile?.avatar_url || d.profile?.avatar || avatarAt(0)} alt="المستخدم أثناء الدخول" className="h-24 w-24 rounded-full border-2 border-amber-300 object-cover shadow-xl" />
              {kind === 'video' ? <Media src={url} mime={previewAsset.mime || previewAsset.mime_type || ''} muted={false} loop autoPlay className="pointer-events-none absolute inset-0 h-full w-full object-contain" /> : kind === 'image' || kind === 'gif' ? <img src={url} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" /> : <Media src={url} mime={previewAsset.mime || previewAsset.mime_type || ''} muted loop className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
              <span className="absolute bottom-2 rounded-full bg-black/65 px-3 py-1 text-[11px] font-bold text-white">{d.profile?.display_name || d.profile?.name || d.profile?.username || 'حساب المستخدم'}</span>
            </div>;
            return <Media src={url} mime={previewAsset.mime || previewAsset.mime_type || ''} controls={false} muted={false} loop autoPlay={kind === 'audio'} className="max-h-64 w-full object-contain" />;
          })()}
        </div>
        <p className="text-center text-xs font-bold text-navy">{previewAsset.name}</p>
        <p className="text-center text-[10px] text-muted-foreground">{sectionName(previewAsset.section)} · {assetType(previewAsset.mime || previewAsset.mime_type || '').toUpperCase()}</p>
        {previewAsset.is_active === false ? (
          <Button variant="outline" className="w-full" disabled={busy} onClick={() => void reactivateAsset(previewAsset)}>
            <CheckCircle2 className="ml-1 h-4 w-4" /> إعادة تفعيل الأصل في المكتبة
          </Button>
        ) : (
          <Button variant="outline" className="w-full border-destructive/40 text-destructive hover:bg-destructive/5" disabled={busy} onClick={() => void cancelAssetUsage(previewAsset)}>
            <XCircle className="ml-1 h-4 w-4" /> إيقاف الأصل الحالي من التطبيق
          </Button>
        )}
        <p className="text-center text-[9px] text-muted-foreground">{previewAsset.is_active === false ? "الأصل متوقف ولن يظهر في التطبيق حتى تعيد ربطه من إعدادات القسم." : "يوقف الأصل من أماكن استخدامه ويحفظ ملفه داخل المكتبة دون حذف."}</p>
      </div>}
    </Sheet>
  </>;
}

function AssetPresentationEditor({ asset, save }: { asset: any; save: (id: string, patch: Record<string, unknown>) => Promise<void> }) {
  const current = asset.presentation ?? {};
  const [expanded, setExpanded] = useState(false);
  const [scale, setScale] = useState(String(current.display_scale ?? 1));
  const [speed, setSpeed] = useState(String(current.animation_speed ?? 1));
  const [duration, setDuration] = useState(String(current.duration_ms ?? 0));
  const [frame, setFrame] = useState(String(current.frame_size ?? 1));
  const [entry, setEntry] = useState(String(current.entry_size ?? 1));
  const commit = (key: string, raw: string, min = 0.1, max = 10) => {
    const parsed = Number(raw);
    const value = Number.isFinite(parsed) ? parsed : 1;
    void save(asset.id, { [key]: Math.max(min, Math.min(max, value)) });
  };
  return <div className="rounded-xl bg-secondary/60 p-2">
    <button type="button" className="w-full text-right text-[10px] font-black text-navy" onClick={() => setExpanded(v => !v)}>
      {expanded ? 'إخفاء إعدادات العرض ▲' : 'إعدادات الحجم والمدة والسرعة ▼'}
    </button>
    {expanded && <div className="mt-2 grid grid-cols-2 gap-1.5">
      <label className="text-[9px] font-bold text-muted-foreground">الحجم<input type="number" step="0.1" min="0.1" max="10" className={fieldClass} value={scale} onChange={e=>setScale(e.target.value)} onBlur={()=>commit('display_scale',scale)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">السرعة<input type="number" step="0.1" min="0.1" max="10" className={fieldClass} value={speed} onChange={e=>setSpeed(e.target.value)} onBlur={()=>commit('animation_speed',speed)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">المدة (ms)<input type="number" step="100" min="0" className={fieldClass} value={duration} onChange={e=>setDuration(e.target.value)} onBlur={()=>commit('duration_ms',duration,0,3600000)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">حجم الإطار<input type="number" step="0.1" min="0.1" max="10" className={fieldClass} value={frame} onChange={e=>setFrame(e.target.value)} onBlur={()=>commit('frame_size',frame)} /></label>
      <label className="text-[9px] font-bold text-muted-foreground">حجم الدخولية<input type="number" step="0.1" min="0.1" max="10" className={fieldClass} value={entry} onChange={e=>setEntry(e.target.value)} onBlur={()=>commit('entry_size',entry)} /></label>
    </div>}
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
  const fonts = p.assets.filter((a: any) => /^font\//.test(String(a.mime || a.mime_type || '')) || /\.(ttf|otf|woff2?)($|\?)/i.test(String(a.url ?? a.name ?? '')));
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
  const media = p.assets.filter((a: any) => String(a.mime || a.mime_type || '').startsWith('image/') || String(a.mime || a.mime_type || '').startsWith('video/') || /svga/i.test(String(a.mime || a.mime_type || '')));
  const sounds = p.assets.filter((a: any) => String(a.mime || a.mime_type || '').startsWith('audio/'));
  const selectAsset = (key: string, label: string) => <Field label={label}><select className={fieldClass} value={String(cfg[key] ?? '')} onChange={e => void update('room_gift_bars', { [key]: e.target.value || null })}><option value="">استخدم التصميم الحالي</option>{media.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>;
  const numberField = (label: string, key: string, min: number, max: number, step = 1) => <Field label={label}><Input type="number" min={min} max={max} step={step} className={fieldClass} defaultValue={String(cfg[key] ?? (key.includes('start_number') ? 1 : key.includes('duration') ? 5 : key.includes('height') ? 104 : key.includes('width') ? 260 : key.includes('speed') ? 1 : 76))} onBlur={e => void update('room_gift_bars', { [key]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })}/></Field>;
  const fields = [{k:'gift_image',n:'صورة الهدية'},{k:'sender',n:'اسم المرسل'},{k:'gift_count',n:'عدد الهدايا'}];
  const toggles = (key: string) => {
    const current = Array.isArray(cfg[key]) ? (cfg[key] as Json[]).filter((x): x is string => typeof x === 'string') : ['gift_image','sender','gift_count'];
    return <div className="grid grid-cols-2 gap-2">{fields.map(f => <label key={f.k} className="flex items-center gap-2 rounded-lg bg-muted px-2 py-2 text-[11px] font-bold text-navy"><input type="checkbox" checked={current.includes(f.k)} onChange={e => { const next = e.target.checked ? [...current,f.k] : current.filter(x=>x!==f.k); void update('room_gift_bars',{[key]:next}); }}/>{f.n}</label>)}</div>;
  };
  return <>
    <Block title="شريط هدايا الحظ">
      <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>تفعيل الشريط</span><Switch checked={cfg['lucky_bar_enabled'] !== false} onCheckedChange={v => void update('room_gift_bars',{lucky_bar_enabled:v})}/></div>
      {selectAsset('lucky_bar_asset_id','أصل الشريط من Supabase')}
      <Field label="صوت الشريط"><select className={fieldClass} value={String(cfg['lucky_bar_sound_asset_key'] ?? '')} onChange={e => void update('room_gift_bars',{lucky_bar_sound_asset_key:e.target.value || null})}><option value="">بدون صوت</option>{sounds.map((a:any)=><option key={a.id} value={a.asset_key}>{a.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-2">{numberField('ارتفاع الشريط','lucky_bar_height',36,260)}{numberField('عرض الشريط','lucky_bar_width',120,420)}{numberField('سرعة الحركة','lucky_bar_speed',.25,4,.25)}{numberField('مدة ظهور الشريط بالثواني','lucky_bar_duration_seconds',1,60)}{numberField('رقم بداية العدّاد','lucky_bar_start_number',1,999999999)}{numberField('ارتفاع العملات المتطايرة','lucky_coin_height',0,700)}</div>
      <p className="text-[10.5px] text-muted-foreground">مدة الشريط تُطبق من إعداداتك مباشرة على جميع المستخدمين دون تحديث التطبيق.</p>
      <Field label="مكان الشريط على الشاشة"><select className={fieldClass} value={String(cfg['lucky_bar_position'] ?? 'top')} onChange={e => void update('room_gift_bars',{lucky_bar_position:e.target.value})}><option value="top">أعلى الشاشة</option><option value="center">منتصف الشاشة</option><option value="bottom">أسفل الشاشة</option></select></Field>
      <p className="text-[11px] font-bold text-navy">المعلومات المعروضة داخل الشريط</p>{toggles('lucky_bar_fields')}
      <label className="flex items-center gap-2 text-[11px] font-bold text-navy"><input type="checkbox" checked={cfg['lucky_coin_rain'] !== false} onChange={e => void update('room_gift_bars',{lucky_coin_rain:e.target.checked})}/>إظهار عملات متطايرة عند الفوز</label>
    </Block>
    <Block title="شريط الهدايا الفاخرة">
      <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>تفعيل الشريط</span><Switch checked={cfg['luxury_bar_enabled'] !== false} onCheckedChange={v => void update('room_gift_bars',{luxury_bar_enabled:v})}/></div>
      {selectAsset('luxury_bar_asset_id','أصل الشريط من Supabase')}
      <div className="grid grid-cols-2 gap-2">{numberField('ارتفاع الشريط','luxury_bar_height',36,260)}{numberField('عرض الشريط','luxury_bar_width',120,420)}{numberField('سرعة الحركة','luxury_bar_speed',.25,4,.25)}{numberField('مدة ظهور الشريط بالثواني','luxury_bar_duration_seconds',1,60)}{numberField('رقم بداية العدّاد','luxury_bar_start_number',1,999999999)}</div>
      <p className="text-[10.5px] text-muted-foreground">مدة الشريط تلقائية: 3 ثوانٍ عند وجود شريط منتظر، و5 ثوانٍ إذا لم يوجد شريط بعده.</p>
      <Field label="مكان الشريط على الشاشة"><select className={fieldClass} value={String(cfg['luxury_bar_position'] ?? 'top')} onChange={e => void update('room_gift_bars',{luxury_bar_position:e.target.value})}><option value="top">أعلى الشاشة</option><option value="center">منتصف الشاشة</option><option value="bottom">أسفل الشاشة</option></select></Field>
      <p className="text-[11px] font-bold text-navy">المعلومات المعروضة داخل الشريط</p>{toggles('luxury_bar_fields')}
    </Block>
    
    <p className="px-1 text-[10.5px] leading-relaxed text-muted-foreground">يظهر الشريط في واجهات التطبيق كلها، بينما صوت الشريط يُشغّل فقط للمستخدم الموجود في نفس الغرفة التي أُرسلت منها الهدية. يمكن رفع صور وفيديو وصوت الشريط من مكتبة الأصول.</p>
  </>;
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
        {p.assets.filter((a: any) => String(a.mime || a.mime_type || '').startsWith('audio/')).map((a: any) => <option key={a.id} value={a.asset_key}>{a.name}</option>)}
      </select>
    </Field>
    <p className="text-[10.5px] text-muted-foreground">تُحفظ إعدادات الحظ في Supabase وتظهر للمستخدمين تلقائيًا بدون تحديث التطبيق.</p>
  </Block>;
}

function VipProtectionSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('vip_protection');
  const megaphoneDisplay = read('server_megaphone_display');
  const megaphoneAssetId = String(megaphoneDisplay['asset_id'] ?? '');
  const [megaphoneDuration, setMegaphoneDuration] = useState(String(megaphoneDisplay['duration_seconds'] ?? 12));
  const [megaphoneTop, setMegaphoneTop] = useState(String(megaphoneDisplay['top_offset_px'] ?? 12));
  useEffect(() => {
    setMegaphoneDuration(String(megaphoneDisplay['duration_seconds'] ?? 12));
    setMegaphoneTop(String(megaphoneDisplay['top_offset_px'] ?? 12));
  }, [p.d.settings]);
  const tierSettings = read('vip_tiers');
  const tiers = obj(tierSettings['tiers']);
  const tiersRef = useRef(tiers);
  const [tiersSnapshot, setTiersSnapshot] = useState(tiers);
  useEffect(() => {
    tiersRef.current = tiers;
    setTiersSnapshot(tiers);
  }, [p.d.settings]);
  const [selectedTier, setSelectedTier] = useState(1);
  const [minVip, setMinVip] = useState(String(Math.max(1, Number(cfg['min_vip'] ?? 10) || 10)));
  useEffect(() => setMinVip(String(Math.max(1, Number(cfg['min_vip'] ?? 10) || 10))), [cfg['min_vip']]);
  const saveNum = () => void update('vip_protection', { min_vip: Math.max(1, Math.min(100, Number(minVip) || 10)) });
  const vipCatalog = (kind: string) => p.d.catalog.filter(c => c.kind === kind && c.enabled);
  const sel = (key: string) => String(cfg[key] ?? '');
  const tierCfg = obj(tiersSnapshot[String(selectedTier)]);
  const tierCatalog = p.d.catalog.find(item => item.kind === 'vip' && item.rank === selectedTier);
  const saveTier = (patch: Record<string, Json>) => {
    const normalized: Record<string, Json> = { ...patch };
    const aliases: Record<string, string> = {
      badge_asset_id: 'vip_badge_asset_id',
      frame_asset_id: 'vip_frame_asset_id',
      title_asset_id: 'vip_title_asset_id',
      card_asset_id: 'vip_card_asset_id',
      entry_bar_asset_id: 'vip_entry_bar_asset_id',
      mount_asset_id: 'vip_mount_asset_id',
    };
    for (const [primary, legacy] of Object.entries(aliases)) {
      if (Object.prototype.hasOwnProperty.call(patch, primary)) normalized[legacy] = patch[primary]!;
      else if (Object.prototype.hasOwnProperty.call(patch, legacy)) normalized[primary] = patch[legacy]!;
    }
    const tierKey = String(selectedTier);
    const nextTiers = {
      ...tiersRef.current,
      [tierKey]: { ...obj(tiersRef.current[tierKey]), ...normalized },
    };
    // Update the picker immediately and serialize against the latest tier map,
    // rather than repeatedly spreading a stale settings snapshot.
    tiersRef.current = nextTiers;
    setTiersSnapshot(nextTiers);
    void update('vip_tiers', { tiers: nextTiers as Json });
  };
  const tierValue = (key: string) => {
    const aliases: Record<string, string> = {
      badge_asset_id: 'vip_badge_asset_id',
      frame_asset_id: 'vip_frame_asset_id',
      title_asset_id: 'vip_title_asset_id',
      card_asset_id: 'vip_card_asset_id',
      entry_bar_asset_id: 'vip_entry_bar_asset_id',
      mount_asset_id: 'vip_mount_asset_id',
    };
    // The VIP-prefixed fields are the canonical current values. Prefer them
    // if older database rows contain a stale legacy alias.
    return String((aliases[key] ? tierCfg[aliases[key]!] : '') || tierCfg[key] || '');
  };
  const [priceText, setPriceText] = useState(String(tierCfg['price_coins'] ?? tierCatalog?.price ?? [0, 800000, 2000000, 5000000, 10000000, 18000000, 30000000][selectedTier]));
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
  const privilegeFlags = obj(tierCfg['privileges']);
  const privilegeGiftIds = Array.isArray(tierCfg['privilege_gift_catalog_ids']) ? (tierCfg['privilege_gift_catalog_ids'] as Json[]).filter((x): x is string => typeof x === 'string') : [];
  const privilegeOptions = [['birthday_gift','هدية عيد الميلاد'],['room_priority','الأولوية في قائمة الغرفة'],['privilege_gift','هدايا الامتياز'],['block_stranger_calls','رفض اتصالات ورسائل الغرباء'],['store_discount','خصم المتجر لمرة واحدة'],['stealth','الجلسة الغامضة'],['kick_guard','الوقاية من الطرد'],['gif_background','خلفية غرفة GIF'],['gif_avatar','صورة حساب GIF'],['rename','تعديل الاسم والـ ID'],['server_megaphone','بوق الخادم'],['anti_ban','مضاد الكتم'] ] as const;
  const assetList = p.assets;
  const vipAssetPicker = (key: string, label: string) => <Field label={label} hint="يمكنك اختيار أصل من أي قسم أو رفع ملف جديد مباشرة. يدعم الصور وGIF وSVGA والفيديو، ويتم تطبيق الاختيار على هذا المستوى فقط."><AssetPicker includeAll assets={assetList} section="vip" previewAs={key === "frame_asset_id" ? "frame" : ""} value={tierValue(key) || null} onChange={asset_id => saveTier({ [key]: asset_id, ...(key === 'frame_asset_id' && asset_id ? { force_frame: true } : {}) })} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} /></Field>;
  return <>
    <Block title="صلاحيات VIP العامة">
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
    <Block title="أصل شريط بوق الخادم">
      <p className="mb-2 text-[10.5px] text-muted-foreground">يظهر الأصل المختار مع رسالة بوق الخادم في كل غرفة للمستخدمين المتصلين. الأصل القديم يظل محفوظًا في مكتبة الأصول ويمكن الرجوع إليه باختياره.</p>
      <Field label="الأصل المرئي لشريط البوق">
        <select className={fieldClass} value={megaphoneAssetId} onChange={e => void update('server_megaphone_display', { asset_id: e.target.value || null })}>
          <option value="">استخدم الشريط الافتراضي</option>
          {assetList.map(x => <option key={x.id} value={x.id}>{x.name || x.title || x.asset_key}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="مدة ظهور البوق (ثانية)">
          <Input type="number" min="3" max="60" className={fieldClass} value={megaphoneDuration} onChange={e => setMegaphoneDuration(e.target.value)} onBlur={() => void update('server_megaphone_display', { duration_seconds: Math.max(3, Math.min(60, Number(megaphoneDuration) || 12)) })} />
        </Field>
        <Field label="المسافة من أعلى الشاشة (px)">
          <Input type="number" min="0" max="200" className={fieldClass} value={megaphoneTop} onChange={e => setMegaphoneTop(e.target.value)} onBlur={() => void update('server_megaphone_display', { top_offset_px: Math.max(0, Math.min(200, Number(megaphoneTop) || 0)) })} />
        </Field>
      </div>
      <Field label="موضع شريط البوق أفقيًا">
        <select className={fieldClass} value={String(megaphoneDisplay['horizontal_position'] ?? 'center')} onChange={e => void update('server_megaphone_display', { horizontal_position: e.target.value })}>
          <option value="center">منتصف أعلى الشاشة</option>
          <option value="left">أعلى اليسار</option>
          <option value="right">أعلى اليمين</option>
        </select>
      </Field>
      <p className="text-[10px] text-muted-foreground">يتم تطبيق المدة والموضع فورًا على جميع الغرف دون تحديث التطبيق. الحد الأقصى للمدة 60 ثانية.</p>
    </Block>
    <Block title="تخصيص كل مستوى VIP وأصوله">
      <Field label="اختر مستوى VIP">
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: 6 }, (_, i) => i + 1).map(n => <button type="button" key={n} onClick={() => setSelectedTier(n)} className={`chip press justify-center ${selectedTier === n ? 'chip-active' : ''}`}>VIP {n}</button>)}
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
        {vipAssetPicker('badge_asset_id', 'استبدال أصل شارة VIP مباشرة')}
        <Field label="إطار الصورة من كتالوج الإطارات">
          <select className={fieldClass} value={tierValue('frame_catalog_id')} onChange={e => saveTier({ frame_catalog_id: e.target.value || null, frame_asset_id: null, ...(e.target.value ? { force_frame: true } : {}) })}><option value="">استخدم الإطار العام أو الأصل المباشر</option>{vipCatalog('frame').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
        {vipAssetPicker('frame_asset_id', 'استبدال إطار صورة VIP مباشرة (أي صيغة مدعومة)')}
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
        {vipAssetPicker('vip_id_frame_asset_id', 'إطار ID')}
        {vipAssetPicker('title_asset_id', 'أصل لقب VIP')}
        {vipAssetPicker('card_asset_id', 'خلفية بطاقة VIP')}
        {vipAssetPicker('profile_card_asset_id', `فقاعة بطاقة عرض الملف الشخصي · VIP ${selectedTier}`)}
        {vipAssetPicker('entry_bar_asset_id', 'أصل شريط دخول VIP')}
        {vipAssetPicker('mount_asset_id', 'أصل الركوبة / حركة الدخول')}
        <Field label="لون اسم VIP في التطبيق">
          <input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={/^#[0-9a-fA-F]{6}$/.test(tierValue('vip_name_color')) ? tierValue('vip_name_color') : '#FFD54A'} onChange={e => saveTier({ vip_name_color: e.target.value })} aria-label="لون اسم VIP" />
        </Field>
        <Field label="لون ID">
          <input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={/^#[0-9a-fA-F]{6}$/.test(tierValue('vip_id_color') || String(cfg['vip_id_color'] ?? '')) ? (tierValue('vip_id_color') || String(cfg['vip_id_color'])) : '#FFD54A'} onChange={e => saveTier({ vip_id_color: e.target.value })} aria-label="لون VIP ID" />
        </Field>
      </div>
      <Field label={`رقم بداية ID الخاص بـ VIP ${selectedTier}`} hint="هذا العداد مستقل عن باقي مستويات VIP. مثال: VIP 1 يبدأ 10002، وVIP 2 يبدأ 20002.">
        <Input dir="ltr" inputMode="numeric" type="text" className={fieldClass} value={String(tierCfg['vip_id_start'] ?? ([0, 1000, 2000, 3000, 4000, 5000, 6000][selectedTier] ?? 1000))} onChange={e => saveTier({ vip_id_start: e.target.value.replace(/[^0-9]/g, '').slice(0, 18) })} />
      </Field>
      <Block title={`تنسيق ID وتسلسله لـ VIP ${selectedTier}`}>
        <p className="mb-2 text-[10.5px] text-muted-foreground">يُنشأ ID فريد تلقائياً من عدّاد مستقل لهذا المستوى عند شراء VIP. كل مستوى له رقم بداية خاص به. استخدم {'{level}'} لإظهار رقم VIP داخل البادئة أو اللاحقة.</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="بادئة ID">
            <Input dir="ltr" className={fieldClass} value={String(tierCfg['vip_id_prefix'] ?? '')} onChange={e => saveTier({ vip_id_prefix: e.target.value.slice(0, 18) })} placeholder="اختياري" />
          </Field>
          <Field label="لاحقة ID (اختياري)">
            <Input dir="ltr" className={fieldClass} value={String(tierCfg['vip_id_suffix'] ?? '')} onChange={e => saveTier({ vip_id_suffix: e.target.value.slice(0, 12) })} placeholder="-ROYAL" />
          </Field>
          <Field label="عدد خانات التسلسل">
            <select className={fieldClass} value={String(tierCfg['vip_id_digits'] ?? 4)} onChange={e => saveTier({ vip_id_digits: Number(e.target.value) })}>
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
      <Block title={`امتيازات إضافية لـ VIP ${selectedTier}`}>
        <p className="mb-2 text-[10.5px] text-muted-foreground">فعّل الامتيازات التي يحصل عليها هذا المستوى فقط. تحفظ الإعدادات منفصلة لكل مستوى.</p>
        <div className="grid grid-cols-2 gap-2">{privilegeOptions.map(([key,label]) => <label key={key} className="flex items-center justify-between gap-2 rounded-lg bg-secondary px-2 py-2 text-[10.5px] font-bold text-navy"><span>{label}</span><Switch checked={privilegeFlags[key] === true} onCheckedChange={v => saveTier({ privileges: { ...privilegeFlags, [key]: v } as Json })} /></label>)}</div>
        <Field label="هدية عيد الميلاد التي تُضاف لحقيبة العضو"><select className={fieldClass} value={tierValue('birthday_gift_catalog_id')} onChange={e => saveTier({ birthday_gift_catalog_id: e.target.value || null })}><option value="">بدون هدية محددة</option>{vipCatalog('gift').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="عدد هدايا عيد الميلاد"><Input type="number" min="1" max="100" className={fieldClass} value={String(tierCfg['birthday_gift_count'] ?? 1)} onChange={e => saveTier({ birthday_gift_count: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /></Field>
          <Field label="خصم المتجر %"><Input type="number" min="0" max="90" className={fieldClass} value={String(tierCfg['store_discount_percent'] ?? 0)} onChange={e => saveTier({ store_discount_percent: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })} /></Field>
          <Field label="رسائل بوق الخادم يوميًا"><Input type="number" min="0" max="1000" className={fieldClass} value={String(tierCfg['megaphone_daily_limit'] ?? 0)} onChange={e => saveTier({ megaphone_daily_limit: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} /></Field>
          <Field label="مدة الجلسة الغامضة بالدقائق"><Input type="number" min="1" max="1440" className={fieldClass} value={String(tierCfg['stealth_duration_minutes'] ?? 60)} onChange={e => saveTier({ stealth_duration_minutes: Math.max(1, Math.min(1440, Number(e.target.value) || 60)) })} /></Field>
          <Field label="فرص الجلسة الغامضة يوميًا"><Input type="number" min="1" max="100" className={fieldClass} value={String(tierCfg['stealth_daily_limit'] ?? 1)} onChange={e => saveTier({ stealth_daily_limit: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /></Field>
        </div>
        <Field label="هدايا الامتياز الخاصة بالمستوى"><select multiple size={4} className={fieldClass} value={privilegeGiftIds} onChange={e => saveTier({ privilege_gift_catalog_ids: Array.from(e.target.selectedOptions).map(o => o.value) })}>{vipCatalog('gift').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      </Block>
      <p className="mt-2 text-[10px] font-bold text-muted-foreground">إعدادات الامتيازات محفوظة لكل VIP على حدة. الوظائف التي تحتاج قواعد بيانات أو صلاحيات خادم لن تُعد مفعّلة فعليًا قبل ربطها واختبارها.</p>
    </Block>
  </>;
}

function DailyGiftSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read("daily_rewards");
  const defaults = [
    { coins: 15000, vip: 0, vip_days: 1, frame_id: null, entry_id: null },
    { coins: 20000, vip: 0, vip_days: 1, frame_id: null, entry_id: null },
    { coins: 0, vip: 2, vip_days: 1, frame_id: null, entry_id: null },
    { coins: 0, vip: 3, vip_days: 1, frame_id: null, entry_id: null },
    { coins: 15000, vip: 3, vip_days: 1, frame_id: null, entry_id: null },
    { coins: 0, vip: 5, vip_days: 1, frame_id: null, entry_id: null },
    { coins: 20000, vip: 5, vip_days: 1, frame_id: null, entry_id: null },
  ];
  const days = Array.isArray(cfg["days"]) ? cfg["days"].map((v, i) => ({ ...defaults[i % 7], ...obj(v as Json) })) : defaults;
  const daysRef = useRef(days);
  useEffect(() => { daysRef.current = days; }, [cfg["days"]]);
  const assets = p.assets.filter(a => a.is_active !== false && String(a.mime || a.mime_type || "").startsWith("image/"));
  const frames = p.d.catalog.filter(item => item.kind === "frame" && item.enabled);
  const entries = p.d.catalog.filter(item => item.kind === "entry" && item.enabled);
  const updateDays = (index: number, patch: Record<string, Json>) => {
    const next = daysRef.current.map((day, i) => i === index ? { ...day, ...patch } : day);
    daysRef.current = next;
    void update("daily_rewards", { days: next as unknown as Json });
  };
  const selectAsset = (label: string, key: "card_background_asset_id" | "card_header_asset_id") => (
    <Field label={label}>
      <select className={fieldClass} value={String(cfg[key] ?? "")} onChange={e => void update("daily_rewards", { [key]: e.target.value || null })}>
        <option value="">التصميم الافتراضي</option>
        {assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name || asset.title || asset.asset_key}</option>)}
      </select>
    </Field>
  );
  const bg = assets.find(a => a.id === String(cfg["card_background_asset_id"] ?? ""));
  const header = assets.find(a => a.id === String(cfg["card_header_asset_id"] ?? ""));
  return <>
    <Block title="مكافآت تسجيل الدخول كل 24 ساعة" right={<Switch checked={cfg["enabled"] !== false} onCheckedChange={enabled => void update("daily_rewards", { enabled })} />}>
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">حدد مكافأة مستقلة لكل يوم من الأيام السبعة. بعد اليوم السابع تبدأ الدورة من اليوم الأول. لا يمكن للمستخدم الاستلام إلا بعد مرور 24 ساعة كاملة من آخر استلام.</p>
      <div className="space-y-3">
        {days.map((day, index) => <div key={index} className="rounded-xl border border-border/70 bg-secondary/40 p-3">
          <div className="mb-2 flex items-center justify-between"><b className="text-[12px] text-navy">مكافأة اليوم {index + 1}</b><span className="text-[10px] text-muted-foreground">بعد 24 ساعة</span></div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="عدد العملات"><Input type="number" min="0" max="100000000" className={fieldClass} defaultValue={String(day["coins"] ?? 0)} onBlur={e => updateDays(index, { coins: Math.max(0, Math.min(100000000, Math.floor(Number(e.target.value) || 0))) })} /></Field>
            <Field label="مستوى VIP (0 للإيقاف)"><Input type="number" min="0" max="6" className={fieldClass} defaultValue={String(day["vip"] ?? 0)} onBlur={e => updateDays(index, { vip: Math.max(0, Math.min(6, Math.floor(Number(e.target.value) || 0))) })} /></Field>
            <Field label="مدة VIP بالأيام"><Input type="number" min="1" max="365" className={fieldClass} defaultValue={String(day["vip_days"] ?? 1)} onBlur={e => updateDays(index, { vip_days: Math.max(1, Math.min(365, Math.floor(Number(e.target.value) || 1))) })} /></Field>
            <Field label="إطار كمكافأة"><select className={fieldClass} value={String(day["frame_id"] ?? "")} onChange={e => updateDays(index, { frame_id: e.target.value || null })}><option value="">بدون إطار</option>{frames.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            <Field label="دخولية كمكافأة"><select className={fieldClass} value={String(day["entry_id"] ?? "")} onChange={e => updateDays(index, { entry_id: e.target.value || null })}><option value="">بدون دخولية</option>{entries.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          </div>
        </div>)}
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">تُضاف الإطارات والدخوليات إلى حقيبة المستخدم تلقائيًا. مدة العنصر حسب مدة الصلاحية المحددة له في الكتالوج.</p>
    </Block>
    <Block title="تصميم بطاقة تسجيل الدخول وصورها">
      <p className="mb-2 text-[11px] text-muted-foreground">اختر صورة خلفية البطاقة وصورة العنوان من مكتبة الأصول. تظهر صورة الإطار أو الدخولية المختارة داخل بطاقة اليوم الذي سيحصل عليها المستخدم.</p>
      {selectAsset("خلفية البطاقة بالكامل", "card_background_asset_id")}
      {selectAsset("صورة العنوان / الزخرفة أعلى البطاقة", "card_header_asset_id")}
      <div className="grid grid-cols-2 gap-2">
        {bg?.url && <div className="rounded-xl border border-border p-2"><Media src={bg.url} mime={bg.mime || bg.mime_type} className="h-20 w-full rounded-lg" /><p className="mt-1 text-[10px] font-bold">معاينة الخلفية</p></div>}
        {header?.url && <div className="rounded-xl border border-border p-2"><Media src={header.url} mime={header.mime || header.mime_type} className="h-20 w-full rounded-lg" /><p className="mt-1 text-[10px] font-bold">معاينة صورة العنوان</p></div>}
      </div>
    </Block>
    <Block title="هدية إضافية مع تسجيل الدخول (اختياري)" right={<Switch checked={read("daily_reward_gift")["enabled"] === true} onCheckedChange={enabled => void update("daily_reward_gift", { enabled })} />}>
      <p className="mb-2 text-[11px] text-muted-foreground">يمكن منح هدية من الحقيبة بالإضافة إلى العملات أو VIP أو الإطار أو الدخولية، وتُضاف تلقائيًا بعد نجاح الاستلام كل 24 ساعة.</p>
      <Field label="الهدية الإضافية">
        <select className={fieldClass} value={String(read("daily_reward_gift")["catalog_id"] ?? "")} onChange={e => void update("daily_reward_gift", { catalog_id: e.target.value || null })}>
          <option value="">اختر هدية</option>
          {p.d.catalog.filter(item => item.kind === "gift" && item.enabled && !!item.url).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>
      <Field label="عدد نسخ الهدية لكل استلام">
        <Input type="number" min="1" max="100" className={fieldClass} defaultValue={String(read("daily_reward_gift")["quantity"] ?? 1)} onBlur={e => void update("daily_reward_gift", { quantity: Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 1))) })} />
      </Field>
    </Block>
  </>;
}
function AnimatedEmojiSettings({ d, save, refresh }: P) {
  const { read, update } = useSetting({ d, save });
  const uploadInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const cfg = read('animated_emoji');
  const selectedIds = Array.isArray(cfg['asset_ids']) ? cfg['asset_ids'].filter((x): x is string => typeof x === 'string') : [];
  const backgroundId = typeof cfg['background_asset_id'] === 'string' ? cfg['background_asset_id'] : '';
  const assets = d.assets.filter(asset => asset.is_active !== false);
  const uploadEmojiAssets = async (files: File[]) => {
    if (!files.length || uploading) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of files) added.push(await uploadAsset(file, 'emoji', d.profile?.id ?? ''));
      await refresh();
      const saved = await update('animated_emoji', { asset_ids: [...new Set([...selectedIds, ...added])] });
      if (!saved) throw new Error('تم رفع الملفات لكن تعذّر ربطها بقائمة الإيموجي');
      toast.success(`تم رفع وإضافة ${added.length} أصل إلى الإيموجي`);
    } catch (error) { toast(error instanceof Error ? error.message : 'تعذّر رفع أصل الإيموجي'); }
    finally { setUploading(false); }
  };
  return <Block title="إعدادات الإيموجي">
    <p className="mb-2 text-[11px] text-muted-foreground">اختر الأصول التي تظهر في لوحة الإيموجي، وحدد أصلًا مستقلًا كخلفية للوحة. تُحفظ الاختيارات وتظهر للمستخدمين بعد مزامنة إعدادات التطبيق.</p>
    <input ref={uploadInput} type="file" className="sr-only" multiple accept={ACCEPT} onChange={e => { void uploadEmojiAssets(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    <button type="button" disabled={uploading} onClick={() => uploadInput.current?.click()} className="press flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 px-3 py-3 text-[12px] font-black text-primary"><Upload className="h-4 w-4" />{uploading ? 'جارٍ رفع الأصول…' : 'رفع أصول الإيموجي مباشرة'}</button>
    <p className="text-[10px] text-muted-foreground">يدعم الرفع أي نوع ملف، بما فيه GIF وSVGA وWebP وAPNG والفيديو والصوت وملفات الحركة الأخرى. التشغيل يعتمد على صيغة الأصل ودعم مشغلها.</p>
    <Field label="الأصول المتاحة للإيموجي — يمكن اختيار أكثر من أصل">
      <select multiple size={7} className={fieldClass} value={selectedIds} onChange={e => void update('animated_emoji', { asset_ids: Array.from(e.target.selectedOptions).map(option => option.value) })}>
        {assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name || asset.title || asset.asset_key}</option>)}
      </select>
    </Field>
    <Field label="خلفية لوحة الإيموجي">
      <select className={fieldClass} value={backgroundId} onChange={e => void update('animated_emoji', { background_asset_id: e.target.value || null })}>
        <option value="">بدون خلفية مخصصة</option>
        {assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name || asset.title || asset.asset_key}</option>)}
      </select>
    </Field>
    <div className="grid grid-cols-2 gap-2">
      <Field label="مدة ظهور الإيموجي (ms)">
        <Input type="number" min="250" max="120000" step="100" className={fieldClass} defaultValue={String(cfg['duration_ms'] ?? 2600)}
          onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 250 && value <= 120000) void update('animated_emoji', { duration_ms: value }); else e.target.value = String(cfg['duration_ms'] ?? 2600); }} />
      </Field>
      <Field label="حجم الإيموجي على صورة المستخدم (×)">
        <Input type="number" min=".25" max="5" step=".05" className={fieldClass} defaultValue={String(cfg['display_scale'] ?? 1)}
          onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= .25 && value <= 5) void update('animated_emoji', { display_scale: value }); else e.target.value = String(cfg['display_scale'] ?? 1); }} />
      </Field>
      <Field label="مضاعف مدة التكرار (×)">
        <Input type="number" min="1" max="20" step="1" className={fieldClass} defaultValue={String(cfg['repeat_multiplier'] ?? 1)}
          onBlur={e => { const value = Number(e.target.value); if (Number.isInteger(value) && value >= 1 && value <= 20) void update('animated_emoji', { repeat_multiplier: value }); else e.target.value = String(cfg['repeat_multiplier'] ?? 1); }} />
      </Field>
    </div>
    <p className="text-[10px] text-muted-foreground">تظل الحركة ظاهرة طوال المدة المحسوبة، ويُعاد تشغيل GIF تلقائيًا أثناءها. 1.00 = الحجم الأصلي.</p>
    <p className="text-[10px] text-muted-foreground">ارفع أي صورة أو GIF أو فيديو من مكتبة الأصول أولًا، ثم اختره هنا.</p>
  </Block>;
}

function LevelBadgeSettings({ d, save }: P) {
  const { read, update } = useSetting({ d, save });
  const levelArt = read('level_art');
  const [artLevel, setArtLevel] = useState('1');
  const [artAsset, setArtAsset] = useState(String(levelArt['1'] ?? ''));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setArtAsset(String(levelArt[artLevel] ?? ''));
  }, [artLevel, d.settings]);
  const availableAssets = d.assets.filter(a => a.is_active !== false);
  const selected = availableAssets.find(a => a.id === artAsset);
  const apply = async (nextAsset: string) => {
    setArtAsset(nextAsset);
    setSaving(true);
    try {
      const saved = await update('level_art', { [artLevel]: nextAsset || null });
      if (!saved) setArtAsset(String(levelArt[artLevel] ?? ''));
    } finally {
      setSaving(false);
    }
  };
  return <Block title="تبديل شارة المستوى لجميع المستخدمين">
    <p className="text-[11px] leading-relaxed text-muted-foreground">اختر رقم المستوى ثم حدد الشارة البديلة. سيتم استبدال الشارة الحالية لهذا المستوى في الغرف والملفات الشخصية وأي مكان تظهر فيه شارة المستوى لدى جميع المستخدمين. لا يتم حذف الأصل الأصلي.</p>
    <Field label="رقم المستوى">
      <select className={fieldClass} value={artLevel} onChange={e => setArtLevel(e.target.value)}>
        {Array.from({ length: 100 }, (_, i) => i + 1).map(n => <option key={n} value={String(n)}>المستوى {n}</option>)}
      </select>
    </Field>
    <Field label="الشارة البديلة من مكتبة الأصول">
      <select className={fieldClass} value={artAsset} disabled={saving} onChange={e => void apply(e.target.value)}>
        <option value="">الرجوع إلى الشارة الأصلية</option>
        {availableAssets.map(a => <option key={a.id} value={a.id}>{a.name || a.title || a.asset_key}</option>)}
      </select>
    </Field>
    {selected?.url && <div className="flex items-center gap-3 rounded-xl bg-secondary p-2.5">
      <Media src={selected.url} mime={selected.mime || selected.mime_type} className="h-12 w-12 rounded-lg" />
      <div className="min-w-0"><p className="text-[12px] font-black text-navy">معاينة الشارة المختارة</p><p className="truncate text-[10px] text-muted-foreground">{selected.name || selected.title || selected.asset_key}</p></div>
    </div>}
    <p className="text-[10.5px] font-bold text-muted-foreground">{saving ? 'جارٍ حفظ التغيير وتحديث بيانات التطبيق…' : artAsset ? 'الشارة البديلة مفعّلة لهذا المستوى لدى الجميع.' : 'الشارة الأصلية هي المستخدمة حاليًا لهذا المستوى.'}</p>
  </Block>;
}

function Catalog({ kind, ...p }: P & { kind: string }) {
  const { d, assets, busy, save, refresh } = p;
  const [editor, setEditor] = useState<CatalogInsert | null>(null);
  const [publishDays, setPublishDays] = useState(-1);
  const name = allSections.find(s => s.k === kind)?.n ?? kind;
  const list = d.catalog.filter(c => c.kind === kind);
  const ranked = kind === 'vip' || kind === 'level';
  const own = isOwnable(kind);
  const meta = obj(editor?.metadata);
  const open = (value: CatalogInsert) => { setPublishDays(-1); setEditor(value); };
  const now = Date.now();
  const submit = () => { if (!editor) return; const row: CatalogInsert = { ...editor, name: editor.name.trim(), ...(publishDays >= 0 ? { publish_until: publishDays === 0 ? null : new Date(Date.now() + publishDays * 86400000).toISOString() } : {}) }; void save(async () => { const result = await supabase.from('app_catalog').upsert(row); if (!result.error) setEditor(null); return result; }, 'تم الحفظ والنشر'); };
  return <>
    <Button className="h-11 w-full text-[13.5px] font-black" onClick={() => open({ kind, name: '', price: 0, rank: ranked ? 1 : 0, description: '', link: '', enabled: true, home: kind === 'banner', position: list.length, duration_days: own ? 7 : 0, in_store: true, metadata: kind === 'gift' ? { type: 'static', banner_style: 'luxury', duration_ms: 0, display_scale: 1, animation_speed: 1 } : {} })}>إضافة إلى {name}</Button>
    {kind === 'level' && <LevelBadgeSettings {...p} />}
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
      <AssetPicker
        includeAll
        assets={assets}
        section={kind}
        previewAs={kind === "frame" ? "frame" : ""}
        value={editor.asset_id}
        onChange={asset_id => {
          setEditor(current => current ? { ...current, asset_id } : current);
          // Existing published items are replaced immediately when an admin
          // selects an asset; newly-created items remain local until Save & Publish.
          if (editor.id) {
            void save(
              () => supabase.from('app_catalog').update({ asset_id }).eq('id', editor.id!).select('id').single(),
              'تم استبدال أصل العنصر وتحديثه'
            );
          }
        }}
        userId={d.profile?.id ?? ''}
        onUploaded={refresh}
      />
      {editor.asset_id && <div className="grid place-items-center rounded-xl bg-muted p-2"><Media src={assets.find(a => a.id === editor.asset_id)?.url ?? ''} mime={assets.find(a => a.id === editor.asset_id)?.mime} controls className="max-h-40 w-full" /></div>}
      {kind === 'gift' && <><Field label="أصل صورة الهدية داخل الحقيبة فقط" hint="هذا الأصل يظهر كأيقونة للهدية في حقيبة المستخدم فقط. لا يغيّر أصل الهدية المرسل أو أنيميشنها أو الشريط. اتركه فارغًا لاستخدام الأصل الأصلي."><AssetPicker includeAll assets={assets.filter(a => String(a.mime ?? a.mime_type ?? '').startsWith('image/'))} section="gift" value={typeof meta['gift_bag_asset_id'] === 'string' ? meta['gift_bag_asset_id'] : null} onChange={gift_bag_asset_id => setEditor({ ...editor, metadata: { ...meta, gift_bag_asset_id: gift_bag_asset_id || null } })} userId={d.profile?.id ?? ''} onUploaded={refresh} /></Field><Field label="خلفية بطاقة الهدية" hint="اختر صورة الخلفية التي تظهر خلف صورة واسم الهدية داخل قائمة الهدايا."><AssetPicker includeAll assets={assets} section="banner" value={typeof meta['card_background_asset_id'] === 'string' ? meta['card_background_asset_id'] : null} onChange={card_background_asset_id => setEditor({ ...editor, metadata: { ...meta, card_background_asset_id } })} userId={d.profile?.id ?? ''} onUploaded={refresh} /></Field><Field label="نوع الهدية"><div className="grid grid-cols-3 gap-1.5">{giftTypes.map(t => <button type="button" key={t.k} onClick={() => setEditor({ ...editor, metadata: { ...meta, type: t.k } })} className={`chip press justify-center ${(meta['type'] ?? 'static') === t.k ? 'chip-active' : ''}`}>{t.n}</button>)}</div></Field>
        <Field label="شكل شريط الهدية عند الإرسال"><div className="grid grid-cols-2 gap-1.5">{([['luxury','فاخر'],['glass','شفاف'],['minimal','بسيط'],['neon','نيون']] as const).map(([k,n]) => <button type="button" key={k} onClick={() => setEditor({ ...editor, metadata: { ...meta, banner_style: k } })} className={`chip press justify-center ${(meta['banner_style'] ?? 'luxury') === k ? 'chip-active' : ''}`}>{n}</button>)}</div></Field>
        <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>عرض بملء الشاشة عند الإرسال</span><Switch checked={meta['full'] === true} onCheckedChange={full => setEditor({ ...editor, metadata: { ...meta, full } })} /></div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="مدة عرض الهدية (مللي ثانية)" hint="0 = استخدام المدة الافتراضية للعرض؛ اكتب مدة أطول لإبقاء الهدية على الشاشة."><Input type="number" step="100" className={fieldClass} value={String(meta['duration_ms'] ?? 0)} onChange={e => setEditor({ ...editor, metadata: { ...meta, duration_ms: Number(e.target.value) || 0 } })} /></Field>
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
function DirectSend({ d, assets, busy, action, uid, setUid, refresh, kind }: P & { kind?: string }) {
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
      const { data, error } = await supabase.from('app_catalog').insert({ kind: pKind, name: pName.trim() || assets.find(a => a.id === asset)?.name || 'هدية خاصة', asset_id: asset, price: 0, enabled: true, in_store: false, duration_days: days }).select('id').single();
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
      <AssetPicker includeAll assets={assets} section={pKind} previewAs={pKind === "frame" ? "frame" : ""} value={asset} onChange={setAsset} userId={d.profile?.id ?? ''} onUploaded={refresh} />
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
function Levels({ d, action, uid, setUid, busy, save }: P) {
  const user = findProfile(d.profiles, uid);
  const { read, update } = useSetting({ d, save });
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
    setNewUid(String(u.special_id ?? u.uid));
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
    const value = newUid.trim();
    if (!value) { toast('اكتب ID جديدًا'); return; }
    setSavingUid(u.id);
    try {
      const { error } = await (supabase as any).rpc('admin_set_user_special_id', { p_user_id: u.id, p_new_special_id: value });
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
        <div className="min-w-0 flex-1"><p className="truncate text-[13.5px] font-black text-navy">{u.name}{u.banned && <span className="ms-1.5 rounded-full bg-destructive/10 px-1.5 text-[9.5px] text-destructive">محظور</span>}</p><p dir="ltr" className="text-start text-[10.5px] text-muted-foreground">ID {u.special_id ?? u.uid} · Lv {u.level} · VIP {u.vip}{u.vip_until ? ` (${remainingLabel(u.vip_until, Date.now())})` : ''}</p></div>
        <Coin n={u.coins} className="text-[12px] text-navy" /></div>
      {editing === u.id ? <div className="space-y-2 rounded-xl bg-muted p-2.5">
        <div className="flex items-center gap-2">
          <Input dir="auto" type="text" className={fieldClass} value={newUid} onChange={e => setNewUid(e.target.value)} placeholder="ID جديد" />
          <Button size="sm" className="h-10 shrink-0 px-3" disabled={savingUid === u.id} onClick={() => void saveUid(u)}>{savingUid === u.id ? 'جارٍ...' : 'حفظ ID'}</Button>
        </div>
        <p className="text-[10px] text-muted-foreground">سيصبح هذا هو الـ ID العام الوحيد للمستخدم في كل التطبيق، ويُستبدل الرقم السابق.</p>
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

function ResetUserProgress({ d, uid, setUid, refresh }: P) {
  const [working, setWorking] = useState(false);
  const user = findProfile(d.profiles, uid);
  const reset = async (all: boolean) => {
    if (!all && !user) { toast('اختر المستخدم أولاً'); return; }
    const label = all ? 'جميع المستخدمين' : `${user?.name} · ID ${user?.special_id ?? user?.uid}`;
    const warning = all
      ? 'سيتم تصفير العملات والألماس وVIP والمستوى والخبرة والإحصائيات، وسحب الإطارات والدخوليات والهدايا وجميع عناصر الحقيبة من كل المستخدمين. حسابات الدخول والصلاحيات وسجل الإدارة ستبقى كما هي.'
      : 'سيتم تصفير العملات والألماس وVIP والمستوى والخبرة والإحصائيات، وسحب الإطارات والدخوليات والهدايا وجميع عناصر الحقيبة لهذا المستخدم فقط. حساب تسجيل الدخول سيبقى كما هو.';
    if (!window.confirm(`تأكيد إعادة ضبط ${label}؟\n\n${warning}\n\nلا يمكن التراجع عن العملية.`)) return;
    if (all && !window.confirm('تأكيد أخير: هل تريد تطبيق إعادة الضبط على كل المستخدمين؟')) return;
    setWorking(true);
    try {
      const { data, error } = await (supabase as any).rpc('admin_reset_user_progress', {
        p_target_uid: all ? null : uid,
      });
      if (error) throw new Error(error.message);
      toast.success(`تمت إعادة الضبط بنجاح · ${formatCompactNumber(data?.affected_users ?? 0)} مستخدم`);
      if (!all) setUid('');
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذرت إعادة ضبط البيانات');
    } finally { setWorking(false); }
  };
  return <>
    <Block title="إعادة ضبط بيانات مستخدم محدد">
      <UserPick uid={uid} setUid={setUid} profiles={d.profiles} label="ابحث بالاسم أو ID المستخدم" />
      {user && <div className="rounded-xl bg-muted px-3 py-2 text-[11px] text-navy"><b>{user.name}</b> · ID {user.special_id ?? user.uid} · Lv {user.level} · VIP {user.vip} · كوينز {formatCompactNumber(user.coins)}</div>}
      <p className="text-[11px] leading-relaxed text-muted-foreground">يعيد المستوى إلى 1 ويصفر العملات والألماس وVIP والخبرة والشهرة وإحصائيات النشاط، ويسحب الإطارات والدخوليات والهدايا والمقتنيات من الحقيبة. لا يحذف حساب الدخول أو بيانات الملف الأساسية.</p>
      <Button variant="destructive" className="w-full" disabled={!user || working} onClick={() => void reset(false)}>{working ? 'جارٍ التنفيذ…' : 'إعادة ضبط هذا المستخدم'}</Button>
    </Block>
    <Block title="إعادة ضبط جميع المستخدمين">
      <p className="text-[11px] leading-relaxed text-muted-foreground">تطبيق نفس إعادة الضبط على جميع الحسابات دفعة واحدة. لا يتم حذف حسابات تسجيل الدخول أو صلاحيات الإدارة أو إعدادات التطبيق أو سجل الإدارة. هذه العملية لا يمكن التراجع عنها.</p>
      <Button variant="destructive" className="w-full" disabled={working} onClick={() => void reset(true)}>{working ? 'جارٍ التنفيذ…' : 'إعادة ضبط بيانات الجميع'}</Button>
    </Block>
  </>;
}

function ResetAllCoins() {
  const [working, setWorking] = useState(false);
  const reset = async () => {
    if (!window.confirm('تأكيد تصفير رصيد الكوينز لجميع المستخدمين؟ لا يمكن التراجع عن هذه العملية.')) return;
    setWorking(true);
    try {
      const { data, error } = await (supabase as any).rpc('admin_reset_all_app_coins');
      if (error) throw new Error(error.message);
      toast.success(`تم تصفير الكوينز بنجاح · ${formatCompactNumber(data?.affected_users ?? 0)} مستخدم`);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذر تصفير الكوينز');
    } finally { setWorking(false); }
  };
  return <Block title="تصفير كوينز التطبيق">
    <p className="text-[11px] leading-relaxed text-muted-foreground">يتم تصفير رصيد الكوينز لجميع المستخدمين داخل قاعدة البيانات في عملية واحدة. لا يتم تعديل الألماس أو الشهرة أو VIP.</p>
    <Button variant="destructive" className="w-full" disabled={working} onClick={() => void reset()}>{working ? 'جارٍ تنفيذ العملية…' : 'تصفير كوينز جميع المستخدمين'}</Button>
  </Block>;
}

function RevokeUserValue({ d, uid, setUid, refresh }: P) {
  const [operation, setOperation] = useState('remove_vip');
  const [catalogId, setCatalogId] = useState('');
  const [working, setWorking] = useState(false);
  const user = findProfile(d.profiles, uid);
  // Only list catalog entries that this selected user actually owns.
  // Include both bag inventory and currently equipped catalog items.
  const ownedCatalogIds = new Set([
    ...d.items.filter(item => item.user_id === user?.id).map(item => String(item.catalog_id ?? '')),
    ...d.equippedItems.filter((item: any) => item.user_id === user?.id).map((item: any) => String(item.catalog_id ?? '')),
  ].filter(Boolean));
  const items = d.catalog.filter(item => ownedCatalogIds.has(item.id));
  const needsItem = operation === 'remove_item';
  const labels: Record<string, string> = {
    remove_vip: 'إزالة VIP بالكامل',
    remove_coins: 'تصفير كوينز المستخدم',
    remove_diamonds: 'تصفير الألماس',
    remove_popularity: 'تصفير الشهرة / قيمة الهدايا',
    remove_item: 'سحب عنصر يملكه المستخدم',
  };
  const submit = async () => {
    if (!user) { toast('اختر المستخدم أولاً'); return; }
    if (needsItem && !items.some(item => item.id === catalogId)) { toast('العنصر غير موجود في حقيبة هذا المستخدم'); return; }
    const detail = needsItem ? items.find(item => item.id === catalogId)?.name : labels[operation];
    if (!window.confirm(`تأكيد تنفيذ «${detail}» للمستخدم ${user.name}؟`)) return;
    setWorking(true);
    try {
      const { error } = await (supabase as any).rpc('admin_revoke_user_value', {
        p_target_uid: uid,
        p_operation: operation,
        p_catalog_id: needsItem ? catalogId : null,
      });
      if (error) throw new Error(error.message);
      toast.success('تم تنفيذ السحب وتسجيله في سجل الإدارة');
      setCatalogId('');
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذر تنفيذ السحب');
    } finally { setWorking(false); }
  };
  return <>
    <Block title="سحب عنصر أو امتياز من مستخدم بالـ ID">
      <UserPick uid={uid} setUid={value => { setUid(value); setCatalogId(''); }} profiles={d.profiles} />
      {user && <div className="rounded-xl bg-muted px-3 py-2 text-[11px] text-navy">المستخدم: <b>{user.name}</b> · VIP {user.vip} · الكوينز {formatCompactNumber(user.coins)}</div>}
      <Field label="نوع السحب">
        <select className={fieldClass} value={operation} onChange={e => { setOperation(e.target.value); setCatalogId(''); }}>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      {needsItem && <Field label="العناصر الموجودة لدى المستخدم فقط">
        <select className={fieldClass} value={catalogId} onChange={e => setCatalogId(e.target.value)}>
          <option value="">اختر عنصرًا من حقيبته</option>
          {items.map(item => <option key={item.id} value={item.id}>{item.kind} · {item.name}</option>)}
        </select>
        {!items.length && <p className="mt-2 text-[11px] text-muted-foreground">هذا المستخدم لا يملك عناصر قابلة للسحب حاليًا.</p>}
      </Field>}
      <Button variant="destructive" className="w-full" disabled={!user || working || (needsItem && (!catalogId || !items.some(item => item.id === catalogId)))} onClick={() => void submit()}>{working ? 'جارٍ التنفيذ…' : 'تنفيذ السحب'}</Button>
    </Block>
    <Block title="توضيح">
      <p className="text-[11px] leading-relaxed text-muted-foreground">قائمة العناصر تعرض فقط ما يملكه المستخدم المحدد في حقيبته أو ما هو مجهز عليه، ولا تعرض بقية مكتبة التطبيق. إزالة VIP تلغي امتيازات VIP المرتبطة به، وإزالة عنصر محدد تسحبه من حقيبته فقط.</p>
    </Block>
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
      <Button disabled={!user || Number(amount) <= 0} className="h-11 w-full font-black" onClick={() => { if (window.confirm(`شحن ${formatCompactNumber(amount)} عملة إلى ${user?.name}؟`)) void action('credit', { uid, amount: Number(amount) }); }}>إضافة العملات</Button></Block>
    <Block title="آخر حركات العملات">{d.ledger.map(t => <div key={t.id} className="flex items-center justify-between border-b border-border/60 py-2 text-[11.5px] last:border-0"><span className="min-w-0"><b className="block truncate text-navy">{d.profiles.find(x => x.id === t.recipient_id)?.name ?? 'مستخدم'}</b><span className="text-muted-foreground">{label[t.kind] ?? t.kind} · {when(t.created_at)}</span></span><Coin n={t.amount} className="text-navy" /></div>)}{!d.ledger.length && <Empty text="لا توجد حركات" />}</Block>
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
        <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-black text-navy">{u?.name ?? 'مستخدم'}</p><p className="text-[10.5px] text-muted-foreground"><span dir="ltr">ID {u?.special_id ?? u?.uid ?? '—'}</span> · {when(r.created_at)}</p></div>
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
    <Block title={`${roleNames[role] ?? role} (${holders.length})`}>{holders.map(u => <button key={u.id} onClick={() => setUid(String(u.uid))} className="flex w-full items-center justify-between border-b border-border/60 py-2 text-[12px] last:border-0"><b className="text-navy">{u.name}</b><span className="text-muted-foreground" dir="ltr">ID {u.special_id ?? u.uid}</span></button>)}{!holders.length && <Empty text="لا يوجد" />}</Block></>;
}
function Roles(p: P) {
  const [role, setRole] = useState('supervisor');
  return <><Pills value={role} onChange={setRole} options={Object.entries(roleNames).map(([k, n]) => ({ k, n }))} /><RoleToggle key={role} role={role} title={`صلاحية: ${roleNames[role]}`} {...p} />{role === 'supervisor' && <SupervisorPanel mode="permissions" profiles={p.d.profiles} roles={p.d.allRoles} adminId={p.d.profile?.id ?? ''} />}</>;
}

function Style({ d, action, uid, setUid }: P) {
  const [nameColor, setNameColor] = useState('#f5c542');
  const [idColor, setIdColor] = useState('#4fc3f7');
  const user = findProfile(d.profiles, uid);
  return <Block title="تلوين الاسم والـ ID"><UserPick uid={uid} setUid={setUid} profiles={d.profiles} />
    <div className="grid grid-cols-2 gap-2"><Field label="لون الاسم"><input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={nameColor} onChange={e => setNameColor(e.target.value)} /></Field><Field label="لون الـ ID"><input type="color" className="h-10 w-full rounded-xl bg-secondary p-1" value={idColor} onChange={e => setIdColor(e.target.value)} /></Field></div>
    <div className="flex flex-col items-center gap-2 rounded-xl bg-muted py-4"><b className="name-tinted text-[16px]" style={{ ['--nc' as string]: nameColor }}>{user?.name ?? 'اسم المستخدم'}</b><span className="id-glass inline-flex rounded-full px-3 text-[12px] font-black leading-[22px]" style={{ ['--idc' as string]: idColor }} dir="ltr">ID {user?.special_id ?? user?.uid ?? '0000'}</span></div>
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
  const sounds = d.assets.filter(a => (a.mime || a.mime_type || '').startsWith('audio/'));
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
          {d.assets.filter(a => !(a.mime || a.mime_type || '').startsWith('audio/')).map(a => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}
        </select>
      </Field>
      {selected && <div className="grid h-28 place-items-center overflow-hidden rounded-xl bg-muted p-2"><Media src={selected.url} mime={selected.mime || selected.mime_type} className="max-h-24 w-full" /></div>}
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

function VoiceWaveSettings(p: P) {
  const { read, update } = useSetting(p);
  const wave = read('voice_wave');
  const assetId = typeof wave['asset_id'] === 'string' ? String(wave['asset_id']) : '';
  const byUser = obj(wave['by_user']);
  const [targetUid, setTargetUid] = useState('');
  const userAssetId = targetUid ? String(byUser[targetUid] ?? '') : '';
  const saveUserWave = (id: string | null) => {
    if (!targetUid || !findProfile(p.d.profiles, targetUid)) return;
    const next = { ...obj(read('voice_wave')['by_user']) };
    if (id) next[targetUid] = id;
    else delete next[targetUid];
    void update('voice_wave', { by_user: next });
  };
  return <>
    <Block title="موجة الصوت العامة">
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">هذه الموجة تظهر لكل المتحدثين افتراضياً. يمكنك تعيين موجة مختلفة لمستخدم محدد بالـ ID من القسم التالي، دون تغيير الموجة العامة لباقي المستخدمين.</p>
      <AssetPicker includeAll assets={p.assets} section="general" value={assetId || null} onChange={id => void update('voice_wave', { asset_id: id ?? null })} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم الموجة"><Input type="number" min=".5" max="2.5" step=".1" className={fieldClass} defaultValue={String(wave['size'] ?? 1)} onBlur={e => void update('voice_wave', { size: Math.max(.5, Math.min(2.5, Number(e.target.value) || 1)) })} /></Field>
        <Field label="عرض الموجة بالبكسل"><Input type="number" min="24" max="120" step="2" className={fieldClass} defaultValue={String(wave['width'] ?? 42)} onBlur={e => void update('voice_wave', { width: Math.max(24, Math.min(120, Number(e.target.value) || 42)) })} /></Field>
        <Field label="سرعة الحركة"><Input type="number" min=".25" max="3" step=".1" className={fieldClass} defaultValue={String(wave['speed'] ?? 1)} onBlur={e => void update('voice_wave', { speed: Math.max(.25, Math.min(3, Number(e.target.value) || 1)) })} /></Field>
      </div>
      <p className="mt-1 text-[10.5px] text-muted-foreground">السرعة 1 = طبيعية، أعلى = أسرع، أقل = أبطأ. الحجم يضبط التكبير، والعرض يضبط مساحة الأصل حول صورة المتحدث.</p>
    </Block>
    <Block title="تخصيص موجة لمستخدم محدد">
      <p className="text-[11px] leading-relaxed text-muted-foreground">اكتب ID المستخدم واختر موجة خاصة به. تظهر الموجة المخصصة لهذا المستخدم فقط عند حديثه؛ وتبقى الموجة العامة لبقية المستخدمين. اترك الاختيار فارغاً لإزالة التخصيص.</p>
      <UserPick uid={targetUid} setUid={setTargetUid} profiles={p.d.profiles} label="ID المستخدم" />
      {targetUid && findProfile(p.d.profiles, targetUid) && <AssetPicker includeAll assets={p.assets} section="general" value={userAssetId || null} onChange={saveUserWave} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} />}
      {targetUid && !findProfile(p.d.profiles, targetUid) && <p className="text-[11px] font-bold text-destructive">أدخل ID صحيحاً لمستخدم موجود.</p>}
      {targetUid && userAssetId && <div className="flex items-center justify-between gap-2"><p className="text-[10.5px] text-primary">تم تعيين موجة خاصة لهذا المستخدم.</p><Button size="sm" variant="outline" onClick={() => saveUserWave(null)}>إزالة التخصيص</Button></div>}
    </Block>
  </>;
}

function ProfileCardSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('user_profile_cards');
  const byUser = obj(cfg['by_user']);
  const [targetUid, setTargetUid] = useState('');
  const assetId = targetUid ? String(byUser[targetUid] ?? '') : '';
  const saveCard = (id: string | null) => {
    if (!targetUid || !findProfile(p.d.profiles, targetUid)) return;
    const next = { ...obj(read('user_profile_cards')['by_user']) };
    if (id) next[targetUid] = id;
    else delete next[targetUid];
    void update('user_profile_cards', { by_user: next });
  };
  return <Block title="بطاقة ملف تعريف المستخدم">
    <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">هذا الأصل يستبدل مظهر بطاقة الملف الشخصي بالكامل داخل نفس المساحة والمقاس الحاليين، وتظل صورة المستخدم واسمه وبياناته وأزراره في أماكنها فوق الأصل. عند إزالة الأصل يعود التصميم الافتراضي للبطاقة.</p>
    <UserPick uid={targetUid} setUid={setTargetUid} profiles={p.d.profiles} label="ID المستخدم" />
    {targetUid && findProfile(p.d.profiles, targetUid) && <AssetPicker assets={p.assets} section="profile_card" value={assetId || null} onChange={saveCard} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} />}
    {targetUid && !findProfile(p.d.profiles, targetUid) && <p className="text-[11px] font-bold text-destructive">أدخل ID صحيحاً لمستخدم موجود.</p>}
    {targetUid && assetId && <div className="flex items-center justify-between gap-2"><p className="text-[10.5px] text-primary">تم تعيين أصل بطاقة الملف الشخصي بالكامل لهذا المستخدم.</p><Button size="sm" variant="outline" onClick={() => saveCard(null)}>إزالة التخصيص</Button></div>}
  </Block>;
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
  const setGiftDisplay = (patch: Record<string, Json>) => void update('gift_display', patch);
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
    <Block title="إعدادات الهدايا العادية">
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم عرض الهدية">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_scale'] ?? 1)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) setGiftDisplay({ gift_scale: value }); }} />
        </Field>
        <Field label="مدة عرض الهدية بالمللي ثانية (0 = مدة الأصل)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_duration_ms'] ?? 0)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 0) setGiftDisplay({ gift_duration_ms: value }); }} />
        </Field>
        <Field label="مضاعف مدة تكرار الهدية العادية × (1 أصلية، 2 ضعف، 3 ثلاثة أضعاف)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_repeat_multiplier'] ?? 1)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) setGiftDisplay({ gift_repeat_multiplier: value }); }} />
        </Field>
        <Field label="مدة التصغير ونسخ الهدية (ms)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_shrink_ms'] ?? 2000)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 0) setGiftDisplay({ gift_shrink_ms: value }); }} />
        </Field>
        <Field label="مدة التوزيع إلى صور المستلمين (ms)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_fly_ms'] ?? 2500)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 0) setGiftDisplay({ gift_fly_ms: value }); }} />
        </Field>
        <Field label="مدة ظهور الهدية فوق صورة المستلم (ms)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_avatar_ms'] ?? 2000)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 0) setGiftDisplay({ gift_avatar_ms: value }); }} />
        </Field>
        <Field label="سرعة تشغيل ملف الهدية">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['gift_speed'] ?? 1)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) setGiftDisplay({ gift_speed: value }); }} />
        </Field>
      </div>
      <p className="text-[10.5px] text-muted-foreground">تتكرر الهدية تلقائيًا دون فواصل طوال المدة المحددة. اجعل المدة 1000 والمضاعف 60 لعرضها دقيقة كاملة، ويمكن إدخال قيم عشرية مثل 50.57.</p>
    </Block>
    <Block title="حجم نسخة فيديو الهدية على صورة المستلم">
      <p className="mb-2 text-[11px] text-muted-foreground">فيديو الهدية لا يفتح على كامل الشاشة ولا يعرض زر إغلاق. يظهر الشريط المستقل داخل الغرفة، وتتحرك نسخة صغيرة من الهدية إلى صورة كل مستلم ثم تختفي بعد ثانية واحدة.</p>
      <Field label="حجم نسخة الهدية فوق صورة المستلم (×)">
        <Input type="number" min=".25" max="1.25" step=".05" className={fieldClass} defaultValue={String(giftDisplay['video_gift_avatar_scale'] ?? .55)}
          onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= .25 && value <= 1.25) setGiftDisplay({ video_gift_avatar_scale: value }); else e.target.value = String(giftDisplay['video_gift_avatar_scale'] ?? .55); }} />
      </Field>
    </Block>
    <Block title="أشرطة هدايا الفيديو المستقلة داخل الغرفة">
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">هذه أشرطة جديدة مستقلة تمامًا عن أشرطة الحظ والفخامة والبوق واللعبة القديمة. يظهر شريط الفيديو في الغرفة التي أُرسلت فيها الهدية فقط، ويعرض المرسل والمستلمين وصورة الهدية وعدد الإرسال المتتابع. يمكن ضبط أصل وحجم ومدة ومكان كل قسم منفصلًا.</p>
      {([
        { key: 'static', title: 'شريط فيديو الهدايا الثابتة' },
        { key: 'animated', title: 'شريط فيديو الهدايا الفاخرة' },
        { key: 'lucky', title: 'شريط فيديو هدايا الحظ' },
      ] as const).map(section => {
        const prefix = `video_bar_${section.key}`;
        const selectedAssetId = String(giftDisplay[`${prefix}_asset_id`] ?? '');
        const selectedAsset = d.assets.find(asset => asset.id === selectedAssetId);
        return <div key={section.key} className="space-y-2 rounded-xl border border-border/70 p-2.5">
          <p className="text-[12px] font-black text-navy">{section.title}</p>
          <Field label="أصل خلفية الشريط">
            <AssetPicker includeAll assets={d.assets} section="general" value={selectedAssetId || null}
              onChange={id => setGiftDisplay({ [`${prefix}_asset_id`]: id ?? null })}
              userId={d.profile?.id ?? ''} onUploaded={refresh} />
          </Field>
          {selectedAsset && <div className="grid h-16 place-items-center overflow-hidden rounded-lg bg-muted p-1"><Media src={selectedAsset.url} mime={selectedAsset.mime || selectedAsset.mime_type} className="h-full w-full object-fill" /></div>}
          <div className="grid grid-cols-2 gap-2">
            <Field label="العرض بالبكسل">
              <Input type="number" min="180" max="520" className={fieldClass} defaultValue={String(giftDisplay[`${prefix}_width`] ?? 360)}
                onBlur={e => setGiftDisplay({ [`${prefix}_width`]: Math.max(180, Math.min(520, Number(e.target.value) || 360)) })} />
            </Field>
            <Field label="الارتفاع بالبكسل">
              <Input type="number" min="38" max="120" className={fieldClass} defaultValue={String(giftDisplay[`${prefix}_height`] ?? 58)}
                onBlur={e => setGiftDisplay({ [`${prefix}_height`]: Math.max(38, Math.min(120, Number(e.target.value) || 58)) })} />
            </Field>
            <Field label="مدة الشريط بالثواني">
              <Input type="number" min="1" max="30" step=".5" className={fieldClass} defaultValue={String(giftDisplay[`${prefix}_duration_seconds`] ?? 5)}
                onBlur={e => setGiftDisplay({ [`${prefix}_duration_seconds`]: Math.max(1, Math.min(30, Number(e.target.value) || 5)) })} />
            </Field>
            <Field label="الإزاحة من حافة الشاشة">
              <Input type="number" min="0" max="240" className={fieldClass} defaultValue={String(giftDisplay[`${prefix}_offset`] ?? 76)}
                onBlur={e => setGiftDisplay({ [`${prefix}_offset`]: Math.max(0, Math.min(240, Number(e.target.value) || 0)) })} />
            </Field>
            <Field label="المكان الرأسي">
              <select className={fieldClass} defaultValue={String(giftDisplay[`${prefix}_vertical`] ?? 'top')}
                onChange={e => setGiftDisplay({ [`${prefix}_vertical`]: e.target.value })}>
                <option value="top">أعلى الشاشة</option><option value="center">المنتصف</option><option value="bottom">أسفل الشاشة</option>
              </select>
            </Field>
            <Field label="المكان الأفقي">
              <select className={fieldClass} defaultValue={String(giftDisplay[`${prefix}_horizontal`] ?? 'center')}
                onChange={e => setGiftDisplay({ [`${prefix}_horizontal`]: e.target.value })}>
                <option value="right">يمين الشاشة</option><option value="center">المنتصف</option><option value="left">يسار الشاشة</option>
              </select>
            </Field>
          </div>
        </div>;
      })}
      <p className="text-[10.5px] text-muted-foreground">ترك أصل الخلفية فارغًا يستخدم تصميمًا افتراضيًا. لا تتغير الأشرطة القديمة ولا تُستبدل بهذه الأشرطة.</p>
    </Block>
    <Block title="إعدادات عرض الدخوليات">
      <div className="grid grid-cols-2 gap-2">
        <Field label="حجم عرض الدخولية">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['entry_scale'] ?? 1)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) setGiftDisplay({ entry_scale: value }); }} />
        </Field>
        <Field label="مدة عرض الدخولية بالمللي ثانية (0 = مدة الأصل)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['entry_duration_ms'] ?? 0)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 0) setGiftDisplay({ entry_duration_ms: value }); }} />
        </Field>
        <Field label="مضاعف مدة الدخولية × (1 أصلية، 2 ضعف، 3 ثلاثة أضعاف)">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['entry_repeat_multiplier'] ?? 1)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) setGiftDisplay({ entry_repeat_multiplier: value }); }} />
        </Field>
        <Field label="حجم عرض الإطارات">
          <Input type="number" step="any" className={fieldClass} defaultValue={String(giftDisplay['frame_scale'] ?? 1)}
            onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) setGiftDisplay({ frame_scale: value }); }} />
        </Field>
      </div>
      <Field label="طريقة عرض الدخولية">
        <select className={fieldClass} defaultValue={String(giftDisplay['fullscreen'] !== false)}
          onChange={e => setGiftDisplay({ fullscreen: e.target.value === 'true' })}>
          <option value="true">ملء مساحة الشاشة مع الحفاظ على النسبة</option>
          <option value="false">الحجم الطبيعي</option>
        </select>
      </Field>
      <p className="text-[10.5px] text-muted-foreground">مدة 0 تستخدم مدة الأصل المسجلة. عند تحديد مدة، يعاد تشغيل ملف الدخولية تلقائيًا دون فواصل حتى تنتهي المدة. كل الإعدادات تُحفظ في Supabase وتظهر دون تحديث التطبيق.</p>
    </Block>
    <Block title="خلفية زخرفية خلف رقم الـ ID">
      <p className="mb-2 text-[11px] text-muted-foreground">اختر صورة أو GIF من مكتبة الأصول لتظهر خلف رقم الـ ID في الملف الشخصي وبطاقات المستخدمين والغرف. لا تُضاف إلى الحقيبة ولا تُشترى بشكل منفصل.</p>
      <Field label="أصل خلفية الـ ID">
        <select className={fieldClass} value={String(read('special_id_frame')['asset_id'] ?? '')} onChange={e => void update('special_id_frame', { asset_id: e.target.value || null })}>
          <option value="">الخلفية الافتراضية</option>
          {d.assets.filter(a => /^(image\/|image\/gif)/i.test(a.mime || a.mime_type || '')).map(a => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}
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
            mime: asset?.mime || asset?.mime_type || null,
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

    <Block title="حجم وحركة الأصل + الاسم المزخرف">
      <Field label="اختيار الأصل"><select className={fieldClass} value={assetId} onChange={e => load(e.target.value)}><option value="">اختر أصلاً</option>{d.assets.map(a => <option key={a.id} value={a.id}>{a.section} · {a.name}</option>)}</select></Field>
      {selected && <div className="grid place-items-center rounded-xl bg-muted p-3"><Media
        src={selected.url}
        mime={selected.mime || selected.mime_type}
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
  // Keep an optimistic per-key snapshot so two quick asset selections cannot
  // each merge against the same stale d.settings value and overwrite one another.
  const latest = useRef<Record<string, Record<string, Json>>>({});
  useEffect(() => {
    for (const setting of d.settings) latest.current[setting.key] = obj(setting.value);
  }, [d.settings]);
  const read = (key: string) => latest.current[key] ?? obj(d.settings.find(s => s.key === key)?.value);
  const update = (key: string, patch: Record<string, Json>) => {
    const previous = read(key);
    const value = { ...previous, ...patch };
    latest.current[key] = value;
    return save(async () => {
      const result = await supabase.from('app_settings').upsert({ key, setting_key: key, value } as any);
      if (result.error && latest.current[key] === value) latest.current[key] = previous;
      return result;
    });
  };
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
      <AssetPicker includeAll assets={p.assets} section="splash" value={adId} onChange={id => void update('splash', id ? { asset_id: id } : { asset_id: null, enabled: false })} userId={p.d.profile?.id ?? ''} onUploaded={p.refresh} />
    </Block><Block title="وضع الصيانة"><div className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>إيقاف التطبيق للصيانة</span><Switch checked={read('maintenance')['enabled'] === true} onCheckedChange={enabled => void update('maintenance', { enabled })} /></div><Field label="رسالة الصيانة"><Input className={fieldClass} defaultValue={String(read('maintenance')['message'] ?? '')} onBlur={e => void update('maintenance', { message: e.target.value })} /></Field></Block>
    <Block title="التحديث الإجباري"><div className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>إجبار التحديث</span><Switch checked={updateCfg['forced'] === true} onCheckedChange={forced => void update('update', { forced })} /></div><Field label="أقل إصدار مسموح (مثال: 3 أو 3.0.1)" hint="يُقارن برقم الإصدار المثبت فعليًا على جهاز المستخدم، وليس برقم ثابت داخل التطبيق."><Input className={fieldClass} type="text" inputMode="decimal" placeholder="3 أو 3.0.1" value={minimum} onChange={e => setMinimum(e.target.value)} onBlur={e => saveMinimum(e.target.value)} /></Field><Field label="رابط تحميل التطبيق"><Input className={fieldClass} dir="ltr" type="url" placeholder="https://" value={updateUrl} onChange={e => setUpdateUrl(e.target.value)} onBlur={e => saveUrl(e.target.value)} /></Field></Block></>;
}
function Development(p: P) {
  const { read, update } = useSetting(p);
  return <Block title="تشغيل وإيقاف الميزات">{[{ k: 'gifts', n: 'الهدايا' }, { k: 'store', n: 'المتجر' }, { k: 'agency_requests', n: 'طلبات الوكالات' }].map(x => <div key={x.k} className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>{x.n}</span><Switch checked={read('features')[x.k] !== false} onCheckedChange={v => void update('features', { [x.k]: v })} /></div>)}</Block>;
}

function FarmWheelSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('farm_wheel_game');
  const winBarCfg = read('room_gift_bars');
  const winBarAssets = p.assets.filter((asset: any) => asset.is_active !== false && !!asset.url && (String(asset.mime || asset.mime_type || '').startsWith('image/') || String(asset.mime || asset.mime_type || '').startsWith('video/') || /svga/i.test(String(asset.mime || asset.mime_type || ''))));
  const [gameName, setGameName] = useState(String(cfg['name'] ?? 'عجلة المزرعة'));
  const [imageId, setImageId] = useState(String(cfg['image_asset_id'] ?? ''));
  const [form, setForm] = useState({ enabled: cfg['enabled'] !== false, bet_seconds: String(cfg['bet_seconds'] ?? 15), spin_seconds: String(cfg['spin_seconds'] ?? 3), mult_chicken: String(cfg['mult_chicken'] ?? 45), mult_octopus: String(cfg['mult_octopus'] ?? 25), mult_fish: String(cfg['mult_fish'] ?? 15), mult_meat: String(cfg['mult_meat'] ?? 10), mult_grapes: String(cfg['mult_grapes'] ?? 5), mult_lettuce: String(cfg['mult_lettuce'] ?? 5), mult_corn: String(cfg['mult_corn'] ?? 5), mult_strawberry: String(cfg['mult_strawberry'] ?? 5) });
  useEffect(() => {
    setGameName(String(cfg['name'] ?? 'عجلة المزرعة'));
    setImageId(String(cfg['image_asset_id'] ?? ''));
    setForm(current => ({ ...current, enabled: cfg['enabled'] !== false, bet_seconds: String(cfg['bet_seconds'] ?? 15), spin_seconds: String(cfg['spin_seconds'] ?? 3), mult_chicken: String(cfg['mult_chicken'] ?? 45), mult_octopus: String(cfg['mult_octopus'] ?? 25), mult_fish: String(cfg['mult_fish'] ?? 15), mult_meat: String(cfg['mult_meat'] ?? 10), mult_grapes: String(cfg['mult_grapes'] ?? 5), mult_lettuce: String(cfg['mult_lettuce'] ?? 5), mult_corn: String(cfg['mult_corn'] ?? 5), mult_strawberry: String(cfg['mult_strawberry'] ?? 5) }));
  }, [p.d.settings]);
  const imageAssets = p.assets.filter(asset => asset.is_active !== false && !!asset.url && /^image\//i.test(String(asset.mime || asset.mime_type || '')));
  const selectedImage = imageAssets.find(asset => asset.id === imageId);
  const saveAll = () => {
    const values: Record<string, Json> = { enabled: form.enabled, name: gameName.trim() || 'عجلة المزرعة', image_asset_id: imageId || null };
    for (const [key, raw] of Object.entries(form)) { if (key === 'enabled') continue; const n = Number(raw); if (!Number.isFinite(n) || n < 1 || n > 1000) { toast('المضاعفات يجب أن تكون بين 1 و1000'); return; } values[key] = n; }
    if (Number(form.bet_seconds) < 5 || Number(form.bet_seconds) > 60 || Number(form.spin_seconds) < 3 || Number(form.spin_seconds) > 30) { toast('مدة الجولة خارج الحدود'); return; }
    void update('farm_wheel_game', values);
  };
  const field = (key: keyof typeof form, label: string) => <Field label={label}><Input type='number' min={1} max={1000} className={fieldClass} value={String(form[key])} onChange={e => setForm(v => ({...v,[key]:e.target.value}))} /></Field>;
  return <><Block title='اسم وصورة عجلة المزرعة داخل الغرف'>
    <p className='mb-2 text-[11px] text-muted-foreground'>الصورة والاسم يظهران داخل بطاقة اللعبة في شريط ألعاب الغرفة، ويمكن تغييرهما من هنا دون تحديث التطبيق.</p>
    <p className='mb-2 text-[11px] text-muted-foreground'>احتمالات النتائج العادية: ×5 بنسبة 90%، ×10 بنسبة 7%، ×15 بنسبة 2.5%، ×25 بنسبة 0.5%. ×45 جائزة عشوائية واحدة كحد أقصى كل ساعة من الخادم، ولا تتكرر نفس النتيجة في جولتين متتاليتين للاعب.</p>
    <Field label='اسم اللعبة'><Input value={gameName} onChange={e => setGameName(e.target.value)} placeholder='عجلة المزرعة' /></Field>
    <Field label='صورة اللعبة من مكتبة الأصول'><select className={fieldClass} value={imageId} onChange={e => setImageId(e.target.value)}><option value=''>الصورة الأصلية للعبة</option>{imageAssets.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></Field>
    <div className='mx-auto flex w-40 flex-col items-center gap-2 rounded-2xl border border-amber-300/40 bg-slate-950 p-3'>
      <div className='grid aspect-square w-full place-items-center overflow-hidden rounded-xl bg-slate-800'>{selectedImage?.url ? <img src={selectedImage.url} alt={gameName} className='h-full w-full object-cover' /> : <span className='text-4xl'>🎡</span>}</div>
      <span className='max-w-full truncate text-xs font-black text-white'>{gameName || 'عجلة المزرعة'}</span>
    </div>
  </Block><Block title='إعدادات عجلة المزرعة — مستقلة عن روليت 77'>
    <div className='flex items-center justify-between text-[12.5px] font-bold text-navy'><span>تفعيل اللعبة والرهان</span><Switch checked={form.enabled} onCheckedChange={enabled => setForm(v => ({...v,enabled}))}/></div>
    <p className='text-[11px] text-muted-foreground'>تُحفظ هذه القيم في farm_wheel_game فقط ولا تغيّر إعدادات روليت 77. الاحتمالات العادية: ×5 بنسبة 80%، ×10 بنسبة 12%، ×15 بنسبة 6%، ×25 بنسبة 2%، أما ×45 فيظهر مرة عشوائية كل ساعة كحد أقصى.</p>
    <div className='grid grid-cols-2 gap-2'><Field label='مدة الرهان بالثواني'><Input type='number' min={5} max={60} className={fieldClass} value={form.bet_seconds} onChange={e=>setForm(v=>({...v,bet_seconds:e.target.value}))}/></Field><Field label='مدة دوران العجلة'><Input type='number' min={3} max={30} className={fieldClass} value={form.spin_seconds} onChange={e=>setForm(v=>({...v,spin_seconds:e.target.value}))}/></Field></div>
  </Block><Block title='مضاعفات عناصر العجلة'><div className='grid grid-cols-2 gap-2'>
    {field('mult_chicken','الدجاج')}{field('mult_octopus','الأخطبوط')}{field('mult_fish','السمك')}{field('mult_meat','اللحم')}{field('mult_grapes','العنب')}{field('mult_lettuce','الخس')}{field('mult_corn','الذرة')}{field('mult_strawberry','الفراولة')}
  </div><Button className='h-11 w-full font-black' disabled={p.busy} onClick={saveAll}>حفظ إعدادات عجلة المزرعة</Button></Block>
  <Block title='شريط مكاسب عجلة المزرعة في جميع الغرف'>
    <p className='text-[11px] text-muted-foreground'>شريط مستقل عن روليت 77. يظهر عند تسجيل مكسب حقيقي لعجلة المزرعة، في كل الغرف المفتوحة، ويستخدم الأصل الذي تختاره بالكامل كخلفية للشريط.</p>
    <div className='flex items-center justify-between text-[12px] font-bold text-navy'><span>تفعيل شريط مكاسب عجلة المزرعة</span><Switch checked={winBarCfg['farm_wheel_win_bar_enabled'] !== false} onCheckedChange={v => void update('room_gift_bars',{farm_wheel_win_bar_enabled:v})}/></div>
    <Field label='أصل الشريط الكامل من مكتبة الأصول'>
      <select className={fieldClass} value={String(winBarCfg['farm_wheel_win_bar_asset_id'] ?? '')} onChange={e => void update('room_gift_bars',{farm_wheel_win_bar_asset_id:e.target.value || null})}>
        <option value=''>التصميم الافتراضي</option>
        {winBarAssets.map((asset: any) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
      </select>
    </Field>
    {(() => { const selected = winBarAssets.find((asset: any) => asset.id === String(winBarCfg['farm_wheel_win_bar_asset_id'] ?? '')); return selected?.url ? <div className='mx-auto overflow-hidden rounded-xl border border-border' style={{width:'min(100%,360px)',height:Math.max(36,Math.min(160,Number(winBarCfg['farm_wheel_win_bar_height'] ?? 56)))}}><img src={selected.url} alt='معاينة شريط مكاسب عجلة المزرعة' className='h-full w-full object-fill'/></div> : null; })()}
    <div className='grid grid-cols-2 gap-2'>
      <Field label='عرض الشريط (px)'><Input type='number' min={180} max={520} className={fieldClass} defaultValue={String(winBarCfg['farm_wheel_win_bar_width'] ?? 360)} onBlur={e=>void update('room_gift_bars',{farm_wheel_win_bar_width:Math.max(180,Math.min(520,Number(e.target.value)||360))})}/></Field>
      <Field label='ارتفاع الشريط (px)'><Input type='number' min={36} max={160} className={fieldClass} defaultValue={String(winBarCfg['farm_wheel_win_bar_height'] ?? 56)} onBlur={e=>void update('room_gift_bars',{farm_wheel_win_bar_height:Math.max(36,Math.min(160,Number(e.target.value)||56))})}/></Field>
      <Field label='سرعة مرور الشريط (1 عادي)'><Input type='number' min={0.25} max={4} step={0.25} className={fieldClass} defaultValue={String(winBarCfg['farm_wheel_win_bar_speed'] ?? 1)} onBlur={e=>void update('room_gift_bars',{farm_wheel_win_bar_speed:Math.max(0.25,Math.min(4,Number(e.target.value)||1))})}/></Field>
      <Field label='مدة عرض الشريط بالثواني'><Input type='number' min={1} max={60} className={fieldClass} defaultValue={String(winBarCfg['farm_wheel_win_bar_duration_seconds'] ?? 5)} onBlur={e=>void update('room_gift_bars',{farm_wheel_win_bar_duration_seconds:Math.max(1,Math.min(60,Number(e.target.value)||5))})}/></Field>
      <Field label='أقل مبلغ مكسب يظهر'><Input type='number' min={1} max={1000000000000} step={1000} className={fieldClass} defaultValue={String(winBarCfg['farm_wheel_win_min_coins'] ?? 1)} onBlur={e=>void update('room_gift_bars',{farm_wheel_win_min_coins:Math.max(1,Math.min(1000000000000,Math.floor(Number(e.target.value)||1)))})}/></Field>
      <Field label='رقم بداية أول شريط'><Input type='number' min={1} max={999999999} className={fieldClass} defaultValue={String(winBarCfg['farm_wheel_win_bar_start_number'] ?? 1)} onBlur={e=>void update('room_gift_bars',{farm_wheel_win_bar_start_number:Math.max(1,Math.min(999999999,Math.floor(Number(e.target.value)||1)))})}/></Field>
    </div>
  </Block></>;
}
function RouletteSettings(p: P) {
  const { read, update } = useSetting(p);
  const cfg = read('roulette_game');
  const winBarCfg = read('room_gift_bars');
  const winBarAssets = p.assets.filter((asset: any) => String(asset.mime || asset.mime_type || '').startsWith('image/') || String(asset.mime || asset.mime_type || '').startsWith('video/') || /svga/i.test(String(asset.mime || asset.mime_type || '')));
  const [form, setForm] = useState({
    enabled: cfg['enabled'] !== false,
    bet_seconds: String(cfg['bet_seconds'] ?? 15),
    spin_seconds: String(cfg['spin_seconds'] ?? 4.5),
    chance_seven: String(cfg['chance_seven'] ?? 10),
    chance_melon: String(cfg['chance_melon'] ?? 45),
    chance_grape: String(cfg['chance_grape'] ?? 45),
    payout_seven: String(cfg['payout_seven'] ?? 8),
    payout_melon: String(cfg['payout_melon'] ?? 2),
    payout_grape: String(cfg['payout_grape'] ?? 2),
  });
  useEffect(() => {
    setForm({
      enabled: cfg['enabled'] !== false,
      bet_seconds: String(cfg['bet_seconds'] ?? 15),
      spin_seconds: String(cfg['spin_seconds'] ?? 4.5),
      chance_seven: String(cfg['chance_seven'] ?? 10),
      chance_melon: String(cfg['chance_melon'] ?? 45),
      chance_grape: String(cfg['chance_grape'] ?? 45),
      payout_seven: String(cfg['payout_seven'] ?? 8),
      payout_melon: String(cfg['payout_melon'] ?? 2),
      payout_grape: String(cfg['payout_grape'] ?? 2),
    });
  }, [cfg['enabled'], cfg['bet_seconds'], cfg['spin_seconds'], cfg['chance_seven'], cfg['chance_melon'], cfg['chance_grape'], cfg['payout_seven'], cfg['payout_melon'], cfg['payout_grape']]);
  const total = Number(form.chance_seven) + Number(form.chance_melon) + Number(form.chance_grape);
  const saveAll = () => {
    if (total !== 100) { toast('يجب أن يكون مجموع نسب النتائج 100٪'); return; }
    const numbers = ['bet_seconds','spin_seconds','chance_seven','chance_melon','chance_grape','payout_seven','payout_melon','payout_grape'] as const;
    const values: Record<string, Json> = { enabled: form.enabled };
    for (const key of numbers) {
      const value = Number(form[key]);
      if (!Number.isFinite(value)) { toast('تحقق من القيم المدخلة'); return; }
      values[key] = value;
    }
    if (Number(form.bet_seconds) < 5 || Number(form.bet_seconds) > 60 || Number(form.spin_seconds) < 6 || Number(form.spin_seconds) > 60 ||
        [form.payout_seven, form.payout_melon, form.payout_grape].some(x => Number(x) < 1 || Number(x) > 50) ||
        [form.chance_seven, form.chance_melon, form.chance_grape].some(x => Number(x) < 0 || Number(x) > 100)) {
      toast('القيم خارج الحدود المسموح بها'); return;
    }
    void update('roulette_game', values);
  };
  const field = (key: keyof typeof form, label: string, min: number, max: number, step = 1) =>
    <Field label={label}><Input type="number" min={min} max={max} step={step} className={fieldClass} value={String(form[key])} onChange={e => setForm(current => ({ ...current, [key]: e.target.value }))} /></Field>;
  return <>
    <Block title="تشغيل لعبة روليت 77">
      <div className="flex items-center justify-between text-[12.5px] font-bold text-navy"><span>السماح باللعب والرهان</span><Switch checked={form.enabled} onCheckedChange={enabled => setForm(current => ({ ...current, enabled }))} /></div>
      <p className="text-[11px] text-muted-foreground">الرصيد والرهانات والنتائج تُسجّل على خادم التطبيق ومحفظة المستخدم الحقيقية، وتظهر الجولة نفسها لكل اللاعبين.</p>
      <div className="grid grid-cols-2 gap-2">{field('bet_seconds','مدة الرهان بالثواني',5,60)}{field('spin_seconds','مدة دوران العجلة (6 إلى 60 ثانية)',6,60,.5)}</div>
    </Block>
    <Block title="نسب النتائج">
      <div className="grid grid-cols-3 gap-2">{field('chance_seven','77 ٪',0,100)}{field('chance_melon','بطيخ ٪',0,100)}{field('chance_grape','زيتون ٪',0,100)}</div>
      <p className={`text-[11px] font-bold ${total === 100 ? 'text-primary' : 'text-destructive'}`}>مجموع النسب: {Number.isFinite(total) ? total : 0}٪ — يجب أن يساوي 100٪.</p>
    </Block>
    <Block title="مضاعفات المكسب">
      <div className="grid grid-cols-3 gap-2">{field('payout_seven','مضاعف 77',1,50)}{field('payout_melon','مضاعف البطيخ',1,50)}{field('payout_grape','مضاعف الزيتون',1,50)}</div>
      <Button className="h-11 w-full font-black" disabled={p.busy || total !== 100} onClick={saveAll}>حفظ إعدادات اللعبة</Button>
    </Block>
     <Block title="صورة مكسب 77 داخل شريط الغرفة">
       <p className="mb-2 text-[11px] text-muted-foreground">اختر صورة نتيجة 77 لتظهر كصورة فعلية داخل شريط المكسب بدل رمز الرقم فقط.</p>
       <Field label="صورة نتيجة 77">
         <select className={fieldClass} value={String(cfg['seven_win_asset_id'] ?? '')} onChange={e => void update('roulette_game',{seven_win_asset_id:e.target.value || null})}>
           <option value="">استخدم صورة بطاقة روليت 77</option>
           {winBarAssets.filter((asset: any) => String(asset.mime || asset.mime_type || '').startsWith('image/')).map((asset: any) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
         </select>
       </Field>
       {(() => { const selected = p.assets.find((asset: any) => asset.id === String(cfg['seven_win_asset_id'] ?? '')); return selected?.url ? <div className="mx-auto grid h-20 w-20 place-items-center overflow-hidden rounded-xl bg-slate-950 p-1"><img src={selected.url} alt="نتيجة 77" className="h-full w-full object-contain" /></div> : null; })()}
     </Block>
     <Block title="شريط مكاسب الروليت في كل الغرف">
       <div className="flex items-center justify-between text-[12px] font-bold text-navy"><span>تفعيل شريط المكاسب</span><Switch checked={winBarCfg['roulette_win_bar_enabled'] !== false} onCheckedChange={v => void update('room_gift_bars',{roulette_win_bar_enabled:v})}/></div>
       <Field label="أصل شريط مكاسب اللعبة من Supabase">
         <select className={fieldClass} value={String(winBarCfg['roulette_win_bar_asset_id'] ?? '')} onChange={e => void update('room_gift_bars',{roulette_win_bar_asset_id:e.target.value || null})}>
           <option value="">استخدم تصميم الشريط الحالي</option>
           {winBarAssets.map((asset: any) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
         </select>
       </Field>
       <div className="grid grid-cols-2 gap-2">
         <Field label="عرض الشريط (px)"><Input type="number" min="180" max="520" step="10" className={fieldClass} defaultValue={String(winBarCfg['roulette_win_bar_width'] ?? 360)} onBlur={e => void update('room_gift_bars',{roulette_win_bar_width:Math.max(180,Math.min(520,Number(e.target.value)||360))})}/></Field>
         <Field label="ارتفاع الشريط (px)"><Input type="number" min="36" max="120" step="2" className={fieldClass} defaultValue={String(winBarCfg['roulette_win_bar_height'] ?? 48)} onBlur={e => void update('room_gift_bars',{roulette_win_bar_height:Math.max(36,Math.min(120,Number(e.target.value)||48))})}/></Field>
         <Field label="سرعة مرور الشريط" hint="1 = السرعة العادية، 2 = أسرع مرتين.">
           <Input type="number" min="0.25" max="4" step="0.25" className={fieldClass} defaultValue={String(winBarCfg['roulette_win_bar_speed'] ?? 1)} onBlur={e => void update('room_gift_bars',{roulette_win_bar_speed:Math.max(0.25,Math.min(4,Number(e.target.value)||1))})}/>
         </Field>
         <Field label="مدة عرض الشريط بالثواني" hint="يبدأ الحساب بعد تحميل أصل Supabase بالكامل.">
           <Input type="number" min="1" max="60" step="1" className={fieldClass} defaultValue={String(winBarCfg['roulette_win_bar_duration_seconds'] ?? 5)} onBlur={e => void update('room_gift_bars',{roulette_win_bar_duration_seconds:Math.max(1,Math.min(60,Number(e.target.value)||5))})}/>
         </Field>
         <Field label="رقم بداية مرور الشريط" hint="رقم تسلسلي يظهر على أول شريط ثم يزيد تلقائياً مع كل مكسب جديد.">
           <Input type="number" min="1" max="999999999" step="1" className={fieldClass} defaultValue={String(winBarCfg['roulette_win_bar_start_number'] ?? 1)} onBlur={e => void update('room_gift_bars',{roulette_win_bar_start_number:Math.max(1,Math.min(999999999,Math.floor(Number(e.target.value)||1)))})}/>
         </Field>
       </div>
       <Field label="أقل مبلغ ربح يظهر في الشريط" hint="أي مكسب أقل من هذا الرقم لن يظهر. الافتراضي 10 آلاف عملة.">
         <Input type="number" min="1" max="1000000000000" step="1000" className={fieldClass} defaultValue={String(winBarCfg['roulette_win_min_coins'] ?? 10000)} onBlur={e => void update('room_gift_bars',{roulette_win_min_coins:Math.max(1,Math.min(1000000000000,Math.floor(Number(e.target.value)||10000)))})}/>
       </Field>
       <p className="text-[10.5px] text-muted-foreground">يعرض صورة الفائز واسمه ومبلغ المكسب، ويختصر العملات تلقائيًا مثل 1K و1M و1B. يظهر الشريط في جميع الغرف المتصلة بنفس التصميم الحالي.</p>
     </Block>
  </>;
}

function Notify({ d, action, uid, setUid }: P) {
  const [kind, setKind] = useState<'notification' | 'official' | 'reward'>('official');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [coins, setCoins] = useState('');
  const user = findProfile(d.profiles, uid);
  const send = async () => { if (await action('notify', { ...(uid ? { uid } : {}), title, body, kind, ...(kind === 'reward' && Number(coins) > 0 ? { coins: Number(coins) } : {}) }, uid ? `تم الإرسال إلى ${user?.name ?? ''}` : 'تم الإرسال للجميع')) { setTitle(''); setBody(''); setCoins(''); } };
  return <><Block title="إرسال رسالة">
    <Field label="القسم الذي تظهر فيه عند المستخدم"><div className="grid grid-cols-3 gap-1.5">{kindNames.map(k => <button type="button" key={k.k} onClick={() => setKind(k.k)} className={`chip press justify-center ${kind === k.k ? 'chip-active' : ''}`}>{k.n}</button>)}</div></Field>
    <UserPick uid={uid} setUid={setUid} profiles={d.profiles} label="ID المستخدم · اتركه فارغاً للإرسال للجميع" />
    <Field label="العنوان"><Input className={fieldClass} maxLength={80} value={title} onChange={e => setTitle(e.target.value)} /></Field>
    <Field label="نص الرسالة"><textarea className={`${fieldClass} h-24 py-2`} maxLength={600} value={body} onChange={e => setBody(e.target.value)} /></Field>
    {kind === 'reward' && <Field label="عملات مع المكافأة (اختياري)" hint="تُضاف لرصيد المستخدم المحدد فقط."><Input type="number" min="0" inputMode="numeric" className={fieldClass} value={coins} onChange={e => setCoins(e.target.value)} /></Field>}
    <Button disabled={!title.trim() || !body.trim() || (!!uid && !user) || (Number(coins) > 0 && !user)} className="h-11 w-full font-black" onClick={() => void send()}>{uid ? `إرسال إلى ${user?.name ?? '…'}` : 'إرسال للجميع'}</Button></Block>
    <Block title="المرسلة سابقًا">{d.notifications.map(n => { const to = d.profiles.find(x => x.id === n.user_id); return <div key={n.id} className="border-b border-border/60 py-2 text-[11.5px] last:border-0"><div className="flex items-center gap-1.5"><span className="rounded-full bg-primary/10 px-1.5 text-[9.5px] font-bold text-primary">{kindNames.find(k => k.k === n.kind)?.n ?? 'رسمي'}</span><b className="min-w-0 flex-1 truncate text-navy">{n.title}</b></div><p className="mt-0.5 text-navy/80">{n.body}</p><p className="text-[10.5px] text-muted-foreground">{n.user_id ? `إلى ${to?.name ?? 'مستخدم'} · ID ${to?.uid ?? ''}` : 'للجميع'} · {when(n.created_at)}</p></div>; })}{!d.notifications.length && <Empty text="لا توجد رسائل مرسلة" />}</Block></>;
}
