import { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useCloud } from "@/components/app/cloud";
import { supabase } from "@/integrations/supabase/client";
import { VIP_LEVELS, VIP_PERIOD_DAYS } from "@/vip-sdk/source/catalog";
import type { PurchaseResponse, VipBackendMode, VipSession } from "@/vip-sdk/source/types";
type VipSessionState = { session: VipSession | null; tierConfigs: Record<string, Record<string, unknown>>; mode: VipBackendMode | null; purchase: (level: number) => Promise<PurchaseResponse>; close: () => boolean; openRecharge: () => boolean; };
export function useVipSession(): VipSessionState {
 const {data:cloud}=useCloud(); const qc=useQueryClient(); const navigate=useNavigate(); const profile=cloud?.profile??null; const settingsRow=cloud?.settings?.find((s:any)=>s.key==="vip_tiers"); const vipRoot=(settingsRow?.value&&typeof settingsRow.value==="object"?settingsRow.value:{}) as Record<string,unknown>; const tiers=(vipRoot["tiers"]&&typeof vipRoot["tiers"]==="object"?vipRoot["tiers"]:{}) as Record<string,unknown>; const tierConfigs=Object.fromEntries(Object.entries(tiers).map(([k,v])=>[k,(v&&typeof v==="object"?v:{}) as Record<string,unknown>]));
 const session=useMemo(()=>{
  if(!profile)return null;
  const until=profile.vip_until?String(profile.vip_until):null; const level=Number(profile.vip??0);
  const vip=level>0&&level<=6&&(!until||Date.parse(until)>Date.now())?{level,expiresAt:until??new Date(Date.now()+VIP_PERIOD_DAYS*86400000).toISOString()}:null;
  return {user:{id:String(profile.id),name:String(profile.name??"عضو"),displayId:profile.special_id==null?String(profile.uid??""):String(profile.special_id),avatarUrl:profile.avatar_url??profile.avatar??null},balance:Math.max(0,Number(profile.coins??0)),vip};
 },[profile]);
 const purchase=async(level:number):Promise<PurchaseResponse>=>{
  if(!profile?.id)return{ok:false,reason:"error"};
  const {error}=await supabase.rpc("purchase_vip",{p_level:level});
  if(error){const m=error.message.toLowerCase();if(m.includes("insufficient")||m.includes("balance")||m.includes("coins"))return{ok:false,reason:"insufficient_balance",missing:Math.max(0,(VIP_LEVELS.find((x)=>x.level===level)?.price??0)-Number(profile.coins??0))};if(m.includes("lower")||m.includes("higher"))return{ok:false,reason:"lower_level"};return{ok:false,reason:"error"};}
  const old=session?.vip?.level??0; const kind=old===level?"renew":old>0&&level>old?"upgrade":"buy";
  const balance=Math.max(0,Number(profile.coins??0)-(VIP_LEVELS.find((x)=>x.level===level)?.price??0));
  const vip={level,expiresAt:new Date(Date.now()+VIP_PERIOD_DAYS*86400000).toISOString()};
  await qc.invalidateQueries({queryKey:["cloud"]}); return{ok:true,kind,balance,vip};
 };
 const mode: VipBackendMode = "bridge";
 return{session,tierConfigs,mode,purchase,close:()=>false,openRecharge:()=>{void navigate({to:"/wallet"});return true;}};
}
