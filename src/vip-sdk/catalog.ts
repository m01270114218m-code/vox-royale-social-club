export const VIP_LEVELS = [1,2,3,4,5,6] as const;
export type VipLevel = typeof VIP_LEVELS[number];
export type PrivilegeKey = "birthday_gift"|"room_priority"|"privilege_gift"|"block_stranger_calls"|"store_discount"|"stealth"|"kick_guard"|"gif_background"|"gif_avatar"|"rename"|"server_megaphone"|"anti_ban";
export const VIP_PRICES: Record<VipLevel,number>={1:800000,2:2000000,3:5000000,4:10000000,5:18000000,6:30000000};
export const VIP_DAYS=30;
export const VIP_NAME_GRADIENTS: Record<number,string[]>={1:["#F8C384","#D37040","#F8C384"],2:["#EFF6FB","#8CB4D1","#EFF6FB"],3:["#90FAA8","#00AF44","#F0E07F"],4:["#8EFAF9","#00B7CA","#84F8D2"],5:["#90D4FF","#4475F6","#DDB6FF"],6:["#FFDF53","#FF5D00","#F51D31","#FFDF53"]};
export const VIP_PRIVILEGES: Record<PrivilegeKey,VipLevel>={birthday_gift:1,room_priority:1,privilege_gift:1,block_stranger_calls:2,store_discount:3,stealth:3,kick_guard:4,gif_background:4,gif_avatar:5,rename:5,server_megaphone:6,anti_ban:6};
export const VIP_PRIVILEGE_LABELS: Record<PrivilegeKey,string>={birthday_gift:"هدية عيد الميلاد",room_priority:"أولوية الغرفة والمايك",privilege_gift:"هدايا VIP",block_stranger_calls:"حظر مكالمات الغرباء",store_discount:"خصم المتجر",stealth:"الدخول الخفي",kick_guard:"حماية من الطرد",gif_background:"خلفية GIF",gif_avatar:"صورة GIF",rename:"تعديل الاسم",server_megaphone:"بوق عام",anti_ban:"حماية من الحظر"};
export function hasPrivilege(level:number,key:PrivilegeKey){return level>=VIP_PRIVILEGES[key]}
export function activeVip(level:number,expiresAt?:string|null){return level>0&&level<=6&&(!expiresAt||Date.parse(expiresAt)>Date.now())?level:0}
export function vipPrice(level:number){return VIP_PRICES[Math.max(1,Math.min(6,Math.trunc(level))) as VipLevel]}
