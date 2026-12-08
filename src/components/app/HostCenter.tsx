import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useCloud } from './cloud';
import { SubHeader } from './AppShell';
import { icons } from './data';
import { canHost } from './control-rules';
import { fmtDur } from './centers';
import { toast } from './toast';

const fmt=(v:unknown)=>Number(v??0).toLocaleString('en');
const dateText=(v:string)=>v?new Date(v).toLocaleString('ar'):'—';
const pct=(v:number)=>Math.max(0,Math.min(100,v||0));
const field='h-11 w-full rounded-xl bg-secondary px-3 text-[12px] outline-none ring-1 ring-border focus:ring-primary';

export function HostCenter(){
  const cloud=useCloud();
  const qc=useQueryClient();
  const [tab,setTab]=useState('overview');
  const [tabOrder,setTabOrder]=useState<string[]>([]);
  const [draggingTab,setDraggingTab]=useState<string|null>(null);
  const [rankPeriod,setRankPeriod]=useState('month');
  const [rankAgencyOnly,setRankAgencyOnly]=useState(false);
  const [withdrawAmount,setWithdrawAmount]=useState('');
  const [withdrawMethod,setWithdrawMethod]=useState('');
  const [withdrawDetails,setWithdrawDetails]=useState<Record<string,string>>({});
  const [supportSubject,setSupportSubject]=useState('');
  const [supportMessage,setSupportMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [agencyImageUrl,setAgencyImageUrl]=useState('');
  const userId=cloud.data?.profile?.id;
  const allowed=canHost(cloud.data?.roles??[]);
  const query=useQuery({
    queryKey:['host-center',userId],
    enabled:!!userId&&allowed,
    staleTime:15000,
    refetchInterval:60000,
    queryFn:async()=>{
      const [snapshot,progress,activity,earnings,membership,claims,violations,notifications]=await Promise.all([
        (supabase as any).rpc('get_host_center_snapshot'),
        (supabase as any).rpc('get_host_target_progress'),
        (supabase as any).rpc('get_host_activity_summary'),
        (supabase as any).rpc('get_host_earnings_summary'),
        (supabase as any).rpc('get_host_membership_snapshot'),
        (supabase as any).from('host_reward_claims').select('*').eq('user_id',userId).order('created_at',{ascending:false}).limit(100),
        (supabase as any).from('host_violations').select('*').eq('user_id',userId).order('created_at',{ascending:false}).limit(50),
        (supabase as any).from('app_notifications').select('*').eq('user_id',userId).order('created_at',{ascending:false}).limit(100)
      ]);
      for(const r of [snapshot,progress,activity,earnings,membership,claims,violations,notifications])if(r.error)throw r.error;
      return {...(snapshot.data??{}),target_progress:progress.data??[],activity_summary:activity.data??{},earnings_summary:earnings.data??{},membership_snapshot:membership.data??{},reward_claims:claims.data??[],violations:violations.data??[],notifications:notifications.data??[]};
    }
  });
  const s:any=query.data??{};
  const rankingsQuery=useQuery({
    queryKey:['host-rankings',userId,rankPeriod,rankAgencyOnly],
    enabled:!!userId&&allowed&&tab==='ranking',
    staleTime:30000,
    queryFn:async()=>{const {data,error}=await (supabase as any).rpc('get_host_rankings',{p_period:rankPeriod,p_agency_only:rankAgencyOnly});if(error)throw error;return data??[];}
  });
  const profile:any=s.profile??cloud.data?.profile;
  const wallet:any=s.wallet??{};
  const agency:any=s.agency??null;
  const membership:any=s.membership_snapshot??{};
  const countryRaw=String(profile?.country??'').trim();
  const countryCode=({EGYPT:'EG','مصر':'EG',YEMEN:'YE','اليمن':'YE','SAUDI ARABIA':'SA','السعودية':'SA','UNITED ARAB EMIRATES':'AE','الإمارات':'AE'} as Record<string,string>)[countryRaw.toUpperCase()]??countryRaw.toUpperCase();
  const methods:any[]=(s.withdrawal_methods??[]).filter((m:any)=>(!wallet.currency_code||m.currency_code===wallet.currency_code)&&(!countryCode||!(m.countries??[]).length||m.countries.includes(countryCode)));
  const selectedMethod=methods.find((m:any)=>m.code===withdrawMethod)??methods[0];
  const tabs=(s.sections?.length?s.sections:[{section_key:'overview',title:'الرئيسية',sort_order:1},{section_key:'earnings',title:'أرباحي',sort_order:2},{section_key:'gifts',title:'الهدايا المستلمة',sort_order:3},{section_key:'targets',title:'التارجت والمهام',sort_order:4},{section_key:'activity',title:'سجل النشاط',sort_order:5},{section_key:'agency',title:'وكالتي',sort_order:6},{section_key:'withdrawals',title:'طلبات السحب',sort_order:7},{section_key:'notifications',title:'الإشعارات',sort_order:8},{section_key:'ranking',title:'ترتيب المضيفين',sort_order:9},{section_key:'events',title:'المسابقات والفعاليات',sort_order:10},{section_key:'support',title:'الدعم والسياسات',sort_order:11}])
    .filter((x:any)=>x.enabled!==false)
    .sort((a:any,b:any)=>a.sort_order-b.sort_order)
    .filter((x:any)=>['overview','earnings','gifts','targets','activity','agency','withdrawals','notifications','ranking','events','support'].includes(x.section_key));
  const activeTab=tabs.some((x:any)=>x.section_key===tab)?tab:(tabs[0]?.section_key??'overview');
  const activeSection=tabs.find((x:any)=>x.section_key===activeTab);
  const heroAsset=cloud.data?.assets?.find((a:any)=>a.id===activeSection?.config?.hero_asset_id)?.url||cloud.data?.assets?.find((a:any)=>a.asset_key==='host_center_header')?.url;
  const actionLabel=(key:string,fallback:string)=>tabs.find((x:any)=>x.section_key===key)?.config?.primary_action_label||fallback;
  const agencyImage=agencyImageUrl||(agency?.image_path?.startsWith('http')?agency.image_path:cloud.data?.assets?.find((a:any)=>a.path===agency?.image_path||a.id===agency?.logo_asset_id)?.url);
  useEffect(()=>{let live=true;if(!agency?.image_path||agency.image_path.startsWith('http')){setAgencyImageUrl('');return;}void supabase.storage.from('app-assets').createSignedUrl(agency.image_path,3600).then(({data,error}:any)=>{if(live)setAgencyImageUrl(error?'':data?.signedUrl??'');});return()=>{live=false;};},[agency?.image_path]);
  const membershipDays=membership.membership?.joined_at?Math.max(0,Math.floor((Date.now()-Date.parse(membership.membership.joined_at))/86400000)):0;
  const currentTarget=s.target??null;
  const currentProgress=(s.target_progress??[]).find((x:any)=>x.target_id===currentTarget?.id)||(s.target_progress??[])[0];
  const targetValue=Number(currentTarget?.target_points??currentProgress?.target_points??0);
  const progressValue=Number(currentProgress?.progress_points??currentProgress?.progress??currentProgress?.points??0);
  const targetPercent=pct(targetValue?progressValue*100/targetValue:Number(currentProgress?.percent??0));
  const targetLevels=Array.isArray(currentTarget?.reward_config)?[...currentTarget.reward_config].sort((a:any,b:any)=>Number(a.percent??a.target_percent??0)-Number(b.percent??b.target_percent??0)):Array.isArray(currentProgress?.reward_config)?[...currentProgress.reward_config].sort((a:any,b:any)=>Number(a.percent??a.target_percent??0)-Number(b.percent??b.target_percent??0)):[];
  const runAction=async(action:string,payload:any={},success='تم تنفيذ العملية')=>{
    setBusy(true);
    try{
      const {data,error}=await (supabase as any).rpc('host_center_action',{p_action:action,payload});
      if(error)throw error;
      toast.success(success);
      await Promise.all([query.refetch(),qc.invalidateQueries({queryKey:['cloud']})]);
      return data;
    }catch(e){toast(e instanceof Error?e.message:'تعذّر تنفيذ العملية');return null;}
    finally{setBusy(false);}
  };
  const requestWithdrawal=async()=>{
    const amount=Number(withdrawAmount);
    if(!Number.isFinite(amount)||amount<=0){toast('أدخل مبلغ سحب صحيح');return;}
    if(!selectedMethod){toast('لا توجد طريقة سحب مفعلة حالياً');return;}
    const missing=(selectedMethod.required_fields??[]).find((k:string)=>!String(withdrawDetails[k]??'').trim());
    if(missing){toast('أكمل البيانات المطلوبة: '+missing);return;}
    if(amount<Number(s.earnings_summary?.minimum_withdrawal??0)){toast('المبلغ أقل من الحد الأدنى للسحب');return;}
    if(amount>Number(wallet.withdrawable_balance??0)){toast('الرصيد القابل للسحب غير كافٍ');return;}
    const result=await runAction('request_withdrawal',{amount,payout_method:selectedMethod.code,payout_details:withdrawDetails},'تم إرسال طلب السحب للمراجعة');
    if(result){setWithdrawAmount('');setWithdrawDetails({});setTab('withdrawals');}
  };
  const submitSupport=async()=>{
    const result=await runAction('submit_support_ticket',{subject:supportSubject,message:supportMessage},'تم إرسال طلب الدعم');
    if(result){setSupportSubject('');setSupportMessage('');}
  };
  if(cloud.isPending)return <div className="min-h-screen"><SubHeader title="مركز المضيف"/><div className="p-6 text-center text-[12px] text-muted-foreground">جارٍ تحميل بيانات الحساب...</div></div>;
  if(!allowed)return <div className="min-h-screen"><SubHeader title="مركز المضيف"/><div className="surface m-4 p-4 text-center text-[12px]">مركز المضيف متاح للحسابات المعتمدة فقط.</div></div>;
  if(query.isPending)return <div className="min-h-screen"><SubHeader title="مركز المضيف"/><div className="p-6 text-center text-[12px] text-muted-foreground">جارٍ تحميل مركز المضيف...</div></div>;
  if(query.isError)return <div className="min-h-screen"><SubHeader title="مركز المضيف"/><div className="surface m-4 space-y-2 p-4 text-center text-[12px]"><p>{query.error instanceof Error?query.error.message:'تعذّر تحميل مركز المضيف'}</p><Button size="sm" onClick={()=>void query.refetch()}>إعادة المحاولة</Button></div></div>;
  return <div className="min-h-screen space-y-3 pb-8">
    <SubHeader title="مركز المضيف"/>
    <div className="vip-card mx-3 flex items-center gap-3 rounded-2xl p-4 text-primary-foreground">
      <img src={profile?.avatar_url||profile?.avatar||icons.host} alt="" className="h-12 w-12 rounded-full border-2 border-white/40 object-cover" onError={e=>{e.currentTarget.src=icons.host;}}/>
      <div className="min-w-0 flex-1"><b className="block truncate text-[16px]">{profile?.display_name||profile?.name||profile?.username||'المضيف'}</b><p className="mt-1 text-[10px] opacity-80">ID {profile?.special_id||profile?.uid||'—'} · حالة الحساب: {profile?.banned?'موقوف':'نشط'}</p></div>
      <span className="rounded-full bg-black/20 px-2 py-1 text-[9px]">مضيف معتمد</span>
    </div>
    <div className="mx-3 grid grid-cols-2 gap-2">
      <div className="surface p-3"><p className="text-[10px] text-muted-foreground">نقاط الهدايا المستلمة</p><b className="mt-1 block text-[18px]">{fmt(profile?.gift_received_points)}</b></div>
      <div className="surface p-3"><p className="text-[10px] text-muted-foreground">نقاط المكافآت</p><b className="mt-1 block text-[18px]">{fmt(profile?.host_reward_points)}</b></div>
      <div className="surface p-3"><p className="text-[10px] text-muted-foreground">الرصيد القابل للسحب</p><b className="mt-1 block text-[18px]">{fmt(wallet.withdrawable_balance)} {wallet.currency_code||'USD'}</b></div>
      <div className="surface p-3"><p className="text-[10px] text-muted-foreground">الرصيد المحجوز</p><b className="mt-1 block text-[18px]">{fmt(wallet.reserved_balance)} {wallet.currency_code||'USD'}</b></div>
    </div>
    <div className="flex gap-1.5 overflow-x-auto px-3 pb-1" dir="rtl">
      {[...tabs].sort((a:any,b:any)=>{const ai=tabOrder.indexOf(a.section_key),bi=tabOrder.indexOf(b.section_key);return (ai<0?999:ai)-(bi<0?999:bi);}).map((x:any)=>{const iconAsset=cloud.data?.assets?.find((a:any)=>a.id===x.config?.icon_asset_id);return <button key={x.section_key} draggable onDragStart={()=>setDraggingTab(x.section_key)} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(!draggingTab||draggingTab===x.section_key)return;setTabOrder(order=>{const current=order.length?tabs.map((t:any)=>t.section_key).sort((a:string,b:string)=>{const ai=order.indexOf(a),bi=order.indexOf(b);return (ai<0?999:ai)-(bi<0?999:bi);}):tabs.map((t:any)=>t.section_key);const from=current.indexOf(draggingTab),to=current.indexOf(x.section_key);current.splice(from,1);current.splice(to,0,draggingTab);return current;});setDraggingTab(null);}} onDragEnd={()=>setDraggingTab(null)} onClick={()=>setTab(x.section_key)} className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[9px] font-bold transition ${activeTab===x.section_key?'bg-primary text-primary-foreground':'bg-secondary text-foreground'} ${draggingTab===x.section_key?'opacity-40':''}`}>{iconAsset?.url&&<img src={iconAsset.url} alt="" className="h-4 w-4 object-contain" onError={e=>{e.currentTarget.style.display='none';}}/>}{x.title}</button>})}
    </div>
    {heroAsset&&<img src={heroAsset} alt="" className="mx-3 max-h-32 w-[calc(100%-1.5rem)] rounded-xl object-cover" onError={e=>{e.currentTarget.src=icons.host;}}/>}
    <div className="mx-3 space-y-2">
      {activeTab==='overview'&&<div className="space-y-2">
        <div className="surface space-y-2 p-3"><div className="flex justify-between text-[11px]"><b>التارجت الحالي</b><b>{targetPercent.toFixed(1)}%</b></div><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{width:`${targetPercent}%`}}/></div><p className="text-[10px] text-muted-foreground">{fmt(progressValue)} / {fmt(targetValue)} نقطة · {currentTarget?.period_start??''} — {currentTarget?.period_end??''}</p>{targetLevels.length>0&&<div className="space-y-1.5 border-t border-border/60 pt-2"><b className="text-[11px]">مستويات التارجت</b>{targetLevels.map((level:any,index:number)=>{const required=Math.max(1,Number(level.percent??level.target_percent??0));const achieved=targetPercent>=required;const requiredPoints=Math.ceil(targetValue*required/100);return <div key={level.level??index} className="rounded-lg bg-secondary/60 p-2"><div className="flex items-center justify-between gap-2 text-[10px]"><b>{level.title||`المستوى ${index+1}`}</b><span className={achieved?'text-primary':'text-muted-foreground'}>{achieved?'مكتمل':`يتطلب ${required}%`}</span></div><p className="mt-0.5 text-[9px] text-muted-foreground">المطلوب {fmt(requiredPoints)} نقطة · المكافأة {fmt(level.reward_points)} نقطة + {fmt(level.reward_coins)} عملة + {Number(level.reward_cash??0).toLocaleString('en')} {currentTarget?.currency_code||'USD'}</p></div>})}</div>}</div>
        <div className="grid grid-cols-3 gap-2">{[{n:'نشاط اليوم',v:fmtDur(s.activity_summary?.today_seconds)},{n:'نشاط الأسبوع',v:fmtDur(s.activity_summary?.week_seconds)},{n:'أيام هذا الشهر',v:fmt(s.activity_summary?.active_days_month)}].map(x=><div key={x.n} className="surface p-2 text-center"><b className="block text-[12px]">{x.v}</b><span className="text-[9px] text-muted-foreground">{x.n}</span></div>)}</div>
        <div className="surface p-3"><b className="text-[12px]">المهام النشطة</b>{(s.tasks??[]).slice(0,4).map((t:any)=><div key={t.id} className="mt-2 flex items-center justify-between border-t pt-2 text-[10px]"><span>{t.title}</span><b>{fmt(t.progress?.progress)} / {fmt(t.criteria?.target)} · {t.progress?.status??'لم تبدأ'}</b></div>)}{!(s.tasks??[]).length&&<p className="mt-2 text-[10px] text-muted-foreground">لا توجد مهام نشطة حالياً</p>}</div>
        <div className="surface p-3"><b className="text-[12px]">آخر الهدايا</b>{(s.gift_history??[]).slice(0,4).map((g:any)=><div key={g.id} className="flex items-center gap-2 border-t py-2"><span className="min-w-0 flex-1 text-[10px]">{g.gift_name||'هدية'} × {g.quantity??1} · من {g.sender_name||'مستخدم'}</span><b className="text-[10px] text-primary">+{fmt(g.points)}</b></div>)}</div>
        <div className="surface p-3"><b className="text-[12px]">دعوات الانضمام</b>{(s.invitations??[]).map((i:any)=><div key={i.id} className="mt-2 flex items-center justify-between border-t pt-2 text-[10px]"><span>{i.agency_name}</span><span className="flex gap-1"><Button size="sm" disabled={busy} onClick={()=>void runAction('respond_invitation',{id:i.id,decision:'accepted'},'تم قبول الدعوة')}>قبول</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void runAction('respond_invitation',{id:i.id,decision:'rejected'},'تم رفض الدعوة')}>رفض</Button></span></div>)}{!(s.invitations??[]).length&&<p className="mt-2 text-[10px] text-muted-foreground">لا توجد دعوات معلقة</p>}</div>
      </div>}
      {activeTab==='gifts'&&<div className="space-y-2">{(s.gift_history??[]).map((g:any)=>{const art=cloud.data?.assets?.find((a:any)=>a.id===g.gift_asset_id);return <div key={g.id} className="surface flex items-center gap-2 p-3"><img src={art?.url||icons.rewards} alt="" className="h-11 w-11 rounded-lg object-contain"/><img src={g.sender_avatar||icons.host} alt="" className="h-9 w-9 rounded-full object-cover"/><div className="min-w-0 flex-1"><b className="block text-[11px]">{g.gift_name||'هدية'} × {g.quantity??1}</b><span className="text-[10px] text-muted-foreground">من {g.sender_name||'مستخدم'} · ID {g.sender_uid||'—'}</span><p className="text-[9px] text-muted-foreground">{g.category} · نسبة {g.reward_percent}% · قيمة {fmt(g.base_value)} · {dateText(g.created_at)}</p></div><b className="text-[11px] text-primary">+{fmt(g.points)}</b></div>;})}{!(s.gift_history??[]).length&&<p className="surface p-4 text-center text-[11px] text-muted-foreground">لا توجد هدايا مسجلة</p>}</div>}
      {activeTab==='earnings'&&<div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">{[{n:'اليوم',v:s.earnings_summary?.today},{n:'هذا الأسبوع',v:s.earnings_summary?.week},{n:'هذا الشهر',v:s.earnings_summary?.month},{n:'الإجمالي',v:s.earnings_summary?.lifetime},{n:'معلق',v:s.earnings_summary?.pending},{n:'معتمد',v:s.earnings_summary?.approved},{n:'مدفوع',v:s.earnings_summary?.paid}].map(x=><div key={x.n} className="surface p-3 text-center"><b className="block text-[14px]">{Number(x.v??0).toLocaleString('en')} {s.earnings_summary?.currency_code||'USD'}</b><span className="text-[10px] text-muted-foreground">{x.n}</span></div>)}</div>
        <div className="surface p-3"><b className="text-[12px]">كشف الأرباح</b>{(s.earnings??[]).map((e:any)=><div key={e.id} className="flex items-center justify-between border-t py-2 text-[10px]"><span>{fmt(e.points)} نقطة · {dateText(e.created_at)}</span><b>{Number(e.currency_amount??0).toLocaleString('en')} {e.currency_code} · {e.status}</b></div>)}{!(s.earnings??[]).length&&<p className="mt-2 text-[10px] text-muted-foreground">لا توجد أرباح مسجلة بعد</p>}</div>
      </div>}
      {activeTab==='targets'&&<div className="space-y-2">
        {(s.target_progress??[]).map((t:any)=>{const progressPercent=pct(Number(t.percent??(t.target_points?Number(t.progress_points??0)*100/Number(t.target_points):0)));const levels=Array.isArray(t.reward_config)?[...t.reward_config].sort((a:any,b:any)=>Number(a.percent??a.target_percent??0)-Number(b.percent??b.target_percent??0)):[];return <div key={t.target_id||t.id} className="surface space-y-2 p-3"><div className="flex justify-between text-[11px]"><b>{t.title||t.scope_type||'التارجت'}</b><b>{progressPercent.toFixed(1)}%</b></div><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{width:`${progressPercent}%`}}/></div><p className="text-[10px] text-muted-foreground">{fmt(t.progress_points)} / {fmt(t.target_points)} نقطة · {t.period_start} — {t.period_end}</p>{levels.length>0&&<div className="space-y-2 border-t border-border/60 pt-2"><b className="text-[11px]">مراحل التارجت</b>{levels.map((level:any,index:number)=>{const required=Math.max(1,Number(level.percent??level.target_percent??0));const achieved=progressPercent>=required;return <div key={level.level??index} className="rounded-lg bg-secondary/60 p-2"><div className="flex items-center justify-between gap-2 text-[10px]"><span className="font-bold">{level.title||`المستوى ${index+1}`}</span><span className={achieved?'text-primary':'text-muted-foreground'}>{achieved?'مكتمل':`يتطلب ${required}%`}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-background"><div className="h-full bg-primary" style={{width:`${Math.min(100,progressPercent/required*100)}%`}}/></div><p className="mt-1 text-[9px] text-muted-foreground">المكافأة: {fmt(level.reward_points)} نقطة · {fmt(level.reward_coins)} عملة · {Number(level.reward_cash??0).toLocaleString('en')} {t.currency_code||'USD'}</p></div>})}</div>}</div>})}
        <div className="surface p-3"><b className="text-[12px]">المهام</b>{(s.tasks??[]).map((t:any)=><div key={t.id} className="border-t py-2 text-[10px]"><b>{t.title}</b><p className="text-muted-foreground">{fmt(t.progress?.progress)} / {fmt(t.criteria?.target)} · {t.progress?.status??'لم تبدأ'} · مكافأة {fmt(t.reward_points)} نقطة + {fmt(t.reward_coins)} عملة + {t.reward_cash??0} {t.currency_code}</p></div>)}</div>
        <div className="surface p-3"><b className="text-[12px]">المكافآت المستحقة</b>{(s.reward_claims??[]).map((r:any)=><div key={r.id} className="flex justify-between border-t py-2 text-[10px]"><span>{r.claim_type} · {fmt(r.reward_points)} نقطة · {fmt(r.reward_coins)} عملة · {r.reward_cash} {r.currency_code}</span><b>{r.status}</b></div>)}{!(s.reward_claims??[]).length&&<p className="mt-2 text-[10px] text-muted-foreground">لا توجد مكافآت مستحقة</p>}</div>
      </div>}
      {activeTab==='activity'&&<div className="space-y-2"><div className="grid grid-cols-2 gap-2">{[{n:'اليوم',v:s.activity_summary?.today_seconds},{n:'الأسبوع',v:s.activity_summary?.week_seconds},{n:'الشهر',v:s.activity_summary?.month_seconds},{n:'الإجمالي',v:s.activity_summary?.lifetime_seconds}].map(x=><div key={x.n} className="surface p-3 text-center"><b className="block text-[13px]">{fmtDur(x.v)}</b><span className="text-[10px] text-muted-foreground">{x.n}</span></div>)}</div><div className="surface p-3 text-[10px]">أيام النشاط هذا الشهر: {fmt(s.activity_summary?.active_days_month)} · إجمالي الأيام: {fmt(s.activity_summary?.active_days_lifetime)}</div>{(s.activity??[]).map((x:any)=><div key={x.id} className="surface p-3 text-[10px]"><b>{dateText(x.started_at)}</b><p className="text-muted-foreground">مدة البث: {fmtDur(x.ended_at?x.duration_seconds:Math.floor((Date.now()-Date.parse(x.started_at))/1000))} · أعلى حضور: {fmt(x.audience_peak)}</p></div>)}</div>}
      {activeTab==='agency'&&<div className="space-y-2">{agency?<div className="surface space-y-2 p-3"><div className="flex items-center gap-2">{agencyImage&&<img src={agencyImage} onError={e=>{e.currentTarget.src=icons.hostAgent;}} className="h-12 w-12 rounded-xl object-cover"/>}<b className="text-[13px]">{agency.name}</b></div><p className="text-[10px] text-muted-foreground">انضممت في {dateText(membership.membership?.joined_at)} · مدة العضوية {membershipDays} يوم · ترتيبك #{membership.agency_rank??'—'}</p><p className="text-[10px] text-muted-foreground">عدد المضيفين {fmt(membership.member_count)} · النشطون {fmt(membership.active_hosts)}</p><p className="text-[10px]">مدير الوكالة: {agency.owner?.display_name||agency.owner?.name||'—'}</p><p className="text-[10px] text-muted-foreground">التواصل: {agency.contact_phone||'—'}</p>{(membership.agency_hosts??[]).map((h:any)=><div key={h.id} className="flex items-center gap-2 border-t py-2 text-[10px]"><img src={h.avatar_url||icons.host} className="h-7 w-7 rounded-full object-cover"/><span className="min-w-0 flex-1">{h.name} · ID {h.special_id}</span><b>{fmt(h.gift_received_points)}</b></div>)}</div>:<div className="surface space-y-2 p-3"><b className="text-[12px]">استعراض الوكالات المتاحة</b>{(membership.available_agencies??[]).map((a:any)=>{const pending=(membership.join_requests??[]).some((r:any)=>r.agency_id===a.id&&r.status==='pending');return <div key={a.id} className="flex items-center gap-2 border-t py-2"><span className="min-w-0 flex-1 text-[10px]">{a.name} · {fmt(a.host_count)} مضيف</span><Button size="sm" disabled={busy||pending} onClick={()=>void (async()=>{const {error}=await (supabase as any).rpc('request_host_agency_join',{p_agency_id:a.id});if(error)toast(error.message);else{toast.success('تم إرسال طلب الانضمام');await query.refetch();}})()}>{pending?'قيد المراجعة':'طلب انضمام'}</Button></div>})}{(membership.join_requests??[]).map((r:any)=><p key={r.id} className="text-[10px] text-muted-foreground">{r.agency_name} · {r.status}</p>)}</div>}
        {(s.invitations??[]).map((i:any)=><div key={i.id} className="surface flex items-center justify-between p-3 text-[10px]"><span>دعوة من {i.agency_name}</span><span className="flex gap-1"><Button size="sm" disabled={busy} onClick={()=>void runAction('respond_invitation',{id:i.id,decision:'accepted'},'تم قبول الدعوة')}>قبول</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void runAction('respond_invitation',{id:i.id,decision:'rejected'},'تم رفض الدعوة')}>رفض</Button></span></div>)}
      </div>}
      {activeTab==='withdrawals'&&<div className="space-y-2">
        <div className="surface space-y-2 p-3"><b className="text-[12px]">طلب سحب جديد</b><p className="text-[10px] text-muted-foreground">الحد الأدنى {fmt(s.earnings_summary?.minimum_withdrawal)} {s.earnings_summary?.currency_code||'USD'} · رسوم السحب {s.earnings_summary?.withdrawal_fee_percent??0}% · مدة التسوية {s.earnings_summary?.settlement_days??0} يوم</p><p className="text-[10px] text-muted-foreground">الرصيد المتاح: {fmt(wallet.withdrawable_balance)} {wallet.currency_code||'USD'}</p><Input className={field} type="number" min="0" placeholder="المبلغ المطلوب" value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/><select className={field} value={withdrawMethod||selectedMethod?.code||''} onChange={e=>{setWithdrawMethod(e.target.value);setWithdrawDetails({});}}><option value="">اختر طريقة السحب</option>{methods.map((m:any)=><option key={m.id} value={m.code}>{m.name} · {m.currency_code}</option>)}</select>{selectedMethod&&<><p className="text-[10px] text-muted-foreground">{selectedMethod.instructions}</p>{(selectedMethod.required_fields??[]).map((k:string)=><label key={k} className="block text-[10px] text-muted-foreground">{k}<Input className={field} value={withdrawDetails[k]??''} onChange={e=>setWithdrawDetails(p=>({...p,[k]:e.target.value}))}/></label>)}</>}<Button className="w-full" disabled={busy||!withdrawAmount||!selectedMethod} onClick={()=>void requestWithdrawal()}>{actionLabel('withdrawals','إرسال طلب السحب')}</Button></div>
        <div className="surface p-3"><b className="text-[12px]">سجل طلبات السحب</b>{(s.withdrawals??[]).map((w:any)=><div key={w.id} className="flex items-center justify-between border-t py-2 text-[10px]"><span>{Number(w.requested_amount).toLocaleString('en')} {w.currency_code} · صافي {w.net_amount}</span><span className="text-left"><b>{w.status}</b><small className="block text-muted-foreground">{dateText(w.created_at)}</small>{w.admin_note&&<small className="block text-destructive">{w.admin_note}</small>}</span></div>)}{!(s.withdrawals??[]).length&&<p className="mt-2 text-[10px] text-muted-foreground">لا توجد طلبات سحب</p>}</div>
      </div>}
      {activeTab==='notifications'&&<div className="surface divide-y">{(s.notifications??[]).map((n:any)=><div key={n.id} className="p-3 text-[10px]"><b>{n.title}</b><p className="text-muted-foreground">{n.body}</p><small className="text-muted-foreground">{dateText(n.created_at)}</small></div>)}{!(s.notifications??[]).length&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا توجد إشعارات</p>}</div>}
      {activeTab==='ranking'&&<div className="space-y-2"><div className="flex gap-1 overflow-x-auto">{[['day','اليوم'],['week','الأسبوع'],['month','الشهر'],['all','الكل']].map(([v,l])=><button key={v} onClick={()=>setRankPeriod(v)} className={`shrink-0 rounded-full px-3 py-2 text-[10px] ${rankPeriod===v?'bg-primary text-primary-foreground':'bg-secondary'}`}>{l}</button>)}</div><label className="flex items-center gap-2 text-[10px]"><input type="checkbox" checked={rankAgencyOnly} onChange={e=>setRankAgencyOnly(e.target.checked)}/> ترتيب وكالتي فقط</label><div className="surface divide-y">{(rankingsQuery.data??[]).map((r:any)=><div key={r.id} className="flex items-center gap-2 p-2.5 text-[10px]"><b className="w-8">#{r.rank}</b><span className="min-w-0 flex-1">{r.display_name||r.name} · ID {r.special_id}</span><b>{fmt(r.points)} نقطة</b></div>)}</div></div>}
      {activeTab==='events'&&<div className="space-y-2">{(s.events??[]).map((e:any)=><div key={e.id} className="surface space-y-2 p-3"><b className="text-[12px]">{e.title}</b><p className="text-[10px] text-muted-foreground">{e.description}</p><p className="text-[9px] text-muted-foreground">{dateText(e.starts_at)} — {dateText(e.ends_at)}</p><Button size="sm" disabled={busy} onClick={()=>void runAction('join_event',{event_id:e.id},'تم تسجيل مشاركتك')}>{actionLabel('events','انضم للفعالية')}</Button></div>)}{!(s.events??[]).length&&<p className="surface p-4 text-center text-[11px] text-muted-foreground">لا توجد فعاليات حالياً</p>}</div>}
      {activeTab==='support'&&<div className="space-y-2">
        <div className="surface p-3"><b className="text-[12px]">سجل المخالفات والسياسات</b>{(s.violations??[]).map((v:any)=><div key={v.id} className="border-t py-2 text-[10px]"><b>{v.category} · {v.severity}</b><p className="text-muted-foreground">{v.details}</p><small className="text-muted-foreground">{v.status} · {dateText(v.created_at)}</small></div>)}{!(s.violations??[]).length&&<p className="mt-2 text-[10px] text-muted-foreground">لا توجد مخالفات مسجلة</p>}<p className="mt-2 text-[10px] text-muted-foreground">نقاط الهدايا تختلف عن رصيد العملات والأرباح المالية. لا يتم اعتماد الأرباح أو السحب إلا وفق السياسة المعلنة ومراجعة الإدارة.</p></div>
        <div className="surface space-y-2 p-3"><b className="text-[12px]">تواصل مع الدعم</b><Input className={field} placeholder="عنوان الطلب" value={supportSubject} onChange={e=>setSupportSubject(e.target.value)}/><textarea className="min-h-24 w-full rounded-xl bg-secondary p-3 text-[11px] outline-none ring-1 ring-border" placeholder="اكتب تفاصيل المشكلة أو الاستفسار" value={supportMessage} onChange={e=>setSupportMessage(e.target.value)}/><Button className="w-full" disabled={busy||supportSubject.trim().length<3||supportMessage.trim().length<5} onClick={()=>void submitSupport()}>{actionLabel('support','إرسال للدعم')}</Button></div>
        <div className="surface p-3"><b className="text-[12px]">طلبات الدعم السابقة</b>{(s.support??[]).map((t:any)=><div key={t.id} className="border-t py-2 text-[10px]"><b>{t.subject}</b><p>{t.message}</p><p className="text-muted-foreground">{t.status} · {t.admin_reply||'بانتظار الرد'}</p></div>)}</div>
      </div>}
    </div>
  </div>;
}
