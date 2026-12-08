import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCloud, useCloudActions } from './cloud';
import { SubHeader, Coin } from './AppShell';
import { icons } from './data';
import { canRecharge, canHost, canCreateAgency } from './control-rules';
import { fmtDur } from './centers';
import { toast } from './toast';
const input='h-11 rounded-xl bg-secondary text-[13px]';
export function AgencyCenter({mode}:{mode:'agent'|'bd'|'host'|'recharge'}) {
  const {data,isPending,isError,refetch}=useCloud();
  const act=useCloudActions();
  const qc=useQueryClient();
  const [uid,setUid]=useState('');
  const [name,setName]=useState('');
  const [slogan,setSlogan]=useState('');
  const [image,setImage]=useState('');
  const [amount,setAmount]=useState('10000');
  const [busy,setBusy]=useState(false);
  const [agencyImageUrl,setAgencyImageUrl]=useState('');
  const title=mode==='agent'?'وكيل المضيفين':mode==='bd'?'مركز BD':mode==='host'?'مركز المضيف':'وكيل الشحن';
  const ag=data?.agencies.find(a=>a.owner_id===data.profile?.id);
  const agencyHosts=data?.hosts.filter(h=>h.agency_id===ag?.id) ?? [];
  const hostProfiles=agencyHosts.map(h=>data?.profiles.find(p=>p.id===h.user_id)).filter((p):p is NonNullable<typeof p>=>!!p);
  const agencySummary=(data?.agencyRankings??[]).find(a=>a.agency_id===ag?.id);
  const totalDiamonds=Number(agencySummary?.total_diamonds??hostProfiles.reduce((sum,p)=>sum+Number(p.diamonds||0),0));
  const agencyLevel=Number(agencySummary?.agency_level||Math.max(1,Math.floor(totalDiamonds/100000)+1));
  const agencyRank=Number(agencySummary?.agency_rank||0);
  const agencyPosition=agencySummary;

  const allowed=mode==='agent'?data?.roles.includes('host_agent'):mode==='bd'?canCreateAgency(data?.roles??[]):mode==='host'?canHost(data?.roles??[]):canRecharge(data?.roles??[]);
  const perform=async(action:string,payload:Record<string,string|number>)=>{setBusy(true);await act(action,payload);setBusy(false);};
  useEffect(()=>{let live=true;if(!ag?.image_path){setAgencyImageUrl('');return;}void supabase.storage.from('app-assets').createSignedUrl(ag.image_path,3600).then(({data,error})=>{if(live)setAgencyImageUrl(error?'':data?.signedUrl??'');});return()=>{live=false;};},[ag?.image_path]);
  const upload=async(file:File)=>{
    if(!data?.profile)return;
    setBusy(true);
    try{const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path=`agency/${data.profile.id}/${crypto.randomUUID()}.${ext}`;const {error}=await supabase.storage.from('app-assets').upload(path,file,{contentType:file.type,upsert:false});if(error)throw new Error(error.message);setImage(path);const signed=await supabase.storage.from('app-assets').createSignedUrl(path,3600);if(!signed.error&&signed.data?.signedUrl)setAgencyImageUrl(signed.data.signedUrl);toast.success('تم رفع صورة الوكالة');}catch(e){toast(e instanceof Error?e.message:'تعذّر الرفع');}finally{setBusy(false);}
  };
  const hostIds=agencyHosts.map(h=>h.user_id);
  const invitationsQuery=useQuery({queryKey:['agency-invitations',ag?.id],enabled:mode==='agent'&&!!ag?.id,queryFn:async()=>{
    const {data,error}=await (supabase as any).from('agency_invitations').select('*').eq('agency_id',ag!.id).order('created_at',{ascending:false}).limit(100);
    if(error)throw error;return data??[];
  }});
  const rechargeAgentQuery=useQuery({queryKey:['my-recharge-agent',data?.profile?.id],enabled:mode==='recharge'&&!!data?.profile?.id,queryFn:async()=>{
    const [agent,transactions]=await Promise.all([
      (supabase as any).rpc('get_my_recharge_agent'),
      (supabase as any).from('recharge_agent_transactions').select('*').order('created_at',{ascending:false}).limit(100)
    ]);
    if(agent.error)throw agent.error;if(transactions.error)throw transactions.error;
    return {agent:agent.data,transactions:transactions.data??[]};
  }});
  const target=data?.profiles.find(p=>String(p.uid)===uid||p.special_id===uid);
  return <div className="pb-6"><SubHeader title={title}/><div className="space-y-4 px-3.5">
    <div className="vip-card flex items-center gap-3 rounded-xl p-4 text-primary-foreground"><img src={mode==='recharge'?icons.recharge:mode==='bd'?icons.bd:icons.hostAgent} alt="" className="h-16 w-16 object-contain"/><div><h2 className="text-[19px] font-black">{mode==='agent'&&ag?.name?ag.name:title}</h2><p className="mt-1 text-[11px]">{allowed?'مفعّل':'غير مفعّل'}</p></div></div>
    {isPending&&<p className="text-center text-[12px]">جارٍ التحميل</p>}
    {isError&&<Button variant="outline" onClick={()=>void refetch()}>إعادة المحاولة</Button>}
    {!allowed&&!isPending&&<div className="space-y-3 text-center"><p className="text-[13px] text-muted-foreground">{mode==='agent'?'طلب فتح وكالة مضيفين من الإدارة':'هذا المركز يحتاج تفعيلًا من المسؤول'}</p>{mode==='agent'&&<Button className="w-full" disabled={busy||ag?.status==='pending'} onClick={async()=>{setBusy(true);try{const {error}=await supabase.rpc('request_host_agency');if(error)throw error;await qc.invalidateQueries({queryKey:['cloud']});toast.success('تم إرسال طلب الوكالة للإدارة');}catch(e){toast(e instanceof Error?e.message:'تعذّر إرسال طلب الوكالة');}finally{setBusy(false);}}}>{ag?.status==='pending'?'طلبك بانتظار موافقة الإدارة':'طلب فتح وكالة'}</Button>}</div>}
    {allowed&&mode==='agent'&&<>
      <section className="space-y-2 border-b pb-4"><h3 className="font-bold">بيانات الوكالة</h3>{(agencyImageUrl||ag?.image_path)&&<img src={agencyImageUrl} alt="صورة الوكالة" className="h-24 w-24 rounded-2xl object-cover"/>}<Input aria-label="اسم الوكالة" className={input} placeholder={ag?.name||'اسم الوكالة'} value={name} onChange={e=>setName(e.target.value)}/><Input aria-label="شعار الوكالة" className={input} placeholder={ag?.slogan||'شعار الوكالة'} value={slogan} onChange={e=>setSlogan(e.target.value)}/><label className="block text-[12px]">صورة الوكالة<input disabled={busy} type="file" accept="image/webp,image/png,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}} className="mt-2 block w-full text-[11px]"/></label><Button className="w-full" disabled={busy||!(name.trim()||ag?.name)} onClick={()=>void perform('agency_edit',{name:name||ag?.name||'',slogan:slogan||ag?.slogan||'',image_path:image||ag?.image_path||''})}>حفظ بيانات الوكالة</Button></section>
      <section className="space-y-2"><h3 className="font-bold">دعوة مضيف بالـ ID</h3><Input className={input} placeholder="ID المضيف" inputMode="numeric" value={uid} onChange={e=>setUid(e.target.value)}/>{target&&<p className="text-[12px] font-bold">{target.name} · ID {target.special_id??target.uid}</p>}<Button className="w-full" disabled={busy||!target} onClick={async()=>{setBusy(true);try{const {error}=await (supabase as any).rpc('host_center_action',{p_action:'invite_host',payload:{uid}});if(error)throw error;setUid('');await invitationsQuery.refetch();toast.success('تم إرسال دعوة الانضمام للمستخدم');}catch(e){toast(e instanceof Error?e.message:'تعذّر إرسال الدعوة');}finally{setBusy(false);}}}>إرسال دعوة الانضمام</Button><p className="text-[10px] text-muted-foreground">لا يصبح المستخدم مضيفاً في وكالتك إلا بعد قبوله الدعوة من مركز المضيف.</p></section>
      <section className="space-y-2"><h3 className="font-bold">دعوات الوكالة</h3>{(invitationsQuery.data??[]).map((inv:any)=>{const p=data?.profiles.find(x=>x.id===inv.invited_user_id);return <div key={inv.id} className="surface flex items-center gap-2 p-2.5"><div className="min-w-0 flex-1"><b className="block truncate text-[12px]">{p?.name??'مستخدم'}</b><span className="text-[10px] text-muted-foreground">{p?.special_id??p?.uid??''} · {inv.status}</span></div>{inv.status==='pending'&&<Button size="sm" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{const {error}=await (supabase as any).rpc('host_center_action',{p_action:'cancel_invitation',payload:{id:inv.id}});if(error)throw error;await invitationsQuery.refetch();toast.success('تم إلغاء الدعوة');}catch(e){toast(e instanceof Error?e.message:'تعذّر إلغاء الدعوة');}finally{setBusy(false);}}}>إلغاء</Button>}</div>;})}{!(invitationsQuery.data??[]).length&&<p className="text-[11px] text-muted-foreground">لا توجد دعوات بعد</p>}</section>
      <section className="space-y-2"><h3 className="font-bold">إحصائيات الوكالة</h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="surface p-3 text-center"><b className="text-lg">{hostProfiles.length}</b><p className="text-[10px] text-muted-foreground">عدد المضيفين</p></div><div className="surface p-3 text-center"><b className="text-lg">{totalDiamonds.toLocaleString('en')}</b><p className="text-[10px] text-muted-foreground">إجمالي الألماس</p></div><div className="surface p-3 text-center"><b className="text-lg">LV {agencyLevel}</b><p className="text-[10px] text-muted-foreground">مستوى الوكالة</p></div><div className="surface p-3 text-center"><b className="text-lg">#{agencyRank||'—'}</b><p className="text-[10px] text-muted-foreground">ترتيب الوكالة</p></div></div><p className="text-[10px] text-muted-foreground">يُحسب المستوى الحالي بمعدل مستوى لكل 100,000 ألماسة، والترتيب حسب إجمالي ألماس المضيفين.</p><div className="surface flex items-center justify-between p-3"><div><b className="text-[13px]">أداء الوكالة</b><p className="text-[10px] text-muted-foreground">إجمالي الألماس · {agencySummary?.host_count??hostProfiles.length} مضيف</p></div><b className="text-[15px]">#{agencyRank||'—'}</b></div><h3 className="pt-2 font-bold">المضيفون ({hostIds.length})</h3>{hostProfiles.map(p=><div key={p.id} className="surface flex items-center gap-3 p-3"><img src={p.avatar_url||p.avatar||icons.hostAgent} alt="" className="h-12 w-12 rounded-full object-cover"/><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><b className="truncate text-[13px]">{p.name}</b><span className="shrink-0 text-[10px]">ID {p.special_id ?? p.uid}</span></div><div className="mt-1 grid grid-cols-3 gap-1 text-center text-[10px]"><span>LV {p.level||1}</span><span>ألماس {Number(p.diamonds||0).toLocaleString('en')}</span><span>{p.last_app_at&&Date.now()-new Date(p.last_app_at).getTime()<90000?'متصل':'غير متصل'}</span></div><p className="mt-1 text-[10px] text-muted-foreground">نشاط {fmtDur(p.app_seconds)} · مايك {fmtDur(p.mic_seconds)} · هدايا {Number(p.gift_value||0).toLocaleString('en')}</p></div><Button size="sm" variant="outline" disabled={busy} onClick={()=>void perform('host_remove',{uid:String(p.uid)})}>إزالة</Button></div>)}</section>
    </>}
    {allowed&&mode==='bd'&&<><section className="space-y-2"><h3 className="font-bold">فتح وكالة مضيفين</h3><Input className={input} placeholder="ID الوكيل" value={uid} onChange={e=>setUid(e.target.value.replace(/\D/g,''))}/><Input className={input} placeholder="اسم الوكالة" value={name} onChange={e=>setName(e.target.value)}/><Button disabled={busy||!uid||!name.trim()} className="w-full" onClick={()=>void perform('create_agency',{uid,name})}>فتح الوكالة</Button></section>{data?.agencies.map(a=><div key={a.id} className="surface p-3"><b>{a.name}</b><p className="text-[11px] text-muted-foreground">{a.status==='approved'?'مفعّلة':'بانتظار المراجعة'}</p></div>)}</>}
    {allowed&&mode==='host'&&<HostCenter/>}
    {allowed&&mode==='recharge'&&<><div className="grid grid-cols-2 gap-2"><div className="surface p-3"><p className="text-[10px] text-muted-foreground">رصيد الشحن المتاح</p><Coin n={rechargeAgentQuery.data?.agent?.available_coins??0} className="text-[20px]"/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">عمولتك المتراكمة</p><Coin n={rechargeAgentQuery.data?.agent?.commission_balance_coins??0} className="text-[20px]"/></div></div><div className="surface p-3 text-[11px] text-muted-foreground">رقم الوكيل: {rechargeAgentQuery.data?.agent?.agent_number??'جارٍ التحقق'} · العمولة تُسجل تلقائياً لكل عملية ناجحة.</div><Input className={input} placeholder="ID المستخدم" dir="auto" value={uid} onChange={e=>setUid(e.target.value)}/>{target&&<p className="font-bold">{target.name} · ID {target.special_id ?? target.uid}</p>}<Input className={input} type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)} aria-label="عدد العملات"/><div className="grid grid-cols-4 gap-2">{[10000,50000,100000,500000].map(n=><Button key={n} size="sm" variant={Number(amount)===n?'default':'secondary'} onClick={()=>setAmount(String(n))}>{n/1000}K</Button>)}</div><Button disabled={busy||!target||Number(amount)<=0||Number(amount)>(rechargeAgentQuery.data?.agent?.available_coins??0)} className="w-full" onClick={async()=>{if(!window.confirm(`إرسال ${amount} عملة إلى ${target?.name}؟`))return;setBusy(true);try{const {error}=await (supabase as any).rpc('agent_recharge_user',{p_target_uid:uid,p_coins:Number(amount)});if(error)throw error;setUid('');toast.success('تم الشحن بنجاح وإضافة العمولة إلى حسابك');await Promise.all([rechargeAgentQuery.refetch(),qc.invalidateQueries({queryKey:['cloud']})]);}catch(e){toast(e instanceof Error?e.message:'تعذّر تنفيذ الشحن');}finally{setBusy(false);}}}>إرسال العملات</Button><section className="space-y-2"><h3 className="font-bold">سجل عمليات الوكيل</h3>{(rechargeAgentQuery.data?.transactions??[]).map((t:any)=><div key={t.id} className="surface flex justify-between p-3 text-[11px]"><span>{data?.profiles.find(p=>p.id===t.target_user_id)?.name??'مستخدم'}<p>{new Date(t.created_at).toLocaleString('ar')} · {t.reference_code}</p></span><span className="text-left"><Coin n={t.coins}/><small className="block text-muted-foreground">عمولة {t.commission_coins}</small></span></div>)}{!(rechargeAgentQuery.data?.transactions??[]).length&&<p className="text-[11px] text-muted-foreground">لا توجد عمليات حتى الآن</p>}</section></>}
  </div></div>;
}

