import { useMemo, useState } from 'react';
import { formatCompactNumber } from '@/lib/utils';
import { Settings } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useCloud, useCloudActions } from './cloud';
import { Button, Block, Empty, Field, Input, fieldClass } from './admin-kit';
import { toast } from './toast';

type Tab = 'gifts' | 'finance' | 'packages' | 'payments' | 'agents' | 'agencies' | 'targets' | 'withdrawals' | 'sections' | 'governance' | 'recharge_agencies' | 'withdrawal_methods';
const tabs: {k:Tab;n:string}[] = [
  {k:'gifts',n:'نسب الهدايا'}, {k:'finance',n:'الأرباح والعمولات'}, {k:'packages',n:'باقات الشحن'},
  {k:'payments',n:'طرق الدفع'}, {k:'agents',n:'وكلاء الشحن'}, {k:'recharge_agencies',n:'وكالات الشحن'}, {k:'withdrawal_methods',n:'طرق السحب'}, {k:'agencies',n:'وكالات المضيفين'},
  {k:'targets',n:'التارجت والمهام'}, {k:'withdrawals',n:'الأرباح والسحب'}, {k:'sections',n:'إعدادات مركز المضيف'}, {k:'governance',n:'المسابقات والمخالفات والدعم'},
];
const num = (v: unknown) => Number(v ?? 0);
const fmt = (v: unknown) => formatCompactNumber(num(v));
const today = () => new Date().toISOString().slice(0,10);
const monthEnd = () => { const d=new Date(); return new Date(d.getFullYear(),d.getMonth()+1,0).toISOString().slice(0,10); };

