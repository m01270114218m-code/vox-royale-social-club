import { useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useCloud } from '@/components/app/cloud';
import { SubHeader } from '@/components/app/AppShell';
import { toast } from '@/components/app/toast';

export const Route=createFileRoute('/agency-invite')({
  validateSearch:(search:Record<string,unknown>)=>({token:typeof search.token==='string'?search.token:''}),
  head:()=>({meta:[{title:'دعوة الانضمام للوكالة | الوحدة العربية'}]}),
  component:AgencyInvite
});

function AgencyInvite(){
  const {token}=Route.useSearch();
  const navigate=useNavigate();
  const cloud=useCloud();
  const userId=cloud.data?.profile?.id;
  const [busy,setBusy]=useState(false);
  const query=useQuery({
    queryKey:['agency-invitation-token',token,userId],
    enabled:!!token&&!!userId,
    queryFn:async()=>{const {data,error}=await (supabase as any).rpc('get_agency_invitation_by_token',{p_token:token});if(error)throw error;return data??{};}
  });
  const invitation=query.data?.invitation;
  const agency=query.data?.agency;
  const respond=async(decision:'accepted'|'rejected')=>{
    setBusy(true);
    try{
      const {data,error}=await (supabase as any).rpc('respond_agency_invitation_token',{p_token:token,p_decision:decision});
      if(error)throw error;
      toast.success(decision==='accepted'?'تم قبول الدعوة والانضمام للوكالة':'تم رفض الدعوة');
      await navigate({to:decision==='accepted'?'/host':'/me'});
    }catch(e){toast(e instanceof Error?e.message:'تعذّر تنفيذ قرار الدعوة');}
    finally{setBusy(false);}
  };
  return <div className="min-h-screen space-y-3 pb-8">
    <SubHeader title="دعوة الانضمام للوكالة"/>
    {!userId&&<div className="surface mx-3 p-4 text-center text-[12px]">سجّل الدخول بالحساب الذي استلم الدعوة لعرضها وقبولها.</div>}
    {userId&&query.isPending&&<p className="p-6 text-center text-[11px] text-muted-foreground">جارٍ التحقق من رابط الدعوة...</p>}
    {userId&&query.isError&&<div className="surface mx-3 p-4 text-center text-[12px] text-destructive">{query.error instanceof Error?query.error.message:'رابط الدعوة غير صالح'}</div>}
    {userId&&invitation&&<div className="surface mx-3 space-y-3 p-4 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary text-2xl">♛</div>
      <h2 className="text-[16px] font-black">{agency?.name||'وكالة مضيفين'}</h2>
      <p className="text-[11px] text-muted-foreground">تمت دعوتك للانضمام كمضيف. تاريخ انتهاء الدعوة: {new Date(invitation.expires_at).toLocaleString('ar')}</p>
      {query.data?.expired||invitation.status!=='pending'?<p className="rounded-xl bg-secondary p-3 text-[11px]">هذه الدعوة منتهية أو تم الرد عليها مسبقاً.</p>:<div className="flex gap-2"><Button className="flex-1" disabled={busy} onClick={()=>void respond('accepted')}>قبول الدعوة</Button><Button className="flex-1" variant="outline" disabled={busy} onClick={()=>void respond('rejected')}>رفض الدعوة</Button></div>}
    </div>}
    {!token&&<div className="surface mx-3 p-4 text-center text-[12px]">رابط الدعوة غير مكتمل.</div>}
  </div>;
}