const hostTabs:Record<string,string>={overview:'الرئيسية',earnings:'أرباحي',gifts:'الهدايا المستلمة',targets:'التارجت والمهام',activity:'سجل النشاط',agency:'وكالتي',withdrawals:'طلبات السحب',notifications:'الإشعارات',ranking:'ترتيب المضيفين',events:'المسابقات والفعاليات',support:'الدعم والسياسات'};
function HostCenter(){
  const {data:cloud}=useCloud();
  const qc=useQueryClient();
  const [tab,setTab]=useState('overview');
  const [busy,setBusy]=useState(false);
  const [withdrawAmount,setWithdrawAmount]=useState('');
  const [payoutMethod,setPayoutMethod]=useState('');
  const [payoutDetails,setPayoutDetails]=useState('');
  const [ticketTitle,setTicketTitle]=useState('');
  const [ticketBody,setTicketBody]=useState('');
  const [inviteBusy,setInviteBusy]=useState('');
  const query=useQuery({queryKey:['host-center',cloud?.profile?.id],enabled:!!cloud?.profile?.id,queryFn:async()=>{
    const [snapshot,progress]=await Promise.all([
      (supabase as any).rpc('get_host_center_snapshot'),
      (supabase as any).rpc('get_host_target_progress')
    ]);
    if(snapshot.error)throw snapshot.error;if(progress.error)throw progress.error;
    return {...(snapshot.data??{}),target_progress:progress.data??[]};
  },staleTime:15000,refetchOnWindowFocus:false});
  useEffect(()=>{
    const id=cloud?.profile?.id;if(!id)return;
    let channel=supabase.channel('host-center-live-'+id);
    const tables=['gift_reward_ledger','finance_earnings_ledger','finance_wallets','agency_invitations','host_targets','host_task_progress','host_activity_sessions','finance_withdrawal_requests','host_center_sections'];
    for(const table of tables)channel=channel.on('postgres_changes',{event:'*',schema:'public',table},()=>{void qc.invalidateQueries({queryKey:['host-center',id]});});
    channel.subscribe();
    return()=>{void supabase.removeChannel(channel);};
  },[cloud?.profile?.id,qc]);
  const s=query.data??{};
  const profile:any=s.profile??cloud?.profile;
  const agency=s.agency;
  const wallet=s.wallet??{};
  const target=(s.target_progress??[]).find((x:any)=>x.scope_type==='host')??(s.target_progress??[])[0];
  const progress=num(target?.progress_points);
  const goal=num(target?.target_points);
  const progressPct=goal>0?Math.min(100,progress*100/goal):0;
  const doAction=async(action:string,payload:Record<string,unknown>,success:string)=>{
    setBusy(true);try{const {data,error}=await (supabase as any).rpc('host_center_action',{p_action:action,payload});if(error)throw error;toast.success(success);await query.refetch();await qc.invalidateQueries({queryKey:['cloud']});return data;}catch(e){toast(e instanceof Error?e.message:'تعذّر تنفيذ العملية');return null;}finally{setBusy(false);}
  };
  const sections=(s.sections??[]).filter((x:any)=>x.enabled).sort((a:any,b:any)=>a.sort_order-b.sort_order);
  const nav=sections.length?sections:[{section_key:'overview',title:'الرئيسية',sort_order:1},...Object.entries(hostTabs).slice(1).map(([section_key,title],i)=>({section_key,title,sort_order:i+2}))];
  const tabButton=(key:string,label:string)=><button key={key} type="button" onClick={()=>setTab(key)} className={`shrink-0 rounded-full px-3 py-2 text-[11px] font-bold ${tab===key?'bg-primary text-primary-foreground':'bg-secondary text-foreground'}`}>{label}</button>;
  if(query.isLoading)return <div className="pb-6"><SubHeader title="مركز المضيف"/><p className="py-10 text-center text-[12px] text-muted-foreground">جارٍ تحميل بيانات مركز المضيف...</p></div>;
  if(query.isError)return <div className="pb-6"><SubHeader title="مركز المضيف"/><div className="surface m-3 p-4 text-center"><p className="text-[12px] text-destructive">{query.error instanceof Error?query.error.message:'تعذّر تحميل المركز'}</p><Button className="mt-3" onClick={()=>void query.refetch()}>إعادة المحاولة</Button></div></div>;
  return <div className="pb-8">
    <SubHeader title="مركز المضيف"/>
    <div className="space-y-3 px-3.5">
      <div className="vip-card flex items-center gap-3 rounded-2xl p-4 text-primary-foreground">
        <img src={profile?.avatar_url||profile?.avatar||icons.hostAgent} alt="" className="h-14 w-14 rounded-full border-2 border-white/70 object-cover"/>
        <div className="min-w-0 flex-1"><b className="block truncate text-[16px]">{profile?.display_name||profile?.name||'المضيف'}</b><span className="text-[10px]">ID {profile?.special_id??profile?.uid} · مستوى {profile?.level??1}</span><p className="text-[10px]">{agency?.name??'غير منضم إلى وكالة'} · {profile?.is_online?'نشط الآن':'غير متصل'}</p></div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[{n:'نقاط الهدايا المستلمة',v:fmt(profile?.gift_received_points)},{n:'أرباح قابلة للسحب',v:`${num(wallet.withdrawable_balance).toLocaleString('en')} ${wallet.currency_code??'USD'}`},{n:'أرباح محجوزة',v:fmt(wallet.reserved_balance)},{n:'وقت المايك',v:fmtDur(profile?.mic_seconds??0)}].map(x=><div key={x.n} className="surface rounded-xl p-3 text-center"><b className="block text-[16px]">{x.v}</b><span className="text-[10px] text-muted-foreground">{x.n}</span></div>)}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">{nav.map((x:any)=>tabButton(x.section_key,x.title||hostTabs[x.section_key]||x.section_key))}</div>
      {tab==='overview'&&<div className="space-y-3">
        <div className="surface space-y-2 p-4"><div className="flex items-center justify-between"><b className="text-[13px]">التارجت الحالي</b><b className="text-[12px]">{progressPct.toFixed(1)}%</b></div><div className="h-3 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{width:`${progressPct}%`}}/></div><div className="flex justify-between text-[10px] text-muted-foreground"><span>المحقق {fmt(progress)}</span><span>الهدف {fmt(goal)}</span></div><p className="text-[10px] text-muted-foreground">المتبقي {fmt(target?.remaining_points)} نقطة · {target?.period_start??''} — {target?.period_end??''}</p></div>
        <div className="surface p-3"><b className="text-[12px]">ملخص الوكالة</b><p className="mt-1 text-[11px] text-muted-foreground">{agency?.name??'لم تنضم إلى وكالة حتى الآن'}</p>{agency&&<p className="text-[10px] text-muted-foreground">رقم الوكالة: {agency.agency_code||'—'} · المدير: {agency.owner?.display_name||agency.owner?.name||'—'}</p>}</div>
        {(s.invitations??[]).map((inv:any)=><div key={inv.id} className="surface flex items-center gap-2 p-3"><div className="min-w-0 flex-1"><b className="text-[12px]">دعوة من وكالة {inv.agency_name}</b><p className="text-[10px] text-muted-foreground">يمكنك قبول الدعوة أو رفضها</p></div><Button size="sm" disabled={!!inviteBusy} onClick={async()=>{setInviteBusy(inv.id);await doAction('respond_invitation',{id:inv.id,decision:'accepted'},'تم قبول الدعوة والانضمام للوكالة');setInviteBusy('');}}>قبول</Button><Button size="sm" variant="outline" disabled={!!inviteBusy} onClick={async()=>{setInviteBusy(inv.id);await doAction('respond_invitation',{id:inv.id,decision:'rejected'},'تم رفض الدعوة');setInviteBusy('');}}>رفض</Button></div>)}
      </div>}
      {tab==='earnings'&&<div className="space-y-2"><div className="surface p-3"><b className="text-[12px]">الرصيد بالنقاط</b><p className="text-[18px] font-black">{fmt(wallet.points_balance)} نقطة</p><p className="text-[10px] text-muted-foreground">المبلغ النقدي لا يُحتسب إلا بعد تحديد سعر التحويل واعتماد الأرباح من الإدارة.</p></div>{(s.earnings??[]).map((e:any)=><div key={e.id} className="surface flex items-center justify-between p-3 text-[11px]"><span>{fmt(e.points)} نقطة · {new Date(e.created_at).toLocaleDateString('ar')}</span><b>{e.currency_amount} {e.currency_code} · {e.status}</b></div>)}{!(s.earnings??[]).length&&<EmptyHost text="لا توجد أرباح مسجلة بعد"/>}</div>}
      {tab==='gifts'&&<div className="space-y-2">{(s.gift_history??[]).map((g:any)=><div key={g.id} className="surface flex items-center gap-2 p-3"><div className="min-w-0 flex-1"><b className="block text-[12px]">{g.gift_name||'هدية'}</b><span className="text-[10px] text-muted-foreground">من {g.sender_name||'مستخدم'} · {g.category} · {g.reward_percent}%</span><p className="text-[10px] text-muted-foreground">{new Date(g.created_at).toLocaleString('ar')}</p></div><b className="text-[12px] text-primary">+{fmt(g.points)}</b></div>)}{!(s.gift_history??[]).length&&<EmptyHost text="لا توجد هدايا مستلمة"/>}</div>}
      {tab==='targets'&&<div className="space-y-2">{(s.target_progress??[]).map((t:any)=><div key={t.id} className="surface space-y-2 p-3"><b className="text-[12px]">{t.scope_type==='host'?'تارجت المضيف':'تارجت الوكالة'}</b><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{width:`${Math.min(100,num(t.percent))}%`}}/></div><p className="text-[10px] text-muted-foreground">{fmt(t.progress_points)} / {fmt(t.target_points)} · المتبقي {fmt(t.remaining_points)}</p>{Array.isArray(t.reward_config)&&t.reward_config.map((r:any,i:number)=><p key={i} className="text-[10px]">{r.percent??r.target_percent}% · مكافأة {r.reward??r.reward_points??0}</p>)}</div>)}{(s.tasks??[]).map((t:any)=><div key={t.id} className="surface p-3"><b className="text-[12px]">{t.title}</b><p className="text-[10px] text-muted-foreground">{t.description} · مكافأة {fmt(t.reward_points)} نقطة</p><p className="text-[10px]">الحالة: {t.progress?.status??'لم تبدأ'} · التقدم {t.progress?.progress??0}</p></div>)}{!(s.target_progress??[]).length&&!(s.tasks??[]).length&&<EmptyHost text="لا توجد أهداف أو مهام نشطة"/>}</div>}
      {tab==='activity'&&<div className="space-y-2"><div className="surface p-3 text-[11px]">وقت التطبيق: {fmtDur(profile?.app_seconds??0)} · وقت المايك: {fmtDur(profile?.mic_seconds??0)}</div>{(s.activity??[]).map((x:any)=><div key={x.id} className="surface p-3 text-[11px]"><b>{new Date(x.started_at).toLocaleString('ar')}</b><p className="text-muted-foreground">مدة النشاط: {fmtDur(x.duration_seconds)} · أعلى حضور: {x.audience_peak}</p></div>)}{!(s.activity??[]).length&&<EmptyHost text="لا توجد جلسات نشاط مسجلة بعد"/>}</div>}
      {tab==='agency'&&<div className="surface space-y-2 p-4">{agency?<><b className="text-[14px]">{agency.name}</b><p className="text-[11px] text-muted-foreground">رقم الوكالة: {agency.agency_code||'—'}</p><p className="text-[11px] text-muted-foreground">المدير: {agency.owner?.display_name||agency.owner?.name||'—'}</p><p className="text-[11px] text-muted-foreground">التواصل: {agency.contact_phone||'—'}</p>{agency.contact_url&&<a className="text-[11px] text-primary underline" href={agency.contact_url} target="_blank" rel="noreferrer">التواصل مع مدير الوكالة</a>}</>:<><b className="text-[13px]">أنت غير منضم إلى وكالة</b><p className="text-[11px] text-muted-foreground">يمكنك استقبال دعوات الانضمام من مديري الوكالات المعتمدين.</p></>}{(s.invitations??[]).map((inv:any)=><div key={inv.id} className="flex items-center gap-2 border-t pt-2"><span className="flex-1 text-[11px]">{inv.agency_name}</span><Button size="sm" disabled={busy} onClick={()=>void doAction('respond_invitation',{id:inv.id,decision:'accepted'},'تم قبول الدعوة')}>قبول</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void doAction('respond_invitation',{id:inv.id,decision:'rejected'},'تم رفض الدعوة')}>رفض</Button></div>)}</div>}
      {tab==='withdrawals'&&<div className="space-y-2"><div className="surface p-3"><p className="text-[11px] text-muted-foreground">الرصيد المتاح للسحب</p><b className="text-[18px]">{num(wallet.withdrawable_balance).toLocaleString('en')} {wallet.currency_code??'USD'}</b><p className="text-[10px] text-muted-foreground">الحد الأدنى: {s.withdrawal_policy?.minimum_withdrawal??'حسب سياسة الإدارة'}</p></div><Field label="المبلغ المطلوب"><Input className={input} type="number" min="0" value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/></Field><Field label="طريقة السحب"><Input className={input} value={payoutMethod} onChange={e=>setPayoutMethod(e.target.value)} placeholder="تحويل بنكي / محفظة إلكترونية"/></Field><Field label="بيانات الاستلام"><Input className={input} value={payoutDetails} onChange={e=>setPayoutDetails(e.target.value)} placeholder="رقم الحساب أو المحفظة"/></Field><Button className="w-full" disabled={busy||num(withdrawAmount)<=0||!payoutMethod.trim()||!payoutDetails.trim()} onClick={async()=>{const result=await doAction('request_withdrawal',{amount:num(withdrawAmount),payout_method:payoutMethod,payout_details:{account:payoutDetails}},'تم إرسال طلب السحب وحجز المبلغ');if(result)setWithdrawAmount('');}}>إرسال طلب السحب</Button>{(s.withdrawals??[]).map((w:any)=><div key={w.id} className="surface flex justify-between p-3 text-[11px]"><span>{w.requested_amount} {w.currency_code} · {new Date(w.created_at).toLocaleDateString('ar')}</span><b>{w.status}</b></div>)}</div>}
      {tab==='notifications'&&<div className="space-y-2">{(cloud?.notifications??[]).map((n:any)=><div key={n.id} className="surface p-3"><b className="text-[12px]">{n.title}</b><p className="text-[11px] text-muted-foreground">{n.body}</p></div>)}{!(cloud?.notifications??[]).length&&<EmptyHost text="لا توجد إشعارات"/>}</div>}
      {tab==='ranking'&&<div className="space-y-2">{(s.ranking??[]).map((r:any)=><div key={r.id} className="surface flex items-center gap-2 p-3 text-[11px]"><b className="w-8">#{r.rank}</b><span className="flex-1">{r.display_name}</span><b>{fmt(r.gift_received_points)} نقطة</b></div>)}</div>}
      {tab==='events'&&<div className="space-y-2">{(s.events??[]).map((e:any)=><div key={e.id} className="surface space-y-2 p-3"><b className="text-[12px]">{e.title}</b><p className="text-[10px] text-muted-foreground">{e.description}</p><p className="text-[10px]">{new Date(e.starts_at).toLocaleDateString('ar')} — {new Date(e.ends_at).toLocaleDateString('ar')}</p><Button size="sm" disabled={busy} onClick={()=>void doAction('join_event',{event_id:e.id},'تم تسجيل مشاركتك')}>المشاركة</Button></div>)}{!(s.events??[]).length&&<EmptyHost text="لا توجد مسابقات أو فعاليات حالياً"/>}</div>}
      {tab==='support'&&<div className="space-y-2"><Field label="عنوان الشكوى أو الاستفسار"><Input className={input} value={ticketTitle} onChange={e=>setTicketTitle(e.target.value)}/></Field><Field label="التفاصيل"><Input className={input} value={ticketBody} onChange={e=>setTicketBody(e.target.value)}/></Field><Button className="w-full" disabled={busy||ticketTitle.trim().length<3||ticketBody.trim().length<5} onClick={async()=>{const result=await doAction('submit_support_ticket',{subject:ticketTitle,message:ticketBody},'تم إرسال طلب الدعم');if(result){setTicketTitle('');setTicketBody('');}}}>إرسال للإدارة</Button>{(s.support??[]).map((x:any)=><div key={x.id} className="surface p-3"><b className="text-[12px]">{x.subject}</b><p className="text-[10px] text-muted-foreground">{x.status}</p><p className="text-[11px]">{x.admin_reply||x.message}</p></div>)}</div>}
    </div>
  </div>;
}
function EmptyHost({text}:{text:string}){return <div className="surface p-4 text-center text-[11px] text-muted-foreground">{text}</div>}
