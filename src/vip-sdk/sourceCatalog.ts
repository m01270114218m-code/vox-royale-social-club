import { VIP_LEVELS as APP_LEVELS, VIP_PRIVILEGES, VIP_PRIVILEGE_LABELS } from "@/vip-sdk/catalog";
import type { PrivilegeKey } from "@/vip-sdk/catalog";
export type ExtraPrivilegeKey = PrivilegeKey;
export const VIP_LEVELS = APP_LEVELS.map((level) => ({level,price:({1:800000,2:2000000,3:5000000,4:10000000,5:18000000,6:30000000} as Record<number,number>)[level],privilegeCount:Object.keys(VIP_PRIVILEGES).filter((key)=>VIP_PRIVILEGES[key as PrivilegeKey]<=level).length}));
export const EXTRA_PRIVILEGES = Object.keys(VIP_PRIVILEGES).map((key)=>({key:key as ExtraPrivilegeKey,label:VIP_PRIVILEGE_LABELS[key as PrivilegeKey]})) as Array<{key:ExtraPrivilegeKey;label:string}>;
export type PurchaseResponse = {ok:true;kind:"buy"|"renew"|"upgrade";balance:number;vip:{level:number;expiresAt:string}} | {ok:false;reason:"insufficient_balance"|"lower_level"|"unknown_level"|"error";missing?:number};
export const DEMO_SESSION={user:{id:"",name:"عضو",displayId:null as string|null,avatarUrl:null as string|null},balance:0,vip:null as {level:number;expiresAt:string}|null};
export function privilegeMinLevel(key:ExtraPrivilegeKey):number{return VIP_PRIVILEGES[key];}
export function activeVip(vip:{level:number;expiresAt:string}|null,now:Date){return vip&&Date.parse(vip.expiresAt)>now.getTime()?vip:null;}
export function daysLeft(vip:{level:number;expiresAt:string}|null,now:Date){const x=activeVip(vip,now);return x?Math.ceil((Date.parse(x.expiresAt)-now.getTime())/86400000):0;}
export function purchaseKind(vip:{level:number;expiresAt:string}|null,level:number,now:Date):"buy"|"renew"|"upgrade"|"blocked"{const x=activeVip(vip,now);if(!x)return"buy";if(level===x.level)return"renew";return level>x.level?"upgrade":"blocked";}
