import { useEffect, useState } from 'react';
import { formatCompactNumber } from '@/lib/utils';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCloud, useCloudActions } from './cloud';
import { SubHeader, Coin } from './AppShell';
import { icons } from './data';
import { canRecharge, canHost, canCreateAgency } from './control-rules';
import { fmtDur } from './centers';
import { HostCenter } from './HostCenter';
import { toast } from './toast';
const input='h-11 rounded-xl bg-secondary text-[13px]';
const num=(v:unknown)=>Number(v??0);
const fmt=(v:unknown)=>formatCompactNumber(num(v));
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
  const [agencySettingsOpen,setAgencySettingsOpen]=useState(false);
  const [useUserStorage,setUseUserStorage]=useState(false);
  const [userStorageImages,setUserStorageImages]=useState<Array<{path:string;url:string;name:string}>>([]);
  const [loadingUserImages,setLoadingUserImages]=useState(false);
  const [rechargeBannerEditorOpen,setRechargeBannerEditorOpen]=useState(false);
  const [rechargeBannerAssetId,setRechargeBannerAssetId]=useState('');
  const [rechargeWhatsApp,setRechargeWhatsApp]=useState('');
  const [rechargeBannerAssets,setRechargeBannerAssets]=useState<Array<{id:string;name:string;url:string}>>([]);
  const [loadingRechargeAssets,setLoadingRechargeAssets]=useState(false);
  const [savingRechargeBanner,setSavingRechargeBanner]=useState(false);
  const title=mode==='agent'?'وكيل المضيفين':mode==='bd'?'مركز BD':mode==='host'?'مركز المضيف':'وكيل الشحن';
  const modeHeaderAsset=data?.assets?.find((a:any)=>a.asset_key===(mode==='agent'?'host_agency_center_header':mode==='bd'?'bd_center_header':mode==='recharge'?'recharge_agent_center_header':'host_center_header'))?.url;
  const rechargeBannerConfig=(()=>{const v=data?.settings?.find((x:any)=>x.key==='recharge_agent_banner')?.value;return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}})();
  const rechargeBannerAsset=data?.assets?.find((a:any)=>a.id===String(rechargeBannerConfig['asset_id']??''));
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
  useEffect(()=>{if(mode!=='recharge')return;setRechargeBannerAssetId(String(rechargeBannerConfig['asset_id']??''));setRechargeWhatsApp(String(rechargeBannerConfig['whatsapp_url']??''));},[mode,rechargeBannerConfig['asset_id'],rechargeBannerConfig['whatsapp_url']]);
  const loadRechargeBannerAssets=async()=>{
    setLoadingRechargeAssets(true);
    try{
      const {data:rows,error}=await (supabase as any).from('app_assets').select('id,asset_key,path,mime_type,name,category').eq('is_active',true).order('created_at',{ascending:false}).limit(300);
      if(error)throw error;
      const images=(rows??[]).filter((row:any)=>String(row.mime_type??'').startsWith('image/')||/\.(png|jpe?g|webp|gif|avif)$/i.test(String(row.path??'')));
      const {data:signed,error:signedError}=images.length?await supabase.storage.from('app-assets').createSignedUrls(images.map((row:any)=>row.path),3600):{data:[],error:null};
      if(signedError)throw signedError;
      const urls=new Map((signed??[]).filter((x:any)=>x.path&&x.signedUrl).map((x:any)=>[x.path,x.signedUrl]));
      setRechargeBannerAssets(images.filter((row:any)=>urls.has(row.path)).map((row:any)=>({id:row.id,name:String(row.name||row.asset_key||row.path.split('/').pop()),url:String(urls.get(row.path))})));
    }catch(e){toast(e instanceof Error?e.message:'تعذّر تحميل أصول البنرات');}
    finally{setLoadingRechargeAssets(false);}
  };
  const saveRechargeBanner=async()=>{
    if(!data?.roles.includes('admin'))return;
    const asset=rechargeBannerAssets.find(x=>x.id===rechargeBannerAssetId);
    if(!asset){toast('اختر أصل صورة للبنر أولاً');return;}
    const raw=rechargeWhatsApp.trim();
    const digits=raw.replace(/[^0-9]/g,'');
    const whatsappUrl=raw.startsWith('https://')?raw:(digits?'https://wa.me/'+digits:'');
    if(!whatsappUrl){toast('أدخل رقم واتساب مع مفتاح الدولة أو رابط واتساب كامل');return;}
    setSavingRechargeBanner(true);
    try{
      const {error}=await (supabase as any).from('app_settings').upsert({key:'recharge_agent_banner',value:{enabled:true,asset_id:rechargeBannerAssetId,whatsapp_url:whatsappUrl}});
      if(error)throw error;
      await qc.invalidateQueries({queryKey:['cloud']});
      setRechargeBannerEditorOpen(false);
      toast.success('تم حفظ بنر وكالة الشحن ورابط واتساب');
    }catch(e){toast(e instanceof Error?e.message:'تعذّر حفظ إعدادات البنر');}
    finally{setSavingRechargeBanner(false);}
  };
  const loadUserStorageImages=async()=>{
    if(!data?.profile?.id)return;
    setLoadingUserImages(true);
    try{
      const bucket=supabase.storage.from('media');
      const root=String(data.profile.id);
      const {data:rootRows,error}=await bucket.list(root,{limit:100,sortBy:{column:'name',order:'asc'}});
      if(error)throw error;
      const paths:string[]=[];
      for(const row of rootRows??[]){
        if(row.id===null||(!row.metadata&&!/\.(png|jpe?g|webp|gif|avif)$/i.test(row.name))){
          const {data:children,error:childError}=await bucket.list(`${root}/${row.name}`,{limit:100,sortBy:{column:'name',order:'asc'}});
          if(childError)continue;
          for(const child of children??[])if(child.id!==null&&/\.(png|jpe?g|webp|gif|avif)$/i.test(child.name))paths.push(`${root}/${row.name}/${child.name}`);
        }else if(/\.(png|jpe?g|webp|gif|avif)$/i.test(row.name))paths.push(`${root}/${row.name}`);
      }
      const unique=[...new Set(paths)];
      if(!unique.length){setUserStorageImages([]);toast('لا توجد صور في تخزين حسابك');return;}
      const {data:signed,error:signedError}=await bucket.createSignedUrls(unique,3600);
      if(signedError)throw signedError;
      setUserStorageImages((signed??[]).filter(x=>x.path&&x.signedUrl).map(x=>({path:x.path!,url:x.signedUrl!,name:x.path!.split('/').pop()||x.path!})));
    }catch(e){toast(e instanceof Error?e.message:'تعذّر قراءة صور تخزين المستخدم');}
    finally{setLoadingUserImages(false);}
  };
  const selectUserStorageImage=async(path:string)=>{
    if(!data?.profile?.id||!path)return;
    setBusy(true);
    try{
      const {data:file,error:downloadError}=await supabase.storage.from('media').download(path);
      if(downloadError||!file)throw new Error(downloadError?.message||'تعذّر تنزيل الصورة');
      const ext=(path.split('.').pop()||'webp').toLowerCase().replace(/[^a-z0-9]/g,'')||'webp';
      const destination=`agency/${data.profile.id}/${crypto.randomUUID()}.${ext}`;
      const {error:uploadError}=await supabase.storage.from('app-assets').upload(destination,file,{contentType:file.type||'image/webp',upsert:false});
      if(uploadError)throw new Error(uploadError.message);
      const {data:signed,error:signedError}=await supabase.storage.from('app-assets').createSignedUrl(destination,3600);
      if(signedError)throw new Error(signedError.message);
      setImage(destination);
      setAgencyImageUrl(signed?.signedUrl??'');
      toast.success('تم اختيار صورة من تخزين المستخدم');
    }catch(e){toast(e instanceof Error?e.message:'تعذّر استيراد الصورة');}
    finally{setBusy(false);}
  };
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
    const {data:result,error}=await (supabase as any).rpc('get_my_recharge_agent_snapshot');
    if(error)throw error;return result??{};
  }});
  const agencyDashboardQuery=useQuery({queryKey:['agency-manager-dashboard',ag?.id],enabled:mode==='agent'&&!!ag?.id&&allowed,queryFn:async()=>{
    const {data,error}=await (supabase as any).rpc('get_agency_manager_snapshot');
    if(error)throw error;return data??{};
  },staleTime:20000,refetchInterval:60000});
  const target=data?.profiles.find(p=>String(p.uid)===uid||p.special_id===uid);
  return <div className="pb-6"><SubHeader title={title} right={mode==='agent'&&allowed?<Button type="button" size="sm" variant="ghost" aria-label="إعدادات الوكالة" onClick={()=>setAgencySettingsOpen(v=>!v)}><Settings className="h-5 w-5"/></Button>:undefined}/><div className="space-y-3 px-3.5">
    <div className="vip-card relative flex items-center gap-2.5 overflow-hidden rounded-2xl p-3 pr-3 text-primary-foreground shadow-lg"><div className="grid h-[58px] w-[58px] shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white/70 bg-white/15 shadow-md">{mode==='agent'&&agencyImageUrl?<img src={agencyImageUrl||undefined} alt="شعار الوكالة" className="h-full w-full rounded-full object-cover"/>:<img src={modeHeaderAsset||(mode==='recharge'?icons.recharge:mode==='bd'?icons.bd:icons.hostAgent)} alt="" className="h-12 w-12 object-contain"/>}</div><div className="min-w-0 flex-1"><p className="text-[9px] font-semibold tracking-wide text-white/75">{mode==='agent'?'وكالة المضيفين':title}</p><h2 className="mt-0.5 truncate text-[16px] font-black">{mode==='agent'&&ag?.name?ag.name:title}</h2><p className="mt-0.5 text-[9px] text-white/80">{mode==='agent'&&ag?.slogan?ag.slogan:(allowed?'مفعّل':'غير مفعّل')}</p></div></div>
    {allowed&&mode==='agent'&&<AgencyManagerDashboard snapshot={agencyDashboardQuery.data} loading={agencyDashboardQuery.isLoading} error={agencyDashboardQuery.error} onRetry={()=>void agencyDashboardQuery.refetch()}/>}
    {mode==='recharge'&&rechargeBannerConfig['enabled']===true&&rechargeBannerAsset?.url&&String(rechargeBannerConfig['whatsapp_url']??'').startsWith('https://')&&<a href={String(rechargeBannerConfig['whatsapp_url'])} target="_blank" rel="noopener noreferrer" aria-label="التواصل مع وكيل الشحن عبر واتساب" className="block overflow-hidden rounded-2xl shadow-sm"><img src={rechargeBannerAsset.url} alt="تواصل مع وكيل الشحن عبر واتساب" className="aspect-[3/1] w-full object-cover"/></a>}
    {mode==='recharge'&&data?.roles.includes('admin')&&<section className="surface space-y-2 rounded-xl p-3">
      <div className="flex items-center justify-between gap-2"><b className="text-[12px]">بنر وكالة الشحن</b><Button type="button" size="sm" variant="outline" onClick={()=>{setRechargeBannerEditorOpen(v=>!v);if(!rechargeBannerAssets.length)void loadRechargeBannerAssets();}}>{rechargeBannerEditorOpen?'إغلاق':'إعدادات البنر'}</Button></div>
      {rechargeBannerEditorOpen&&<>
        <p className="text-[10px] text-muted-foreground">اختر أصل صورة مستقل من مكتبة الأصول؛ سيظهر بعرض الصفحة وبنفس مساحة بنر الرئيسية.</p>
        <select className="h-10 w-full rounded-xl bg-secondary px-3 text-[11px]" value={rechargeBannerAssetId} disabled={loadingRechargeAssets} onChange={e=>setRechargeBannerAssetId(e.target.value)}>
          <option value="">{loadingRechargeAssets?'جارٍ تحميل الأصول...':'اختر أصل البنر'}</option>
          {rechargeBannerAssets.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <Button type="button" size="sm" variant="outline" disabled={loadingRechargeAssets} onClick={()=>void loadRechargeBannerAssets()}>تحديث الأصول</Button>
        <Input className={input} dir="ltr" placeholder="رقم واتساب بمفتاح الدولة أو رابط wa.me" value={rechargeWhatsApp} onChange={e=>setRechargeWhatsApp(e.target.value)}/>
        <Button className="w-full" disabled={savingRechargeBanner||!rechargeBannerAssetId||!rechargeWhatsApp.trim()} onClick={()=>void saveRechargeBanner()}>{savingRechargeBanner?'جارٍ الحفظ...':'حفظ البنر ورابط واتساب'}</Button>
      </>}
    </section>}

    {isPending&&<p className="text-center text-[12px]">جارٍ التحميل</p>}
    {isError&&<Button variant="outline" onClick={()=>void refetch()}>إعادة المحاولة</Button>}
    {!allowed&&!isPending&&<div className="space-y-3 text-center"><p className="text-[13px] text-muted-foreground">{mode==='agent'?'طلب فتح وكالة مضيفين من الإدارة':'هذا المركز يحتاج تفعيلًا من المسؤول'}</p>{mode==='agent'&&<Button className="w-full" disabled={busy||ag?.status==='pending'} onClick={async()=>{setBusy(true);try{const {error}=await supabase.rpc('request_host_agency');if(error)throw error;await qc.invalidateQueries({queryKey:['cloud']});toast.success('تم إرسال طلب الوكالة للإدارة');}catch(e){toast(e instanceof Error?e.message:'تعذّر إرسال طلب الوكالة');}finally{setBusy(false);}}}>{ag?.status==='pending'?'طلبك بانتظار موافقة الإدارة':'طلب فتح وكالة'}</Button>}</div>}
    {allowed&&mode==='agent'&&<>
      {agencySettingsOpen&&<section className="space-y-2 rounded-xl border border-border/60 bg-muted/30 p-2.5">
          {(agencyImageUrl||ag?.image_path)&&<img src={agencyImageUrl} alt="صورة الوكالة" className="h-24 w-24 rounded-full border-2 border-primary/20 object-cover shadow-sm"/>}
          <Input aria-label="اسم الوكالة" className={input} placeholder={ag?.name||'اسم الوكالة'} value={name} onChange={e=>setName(e.target.value)}/>
          <Input aria-label="إعلان الوكالة" className={input} placeholder={ag?.slogan||'إعلان الوكالة'} value={slogan} onChange={e=>setSlogan(e.target.value)}/>
          <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={useUserStorage} onChange={e=>{setUseUserStorage(e.target.checked);if(e.target.checked&&userStorageImages.length===0)void loadUserStorageImages();}}/> اختيار صورة من تخزين المستخدم</label>
          {useUserStorage&&<div className="space-y-1"><select disabled={loadingUserImages||!userStorageImages.length} className="h-10 w-full rounded-xl bg-secondary px-3 text-[11px]" value={image} onChange={e=>{if(e.target.value)void selectUserStorageImage(e.target.value);}}><option value="">{loadingUserImages?'جارٍ تحميل صورك...':'اختر صورة من التخزين'}</option>{userStorageImages.map(x=><option key={x.path} value={x.path}>{x.name}</option>)}</select><Button type="button" size="sm" variant="outline" disabled={loadingUserImages} onClick={()=>void loadUserStorageImages()}>تحديث الصور</Button></div>}
          <label className="block text-[11px]">أو ارفع صورة جديدة<input disabled={busy} type="file" accept="image/webp,image/png,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}} className="mt-1 block w-full text-[10px]"/></label>
          <Button className="w-full" disabled={busy||!(name.trim()||ag?.name)} onClick={async()=>{await perform('agency_edit',{name:name||ag?.name||'',slogan:slogan||ag?.slogan||'',image_path:image||ag?.image_path||''});setAgencySettingsOpen(false);await qc.invalidateQueries({queryKey:['cloud']});}}>حفظ الاسم والصورة والإعلان</Button>
      </section>}
      <section className="space-y-2"><h3 className="font-bold">دعوة مضيف بالـ ID</h3><Input className={input} placeholder="ID المضيف" inputMode="numeric" value={uid} onChange={e=>setUid(e.target.value)}/>{target&&<p className="text-[12px] font-bold">{target.name} · ID {target.special_id??target.uid}</p>}<Button className="w-full" disabled={busy||!target} onClick={async()=>{setBusy(true);try{const {error}=await (supabase as any).rpc('host_center_action',{p_action:'invite_host',payload:{uid}});if(error)throw error;setUid('');await invitationsQuery.refetch();toast.success('تم إرسال دعوة الانضمام للمستخدم');}catch(e){toast(e instanceof Error?e.message:'تعذّر إرسال الدعوة');}finally{setBusy(false);}}}>إرسال دعوة الانضمام</Button><p className="text-[10px] text-muted-foreground">لا يصبح المستخدم مضيفاً في وكالتك إلا بعد قبوله الدعوة من مركز المضيف.</p></section>
      <section className="space-y-2"><h3 className="font-bold">دعوات الوكالة</h3>{(invitationsQuery.data??[]).map((inv:any)=>{const p=data?.profiles.find(x=>x.id===inv.invited_user_id);return <div key={inv.id} className="surface flex items-center gap-2 p-2.5"><div className="min-w-0 flex-1"><b className="block truncate text-[12px]">{p?.name??'مستخدم'}</b><span className="text-[10px] text-muted-foreground">{p?.special_id??p?.uid??''} · {inv.status}</span></div>{inv.status==='pending'&&<Button size="sm" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{const {error}=await (supabase as any).rpc('host_center_action',{p_action:'cancel_invitation',payload:{id:inv.id}});if(error)throw error;await invitationsQuery.refetch();toast.success('تم إلغاء الدعوة');}catch(e){toast(e instanceof Error?e.message:'تعذّر إلغاء الدعوة');}finally{setBusy(false);}}}>إلغاء</Button>}</div>;})}{!(invitationsQuery.data??[]).length&&<p className="text-[11px] text-muted-foreground">لا توجد دعوات بعد</p>}</section>
      <section className="space-y-2"><h3 className="font-bold">إحصائيات الوكالة</h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="surface p-2.5 text-center"><b className="text-base">{hostProfiles.length}</b><p className="text-[10px] text-muted-foreground">عدد المضيفين</p></div><div className="surface p-2.5 text-center"><b className="text-base">{formatCompactNumber(totalDiamonds)}</b><p className="text-[10px] text-muted-foreground">إجمالي الألماس</p></div><div className="surface p-2.5 text-center"><b className="text-base">LV {agencyLevel}</b><p className="text-[10px] text-muted-foreground">مستوى الوكالة</p></div><div className="surface p-2.5 text-center"><b className="text-base">#{agencyRank||'—'}</b><p className="text-[10px] text-muted-foreground">ترتيب الوكالة</p></div></div><p className="text-[10px] text-muted-foreground">يُحسب المستوى الحالي بمعدل مستوى لكل 100,000 ألماسة، والترتيب حسب إجمالي ألماس المضيفين.</p><div className="surface flex items-center justify-between p-2.5"><div><b className="text-[12px]">أداء الوكالة</b><p className="text-[10px] text-muted-foreground">إجمالي الألماس · {agencySummary?.host_count??hostProfiles.length} مضيف</p></div><b className="text-[15px]">#{agencyRank||'—'}</b></div><h3 className="pt-2 font-bold">المضيفون ({hostIds.length})</h3>{hostProfiles.map(p=><div key={p.id} className="surface flex items-center gap-2 p-2.5"><img src={p.avatar_url||p.avatar||icons.hostAgent} alt="" className="h-10 w-10 rounded-full object-cover"/><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><b className="truncate text-[13px]">{p.name}</b><span className="shrink-0 text-[10px]">ID {p.special_id ?? p.uid}</span></div><div className="mt-1 grid grid-cols-3 gap-1 text-center text-[10px]"><span>LV {p.level||1}</span><span>ألماس {formatCompactNumber(Number(p.diamonds||0))}</span><span>{p.last_app_at&&Date.now()-new Date(p.last_app_at).getTime()<90000?'متصل':'غير متصل'}</span></div><p className="mt-1 text-[10px] text-muted-foreground">نشاط {fmtDur(p.app_seconds)} · مايك {fmtDur(p.mic_seconds)} · هدايا {formatCompactNumber(Number(p.gift_value||0))}</p></div><Button size="sm" variant="outline" disabled={busy} onClick={()=>void perform('host_remove',{uid:String(p.uid)})}>إزالة</Button></div>)}</section>
    </>}
    {allowed&&mode==='bd'&&<><section className="space-y-2"><h3 className="font-bold">فتح وكالة مضيفين</h3><Input className={input} placeholder="ID الوكيل" value={uid} onChange={e=>setUid(e.target.value.replace(/\D/g,''))}/><Input className={input} placeholder="اسم الوكالة" value={name} onChange={e=>setName(e.target.value)}/><Button disabled={busy||!uid||!name.trim()} className="w-full" onClick={()=>void perform('create_agency',{uid,name})}>فتح الوكالة</Button></section>{data?.agencies.map(a=><div key={a.id} className="surface p-3"><b>{a.name}</b><p className="text-[11px] text-muted-foreground">{a.status==='approved'?'مفعّلة':'بانتظار المراجعة'}</p></div>)}</>}
    {allowed&&mode==='host'&&<HostCenter/>}
    {allowed&&mode==='recharge'&&<><div className="grid grid-cols-2 gap-2"><div className="surface p-3"><p className="text-[10px] text-muted-foreground">رصيد الشحن المتاح</p><Coin n={rechargeAgentQuery.data?.agent?.available_coins??0} className="text-[20px]"/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">عمولتك المتراكمة</p><Coin n={rechargeAgentQuery.data?.agent?.commission_balance_coins??0} className="text-[20px]"/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">إجمالي الشحن اليوم</p><Coin n={rechargeAgentQuery.data?.today_coins??0}/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">إجمالي الشحن هذا الشهر</p><Coin n={rechargeAgentQuery.data?.month_coins??0}/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">إجمالي الشحن</p><Coin n={rechargeAgentQuery.data?.total_coins??0}/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">إجمالي العمولات المكتسبة</p><Coin n={rechargeAgentQuery.data?.commission_total??0}/></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">عدد العمليات</p><b>{fmt(rechargeAgentQuery.data?.total_transactions)}</b></div><div className="surface p-3"><p className="text-[10px] text-muted-foreground">عدد العملاء</p><b>{fmt(rechargeAgentQuery.data?.unique_users)}</b></div></div><div className="surface p-3 text-[11px] text-muted-foreground">رقم الوكيل: {rechargeAgentQuery.data?.agent?.agent_number??'جارٍ التحقق'} · الوكالة: {rechargeAgentQuery.data?.agency?.name??'مستقل'} · العمولة تُسجل تلقائياً لكل عملية ناجحة.</div><Input className={input} placeholder="ID المستخدم" dir="auto" value={uid} onChange={e=>setUid(e.target.value)}/>{target&&<p className="font-bold">{target.name} · ID {target.special_id ?? target.uid}</p>}<Input className={input} type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)} aria-label="عدد العملات"/><div className="grid grid-cols-4 gap-2">{[10000,50000,100000,500000].map(n=><Button key={n} size="sm" variant={Number(amount)===n?'default':'secondary'} onClick={()=>setAmount(String(n))}>{n/1000}K</Button>)}</div><Button disabled={busy||!target||Number(amount)<=0||Number(amount)>(rechargeAgentQuery.data?.agent?.available_coins??0)} className="w-full" onClick={async()=>{if(!window.confirm(`إرسال ${amount} عملة إلى ${target?.name}؟`))return;setBusy(true);try{const {error}=await (supabase as any).rpc('agent_recharge_user',{p_target_uid:uid,p_coins:Number(amount)});if(error)throw error;setUid('');toast.success('تم الشحن بنجاح وإضافة العمولة إلى حسابك');await Promise.all([rechargeAgentQuery.refetch(),qc.invalidateQueries({queryKey:['cloud']})]);}catch(e){toast(e instanceof Error?e.message:'تعذّر تنفيذ الشحن');}finally{setBusy(false);}}}>إرسال العملات</Button><section className="space-y-2"><h3 className="font-bold">سجل عمليات الوكيل</h3>{(rechargeAgentQuery.data?.transactions??[]).map((t:any)=><div key={t.id} className="surface flex items-center gap-2 p-3 text-[11px]"><img src={t.target_avatar||icons.host} className="h-8 w-8 rounded-full object-cover"/><span className="min-w-0 flex-1">{t.target_name??'مستخدم'} · ID {t.target_special_id??t.target_uid}<p className="text-[10px] text-muted-foreground">{new Date(t.created_at).toLocaleString('en-US')} · {t.reference_code}</p></span><span className="text-left"><Coin n={t.coins}/><small className="block text-muted-foreground">عمولتك {t.commission_coins} · عمولة الوكالة {t.agency_commission_coins??0}</small></span></div>)}{!(rechargeAgentQuery.data?.transactions??[]).length&&<p className="text-[11px] text-muted-foreground">لا توجد عمليات حتى الآن</p>}</section></>}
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
  const [rankingPeriod,setRankingPeriod]=useState('month');
  const [rankingAgencyOnly,setRankingAgencyOnly]=useState(false);
  const query=useQuery({queryKey:['host-center',cloud?.profile?.id],enabled:!!cloud?.profile?.id,queryFn:async()=>{
    const [snapshot,progress,violations,activitySummary,earningsSummary,membership,rewardClaims]=await Promise.all([
      (supabase as any).rpc('get_host_center_snapshot'),
      (supabase as any).rpc('get_host_target_progress'),
      (supabase as any).from('host_violations').select('*').eq('user_id',cloud!.profile!.id).order('created_at',{ascending:false}).limit(50),
      (supabase as any).rpc('get_host_activity_summary'),
      (supabase as any).rpc('get_host_earnings_summary'),
      (supabase as any).rpc('get_host_membership_snapshot'),
      (supabase as any).from('host_reward_claims').select('*').eq('user_id',cloud!.profile!.id).order('created_at',{ascending:false}).limit(100)
    ]);
    for(const r of [snapshot,progress,violations,activitySummary,earningsSummary,membership,rewardClaims])if(r.error)throw r.error;
    return {...(snapshot.data??{}),target_progress:progress.data??[],violations:violations.data??[],activity_summary:activitySummary.data??{},earnings_summary:earningsSummary.data??{},membership_snapshot:membership.data??{},reward_claims:rewardClaims.data??[]};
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
  const rankingsQuery=useQuery({queryKey:['host-rankings',cloud?.profile?.id,rankingPeriod,rankingAgencyOnly],enabled:tab==='ranking'&&!!cloud?.profile?.id,queryFn:async()=>{const {data,error}=await (supabase as any).rpc('get_host_rankings',{p_period:rankingPeriod,p_agency_only:rankingAgencyOnly});if(error)throw error;return data??[];},staleTime:30000});
  const profile:any=s.profile??cloud?.profile;
  const agency=s.agency;
  const agencyImage=agency?.image_path?.startsWith('http')?agency.image_path:cloud?.assets.find((a:any)=>a.path===agency?.image_path||a.id===agency?.logo_asset_id)?.url;
  const membershipDays=s.membership_snapshot?.membership?.joined_at?Math.max(0,Math.floor((Date.now()-Date.parse(s.membership_snapshot.membership.joined_at))/86400000)):0;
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
        {[{n:'نقاط الهدايا المستلمة',v:fmt(profile?.gift_received_points)},{n:'أرباح قابلة للسحب',v:`${formatCompactNumber(num(wallet.withdrawable_balance))} ${wallet.currency_code??'USD'}`},{n:'أرباح محجوزة',v:fmt(wallet.reserved_balance)},{n:'نقاط المكافآت',v:fmt(profile?.host_reward_points)}].map(x=><div key={x.n} className="surface rounded-xl p-3 text-center"><b className="block text-[16px]">{x.v}</b><span className="text-[10px] text-muted-foreground">{x.n}</span></div>)}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">{nav.map((x:any)=>tabButton(x.section_key,x.title||hostTabs[x.section_key]||x.section_key))}</div>
      {tab==='overview'&&<div className="space-y-3">
        <div className="surface space-y-2 p-4"><div className="flex items-center justify-between"><b className="text-[13px]">التارجت الحالي</b><b className="text-[12px]">{progressPct.toFixed(1)}%</b></div><div className="h-3 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{width:`${progressPct}%`}}/></div><div className="flex justify-between text-[10px] text-muted-foreground"><span>المحقق {fmt(progress)}</span><span>الهدف {fmt(goal)}</span></div><p className="text-[10px] text-muted-foreground">المتبقي {fmt(target?.remaining_points)} نقطة · {target?.period_start??''} — {target?.period_end??''}</p></div>
        <div className="surface p-3"><b className="text-[12px]">ملخص الوكالة</b><p className="mt-1 text-[11px] text-muted-foreground">{agency?.name??'لم تنضم إلى وكالة حتى الآن'}</p>{agency&&<p className="text-[10px] text-muted-foreground">رقم الوكالة: {agency.agency_code||'—'} · المدير: {agency.owner?.display_name||agency.owner?.name||'—'}</p>}</div>
        {(s.invitations??[]).map((inv:any)=><div key={inv.id} className="surface flex items-center gap-2 p-3"><div className="min-w-0 flex-1"><b className="text-[12px]">دعوة من وكالة {inv.agency_name}</b><p className="text-[10px] text-muted-foreground">يمكنك قبول الدعوة أو رفضها</p></div><Button size="sm" disabled={!!inviteBusy} onClick={async()=>{setInviteBusy(inv.id);await doAction('respond_invitation',{id:inv.id,decision:'accepted'},'تم قبول الدعوة والانضمام للوكالة');setInviteBusy('');}}>قبول</Button><Button size="sm" variant="outline" disabled={!!inviteBusy} onClick={async()=>{setInviteBusy(inv.id);await doAction('respond_invitation',{id:inv.id,decision:'rejected'},'تم رفض الدعوة');setInviteBusy('');}}>رفض</Button></div>)}
      </div>}
      {tab==='earnings'&&<div className="space-y-2"><div className="grid grid-cols-2 gap-2">{[{n:'اليوم',v:s.earnings_summary?.today},{n:'هذا الأسبوع',v:s.earnings_summary?.week},{n:'هذا الشهر',v:s.earnings_summary?.month},{n:'الإجمالي',v:s.earnings_summary?.lifetime}].map(x=><div key={x.n} className="surface p-3 text-center"><b className="block text-[14px]">{formatCompactNumber(Number(x.v??0))} {s.earnings_summary?.currency_code??'USD'}</b><span className="text-[10px] text-muted-foreground">{x.n}</span></div>)}</div><div className="surface p-3"><b className="text-[12px]">الرصيد بالنقاط</b><p className="text-[18px] font-black">{fmt(wallet.points_balance)} نقطة</p><p className="text-[10px] text-muted-foreground">المبلغ النقدي لا يُحتسب إلا بعد تحديد سعر التحويل واعتماد الأرباح من الإدارة.</p></div>{(s.earnings??[]).map((e:any)=><div key={e.id} className="surface flex items-center justify-between p-3 text-[11px]"><span>{fmt(e.points)} نقطة · {new Date(e.created_at).toLocaleDateString('en-US')}</span><b>{e.currency_amount} {e.currency_code} · {e.status}</b></div>)}{!(s.earnings??[]).length&&<EmptyHost text="لا توجد أرباح مسجلة بعد"/>}</div>}
      {tab==='gifts'&&<div className="space-y-2">{(s.gift_history??[]).map((g:any)=>{const art=cloud?.assets.find((a:any)=>a.id===g.gift_asset_id);return <div key={g.id} className="surface flex items-center gap-2 p-3"><img src={art?.url||icons.rewards} alt="" className="h-10 w-10 rounded-lg object-contain"/><div className="min-w-0 flex-1"><b className="block text-[12px]">{g.gift_name||'هدية'} × {g.quantity??1}</b><span className="text-[10px] text-muted-foreground">من {g.sender_name||'مستخدم'} · ID {g.sender_uid??g.sender_special_id??'—'}</span><p className="text-[10px] text-muted-foreground">{g.category} · {g.reward_percent}% · قيمة {fmt(g.base_value)} · {new Date(g.created_at).toLocaleString('en-US')}</p></div><b className="text-[12px] text-primary">+{fmt(g.points)}</b></div>;})}{!(s.gift_history??[]).length&&<EmptyHost text="لا توجد هدايا مستلمة"/>}</div>}
      {tab==='targets'&&<div className="space-y-2">{(s.reward_claims??[]).map((r:any)=><div key={r.id} className="surface flex items-center justify-between p-3 text-[11px]"><span>مكافأة {r.claim_type} · {fmt(r.reward_points)} نقطة · {fmt(r.reward_coins)} عملة · {r.reward_cash} {r.currency_code}</span><b>{r.status}</b></div>)}{(s.target_progress??[]).map((t:any)=><div key={t.id} className="surface space-y-2 p-3"><b className="text-[12px]">{t.scope_type==='host'?'تارجت المضيف':'تارجت الوكالة'}</b><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{width:`${Math.min(100,num(t.percent))}%`}}/></div><p className="text-[10px] text-muted-foreground">{fmt(t.progress_points)} / {fmt(t.target_points)} · المتبقي {fmt(t.remaining_points)}</p>{Array.isArray(t.reward_config)&&t.reward_config.map((r:any,i:number)=><p key={i} className="text-[10px]">{r.percent??r.target_percent}% · مكافأة {r.reward??r.reward_points??0}</p>)}</div>)}{(s.tasks??[]).map((t:any)=><div key={t.id} className="surface p-3"><b className="text-[12px]">{t.title}</b><p className="text-[10px] text-muted-foreground">{t.description} · مكافأة {fmt(t.reward_points)} نقطة</p><p className="text-[10px]">الحالة: {t.progress?.status??'لم تبدأ'} · التقدم {t.progress?.progress??0}</p></div>)}{!(s.target_progress??[]).length&&!(s.tasks??[]).length&&<EmptyHost text="لا توجد أهداف أو مهام نشطة"/>}</div>}
      {tab==='activity'&&<div className="space-y-2"><div className="grid grid-cols-2 gap-2">{[{n:'اليوم',v:s.activity_summary?.today_seconds},{n:'هذا الأسبوع',v:s.activity_summary?.week_seconds},{n:'هذا الشهر',v:s.activity_summary?.month_seconds},{n:'إجمالي الوقت',v:s.activity_summary?.lifetime_seconds}].map(x=><div key={x.n} className="surface p-3 text-center"><b className="block text-[14px]">{fmtDur(x.v??0)}</b><span className="text-[10px] text-muted-foreground">{x.n}</span></div>)}</div><div className="surface p-3 text-[11px]">أيام النشاط هذا الشهر: {s.activity_summary?.active_days_month??0} · إجمالي أيام النشاط: {s.activity_summary?.active_days_lifetime??0}</div>{(s.activity??[]).map((x:any)=><div key={x.id} className="surface p-3 text-[11px]"><b>{new Date(x.started_at).toLocaleString('en-US')}</b><p className="text-muted-foreground">مدة النشاط: {fmtDur(x.ended_at?x.duration_seconds:Math.floor((Date.now()-Date.parse(x.started_at))/1000))} · أعلى حضور: {x.audience_peak}</p></div>)}{!(s.activity??[]).length&&<EmptyHost text="لا توجد جلسات نشاط مسجلة بعد"/>}</div>}
      {tab==='agency'&&<div className="space-y-2">{agency?<div className="surface space-y-2 p-4"><div className="flex items-center gap-2">{agencyImage&&<img src={agencyImage} alt="" className="h-12 w-12 rounded-xl object-cover"/>}<b className="text-[14px]">{agency.name}</b></div><p className="text-[10px] text-muted-foreground">تاريخ الانضمام: {s.membership_snapshot?.membership?.joined_at?new Date(s.membership_snapshot.membership.joined_at).toLocaleDateString('en-US'):'—'} · مدة العضوية: {membershipDays} يوم · ترتيبك داخل الوكالة: #{s.membership_snapshot?.agency_rank??'—'}</p><p className="text-[10px] text-muted-foreground">عدد المضيفين: {s.membership_snapshot?.member_count??0} · النشطون: {s.membership_snapshot?.active_hosts??0}</p><p className="text-[11px] text-muted-foreground">رقم الوكالة: {agency.agency_code||'—'}</p><p className="text-[11px] text-muted-foreground">المدير: {agency.owner?.display_name||agency.owner?.name||'—'}</p><p className="text-[11px] text-muted-foreground">التواصل: {agency.contact_phone||'—'}</p>{agency.contact_url&&<a className="text-[11px] text-primary underline" href={agency.contact_url} target="_blank" rel="noreferrer">التواصل مع مدير الوكالة</a>}<div className="border-t pt-2"><b className="text-[11px]">مضيفو وكالتك</b>{(s.membership_snapshot?.agency_hosts??[]).map((h:any)=><div key={h.id} className="flex items-center gap-2 border-b py-1.5"><img src={h.avatar_url||icons.host} className="h-7 w-7 rounded-full object-cover"/><span className="min-w-0 flex-1 text-[10px]">{h.name} · ID {h.special_id}</span><span className="text-[9px] text-muted-foreground">{fmt(h.gift_received_points)} نقطة</span></div>)}</div></div>:<div className="surface space-y-2 p-4"><b className="text-[13px]">أنت غير منضم إلى وكالة</b><p className="text-[11px] text-muted-foreground">يمكنك استقبال دعوات الانضمام أو استعراض الوكالات المتاحة.</p>{(s.membership_snapshot?.available_agencies??[]).map((a:any)=>{const existing=(s.membership_snapshot?.join_requests??[]).find((r:any)=>r.agency_id===a.id&&r.status==='pending');return <div key={a.id} className="flex items-center gap-2 border-t py-2"><span className="min-w-0 flex-1 text-[11px]">{a.name} · {a.host_count} مضيف <small className="block text-muted-foreground">{a.agency_code}</small></span><Button size="sm" disabled={!!existing} onClick={async()=>{try{const {error}=await (supabase as any).rpc('request_host_agency_join',{p_agency_id:a.id});if(error)throw error;toast.success('تم إرسال طلب الانضمام');await query.refetch();}catch(e){toast(e instanceof Error?e.message:'تعذر إرسال الطلب');}}}>{existing?'قيد المراجعة':'طلب انضمام'}</Button></div>})}</div>}{(s.invitations??[]).map((inv:any)=><div key={inv.id} className="flex items-center gap-2 border-t pt-2"><span className="flex-1 text-[11px]">{inv.agency_name}</span><Button size="sm" disabled={busy} onClick={()=>void doAction('respond_invitation',{id:inv.id,decision:'accepted'},'تم قبول الدعوة')}>قبول</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void doAction('respond_invitation',{id:inv.id,decision:'rejected'},'تم رفض الدعوة')}>رفض</Button></div>)}</div>}
      {tab==='withdrawals'&&<div className="space-y-2"><div className="surface p-3"><p className="text-[11px] text-muted-foreground">الرصيد المتاح للسحب</p><b className="text-[18px]">{formatCompactNumber(num(wallet.withdrawable_balance))} {wallet.currency_code??'USD'}</b><p className="text-[10px] text-muted-foreground">الحد الأدنى: {s.withdrawal_policy?.minimum_withdrawal??'حسب سياسة الإدارة'}</p></div><Field label="المبلغ المطلوب"><Input className={input} type="number" min="0" value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/></Field><Field label="طريقة السحب"><Input className={input} value={payoutMethod} onChange={e=>setPayoutMethod(e.target.value)} placeholder="تحويل بنكي / محفظة إلكترونية"/></Field><Field label="بيانات الاستلام"><Input className={input} value={payoutDetails} onChange={e=>setPayoutDetails(e.target.value)} placeholder="رقم الحساب أو المحفظة"/></Field><Button className="w-full" disabled={busy||num(withdrawAmount)<=0||!payoutMethod.trim()||!payoutDetails.trim()} onClick={async()=>{const result=await doAction('request_withdrawal',{amount:num(withdrawAmount),payout_method:payoutMethod,payout_details:{account:payoutDetails}},'تم إرسال طلب السحب وحجز المبلغ');if(result)setWithdrawAmount('');}}>إرسال طلب السحب</Button>{(s.withdrawals??[]).map((w:any)=><div key={w.id} className="surface flex justify-between p-3 text-[11px]"><span>{w.requested_amount} {w.currency_code} · {new Date(w.created_at).toLocaleDateString('en-US')}</span><b>{w.status}</b></div>)}</div>}
      {tab==='notifications'&&<div className="space-y-2">{(cloud?.notifications??[]).map((n:any)=><div key={n.id} className="surface p-3"><b className="text-[12px]">{n.title}</b><p className="text-[11px] text-muted-foreground">{n.body}</p></div>)}{!(cloud?.notifications??[]).length&&<EmptyHost text="لا توجد إشعارات"/>}</div>}
      {tab==='ranking'&&<div className="space-y-2"><div className="flex gap-1.5">{[['day','اليوم'],['week','الأسبوع'],['month','الشهر'],['all','الكل']].map(([v,l])=><button key={v} onClick={()=>setRankingPeriod(v)} className={`rounded-full px-3 py-2 text-[10px] ${rankingPeriod===v?'bg-primary text-primary-foreground':'bg-secondary'}`}>{l}</button>)}</div><label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={rankingAgencyOnly} onChange={e=>setRankingAgencyOnly(e.target.checked)}/> ترتيب وكالتي فقط</label>{(rankingsQuery.data??[]).map((r:any)=><div key={r.id} className="surface flex items-center gap-2 p-3 text-[11px]"><b className="w-8">#{r.rank}</b><span className="flex-1">{r.display_name||r.name}</span><b>{fmt(r.points)} نقطة</b></div>)}{!(rankingsQuery.data??[]).length&&<EmptyHost text="لا توجد نتائج في الفترة المحددة"/>}</div>}
      {tab==='events'&&<div className="space-y-2">{(s.events??[]).map((e:any)=><div key={e.id} className="surface space-y-2 p-3"><b className="text-[12px]">{e.title}</b><p className="text-[10px] text-muted-foreground">{e.description}</p><p className="text-[10px]">{new Date(e.starts_at).toLocaleDateString('en-US')} — {new Date(e.ends_at).toLocaleDateString('en-US')}</p><Button size="sm" disabled={busy} onClick={()=>void doAction('join_event',{event_id:e.id},'تم تسجيل مشاركتك')}>المشاركة</Button></div>)}{!(s.events??[]).length&&<EmptyHost text="لا توجد مسابقات أو فعاليات حالياً"/>}</div>}
      {tab==='support'&&<div className="space-y-3"><div className="surface space-y-2 p-3"><b className="text-[12px]">سجل المخالفات والسياسات</b>{(s.violations??[]).map((v:any)=><div key={v.id} className="border-b border-border/60 py-2 text-[11px] last:border-0"><b>{v.category} · {v.severity}</b><p className="text-muted-foreground">{v.details}</p><p className="text-[10px] text-muted-foreground">{v.status} · {new Date(v.created_at).toLocaleDateString('en-US')}</p></div>)}{!(s.violations??[]).length&&<p className="text-[10px] text-muted-foreground">لا توجد مخالفات مسجلة على حسابك</p>}<p className="text-[10px] leading-relaxed text-muted-foreground">نقاط الهدايا تختلف عن رصيد العملات والأرباح المالية. الأرباح النقدية تخضع لسياسة التحويل واعتماد الإدارة.</p></div><div className="space-y-2"><Field label="عنوان الشكوى أو الاستفسار"><Input className={input} value={ticketTitle} onChange={e=>setTicketTitle(e.target.value)}/></Field><Field label="التفاصيل"><Input className={input} value={ticketBody} onChange={e=>setTicketBody(e.target.value)}/></Field><Button className="w-full" disabled={busy||ticketTitle.trim().length<3||ticketBody.trim().length<5} onClick={async()=>{const result=await doAction('submit_support_ticket',{subject:ticketTitle,message:ticketBody},'تم إرسال طلب الدعم');if(result){setTicketTitle('');setTicketBody('');}}}>إرسال للإدارة</Button>{(s.support??[]).map((x:any)=><div key={x.id} className="surface p-3"><b className="text-[12px]">{x.subject}</b><p className="text-[10px] text-muted-foreground">{x.status}</p><p className="text-[11px]">{x.admin_reply||x.message}</p></div>)}</div></div>}
    </div>
  </div>;
}
function EmptyHost({text}:{text:string}){return <div className="surface p-4 text-center text-[11px] text-muted-foreground">{text}</div>}


function AgencyManagerDashboard({snapshot,loading,error,onRetry}:{snapshot:any;loading:boolean;error:any;onRetry:()=>void}){
  const [view,setView]=useState('overview');
  const [rankPeriod,setRankPeriod]=useState('month');
  const [withdrawAmount,setWithdrawAmount]=useState('');
  const [withdrawMethod,setWithdrawMethod]=useState('');
  const [withdrawDetails,setWithdrawDetails]=useState<Record<string,string>>({});
  const [withdrawBusy,setWithdrawBusy]=useState(false);
  const rankingsQuery=useQuery({queryKey:['agency-manager-rankings',snapshot?.agency?.id,rankPeriod],enabled:view==='ranking'&&!!snapshot?.agency?.id,queryFn:async()=>{const {data,error}=await (supabase as any).rpc('get_agency_manager_rankings',{p_period:rankPeriod});if(error)throw error;return data??[];},staleTime:30000});
  if(loading)return <div className="surface p-3 text-center text-[11px] text-muted-foreground">جارٍ تحميل تقارير الوكالة...</div>;
  if(error)return <div className="surface space-y-2 p-3 text-center text-[11px]"><p className="text-destructive">{error instanceof Error?error.message:'تعذّر تحميل لوحة الوكالة'}</p><Button size="sm" variant="outline" onClick={onRetry}>إعادة المحاولة</Button></div>;
  const invitations=snapshot?.invitations??[];
  const earnings=snapshot?.earnings??[];
  const pending=earnings.filter((x:any)=>x.status==='pending').reduce((n:number,x:any)=>n+Number(x.currency_amount??0),0);
  const approved=earnings.filter((x:any)=>x.status==='approved').reduce((n:number,x:any)=>n+Number(x.currency_amount??0),0);
  const progress=Number(snapshot?.target_progress??0),target=Number(snapshot?.target?.target_points??0);
  const availableWithdrawalMethods=(snapshot?.withdrawal_methods??[]).filter((m:any)=>!snapshot?.wallet?.currency_code||m.currency_code===snapshot.wallet.currency_code);
  const percent=target?Math.min(100,progress*100/target):0;
  return <div className="space-y-3">
    <div className="surface space-y-2.5 p-2.5">
      <div className="flex items-center justify-between"><b className="text-[13px]">لوحة إدارة الوكالة</b><span className="text-[10px] text-muted-foreground">{snapshot?.agency?.agency_code||''}</span></div>
      <div className="grid grid-cols-3 gap-2">{[{n:'المضيفون',v:snapshot?.host_count},{n:'نشطون',v:snapshot?.active_hosts},{n:'غير نشطين',v:snapshot?.inactive_hosts}].map(x=><div key={x.n} className="rounded-xl bg-secondary p-1.5 text-center"><b className="block text-[15px]">{fmt(x.v)}</b><span className="text-[9px] text-muted-foreground">{x.n}</span></div>)}</div>
      <div className="grid grid-cols-2 gap-2">{[{n:'نقاط الهدايا للوكالة',v:fmt(snapshot?.gift_points)},{n:'الرصيد النقدي المتاح',v:`${fmt(snapshot?.wallet?.withdrawable_balance)} ${snapshot?.wallet?.currency_code??'USD'}`},{n:'أرباح معلقة',v:formatCompactNumber(pending)},{n:'أرباح معتمدة',v:formatCompactNumber(approved)}].map(x=><div key={x.n} className="rounded-xl border border-border p-1.5 text-center"><b className="block text-[13px]">{x.v}</b><span className="text-[9px] text-muted-foreground">{x.n}</span></div>)}</div>
      <div><div className="mb-1 flex justify-between text-[10px]"><b>التارجت الحالي</b><span>{percent.toFixed(1)}%</span></div><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{width:`${percent}%`}}/></div><p className="mt-1 text-[9px] text-muted-foreground">{fmt(progress)} / {fmt(target)} نقطة</p></div>
      <div className="grid grid-cols-3 gap-1 text-center text-[9px]"><span className="rounded-lg bg-secondary p-2">دعوات معلقة {invitations.filter((x:any)=>x.status==='pending').length}</span><span className="rounded-lg bg-secondary p-2">مقبولة {invitations.filter((x:any)=>x.status==='accepted').length}</span><span className="rounded-lg bg-secondary p-2">مرفوضة {invitations.filter((x:any)=>x.status==='rejected').length}</span></div>
    </div>
    <div className="flex gap-1.5 overflow-x-auto">{[['overview','المضيفون'],['earnings','الأرباح'],['reports','التقارير'],['ranking','الترتيب'],['invitations','الدعوات'],['join_requests','طلبات الانضمام'],['notifications','الإشعارات']].map(([v,l])=><button key={v} onClick={()=>setView(v)} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-bold ${view===v?'bg-primary text-primary-foreground':'bg-secondary'}`}>{l}</button>)}</div>
    {view==='overview'&&<div className="surface divide-y">{(snapshot?.hosts??[]).map((h:any)=><div key={h.id} className="flex items-center gap-2 p-2.5"><img src={h.avatar_url||icons.host} className="h-9 w-9 rounded-full object-cover"/><div className="min-w-0 flex-1"><b className="block truncate text-[11px]">{h.name}</b><span className="text-[9px] text-muted-foreground">ID {h.special_id||h.uid} · انضم {h.joined_at?new Date(h.joined_at).toLocaleDateString('en-US'):'—'}</span></div><div className="text-left"><b className="block text-[10px]">{fmt(h.gift_received_points)} نقطة</b><span className={`text-[9px] ${h.is_online?'text-emerald-500':'text-muted-foreground'}`}>{h.is_online?'نشط':'غير متصل'}</span></div></div>)}{!(snapshot?.hosts??[]).length&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا يوجد مضيفون في الوكالة بعد</p>}</div>}
    {view==='earnings'&&<div className="space-y-2"><div className="surface space-y-2 p-3"><b className="text-[12px]">طلب سحب أرباح الوكالة</b><p className="text-[10px] text-muted-foreground">الرصيد المتاح {fmt(snapshot?.wallet?.withdrawable_balance)} {snapshot?.wallet?.currency_code??'USD'} · الحد الأدنى {fmt(snapshot?.withdrawal_policy?.minimum_withdrawal)} · رسوم {snapshot?.withdrawal_policy?.withdrawal_fee_percent??0}%</p><input className="h-10 w-full rounded-xl bg-secondary px-3 text-[12px]" type="number" min="0" placeholder="المبلغ المطلوب" value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/><select className="h-10 w-full rounded-xl bg-secondary px-3 text-[12px]" value={withdrawMethod||snapshot?.withdrawal_methods?.[0]?.code||''} onChange={e=>{setWithdrawMethod(e.target.value);setWithdrawDetails({});}}><option value="">اختر طريقة السحب</option>{availableWithdrawalMethods.map((m:any)=><option key={m.id} value={m.code}>{m.name} · {m.currency_code}</option>)}</select>{availableWithdrawalMethods.find((m:any)=>m.code===(withdrawMethod||snapshot?.withdrawal_methods?.[0]?.code))?.required_fields?.map((k:string)=><label key={k} className="block text-[10px] text-muted-foreground">{k}<input className="mt-1 h-10 w-full rounded-xl bg-secondary px-3 text-[12px]" value={withdrawDetails[k]??''} onChange={e=>setWithdrawDetails(p=>({...p,[k]:e.target.value}))}/></label>)}<Button className="w-full" disabled={withdrawBusy||!withdrawAmount||!availableWithdrawalMethods.length} onClick={async()=>{setWithdrawBusy(true);try{const method=availableWithdrawalMethods.find((m:any)=>m.code===(withdrawMethod||snapshot?.withdrawal_methods?.[0]?.code));if(!method)throw new Error('لا توجد طريقة سحب');const missing=(method.required_fields??[]).find((k:string)=>!String(withdrawDetails[k]??'').trim());if(missing)throw new Error('أدخل '+missing);const {error}=await (supabase as any).rpc('request_agency_withdrawal',{p_amount:Number(withdrawAmount),p_method:method.code,p_details:withdrawDetails});if(error)throw error;toast.success('تم إرسال طلب سحب الوكالة');setWithdrawAmount('');setWithdrawDetails({});onRetry();}catch(e){toast(e instanceof Error?e.message:'تعذر إرسال طلب السحب');}finally{setWithdrawBusy(false);}}}>إرسال طلب السحب</Button></div><div className="surface divide-y">{(snapshot?.reward_claims??[]).map((r:any)=><div key={r.id} className="flex items-center justify-between p-2.5 text-[10px]"><span>مكافأة تارجت · {fmt(r.reward_points)} نقطة · {fmt(r.reward_coins)} عملة · {r.reward_cash} {r.currency_code}</span><b>{r.status}</b></div>)}{earnings.map((e:any)=><div key={e.id} className="flex items-center justify-between p-2.5 text-[10px]"><span>{fmt(e.points)} نقطة · {new Date(e.created_at).toLocaleDateString('en-US')}</span><b>{Number(e.currency_amount??0).toLocaleString('en')} {e.currency_code} · {e.status}</b></div>)}{!earnings.length&&!(snapshot?.reward_claims??[]).length&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا توجد أرباح أو مكافآت بعد</p>}{(snapshot?.withdrawals??[]).map((w:any)=><div key={w.id} className="flex justify-between border-t p-2.5 text-[10px]"><span>سحب {w.requested_amount} {w.currency_code}</span><b>{w.status}</b></div>)}</div></div>}
    {view==='reports'&&<div className="surface space-y-3 p-3"><div><b className="text-[11px]">تقرير يومي — آخر 30 يوم</b>{(snapshot?.daily_reports??[]).slice(0,10).map((r:any)=><div key={r.day} className="flex justify-between py-1 text-[10px]"><span>{new Date(r.day).toLocaleDateString('en-US')}</span><b>{fmt(r.points)} نقطة</b></div>)}</div><div className="border-t pt-2"><b className="text-[11px]">تقرير شهري — آخر 12 شهر</b>{(snapshot?.monthly_reports??[]).slice(0,6).map((r:any)=><div key={r.month} className="flex justify-between py-1 text-[10px]"><span>{new Date(r.month).toLocaleDateString('ar',{year:'numeric',month:'long'})}</span><b>{fmt(r.points)} نقطة</b></div>)}</div></div>}
    {view==='ranking'&&<div className="space-y-2"><div className="flex gap-1.5">{[['day','اليوم'],['week','الأسبوع'],['month','الشهر'],['all','الكل']].map(([v,l])=><button key={v} onClick={()=>setRankPeriod(v)} className={`rounded-full px-3 py-2 text-[10px] ${rankPeriod===v?'bg-primary text-primary-foreground':'bg-secondary'}`}>{l}</button>)}</div><div className="surface divide-y">{(rankingsQuery.data??[]).map((r:any)=><div key={r.id} className="flex justify-between p-2.5 text-[10px]"><span>#{r.rank} · {r.name} · ID {r.special_id}</span><b>{fmt(r.points)} نقطة</b></div>)}{!(rankingsQuery.data??[]).length&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا توجد نتائج في الفترة المحددة</p>}</div></div>}
    {view==='notifications'&&<div className="surface divide-y">{(snapshot?.notifications??[]).map((n:any)=><div key={n.id} className="p-2.5 text-[10px]"><b>{n.title}</b><p className="text-muted-foreground">{n.body}</p><small className="text-muted-foreground">{new Date(n.created_at).toLocaleString('en-US')}</small></div>)}{!(snapshot?.notifications??[]).length&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا توجد إشعارات</p>}</div>}
    {view==='join_requests'&&<div className="surface divide-y">{(snapshot?.join_requests??[]).filter((x:any)=>x.status==='pending').map((r:any)=><div key={r.id} className="flex items-center gap-2 p-2.5 text-[10px]"><span className="min-w-0 flex-1">{r.user_name} · ID {r.user_uid}</span><Button size="sm" onClick={async()=>{try{const {error}=await (supabase as any).rpc('respond_host_agency_join_request',{p_request_id:r.id,p_status:'accepted'});if(error)throw error;toast.success('تم قبول المضيف');onRetry();}catch(e){toast(e instanceof Error?e.message:'تعذر قبول الطلب');}}}>قبول</Button><Button size="sm" variant="outline" onClick={async()=>{try{const {error}=await (supabase as any).rpc('respond_host_agency_join_request',{p_request_id:r.id,p_status:'rejected'});if(error)throw error;toast.success('تم رفض الطلب');onRetry();}catch(e){toast(e instanceof Error?e.message:'تعذر رفض الطلب');}}}>رفض</Button></div>)}{!(snapshot?.join_requests??[]).some((x:any)=>x.status==='pending')&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا توجد طلبات انضمام معلقة</p>}</div>}
    {view==='invitations'&&<div className="surface divide-y">{invitations.map((i:any)=><div key={i.id} className="flex items-center justify-between gap-2 p-2.5 text-[10px]"><span className="min-w-0 flex-1">{i.user_name} · ID {i.user_uid}</span><b>{i.status}</b>{i.status==='pending'&&<Button size="sm" variant="outline" onClick={()=>{const link=window.location.origin+'/agency-invite?token='+i.invite_token;void navigator.clipboard.writeText(link).then(()=>toast.success('تم نسخ رابط الدعوة')).catch(()=>toast('تعذر نسخ الرابط'));}}>نسخ الرابط</Button>}{i.status==='rejected'&&<Button size="sm" variant="outline" onClick={async()=>{try{const {error}=await (supabase as any).rpc('host_center_action',{p_action:'invite_host',payload:{uid:i.user_uid}});if(error)throw error;toast.success('تم إعادة إرسال الدعوة');onRetry();}catch(e){toast(e instanceof Error?e.message:'تعذرت إعادة الدعوة');}}}>إعادة إرسال</Button>}</div>)}{!invitations.length&&<p className="p-4 text-center text-[11px] text-muted-foreground">لا توجد دعوات</p>}</div>}
  </div>;
}