export function HostCommerceAdmin() {
  const {data:cloud} = useCloud();
  const action = useCloudActions();
  const qc = useQueryClient();
  const [tab,setTab] = useState<Tab>('gifts');
  const [busy,setBusy] = useState(false);
  const [packageForm,setPackageForm] = useState<any>({name:'',price_usd:'1',base_coins:'1000',bonus_coins:'0',image_asset_id:'',local_prices:'{}',countries:'',payment_method_ids:[],sort_order:'0',is_active:true});
  const [paymentForm,setPaymentForm] = useState<any>({name:'',description:'',payment_url:'',fee_percent:'0',minimum_amount:'0',maximum_amount:'0',logo_asset_id:'',countries:'',currency_code:'USD',verification_mode:'admin',is_active:true});
  const [agentForm,setAgentForm] = useState<any>({uid:'',email:'',phone:'',password:'',agent_number:'',display_name:'',contact_phone:'',whatsapp_url:'',page_url:'',available_coins:'0',daily_limit_coins:'0',monthly_limit_coins:'0',commission_percent:'0',agency_id:'',status:'active',visible_in_wallet:true});
  const [targetForm,setTargetForm] = useState<any>({scope_type:'host',scope_id:'',period_start:today(),period_end:monthEnd(),target_points:'1000000',reward_config:'[]'});
  const [taskForm,setTaskForm] = useState<any>({title:'',description:'',task_type:'gift_points',reward_points:'0',reward_coins:'0',reward_cash:'0',currency_code:'USD',criteria_target:'0',starts_at:new Date().toISOString().slice(0,16),ends_at:''});
  const [eventForm,setEventForm] = useState<any>({title:'',description:'',starts_at:new Date().toISOString().slice(0,16),ends_at:'',cover_asset_id:'',rules:'{}',rewards:'[]'});
  const [violationForm,setViolationForm] = useState<any>({uid:'',category:'غياب عن النشاط',details:'',severity:'warning'});
  const [withdrawalMethodForm,setWithdrawalMethodForm] = useState<any>({code:'',name:'',currency_code:'USD',countries:'',required_fields:'[]',instructions:'',is_active:true,sort_order:'0'});
  const [assignmentForm,setAssignmentForm] = useState<any>({uid:'',agent_id:''});
  const [rechargeAgencyForm,setRechargeAgencyForm] = useState<any>({name:'',agency_code:'',owner_uid:'',commission_percent:'0',monthly_target_coins:'0',max_agents:'20',contact_phone:'',contact_url:'',logo_asset_id:'',status:'active'});
  const [policyForm,setPolicyForm] = useState<any>(null);
  const [newGiftCategory,setNewGiftCategory] = useState<any>({category:'',title:'',reward_percent:'100'});
  const query = useQuery({
    queryKey:['host-commerce-admin'],
    queryFn:async()=>{
      const names=['gift_reward_policies','gift_reward_assignments','finance_policy_versions','recharge_packages','payment_methods','recharge_agents','recharge_banners','agencies','host_targets','host_tasks','finance_withdrawal_requests','finance_earnings_ledger','host_center_sections','host_violations','host_events','host_support_tickets','host_reward_claims','recharge_agencies','user_recharge_assignments','recharge_package_methods','withdrawal_methods','recharge_agent_transactions'];
      const rows:any={};
      const orderBy:Record<string,string>={gift_reward_policies:'updated_at',gift_reward_assignments:'updated_at',host_center_sections:'sort_order',user_recharge_assignments:'assigned_at',recharge_package_methods:'package_id'};
      const results=await Promise.all(names.map(name=>(supabase as any).from(name).select('*').order(orderBy[name]??'created_at',{ascending:name==='host_center_sections'}).limit(500)));
      results.forEach((r,i)=>{if(r.error)throw new Error(r.error.message);rows[names[i]]=r.data??[];});
      return rows;
    },
    staleTime:15000,
    refetchOnWindowFocus:false,
  });
  const data=query.data??{};
  const profiles=cloud?.profiles??[];
  const catalogGifts=(cloud?.catalog??[]).filter((x:any)=>x.kind==='gift');
  const assets=cloud?.assets??[];
  const currentPolicy=useMemo(()=>[...(data.finance_policy_versions??[])].sort((a:any,b:any)=>Date.parse(b.effective_at)-Date.parse(a.effective_at))[0]??null,[data.finance_policy_versions]);
  const policyShares = {
    host: Number(policyForm?.host_share_percent ?? currentPolicy?.host_share_percent ?? 0),
    agency: Number(policyForm?.agency_share_percent ?? currentPolicy?.agency_share_percent ?? 0),
    platform: Number(policyForm?.platform_share_percent ?? currentPolicy?.platform_share_percent ?? 100),
    rechargeAgent: Number(policyForm?.recharge_agent_share_percent ?? currentPolicy?.recharge_agent_share_percent ?? 0),
    rechargeAgency: Number(policyForm?.recharge_agency_share_percent ?? currentPolicy?.recharge_agency_share_percent ?? 0),
  };
  const hostShareTotal = policyShares.host + policyShares.agency + policyShares.platform;
  const rechargeShareTotal = policyShares.rechargeAgent + policyShares.rechargeAgency;
  const shareValuesValid = Object.values(policyShares).every(v => Number.isFinite(v) && v >= 0 && v <= 100);
  const save = async (fn:()=>Promise<any>,message='تم الحفظ')=>{
    setBusy(true);
    try{const result=await fn();if(result?.error)throw new Error(result.error.message);toast.success(message);await qc.invalidateQueries({queryKey:['host-commerce-admin']});await qc.invalidateQueries({queryKey:['cloud']});}
    catch(e){toast(e instanceof Error?e.message:'تعذر حفظ التعديل');}
    finally{setBusy(false);}
  };
  const findProfile=(uid:string)=>profiles.find((p:any)=>String(p.uid)===uid||p.special_id===uid||p.public_id===uid);
  const editPackage=(p:any)=>setPackageForm({id:p.id,name:p.name,price_usd:String(p.price_usd),base_coins:String(p.base_coins),bonus_coins:String(p.bonus_coins),image_asset_id:p.image_asset_id??'',local_prices:JSON.stringify(p.local_prices??{}),countries:(p.countries??[]).join(','),payment_method_ids:(data.recharge_package_methods??[]).filter((x:any)=>x.package_id===p.id).map((x:any)=>x.payment_method_id),sort_order:String(p.sort_order),is_active:p.is_active});
  const editPayment=(p:any)=>setPaymentForm({id:p.id,name:p.name,description:p.description,payment_url:p.payment_url,fee_percent:String(p.fee_percent),minimum_amount:String(p.minimum_amount),maximum_amount:String(p.maximum_amount),logo_asset_id:p.logo_asset_id??'',countries:(p.countries??[]).join(','),currency_code:p.currency_code??'USD',verification_mode:p.verification_mode,is_active:p.is_active});
  const editAgent=(a:any)=>{const p=profiles.find((x:any)=>x.id===a.user_id);setAgentForm({id:a.id,uid:String(p?.special_id??p?.uid??''),agent_number:a.agent_number,display_name:a.display_name,contact_phone:a.contact_phone,whatsapp_url:a.whatsapp_url,page_url:a.page_url,available_coins:String(a.available_coins),daily_limit_coins:String(a.daily_limit_coins),monthly_limit_coins:String(a.monthly_limit_coins),commission_percent:String(a.commission_percent),agency_id:a.agency_id??'',status:a.status,visible_in_wallet:a.visible_in_wallet});};
  if(query.isLoading)return <Block title="نظام الوكالات والشحن والأرباح"><p className="text-center text-[12px] text-muted-foreground">جارٍ تحميل البيانات...</p></Block>;
  if(query.isError)return <Block title="نظام الوكالات والشحن والأرباح"><p className="text-[12px] text-destructive">{String(query.error)}</p><Button onClick={()=>void query.refetch()}>إعادة المحاولة</Button></Block>;
  return <div className="space-y-3">
    <Block title="نظام الوكالات والشحن والأرباح">
      <p className="text-[11px] leading-relaxed text-muted-foreground">كل تغيير هنا يُحفظ على قاعدة البيانات الحالية. أسعار التحويل المالي تبدأ بصفر حتى تحددها الإدارة؛ نقاط الهدايا ليست أموالاً قابلة للسحب تلقائياً.</p>
      <div className="flex flex-wrap gap-1.5">{tabs.map(t=><button key={t.k} type="button" onClick={()=>setTab(t.k)} className={`rounded-full px-3 py-2 text-[11px] font-bold ${tab===t.k?'bg-primary text-primary-foreground':'bg-muted text-foreground'}`}>{t.n}</button>)}</div>
    </Block>

    {tab==='gifts'&&<>
      <Block title="سياسة استلام الهدايا">
        {(data.gift_reward_policies??[]).map((p:any)=><div key={p.category} className="space-y-2 border-b border-border/60 py-3 last:border-0">
          <div className="flex items-center justify-between gap-2"><b className="text-[13px]">{p.title}</b><span className="text-[10px] text-muted-foreground" dir="ltr">{p.category}</span></div>
          <div className="grid grid-cols-2 gap-2"><Field label="نسبة نقاط الاستلام %"><Input className={fieldClass} type="number" min="0" max="100" step=".01" defaultValue={String(p.reward_percent)} onBlur={e=>void save(()=> (supabase as any).from('gift_reward_policies').update({reward_percent:Math.max(0,Math.min(100,Number(e.target.value)||0)),updated_by:cloud?.profile?.id}).eq('category',p.category))}/></Field>
          <Field label="لون القلب"><Input className={fieldClass} type="color" defaultValue={p.heart_color||'#ef476f'} onBlur={e=>void save(()=> (supabase as any).from('gift_reward_policies').update({heart_color:e.target.value,updated_by:cloud?.profile?.id}).eq('category',p.category))}/></Field></div>
          <Field label="أيقونة القلب (اختياري)"><select className={fieldClass} defaultValue={p.heart_icon_asset_id??''} onChange={e=>void save(()=> (supabase as any).from('gift_reward_policies').update({heart_icon_asset_id:e.target.value||null,updated_by:cloud?.profile?.id}).eq('category',p.category))}><option value="">القلب الافتراضي</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" defaultChecked={p.heart_visible} onChange={e=>void save(()=> (supabase as any).from('gift_reward_policies').update({heart_visible:e.target.checked,updated_by:cloud?.profile?.id}).eq('category',p.category))}/> إظهار القلب أسفل الميكروفون</label>
        </div>)}
      </Block>
      <Block title="تحديد فئة كل هدية">
        {catalogGifts.map((g:any)=>{
          const assigned=(data.gift_reward_assignments??[]).find((x:any)=>x.catalog_id===g.id);
          const defaultCategory=g.metadata?.type==='lucky'?'lucky':g.metadata?.type==='animated'?'luxury':'ordinary';
          return <div key={g.id} className="flex items-center gap-2 border-b border-border/60 py-2 last:border-0">
            <span className="min-w-0 flex-1 truncate text-[11px] font-bold">{g.name}</span>
            <select className="h-9 max-w-[145px] rounded-lg bg-muted px-2 text-[11px]" value={assigned?.category??defaultCategory} onChange={e=>void save(()=> (supabase as any).from('gift_reward_assignments').upsert({catalog_id:g.id,category:e.target.value,updated_by:cloud?.profile?.id}))}>
              {(data.gift_reward_policies??[]).map((policy:any)=><option key={policy.category} value={policy.category}>{policy.title} · {policy.reward_percent}%</option>)}
            </select>
          </div>;
        })}
        {!catalogGifts.length&&<Empty text="لا توجد هدايا منشورة حالياً"/>}
      </Block>
      <Block title="إضافة فئة هدايا قابلة للتعديل">
        <div className="grid grid-cols-2 gap-2"><Field label="مفتاح الفئة بالإنجليزية"><Input className={fieldClass} value={newGiftCategory.category} onChange={e=>setNewGiftCategory((p:any)=>({...p,category:e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,'_')}))}/></Field><Field label="اسم الفئة"><Input className={fieldClass} value={newGiftCategory.title} onChange={e=>setNewGiftCategory((p:any)=>({...p,title:e.target.value}))}/></Field><Field label="نسبة النقاط %"><Input className={fieldClass} type="number" min="0" max="100" value={newGiftCategory.reward_percent} onChange={e=>setNewGiftCategory((p:any)=>({...p,reward_percent:e.target.value}))}/></Field></div>
        <Button className="w-full" disabled={busy||!newGiftCategory.category||!newGiftCategory.title.trim()} onClick={()=>void save(()=> (supabase as any).from('gift_reward_policies').upsert({category:newGiftCategory.category,title:newGiftCategory.title,reward_percent:num(newGiftCategory.reward_percent),enabled:true,heart_visible:true,updated_by:cloud?.profile?.id}),'تم إضافة فئة الهدايا')}>إضافة الفئة</Button>
      </Block>
      <Block title="تنبيه المحاسبة"><p className="text-[11px] leading-relaxed text-muted-foreground">النقاط المعروضة في القلب مستقلة تماماً عن العملات والماس والأرباح المالية. الهدايا المرتجعة يمكن عكسها من سجل الهدية الإداري؛ لا يُسمح بتعديل رصيد النقاط مباشرة.</p></Block>
    </>}

    {tab==='finance'&&<>
      <Block title="سياسة الأرباح الجديدة">
        <p className="text-[10.5px] text-muted-foreground">كل حفظ ينشئ نسخة سياسة بتاريخ سريان جديد، ولا يغيّر نسب العمليات السابقة.</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['host_share_percent','حصة المضيف %'],['agency_share_percent','عمولة الوكالة %'],['platform_share_percent','حصة التطبيق %'],
            ['currency_per_1000_points','قيمة كل 1000 نقطة بالعملة'],['custom_recharge_price_per_1000','سعر الشحن المخصص لكل 1000 عملة بالدولار'],['min_custom_recharge_coins','أقل شحن مخصص'],['max_custom_recharge_coins','أقصى شحن مخصص'],['recharge_agent_share_percent','حصة وكيل الشحن %'],['recharge_agency_share_percent','حصة وكالة الشحن %'],['withdrawal_fee_percent','رسوم السحب %'],['minimum_withdrawal','الحد الأدنى للسحب'],
            ['settlement_days','أيام التسوية'],
          ].map(([k,label])=><Field key={k} label={label}><Input className={fieldClass} type="number" min="0" step=".01" value={policyForm?.[k]??String(currentPolicy?.[k]??0)} onChange={e=>setPolicyForm((p:any)=>({...p,[k]:e.target.value}))}/></Field>)}
          <Field label="رمز العملة"><Input className={fieldClass} value={policyForm?.currency_code??currentPolicy?.currency_code??'USD'} onChange={e=>setPolicyForm((p:any)=>({...p,currency_code:e.target.value.toUpperCase()}))}/></Field>
          <Field label="تاريخ السريان"><Input className={fieldClass} type="datetime-local" value={policyForm?.effective_at??new Date().toISOString().slice(0,16)} onChange={e=>setPolicyForm((p:any)=>({...p,effective_at:e.target.value}))}/></Field>
        </div>
        <div className="rounded-lg border border-border/60 bg-muted/40 p-2 text-[10.5px] leading-relaxed">
          <p className={hostShareTotal>100.0001?'text-destructive font-bold':'text-muted-foreground'}>حصص المضيف والوكالة والتطبيق: {Number.isFinite(hostShareTotal)?hostShareTotal.toFixed(2):'—'}% من 100%</p>
          <p className={rechargeShareTotal>100.0001?'text-destructive font-bold':'text-muted-foreground'}>حصص وكيل الشحن ووكالة الشحن: {Number.isFinite(rechargeShareTotal)?rechargeShareTotal.toFixed(2):'—'}% من 100%</p>
          {!shareValuesValid&&<p className="mt-1 font-bold text-destructive">راجع النسب: يجب أن تكون كل نسبة بين 0 و100.</p>}
        </div>
        <Button className="w-full" disabled={busy} onClick={()=>{
          if(!shareValuesValid){toast('كل نسبة يجب أن تكون رقماً من 0 إلى 100');return;}
          if(hostShareTotal>100.0001){toast(`مجموع المضيف والوكالة والتطبيق ${hostShareTotal.toFixed(2)}%؛ يجب ألا يتجاوز 100%. خفّض إحدى النسب.`);return;}
          if(rechargeShareTotal>100.0001){toast(`مجموع وكيل الشحن ووكالة الشحن ${rechargeShareTotal.toFixed(2)}%؛ يجب ألا يتجاوز 100%.`);return;}
          void save(()=> (supabase as any).from('finance_policy_versions').insert({
          host_share_percent:policyShares.host,
          agency_share_percent:policyShares.agency,
          recharge_agent_share_percent:policyShares.rechargeAgent,
          recharge_agency_share_percent:policyShares.rechargeAgency,
          platform_share_percent:policyShares.platform,
          currency_per_1000_points:Number(policyForm?.currency_per_1000_points??currentPolicy?.currency_per_1000_points??0),
          custom_recharge_price_per_1000:Number(policyForm?.custom_recharge_price_per_1000??currentPolicy?.custom_recharge_price_per_1000??0),
          min_custom_recharge_coins:Number(policyForm?.min_custom_recharge_coins??currentPolicy?.min_custom_recharge_coins??1000),
          max_custom_recharge_coins:Number(policyForm?.max_custom_recharge_coins??currentPolicy?.max_custom_recharge_coins??1000000000),
          currency_code:String(policyForm?.currency_code??currentPolicy?.currency_code??'USD'),
          withdrawal_fee_percent:Number(policyForm?.withdrawal_fee_percent??currentPolicy?.withdrawal_fee_percent??0),
          minimum_withdrawal:Number(policyForm?.minimum_withdrawal??currentPolicy?.minimum_withdrawal??0),
          settlement_days:Number(policyForm?.settlement_days??currentPolicy?.settlement_days??0),
          effective_at:new Date(policyForm?.effective_at??new Date()).toISOString(),created_by:cloud?.profile?.id
        }), 'تم نشر نسخة سياسة مالية جديدة');
        }}>حفظ ونشر السياسة</Button>
        <p className="text-[10px] text-muted-foreground">الحالية: المضيف {currentPolicy?.host_share_percent??0}% · الوكالة {currentPolicy?.agency_share_percent??0}% · التطبيق {currentPolicy?.platform_share_percent??100}% · {currentPolicy?.currency_per_1000_points??0} لكل 1000 نقطة.</p>
      </Block>
    </>}

    {tab==='packages'&&<>
      <Block title={packageForm.id?'تعديل باقة الشحن':'إضافة باقة شحن'}>
        <Field label="اسم الباقة"><Input className={fieldClass} value={packageForm.name} onChange={e=>setPackageForm((p:any)=>({...p,name:e.target.value}))}/></Field>
        <Field label="الأسعار المحلية حسب الدولة (JSON)"><Input className={fieldClass} value={packageForm.local_prices??'{}'} onChange={e=>setPackageForm((p:any)=>({...p,local_prices:e.target.value}))}/></Field>
        <Field label="الدول المسموح بها (رموز ISO مفصولة بفاصلة، اتركه فارغاً للجميع)"><Input className={fieldClass} value={packageForm.countries??''} onChange={e=>setPackageForm((p:any)=>({...p,countries:e.target.value}))}/></Field>
        <Field label="صورة الباقة"><select className={fieldClass} value={packageForm.image_asset_id??''} onChange={e=>setPackageForm((p:any)=>({...p,image_asset_id:e.target.value}))}><option value="">أيقونة العملات الافتراضية</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="السعر بالدولار"><Input className={fieldClass} type="number" min="0" step=".01" value={packageForm.price_usd} onChange={e=>setPackageForm((p:any)=>({...p,price_usd:e.target.value}))}/></Field>
          <Field label="العملات الأساسية"><Input className={fieldClass} type="number" min="1" value={packageForm.base_coins} onChange={e=>setPackageForm((p:any)=>({...p,base_coins:e.target.value}))}/></Field>
          <Field label="العملات الإضافية"><Input className={fieldClass} type="number" min="0" value={packageForm.bonus_coins} onChange={e=>setPackageForm((p:any)=>({...p,bonus_coins:e.target.value}))}/></Field>
          <Field label="ترتيب الظهور"><Input className={fieldClass} type="number" value={packageForm.sort_order} onChange={e=>setPackageForm((p:any)=>({...p,sort_order:e.target.value}))}/></Field>
        </div>
        <Field label="طرق الدفع المسموحة لهذه الباقة"><div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary p-2">{(data.payment_methods??[]).filter((m:any)=>m.is_active).map((m:any)=><label key={m.id} className="flex items-center gap-2 text-[10px]"><input type="checkbox" checked={(packageForm.payment_method_ids??[]).includes(m.id)} onChange={e=>setPackageForm((p:any)=>({...p,payment_method_ids:e.target.checked?[...(p.payment_method_ids??[]),m.id]:(p.payment_method_ids??[]).filter((id:string)=>id!==m.id)}))}/>{m.name}</label>)}</div><small className="text-[9px] text-muted-foreground">إذا لم تحدد أي طريقة، تظهر جميع طرق الدفع المتاحة.</small></Field>
        <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={!!packageForm.is_active} onChange={e=>setPackageForm((p:any)=>({...p,is_active:e.target.checked}))}/> الباقة مفعّلة</label>
        <div className="flex gap-2"><Button className="flex-1" disabled={busy||!packageForm.name.trim()||num(packageForm.base_coins)<=0} onClick={()=>void save(async()=>{const result=await (supabase as any).from('recharge_packages').upsert({...(packageForm.id?{id:packageForm.id}:{}),name:packageForm.name.trim(),price_usd:num(packageForm.price_usd),base_coins:num(packageForm.base_coins),bonus_coins:num(packageForm.bonus_coins),image_asset_id:packageForm.image_asset_id||null,local_prices:JSON.parse(packageForm.local_prices||'{}'),countries:packageForm.countries.split(',').map((x:string)=>x.trim().toUpperCase()).filter(Boolean),sort_order:num(packageForm.sort_order),is_active:packageForm.is_active,updated_at:new Date().toISOString()}).select('id').single();if(result.error)throw result.error;const del=await (supabase as any).from('recharge_package_methods').delete().eq('package_id',result.data.id);if(del.error)throw del.error;if((packageForm.payment_method_ids??[]).length){const ins=await (supabase as any).from('recharge_package_methods').insert(packageForm.payment_method_ids.map((id:string)=>({package_id:result.data.id,payment_method_id:id})));if(ins.error)throw ins.error;}return result;},'تم حفظ الباقة')}>حفظ الباقة</Button><Button variant="outline" onClick={()=>setPackageForm({name:'',price_usd:'1',base_coins:'1000',bonus_coins:'0',image_asset_id:'',local_prices:'{}',countries:'',payment_method_ids:[],sort_order:'0',is_active:true})}>جديد</Button></div>
      </Block>
      <Block title="الباقات المنشورة">{(data.recharge_packages??[]).map((p:any)=><div key={p.id} className="flex items-center gap-2 border-b border-border/60 py-2 last:border-0"><div className="min-w-0 flex-1"><b className="block text-[12px]">{p.name}</b><span className="text-[10px] text-muted-foreground">{p.price_usd} USD · {fmt(p.total_coins)} Coin</span></div><Button size="sm" variant="outline" onClick={()=>editPackage(p)}>تعديل</Button><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('recharge_packages').update({is_active:!p.is_active}).eq('id',p.id),p.is_active?'تم إيقاف الباقة':'تم تفعيل الباقة')}>{p.is_active?'إيقاف':'تفعيل'}</Button></div>)}{!(data.recharge_packages??[]).length&&<Empty text="لم تتم إضافة باقات بعد"/>}</Block>
    </>}

    {tab==='payments'&&<>
      <Block title={paymentForm.id?'تعديل طريقة دفع':'إضافة طريقة دفع'}>
        <Field label="اسم الطريقة"><Input className={fieldClass} value={paymentForm.name} onChange={e=>setPaymentForm((p:any)=>({...p,name:e.target.value}))}/></Field>
        <Field label="الوصف"><Input className={fieldClass} value={paymentForm.description} onChange={e=>setPaymentForm((p:any)=>({...p,description:e.target.value}))}/></Field>
        <Field label="رابط الدفع أو صفحة التعليمات"><Input className={fieldClass} dir="ltr" value={paymentForm.payment_url} onChange={e=>setPaymentForm((p:any)=>({...p,payment_url:e.target.value}))}/></Field>
        <Field label="شعار طريقة الدفع"><select className={fieldClass} value={paymentForm.logo_asset_id??''} onChange={e=>setPaymentForm((p:any)=>({...p,logo_asset_id:e.target.value}))}><option value="">بدون شعار</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="رسوم الخدمة %"><Input className={fieldClass} type="number" value={paymentForm.fee_percent} onChange={e=>setPaymentForm((p:any)=>({...p,fee_percent:e.target.value}))}/></Field>
          <Field label="الدول (رموز مفصولة بفاصلة)"><Input className={fieldClass} value={paymentForm.countries} onChange={e=>setPaymentForm((p:any)=>({...p,countries:e.target.value}))}/></Field>
          <Field label="أقل مبلغ"><Input className={fieldClass} type="number" value={paymentForm.minimum_amount} onChange={e=>setPaymentForm((p:any)=>({...p,minimum_amount:e.target.value}))}/></Field>
          <Field label="أكبر مبلغ"><Input className={fieldClass} type="number" value={paymentForm.maximum_amount} onChange={e=>setPaymentForm((p:any)=>({...p,maximum_amount:e.target.value}))}/></Field>
        </div>
        <Field label="عملة طريقة الدفع"><Input className={fieldClass} value={paymentForm.currency_code??'USD'} onChange={e=>setPaymentForm((p:any)=>({...p,currency_code:e.target.value.toUpperCase()}))}/></Field>
        <Field label="طريقة التحقق"><select className={fieldClass} value={paymentForm.verification_mode} onChange={e=>setPaymentForm((p:any)=>({...p,verification_mode:e.target.value}))}><option value="admin">اعتماد الإدارة</option><option value="provider">مزود الدفع</option><option value="agent">وكيل معتمد</option></select></Field>
        <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={!!paymentForm.is_active} onChange={e=>setPaymentForm((p:any)=>({...p,is_active:e.target.checked}))}/> مفعّلة</label>
        <div className="flex gap-2"><Button className="flex-1" disabled={busy||!paymentForm.name.trim()} onClick={()=>void save(()=> (supabase as any).from('payment_methods').upsert({...(paymentForm.id?{id:paymentForm.id}:{}),name:paymentForm.name.trim(),description:paymentForm.description,payment_url:paymentForm.payment_url,logo_asset_id:paymentForm.logo_asset_id||null,fee_percent:num(paymentForm.fee_percent),minimum_amount:num(paymentForm.minimum_amount),maximum_amount:num(paymentForm.maximum_amount),countries:paymentForm.countries.split(',').map((x:string)=>x.trim().toUpperCase()).filter(Boolean),currency_code:paymentForm.currency_code||'USD',verification_mode:paymentForm.verification_mode,is_active:paymentForm.is_active,updated_at:new Date().toISOString()}),'تم حفظ طريقة الدفع')}>حفظ الطريقة</Button><Button variant="outline" onClick={()=>setPaymentForm({name:'',description:'',payment_url:'',fee_percent:'0',minimum_amount:'0',maximum_amount:'0',logo_asset_id:'',countries:'',verification_mode:'admin',is_active:true})}>جديد</Button></div>
      </Block>
      <Block title="طرق الدفع">{(data.payment_methods??[]).map((p:any)=><div key={p.id} className="flex items-center gap-2 border-b border-border/60 py-2 last:border-0"><span className="min-w-0 flex-1 text-[12px] font-bold">{p.name}<small className="block text-[10px] text-muted-foreground">{p.verification_mode} · {p.countries?.join(', ')||'كل الدول'}</small></span><Button size="sm" variant="outline" onClick={()=>editPayment(p)}>تعديل</Button></div>)}{!(data.payment_methods??[]).length&&<Empty text="لا توجد طرق دفع بعد"/>}</Block>
    </>}

    {tab==='withdrawal_methods'&&<>
      <Block title="إضافة أو تعديل طريقة سحب">
        <div className="grid grid-cols-2 gap-2"><Field label="الاسم الظاهر"><Input className={fieldClass} value={withdrawalMethodForm.name} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,name:e.target.value}))}/></Field><Field label="كود فريد"><Input className={fieldClass} value={withdrawalMethodForm.code} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,code:e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,'_')}))}/></Field><Field label="العملة"><Input className={fieldClass} value={withdrawalMethodForm.currency_code} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,currency_code:e.target.value.toUpperCase()}))}/></Field><Field label="الدول المسموحة (ISO)"><Input className={fieldClass} value={withdrawalMethodForm.countries} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,countries:e.target.value}))}/></Field></div>
        <Field label="الحقول المطلوبة (JSON array)"><Input className={fieldClass} value={withdrawalMethodForm.required_fields} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,required_fields:e.target.value}))}/></Field>
        <Field label="تعليمات السحب"><Input className={fieldClass} value={withdrawalMethodForm.instructions} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,instructions:e.target.value}))}/></Field>
        <Field label="ترتيب العرض"><Input className={fieldClass} type="number" value={withdrawalMethodForm.sort_order} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,sort_order:e.target.value}))}/></Field>
        <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={!!withdrawalMethodForm.is_active} onChange={e=>setWithdrawalMethodForm((p:any)=>({...p,is_active:e.target.checked}))}/> مفعّلة</label>
        <Button className="w-full" disabled={busy||!withdrawalMethodForm.code.trim()||!withdrawalMethodForm.name.trim()} onClick={()=>void save(()=> (supabase as any).from('withdrawal_methods').upsert({...(withdrawalMethodForm.id?{id:withdrawalMethodForm.id}:{}),code:withdrawalMethodForm.code,name:withdrawalMethodForm.name,currency_code:withdrawalMethodForm.currency_code,countries:withdrawalMethodForm.countries.split(',').map((x:string)=>x.trim().toUpperCase()).filter(Boolean),required_fields:JSON.parse(withdrawalMethodForm.required_fields||'[]'),instructions:withdrawalMethodForm.instructions,is_active:withdrawalMethodForm.is_active,sort_order:num(withdrawalMethodForm.sort_order),updated_at:new Date().toISOString()}),'تم حفظ طريقة السحب')}>حفظ طريقة السحب</Button>
      </Block>
      <Block title="طرق السحب المتاحة">{(data.withdrawal_methods??[]).map((m:any)=><div key={m.id} className="flex items-center justify-between border-b border-border/60 py-2 text-[10px] last:border-0"><span><b>{m.name}</b><small className="block text-muted-foreground">{m.code} · {m.currency_code} · {(m.countries??[]).join(', ')||'كل الدول'} · {m.is_active?'نشطة':'موقوفة'}</small></span><Button size="sm" variant="outline" onClick={()=>setWithdrawalMethodForm({id:m.id,code:m.code,name:m.name,currency_code:m.currency_code,countries:(m.countries??[]).join(','),required_fields:JSON.stringify(m.required_fields??[]),instructions:m.instructions,is_active:m.is_active,sort_order:String(m.sort_order)})}>تعديل</Button></div>)}{!(data.withdrawal_methods??[]).length&&<Empty text="لم تتم إضافة طرق سحب بعد"/>}</Block>
    </>}
    {tab==='recharge_agencies'&&<>
      <Block title="إضافة أو تعديل وكالة شحن">
        <Field label="اسم الوكالة"><Input className={fieldClass} value={rechargeAgencyForm.name} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,name:e.target.value}))}/></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="كود الوكالة الفريد"><Input className={fieldClass} value={rechargeAgencyForm.agency_code} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,agency_code:e.target.value.toUpperCase()}))}/></Field><Field label="ID مالك الوكالة"><Input className={fieldClass} value={rechargeAgencyForm.owner_uid} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,owner_uid:e.target.value}))}/></Field><Field label="عمولة الوكالة %"><Input className={fieldClass} type="number" value={rechargeAgencyForm.commission_percent} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,commission_percent:e.target.value}))}/></Field><Field label="التارجت الشهري بالعملات"><Input className={fieldClass} type="number" value={rechargeAgencyForm.monthly_target_coins} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,monthly_target_coins:e.target.value}))}/></Field><Field label="الحد الأقصى للوكلاء"><Input className={fieldClass} type="number" value={rechargeAgencyForm.max_agents} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,max_agents:e.target.value}))}/></Field><Field label="رقم التواصل"><Input className={fieldClass} value={rechargeAgencyForm.contact_phone} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,contact_phone:e.target.value}))}/></Field></div>
        <Field label="رابط التواصل"><Input className={fieldClass} value={rechargeAgencyForm.contact_url} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,contact_url:e.target.value}))}/></Field>
        <Field label="شعار الوكالة"><select className={fieldClass} value={rechargeAgencyForm.logo_asset_id} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,logo_asset_id:e.target.value}))}><option value="">بدون شعار</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label="الحالة"><select className={fieldClass} value={rechargeAgencyForm.status} onChange={e=>setRechargeAgencyForm((p:any)=>({...p,status:e.target.value}))}><option value="active">نشطة</option><option value="pending">معلقة</option><option value="suspended">موقوفة</option></select></Field>
        <Button className="w-full" disabled={busy||!rechargeAgencyForm.name.trim()||!rechargeAgencyForm.agency_code.trim()} onClick={()=>{const owner=findProfile(rechargeAgencyForm.owner_uid);void save(()=> (supabase as any).from('recharge_agencies').upsert({...(rechargeAgencyForm.id?{id:rechargeAgencyForm.id}:{}),name:rechargeAgencyForm.name,agency_code:rechargeAgencyForm.agency_code,owner_id:owner?.id??null,commission_percent:num(rechargeAgencyForm.commission_percent),monthly_target_coins:num(rechargeAgencyForm.monthly_target_coins),max_agents:num(rechargeAgencyForm.max_agents),contact_phone:rechargeAgencyForm.contact_phone,contact_url:rechargeAgencyForm.contact_url,logo_asset_id:rechargeAgencyForm.logo_asset_id||null,status:rechargeAgencyForm.status,created_by:cloud?.profile?.id,updated_at:new Date().toISOString()}),'تم حفظ وكالة الشحن');}}>حفظ وكالة الشحن</Button>
      </Block>
      <Block title="وكالات الشحن المسجلة">{(data.recharge_agencies??[]).map((a:any)=><div key={a.id} className="flex items-center gap-2 border-b border-border/60 py-2 text-[11px] last:border-0"><span className="min-w-0 flex-1"><b className="block">{a.name} · {a.agency_code}</b><small className="text-muted-foreground">عمولة {a.commission_percent}% · رصيد العمولة {fmt(a.commission_balance_coins)} · {(data.recharge_agents??[]).filter((x:any)=>x.agency_id===a.id).length} وكيل · {fmt((data.recharge_agent_transactions??[]).filter((x:any)=>x.agency_id===a.id).reduce((n:number,x:any)=>n+Number(x.coins??0),0))} عملة مشحونة · {a.status}</small></span><Button size="sm" variant="outline" onClick={()=>setRechargeAgencyForm({id:a.id,name:a.name,agency_code:a.agency_code,owner_uid:profiles.find((p:any)=>p.id===a.owner_id)?.special_id??'',commission_percent:String(a.commission_percent),monthly_target_coins:String(a.monthly_target_coins),max_agents:String(a.max_agents),contact_phone:a.contact_phone,contact_url:a.contact_url,logo_asset_id:a.logo_asset_id??'',status:a.status})}>تعديل</Button><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('recharge_agencies').update({status:a.status==='active'?'suspended':'active'}).eq('id',a.id),'تم تحديث حالة الوكالة')}>{a.status==='active'?'إيقاف':'تفعيل'}</Button></div>)}{!(data.recharge_agencies??[]).length&&<Empty text="لا توجد وكالات شحن"/>}</Block>
    </>}
    {tab==='agents'&&<>
      <Block title={agentForm.id?'تعديل وكيل شحن':'إضافة وكيل شحن'}>
        <Field label="ID المستخدم الموجود بالتطبيق"><Input className={fieldClass} value={agentForm.uid} onChange={e=>setAgentForm((p:any)=>({...p,uid:e.target.value}))}/></Field>
        <div className="rounded-lg bg-muted p-2 text-[11px]">{findProfile(agentForm.uid)?`الحساب: ${findProfile(agentForm.uid).name} · ID ${findProfile(agentForm.uid).special_id??findProfile(agentForm.uid).uid}`:'اكتب ID مستخدم موجود حتى يتم ربط الوكالة بحسابه'}</div>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['agent_number','رقم الوكيل'],['display_name','اسم الوكيل'],['contact_phone','رقم التواصل'],['whatsapp_url','رابط واتساب'],['page_url','رابط صفحة الوكيل'],
            ['available_coins','رصيد الشحن المخصص'],['daily_limit_coins','الحد اليومي للعملات'],['monthly_limit_coins','الحد الشهري للعملات'],['commission_percent','العمولة %']
          ].map(([k,label])=><Field key={k} label={label}><Input className={fieldClass} value={agentForm[k]} onChange={e=>setAgentForm((p:any)=>({...p,[k]:e.target.value}))}/></Field>)}
        </div>
        <Field label="وكالة الشحن"><select className={fieldClass} value={agentForm.agency_id??''} onChange={e=>setAgentForm((p:any)=>({...p,agency_id:e.target.value}))}><option value="">مستقل</option>{(data.recharge_agencies??[]).map((a:any)=><option key={a.id} value={a.id}>{a.name} · {a.agency_code}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="الحالة"><select className={fieldClass} value={agentForm.status} onChange={e=>setAgentForm((p:any)=>({...p,status:e.target.value}))}><option value="active">نشط</option><option value="suspended">موقوف</option><option value="pending">معلق</option></select></Field><label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={!!agentForm.visible_in_wallet} onChange={e=>setAgentForm((p:any)=>({...p,visible_in_wallet:e.target.checked}))}/> إظهاره في المحفظة</label></div>
        <div className="flex gap-2"><Button className="flex-1" disabled={busy||!findProfile(agentForm.uid)||!agentForm.agent_number.trim()||!agentForm.display_name.trim()} onClick={async()=>{const user=findProfile(agentForm.uid);if(!user)return;await save(async()=>{const r=await (supabase as any).from('recharge_agents').upsert({...(agentForm.id?{id:agentForm.id}:{}),user_id:user.id,agent_number:agentForm.agent_number,display_name:agentForm.display_name,contact_phone:agentForm.contact_phone,whatsapp_url:agentForm.whatsapp_url,page_url:agentForm.page_url,available_coins:num(agentForm.available_coins),daily_limit_coins:num(agentForm.daily_limit_coins),monthly_limit_coins:num(agentForm.monthly_limit_coins),commission_percent:num(agentForm.commission_percent),agency_id:agentForm.agency_id||null,status:agentForm.status,visible_in_wallet:agentForm.visible_in_wallet,created_by:cloud?.profile?.id,updated_at:new Date().toISOString()});if(r.error)throw r.error;await action('role',{uid:agentForm.uid,role:'recharge_agent',enabled:true},'');return r;},'تم حفظ وكيل الشحن وربط صلاحياته');}}>حفظ الوكيل</Button><Button variant="outline" onClick={()=>setAgentForm({uid:'',email:'',phone:'',password:'',agent_number:'',display_name:'',contact_phone:'',whatsapp_url:'',page_url:'',available_coins:'0',daily_limit_coins:'0',monthly_limit_coins:'0',commission_percent:'0',agency_id:'',status:'active',visible_in_wallet:true})}>جديد</Button></div>
      </Block>
      <Block title="إنشاء حساب دخول جديد لوكيل الشحن">
        <p className="text-[10px] text-muted-foreground">ينشئ حساب تسجيل دخول فعلياً بالبريد أو الهاتف وكلمة مرور، ثم يربطه تلقائياً بدور وكيل الشحن.</p>
        <div className="grid grid-cols-2 gap-2"><Field label="البريد الإلكتروني"><Input className={fieldClass} type="email" value={agentForm.email??''} onChange={e=>setAgentForm((p:any)=>({...p,email:e.target.value}))}/></Field><Field label="رقم الهاتف"><Input className={fieldClass} value={agentForm.phone??''} onChange={e=>setAgentForm((p:any)=>({...p,phone:e.target.value}))}/></Field><Field label="اسم الوكيل"><Input className={fieldClass} value={agentForm.display_name} onChange={e=>setAgentForm((p:any)=>({...p,display_name:e.target.value}))}/></Field><Field label="رقم الوكيل الفريد"><Input className={fieldClass} value={agentForm.agent_number} onChange={e=>setAgentForm((p:any)=>({...p,agent_number:e.target.value.toUpperCase()}))}/></Field></div>
        <Field label="كلمة مرور أولية (8 أحرف على الأقل)"><Input className={fieldClass} type="password" autoComplete="new-password" value={agentForm.password??''} onChange={e=>setAgentForm((p:any)=>({...p,password:e.target.value}))}/></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="رقم التواصل"><Input className={fieldClass} value={agentForm.contact_phone} onChange={e=>setAgentForm((p:any)=>({...p,contact_phone:e.target.value}))}/></Field><Field label="العمولة %"><Input className={fieldClass} type="number" value={agentForm.commission_percent} onChange={e=>setAgentForm((p:any)=>({...p,commission_percent:e.target.value}))}/></Field><Field label="رصيد الشحن الأولي"><Input className={fieldClass} type="number" value={agentForm.available_coins} onChange={e=>setAgentForm((p:any)=>({...p,available_coins:e.target.value}))}/></Field><Field label="وكالة الشحن"><select className={fieldClass} value={agentForm.agency_id??''} onChange={e=>setAgentForm((p:any)=>({...p,agency_id:e.target.value}))}><option value="">مستقل</option>{(data.recharge_agencies??[]).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field></div>
        <Button className="w-full" disabled={busy||(!(agentForm.email??'').trim()&&!(agentForm.phone??'').trim())||(agentForm.password??'').length<8||!agentForm.display_name.trim()||!agentForm.agent_number.trim()} onClick={()=>void save(async()=>{const {data:created,error}=await (supabase as any).functions.invoke('create-recharge-agent',{body:{email:agentForm.email,phone:agentForm.phone,password:agentForm.password,display_name:agentForm.display_name,agent_number:agentForm.agent_number,agency_id:agentForm.agency_id||null,available_coins:num(agentForm.available_coins),daily_limit_coins:num(agentForm.daily_limit_coins),monthly_limit_coins:num(agentForm.monthly_limit_coins),commission_percent:num(agentForm.commission_percent),contact_phone:agentForm.contact_phone,whatsapp_url:agentForm.whatsapp_url,page_url:agentForm.page_url}});if(error)throw error;if(!created?.ok)throw new Error(created?.error||'تعذر إنشاء حساب الوكيل');setAgentForm((p:any)=>({...p,email:'',phone:'',password:'',uid:''}));return created;},'تم إنشاء حساب وكيل الشحن بنجاح')}>إنشاء الحساب وربط الوكيل</Button>
      </Block>
      <Block title="تعيين مستخدم إلى وكيل شحن">
        <Field label="ID المستخدم"><Input className={fieldClass} value={assignmentForm.uid} onChange={e=>setAssignmentForm((p:any)=>({...p,uid:e.target.value}))}/></Field>
        <div className="rounded-lg bg-muted p-2 text-[11px]">{findProfile(assignmentForm.uid)?.display_name??findProfile(assignmentForm.uid)?.name??'اكتب ID مستخدم موجود'}</div>
        <Field label="وكيل الشحن"><select className={fieldClass} value={assignmentForm.agent_id} onChange={e=>setAssignmentForm((p:any)=>({...p,agent_id:e.target.value}))}><option value="">اختر الوكيل</option>{(data.recharge_agents??[]).map((a:any)=><option key={a.id} value={a.id}>{a.display_name} · {a.agent_number}</option>)}</select></Field>
        <Button className="w-full" disabled={busy||!findProfile(assignmentForm.uid)||!assignmentForm.agent_id} onClick={()=>{const user=findProfile(assignmentForm.uid);if(user)void save(()=> (supabase as any).from('user_recharge_assignments').upsert({user_id:user.id,agent_id:assignmentForm.agent_id,assigned_by:cloud?.profile?.id},{onConflict:'user_id'}),'تم تعيين وكيل الشحن وإشعار المستخدم');}}>تعيين الوكيل</Button>
      </Block>
      <Block title="المستخدمون المرتبطون بوكلاء الشحن">{(data.user_recharge_assignments??[]).map((x:any)=><div key={x.user_id} className="flex items-center justify-between border-b border-border/60 py-2 text-[10px] last:border-0"><span>{profiles.find((p:any)=>p.id===x.user_id)?.display_name??profiles.find((p:any)=>p.id===x.user_id)?.name??x.user_id.slice(0,8)} ← {(data.recharge_agents??[]).find((a:any)=>a.id===x.agent_id)?.display_name??'وكيل'}</span><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('user_recharge_assignments').delete().eq('user_id',x.user_id),'تم إلغاء التعيين')}>إلغاء</Button></div>)}{!(data.user_recharge_assignments??[]).length&&<Empty text="لا توجد تعيينات"/>}</Block>
      <Block title="وكلاء الشحن">{(data.recharge_agents??[]).map((a:any)=><div key={a.id} className="flex items-center gap-2 border-b border-border/60 py-2 last:border-0"><span className="min-w-0 flex-1"><b className="block text-[12px]">{a.display_name} · {a.agent_number}</b><small className="text-[10px] text-muted-foreground">رصيد {fmt(a.available_coins)} · عمولة {a.commission_percent}% · {data.recharge_agencies?.find((x:any)=>x.id===a.agency_id)?.name??'مستقل'} · {a.status}</small></span><Button size="sm" variant="outline" onClick={()=>editAgent(a)}>تعديل</Button></div>)}{!(data.recharge_agents??[]).length&&<Empty text="لا يوجد وكلاء شحن بعد"/>}</Block>
      <Block title="تعيين وكيل لمستخدم"><AssignRechargeAgent profiles={profiles} agents={data.recharge_agents??[]} save={save}/></Block>
      <Block title="بنرات المحفظة">
        <RechargeBannerForm agents={data.recharge_agents??[]} assets={assets} rows={data.recharge_banners??[]} save={save} adminId={cloud?.profile?.id}/>
      </Block>
    </>}

    {tab==='agencies'&&<>
      <Block title="وكالات المضيفين">
        {(data.agencies??[]).map((a:any)=>{
          const owner=profiles.find((p:any)=>p.id===a.owner_id);
          return <AgencyEditor key={a.id} agency={a} owner={owner} assets={assets} save={save}/>;
        })}
        {!(data.agencies??[]).length&&<Empty text="لا توجد وكالات مسجلة"/>}
      </Block>
    </>}

    {tab==='targets'&&<>
      <Block title="تحديد تارجت مضيف أو وكالة">
        <Field label="نوع الهدف"><select className={fieldClass} value={targetForm.scope_type} onChange={e=>setTargetForm((p:any)=>({...p,scope_type:e.target.value}))}><option value="host">مضيف</option><option value="agency">وكالة</option></select></Field>
        <Field label={targetForm.scope_type==='host'?'ID المضيف':'اختيار الوكالة'}>{targetForm.scope_type==='host'?<Input className={fieldClass} value={targetForm.scope_id} onChange={e=>setTargetForm((p:any)=>({...p,scope_id:e.target.value}))}/>:<select className={fieldClass} value={targetForm.scope_id} onChange={e=>setTargetForm((p:any)=>({...p,scope_id:e.target.value}))}><option value="">اختر وكالة</option>{(data.agencies??[]).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select>}</Field>
        <div className="grid grid-cols-2 gap-2"><Field label="بداية الفترة"><Input className={fieldClass} type="date" value={targetForm.period_start} onChange={e=>setTargetForm((p:any)=>({...p,period_start:e.target.value}))}/></Field><Field label="نهاية الفترة"><Input className={fieldClass} type="date" value={targetForm.period_end} onChange={e=>setTargetForm((p:any)=>({...p,period_end:e.target.value}))}/></Field></div>
        <Field label="التارجت بالنقاط المؤهلة"><Input className={fieldClass} type="number" min="0" value={targetForm.target_points} onChange={e=>setTargetForm((p:any)=>({...p,target_points:e.target.value}))}/></Field>
        <Field label="المكافآت عند بلوغ النسب (JSON)"><Input className={fieldClass} value={targetForm.reward_config} onChange={e=>setTargetForm((p:any)=>({...p,reward_config:e.target.value}))}/></Field>
        <Button className="w-full" disabled={busy||!targetForm.scope_id||num(targetForm.target_points)<=0} onClick={()=>void save(()=> (supabase as any).from('host_targets').insert({scope_type:targetForm.scope_type,scope_id:targetForm.scope_type==='host'?(findProfile(targetForm.scope_id)?.id??targetForm.scope_id):targetForm.scope_id,period_start:targetForm.period_start,period_end:targetForm.period_end,target_points:num(targetForm.target_points),reward_config:JSON.parse(targetForm.reward_config||'[]'),created_by:cloud?.profile?.id,active:true}),'تم حفظ التارجت')}>حفظ التارجت</Button>
      </Block>
      <Block title="إنشاء مهمة للمضيفين">
        <Field label="اسم المهمة"><Input className={fieldClass} value={taskForm.title} onChange={e=>setTaskForm((p:any)=>({...p,title:e.target.value}))}/></Field>
        <Field label="الوصف"><Input className={fieldClass} value={taskForm.description} onChange={e=>setTaskForm((p:any)=>({...p,description:e.target.value}))}/></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="نوع المهمة"><select className={fieldClass} value={taskForm.task_type} onChange={e=>setTaskForm((p:any)=>({...p,task_type:e.target.value}))}><option value="room_minutes">دقائق داخل الغرفة</option><option value="mic_minutes">دقائق المايك</option><option value="gift_points">نقاط هدايا</option><option value="gift_count">عدد الهدايا</option><option value="active_days">أيام النشاط</option><option value="event_join">المشاركة بفعالية</option></select></Field><Field label="مكافأة النقاط"><Input className={fieldClass} type="number" min="0" value={taskForm.reward_points} onChange={e=>setTaskForm((p:any)=>({...p,reward_points:e.target.value}))}/></Field><Field label="مكافأة العملات"><Input className={fieldClass} type="number" min="0" value={taskForm.reward_coins} onChange={e=>setTaskForm((p:any)=>({...p,reward_coins:e.target.value}))}/></Field><Field label="مكافأة مالية"><Input className={fieldClass} type="number" min="0" step=".01" value={taskForm.reward_cash} onChange={e=>setTaskForm((p:any)=>({...p,reward_cash:e.target.value}))}/></Field><Field label="العملة"><Input className={fieldClass} value={taskForm.currency_code} onChange={e=>setTaskForm((p:any)=>({...p,currency_code:e.target.value.toUpperCase()}))}/></Field><Field label="الكمية المطلوبة لإكمال المهمة"><Input className={fieldClass} type="number" min="0" value={taskForm.criteria_target} onChange={e=>setTaskForm((p:any)=>({...p,criteria_target:e.target.value}))}/></Field></div>
        <Button className="w-full" disabled={busy||!taskForm.title.trim()} onClick={()=>void save(()=> (supabase as any).from('host_tasks').insert({title:taskForm.title,description:taskForm.description,task_type:taskForm.task_type,criteria:{target:num(taskForm.criteria_target)},reward_points:num(taskForm.reward_points),reward_coins:num(taskForm.reward_coins),reward_cash:num(taskForm.reward_cash),currency_code:taskForm.currency_code||'USD',starts_at:new Date(taskForm.starts_at).toISOString(),ends_at:taskForm.ends_at?new Date(taskForm.ends_at).toISOString():null,created_by:cloud?.profile?.id,active:true}),'تم إنشاء المهمة')}>إنشاء المهمة</Button>
      </Block>
      <Block title="الأهداف والمهام الحالية">{(data.host_targets??[]).map((t:any)=><div key={t.id} className="border-b border-border/60 py-2 text-[11px] last:border-0"><b>{t.scope_type==='host'?'مضيف':'وكالة'} · {fmt(t.target_points)} نقطة</b><p className="text-muted-foreground">{t.period_start} — {t.period_end}</p></div>)}{(data.host_tasks??[]).map((t:any)=><div key={t.id} className="border-b border-border/60 py-2 text-[11px] last:border-0"><b>{t.title}</b><p className="text-muted-foreground">{t.task_type} · مكافأة {fmt(t.reward_points)}</p></div>)}</Block>
    </>}

    {tab==='withdrawals'&&<>
      <Block title="المكافآت المستحقة من التارجت والمهام">
        {(data.host_reward_claims??[]).filter((x:any)=>x.status==='pending'||x.status==='approved').map((x:any)=><div key={x.id} className="flex items-center gap-2 border-b border-border/60 py-2 text-[11px] last:border-0"><span className="min-w-0 flex-1"><b>{profiles.find((p:any)=>p.id===x.user_id)?.display_name??profiles.find((p:any)=>p.id===x.user_id)?.name??'مستخدم'}</b><small className="block text-muted-foreground">{x.claim_type} · {fmt(x.reward_points)} نقطة · {fmt(x.reward_coins)} عملة · {x.reward_cash} {x.currency_code} · {x.status}</small></span>{x.status==='pending'?<><Button size="sm" disabled={busy} onClick={()=>void save(()=>supabase.rpc('admin_decide_host_reward_claim',{p_id:x.id,p_status:'approved',p_note:''}) as any,'تم اعتماد المكافأة')}>اعتماد</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>{const note=window.prompt('سبب الرفض');if(note!==null)void save(()=>supabase.rpc('admin_decide_host_reward_claim',{p_id:x.id,p_status:'rejected',p_note:note}) as any,'تم رفض المكافأة');}}>رفض</Button></>:<Button size="sm" disabled={busy} onClick={()=>void save(()=>supabase.rpc('admin_decide_host_reward_claim',{p_id:x.id,p_status:'paid',p_note:''}) as any,'تم تسجيل دفع المكافأة')}>تم الدفع</Button>}</div>)}
        {!(data.host_reward_claims??[]).some((x:any)=>x.status==='pending'||x.status==='approved')&&<Empty text="لا توجد مكافآت معلقة"/>}
      </Block>
      <Block title="الأرباح المعلقة للمراجعة">
        {(data.finance_earnings_ledger??[]).filter((x:any)=>x.status==='pending').length===0&&<Empty text="لا توجد أرباح معلقة"/>}
        {(data.finance_earnings_ledger??[]).filter((x:any)=>x.status==='pending').map((x:any)=><div key={x.id} className="flex items-center gap-2 border-b border-border/60 py-2 text-[11px] last:border-0"><span className="min-w-0 flex-1"><b>{x.owner_type==='host'?'مضيف':'وكالة'} · {x.owner_id.slice(0,8)}</b><small className="block text-muted-foreground">{fmt(x.points)} نقطة · {x.currency_amount} {x.currency_code}</small></span><Button size="sm" disabled={busy} onClick={()=>void save(()=>supabase.rpc('admin_approve_finance_earnings',{p_owner_type:x.owner_type,p_owner_id:x.owner_id}) as any,'تم اعتماد أرباح الحساب')}>اعتماد الحساب</Button></div>)}
      </Block>
      <Block title="طلبات السحب">
        {(data.finance_withdrawal_requests??[]).map((w:any)=><div key={w.id} className="space-y-2 border-b border-border/60 py-2 last:border-0"><div className="flex justify-between text-[11px]"><b>{w.owner_type==='host'?'مضيف':'وكالة'} · {w.owner_id.slice(0,8)}</b><span>{w.status}</span></div><p className="text-[11px]">{w.requested_amount} {w.currency_code} · صافي {w.net_amount} · {w.payout_method}</p>{w.status!=='paid'&&w.status!=='rejected'&&<div className="grid grid-cols-3 gap-1"><Button size="sm" disabled={busy} onClick={()=>void save(()=>supabase.rpc('admin_decide_finance_withdrawal',{p_id:w.id,p_status:'approved',p_note:''}) as any,'تم قبول الطلب')}>قبول</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void save(()=>supabase.rpc('admin_decide_finance_withdrawal',{p_id:w.id,p_status:'processing',p_note:''}) as any,'قيد التحويل')}>قيد التحويل</Button><Button size="sm" variant="destructive" disabled={busy} onClick={()=>{const note=window.prompt('سبب الرفض');if(note!==null)void save(()=>supabase.rpc('admin_decide_finance_withdrawal',{p_id:w.id,p_status:'rejected',p_note:note}) as any,'تم رفض الطلب وإرجاع المبلغ المحجوز');}}>رفض</Button><Button size="sm" className="col-span-3" disabled={busy||w.status==='paid'} onClick={()=>void save(()=>supabase.rpc('admin_decide_finance_withdrawal',{p_id:w.id,p_status:'paid',p_note:'تم تأكيد الدفع'}) as any,'تم تسجيل الدفع')}>تأكيد تم الدفع</Button></div>}</div>)}
        {!(data.finance_withdrawal_requests??[]).length&&<Empty text="لا توجد طلبات سحب"/>}
      </Block>
    </>}

    {tab==='governance'&&<>
      <Block title="إنشاء مسابقة أو فعالية">
        <Field label="اسم الفعالية"><Input className={fieldClass} value={eventForm.title} onChange={e=>setEventForm((p:any)=>({...p,title:e.target.value}))}/></Field>
        <Field label="الوصف"><Input className={fieldClass} value={eventForm.description} onChange={e=>setEventForm((p:any)=>({...p,description:e.target.value}))}/></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="بداية الفعالية"><Input className={fieldClass} type="datetime-local" value={eventForm.starts_at} onChange={e=>setEventForm((p:any)=>({...p,starts_at:e.target.value}))}/></Field><Field label="نهاية الفعالية"><Input className={fieldClass} type="datetime-local" value={eventForm.ends_at} onChange={e=>setEventForm((p:any)=>({...p,ends_at:e.target.value}))}/></Field></div>
        <Field label="صورة الفعالية"><select className={fieldClass} value={eventForm.cover_asset_id} onChange={e=>setEventForm((p:any)=>({...p,cover_asset_id:e.target.value}))}><option value="">بدون صورة</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label="قواعد المسابقة (JSON)"><Input className={fieldClass} value={eventForm.rules} onChange={e=>setEventForm((p:any)=>({...p,rules:e.target.value}))}/></Field>
        <Field label="الجوائز (JSON)"><Input className={fieldClass} value={eventForm.rewards} onChange={e=>setEventForm((p:any)=>({...p,rewards:e.target.value}))}/></Field>
        <Button className="w-full" disabled={busy||!eventForm.title.trim()||!eventForm.starts_at||!eventForm.ends_at} onClick={()=>void save(()=> (supabase as any).from('host_events').insert({title:eventForm.title,description:eventForm.description,starts_at:new Date(eventForm.starts_at).toISOString(),ends_at:new Date(eventForm.ends_at).toISOString(),cover_asset_id:eventForm.cover_asset_id||null,rules:JSON.parse(eventForm.rules||'{}'),rewards:JSON.parse(eventForm.rewards||'[]'),created_by:cloud?.profile?.id,is_active:true}),'تم نشر الفعالية')}>نشر الفعالية</Button>
      </Block>
      <Block title="الفعاليات المنشورة">{(data.host_events??[]).map((e:any)=><div key={e.id} className="flex items-center gap-2 border-b border-border/60 py-2 last:border-0"><span className="min-w-0 flex-1"><b className="block text-[12px]">{e.title}</b><small className="text-muted-foreground">{new Date(e.starts_at).toLocaleDateString('en-US')} · {e.is_active?'نشطة':'متوقفة'}</small></span><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('host_events').update({is_active:!e.is_active}).eq('id',e.id),'تم تحديث الفعالية')}>{e.is_active?'إيقاف':'تفعيل'}</Button></div>)}{!(data.host_events??[]).length&&<Empty text="لا توجد فعاليات"/>}</Block>
      <Block title="تسجيل مخالفة لمضيف">
        <Field label="ID المضيف"><Input className={fieldClass} value={violationForm.uid} onChange={e=>setViolationForm((p:any)=>({...p,uid:e.target.value}))}/></Field>
        <div className="rounded-lg bg-muted p-2 text-[11px]">{findProfile(violationForm.uid)?.name??'اكتب ID مستخدم موجود'}</div>
        <div className="grid grid-cols-2 gap-2"><Field label="نوع المخالفة"><Input className={fieldClass} value={violationForm.category} onChange={e=>setViolationForm((p:any)=>({...p,category:e.target.value}))}/></Field><Field label="درجة الخطورة"><select className={fieldClass} value={violationForm.severity} onChange={e=>setViolationForm((p:any)=>({...p,severity:e.target.value}))}><option value="normal">عادية</option><option value="warning">تحذير</option><option value="serious">جسيمة</option><option value="critical">حرجة</option></select></Field></div>
        <Field label="التفاصيل"><Input className={fieldClass} value={violationForm.details} onChange={e=>setViolationForm((p:any)=>({...p,details:e.target.value}))}/></Field>
        <Button className="w-full" disabled={busy||!findProfile(violationForm.uid)||!violationForm.category.trim()} onClick={()=>{const user=findProfile(violationForm.uid);if(user)void save(()=> (supabase as any).from('host_violations').insert({user_id:user.id,category:violationForm.category,details:violationForm.details,severity:violationForm.severity,created_by:cloud?.profile?.id}),'تم تسجيل المخالفة');}}>حفظ المخالفة</Button>
      </Block>
      <Block title="سجل المخالفات">{(data.host_violations??[]).map((v:any)=><div key={v.id} className="space-y-1 border-b border-border/60 py-2 last:border-0"><div className="flex justify-between text-[11px]"><b>{profiles.find((p:any)=>p.id===v.user_id)?.display_name??profiles.find((p:any)=>p.id===v.user_id)?.name??v.user_id.slice(0,8)} · {v.category}</b><span>{v.severity}</span></div><p className="text-[10px] text-muted-foreground">{v.details}</p><div className="flex gap-1"><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('host_violations').update({status:'reviewed'}).eq('id',v.id),'تمت مراجعة المخالفة')}>مراجعة</Button><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('host_violations').update({status:'resolved',resolved_by:cloud?.profile?.id,resolved_at:new Date().toISOString()}).eq('id',v.id),'تم إغلاق المخالفة')}>إغلاق</Button><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('host_violations').update({status:'dismissed',resolved_by:cloud?.profile?.id,resolved_at:new Date().toISOString()}).eq('id',v.id),'تم استبعاد المخالفة')}>استبعاد</Button></div></div>)}{!(data.host_violations??[]).length&&<Empty text="لا توجد مخالفات"/>}</Block>
      <Block title="طلبات دعم المضيفين">{(data.host_support_tickets??[]).map((t:any)=><div key={t.id} className="space-y-2 border-b border-border/60 py-2 last:border-0"><b className="text-[12px]">{profiles.find((p:any)=>p.id===t.user_id)?.display_name??profiles.find((p:any)=>p.id===t.user_id)?.name??'مضيف'} · {t.subject}</b><p className="text-[11px]">{t.message}</p><p className="text-[10px] text-muted-foreground">{t.status}</p><Button size="sm" onClick={()=>{const reply=window.prompt('اكتب رد الإدارة',t.admin_reply||'');if(reply!==null)void save(()=> (supabase as any).from('host_support_tickets').update({admin_reply:reply,status:'resolved',replied_by:cloud?.profile?.id,updated_at:new Date().toISOString()}).eq('id',t.id),'تم إرسال الرد');}}>الرد وإغلاق الطلب</Button></div>)}{!(data.host_support_tickets??[]).length&&<Empty text="لا توجد طلبات دعم"/>}</Block>
    </>}
    {tab==='sections'&&<>
      <Block title="التحكم في أقسام مركز المضيف">
        {(data.host_center_sections??[]).sort((a:any,b:any)=>a.sort_order-b.sort_order).map((s:any)=><div key={s.section_key} className="space-y-2 border-b border-border/60 py-3 last:border-0"><div className="flex items-center gap-2"><Input aria-label="اسم القسم" className="h-8 min-w-0 flex-1" defaultValue={s.title} onBlur={e=>void save(()=> (supabase as any).from('host_center_sections').update({title:e.target.value,updated_by:cloud?.profile?.id}).eq('section_key',s.section_key))}/><Input aria-label="ترتيب القسم" className="h-8 w-16" type="number" defaultValue={String(s.sort_order)} onBlur={e=>void save(()=> (supabase as any).from('host_center_sections').update({sort_order:num(e.target.value),updated_by:cloud?.profile?.id}).eq('section_key',s.section_key))}/><label className="flex items-center gap-1 text-[10px]"><input type="checkbox" defaultChecked={s.enabled} onChange={e=>void save(()=> (supabase as any).from('host_center_sections').update({enabled:e.target.checked,updated_by:cloud?.profile?.id}).eq('section_key',s.section_key))}/> ظاهر</label></div><div className="grid grid-cols-2 gap-2"><Field label="أيقونة القسم"><select className={fieldClass} value={s.config?.icon_asset_id??''} onChange={e=>void save(()=> (supabase as any).from('host_center_sections').update({config:{...(s.config??{}),icon_asset_id:e.target.value||null},updated_by:cloud?.profile?.id}).eq('section_key',s.section_key))}><option value="">الأيقونة الافتراضية</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field><Field label="صورة أعلى القسم"><select className={fieldClass} value={s.config?.hero_asset_id??''} onChange={e=>void save(()=> (supabase as any).from('host_center_sections').update({config:{...(s.config??{}),hero_asset_id:e.target.value||null},updated_by:cloud?.profile?.id}).eq('section_key',s.section_key))}><option value="">بدون صورة</option>{assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field></div><Field label="نص الزر الرئيسي للقسم"><Input className={fieldClass} defaultValue={s.config?.primary_action_label??''} placeholder="اتركه فارغاً للنص الافتراضي" onBlur={e=>void save(()=> (supabase as any).from('host_center_sections').update({config:{...(s.config??{}),primary_action_label:e.target.value},updated_by:cloud?.profile?.id}).eq('section_key',s.section_key))}/></Field></div>)}
      </Block>
    </>}
  </div>;
}

function AgencyEditor({agency,owner,assets,save}:{agency:any;owner:any;assets:any[];save:(fn:()=>Promise<any>,message?:string)=>Promise<void>}) {
  const [target,setTarget]=useState(String(agency.monthly_target_points??0));
  const [commission,setCommission]=useState(String(agency.commission_percent??0));
  const [maxHosts,setMaxHosts]=useState(String(agency.max_hosts??0));
  const [contact,setContact]=useState(agency.contact_phone??'');
  const [code,setCode]=useState(agency.agency_code??'');
  const [name,setName]=useState(agency.name??'');
  const [announcement,setAnnouncement]=useState(agency.slogan??'');
  const [imagePath,setImagePath]=useState(agency.image_path??'');
  const [settingsOpen,setSettingsOpen]=useState(false);
  const imageAssets=assets.filter((a:any)=>(a.mime||a.mime_type||'').startsWith('image/')&&a.path);
  return <div className="space-y-2 border-b border-border/60 py-3 last:border-0">
    <div className="flex items-center justify-between gap-2"><div className="min-w-0"><b className="block truncate text-[12px]">{agency.name} · {owner?.display_name??owner?.name??'مدير الوكالة'}</b><span className="text-[10px] text-muted-foreground">{agency.status}</span></div><Button size="sm" variant="outline" onClick={()=>setSettingsOpen(v=>!v)}><Settings className="mr-1 h-4 w-4"/>{settingsOpen?'إغلاق':'إعدادات الوكالة'}</Button></div>
    {settingsOpen&&<div className="space-y-2 rounded-xl bg-muted/50 p-3">
      <Field label="اسم الوكالة"><Input className={fieldClass} value={name} onChange={e=>setName(e.target.value)}/></Field>
      <Field label="إعلان الوكالة"><Input className={fieldClass} value={announcement} onChange={e=>setAnnouncement(e.target.value)} placeholder="اكتب الإعلان الذي يظهر مع بيانات الوكالة"/></Field>
      <Field label="صورة الوكالة"><select className={fieldClass} value={imagePath} onChange={e=>setImagePath(e.target.value)}><option value="">بدون صورة مخصصة</option>{imageAssets.map((a:any)=><option key={a.id} value={a.path}>{a.name}</option>)}</select></Field>
      <p className="text-[10px] text-muted-foreground">ارفع الصورة أولاً إلى مكتبة الأصول، ثم اخترها هنا.</p>
      <Button className="w-full" disabled={!name.trim()} onClick={()=>void save(()=> (supabase as any).from('agencies').update({name:name.trim(),slogan:announcement.trim(),image_path:imagePath||null,updated_at:new Date().toISOString()}).eq('id',agency.id),'تم حفظ اسم وصورة وإعلان الوكالة')}>حفظ بيانات الوكالة</Button>
    </div>}
    <div className="grid grid-cols-2 gap-2"><Field label="رقم الوكالة"><Input className={fieldClass} value={code} onChange={e=>setCode(e.target.value)}/></Field><Field label="رقم التواصل"><Input className={fieldClass} value={contact} onChange={e=>setContact(e.target.value)}/></Field><Field label="التارجت الشهري"><Input className={fieldClass} type="number" value={target} onChange={e=>setTarget(e.target.value)}/></Field><Field label="عمولة الوكالة %"><Input className={fieldClass} type="number" value={commission} onChange={e=>setCommission(e.target.value)}/></Field><Field label="الحد الأقصى للمضيفين"><Input className={fieldClass} type="number" value={maxHosts} onChange={e=>setMaxHosts(e.target.value)}/></Field></div>
    <Button size="sm" className="w-full" onClick={()=>void save(()=> (supabase as any).from('agencies').update({agency_code:code||null,contact_phone:contact,monthly_target_points:num(target),commission_percent:num(commission),max_hosts:num(maxHosts),updated_at:new Date().toISOString()}).eq('id',agency.id),'تم تحديث بيانات الوكالة')}>حفظ إعدادات الوكالة</Button>
  </div>;
}

function AssignRechargeAgent({profiles,agents,save}:{profiles:any[];agents:any[];save:(fn:()=>Promise<any>,message?:string)=>Promise<void>}) {
  const [uid,setUid]=useState(''); const [agentId,setAgentId]=useState('');
  const user=profiles.find(p=>String(p.uid)===uid||p.special_id===uid||p.public_id===uid);
  return <div className="space-y-2"><Field label="ID المستخدم"><Input className={fieldClass} value={uid} onChange={e=>setUid(e.target.value)}/></Field><Field label="الوكيل المعتمد"><select className={fieldClass} value={agentId} onChange={e=>setAgentId(e.target.value)}><option value="">إلغاء التعيين</option>{agents.map(a=><option key={a.id} value={a.id}>{a.display_name} · {a.agent_number}</option>)}</select></Field><Button className="w-full" disabled={!user} onClick={()=>void save(()=>agentId?(supabase as any).from('user_recharge_assignments').upsert({user_id:user.id,agent_id:agentId}):(supabase as any).from('user_recharge_assignments').delete().eq('user_id',user.id),'تم تحديث وكيل المستخدم')}>حفظ التعيين</Button></div>;
}

function RechargeBannerForm({agents,assets,rows,save,adminId}:{agents:any[];assets:any[];rows:any[];save:(fn:()=>Promise<any>,message?:string)=>Promise<void>;adminId?:string}) {
  const [agentId,setAgentId]=useState('');const [assetId,setAssetId]=useState('');const [url,setUrl]=useState('');const [start,setStart]=useState('');const [end,setEnd]=useState('');
  return <div className="space-y-2"><Field label="الوكيل"><select className={fieldClass} value={agentId} onChange={e=>setAgentId(e.target.value)}><option value="">كل الوكلاء</option>{agents.map(a=><option key={a.id} value={a.id}>{a.display_name}</option>)}</select></Field><Field label="صورة البنر من مكتبة الأصول"><select className={fieldClass} value={assetId} onChange={e=>setAssetId(e.target.value)}><option value="">اختر صورة</option>{assets.filter(a=>(a.mime||a.mime_type||'').startsWith('image/')).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field><Field label="رابط عند الضغط"><Input className={fieldClass} dir="ltr" value={url} onChange={e=>setUrl(e.target.value)}/></Field><div className="grid grid-cols-2 gap-2"><Field label="بداية العرض"><Input className={fieldClass} type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></Field><Field label="نهاية العرض"><Input className={fieldClass} type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></Field></div><Button className="w-full" disabled={!assetId} onClick={()=>void save(()=> (supabase as any).from('recharge_banners').insert({agent_id:agentId||null,image_asset_id:assetId,click_url:url,starts_at:start?new Date(start).toISOString():null,ends_at:end?new Date(end).toISOString():null,created_by:adminId}), 'تم نشر بنر المحفظة')}>إضافة البنر</Button>{rows.map(r=><div key={r.id} className="flex items-center justify-between border-b border-border/60 py-1 text-[10px]"><span>{agents.find(a=>a.id===r.agent_id)?.display_name??'عام'} · {r.is_active?'نشط':'متوقف'}</span><Button size="sm" variant="outline" onClick={()=>void save(()=> (supabase as any).from('recharge_banners').update({is_active:!r.is_active}).eq('id',r.id),'تم تحديث البنر')}>{r.is_active?'إيقاف':'تفعيل'}</Button></div>)}</div>;
}
