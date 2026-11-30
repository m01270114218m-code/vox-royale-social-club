import ice from "@/assets/ice-bg.jpg";
import room from "@/assets/room-bg.jpg";
import mascot from "@/assets/mascot.jpg";
import a1 from "@/assets/avatars/a1.webp";
import a2 from "@/assets/avatars/a2.webp";
import a3 from "@/assets/avatars/a3.webp";
import a4 from "@/assets/avatars/a4.webp";
import a5 from "@/assets/avatars/a5.webp";
import a6 from "@/assets/avatars/a6.webp";
import a7 from "@/assets/avatars/a7.webp";
import a8 from "@/assets/avatars/a8.webp";
import cHoney from "@/assets/covers/honey.webp";
import cWolf from "@/assets/covers/wolf.webp";
import cDesert from "@/assets/covers/desert.webp";
import cEagle from "@/assets/covers/eagle.webp";
import cCafe from "@/assets/covers/cafe.webp";
import cParis from "@/assets/covers/paris.webp";










import gRose from "@/assets/gifts/rose.webp";
import gDiamond from "@/assets/gifts/diamond.webp";
import gCrown from "@/assets/gifts/crown.webp";
import gFalcon from "@/assets/gifts/falcon.webp";
import gCastle from "@/assets/gifts/castle.webp";
import gRocket from "@/assets/gifts/rocket.webp";
import gChoco from "@/assets/gifts/chocolate.webp";
import gRing from "@/assets/gifts/ring.webp";
import iWallet from "@/assets/icons/wallet.webp";
import iHost from "@/assets/icons/host.webp";
import iTask from "@/assets/icons/task.webp";
import iRewards from "@/assets/icons/rewards.webp";
import iRecharge from "@/assets/icons/recharge.webp";
import iHostAgent from "@/assets/icons/hostagent.webp";
import iBd from "@/assets/icons/bd.webp";
import iShop from "@/assets/icons/shop.webp";
import iLevel from "@/assets/icons/level.webp";
import iBadge from "@/assets/icons/badge.webp";
import iId from "@/assets/icons/idcard.webp";
import uCoin from "@/assets/ui/coin.webp";
import uGem from "@/assets/ui/gem.webp";
import uSeat from "@/assets/ui/seat.webp";
import uCastle from "@/assets/ui/castle.webp";
import uMail from "@/assets/ui/mail.webp";
import uWealth from "@/assets/ui/wealth.webp";
import uRoom from "@/assets/ui/room.webp";
import uCharm from "@/assets/ui/charm.webp";
import sCar from "@/assets/store/car.webp";
import sPegasus from "@/assets/store/pegasus.webp";
import sBubbleGold from "@/assets/store/bubble-gold.webp";
import sBubbleIce from "@/assets/store/bubble-ice.webp";
import sThrone from "@/assets/store/throne.webp";
import sTrophy from "@/assets/store/trophy.webp";
import fWings from "@/assets/frames/wings.webp";
import fIce from "@/assets/frames/ice.webp";
import fRoses from "@/assets/frames/roses.webp";
import fDragon from "@/assets/frames/dragon.webp";
import fObsidian from "@/assets/frames/obsidian.webp";
import fFire from "@/assets/frames/fire.webp";
import fAngel from "@/assets/frames/angel.webp";
import fSapphire from "@/assets/frames/sapphire.webp";
import rOwner from "@/assets/roles/owner.webp";
import rAdmin from "@/assets/roles/admin.webp";
import rMember from "@/assets/roles/member.webp";
import rFan from "@/assets/roles/fan.webp";
import eLion from "@/assets/entries/lion.webp";
import eDragon from "@/assets/entries/dragon.webp";
import eJet from "@/assets/entries/jet.webp";
import eCarriage from "@/assets/entries/carriage.webp";
import { vipArtwork, levelsArtwork } from "./rank-art";

/** Official app brand image supplied by the app owner. */
export const brandLogo = "data:image/webp;base64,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";
export const appName = "الوحدة العربية";
export const images = { ice, room, mascot, brand: brandLogo };
export const avatars = [a1, a2, a3, a4, a5, a6, a7, a8];
export const avatarAt = (i: number) => avatars[((i % 8) + 8) % 8]!;
export const ui = { coin: uCoin, gem: uGem, seat: uSeat, castle: uCastle, mail: uMail, wealth: uWealth, room: uRoom, charm: uCharm };
export const icons = { wallet: iWallet, host: iHost, task: iTask, rewards: iRewards, shop: iShop, level: iLevel, badge: iBadge, id: iId, recharge: iRecharge, hostAgent: iHostAgent, bd: iBd };
export const rankArt = { vip: vipArtwork, level: levelsArtwork };

export type Room = { id: string; dbId?: string; name: string; flag: string; vip: number; online: number; img: string; bg?: string; host: string; hostId: string; badges: string[]; tag: string; notice: string; cloud?: boolean; ownerId?: string };

const notice = "أهلاً بكم في الغرفة. الاحترام أولاً، وممنوع الإساءة أو الإعلانات.";
export const rooms: Room[] = [];
/** Rooms created by real users, keyed by the owner's account ID. Installed by CloudBridge. */
const userRooms = new Map<string, Room>();
export function installRooms(list: readonly Room[]) { userRooms.clear(); for (const r of list) userRooms.set(r.id, r); }
export const liveRooms = (): Room[] => [...userRooms.values()];
export const roomExists = (id: string) => userRooms.has(id) || rooms.some((r) => r.id === id);
export const roomCover = cEagle;
/** Ready-made room pictures offered when creating a room. */
export const roomCovers = [cEagle, cHoney, cWolf, cDesert, cCafe, cParis];
export const roomById = (id: string) => userRooms.get(id) ?? rooms.find((r) => r.id === id) ?? rooms[0]!;

export type FrameKey = "wings" | "ice" | "roses" | "dragon" | "obsidian" | "fire" | "angel" | "sapphire";
export const frames: Record<FrameKey, { n: string; img: string; p: number }> = {
  wings: { n: "أجنحة الملك", img: fWings, p: 30000 },
  ice: { n: "تاج الجليد", img: fIce, p: 12000 },
  roses: { n: "حديقة الورد", img: fRoses, p: 15000 },
  dragon: { n: "التنين البنفسجي", img: fDragon, p: 45000 },
  obsidian: { n: "عرش الياقوت", img: fObsidian, p: 38000 },
  fire: { n: "حلقة النار", img: fFire, p: 26000 },
  angel: { n: "جناح الملاك", img: fAngel, p: 22000 },
  sapphire: { n: "تاج الزفير", img: fSapphire, p: 40000 },
};
export type EntryKey = "lion" | "dragon" | "jet" | "carriage" | "car" | "pegasus";
export const entries: Record<EntryKey, { n: string; img: string; p: number }> = {
  lion: { n: "الأسد الذهبي", img: eLion, p: 60000 },
  dragon: { n: "تنين اللهب", img: eDragon, p: 80000 },
  jet: { n: "الطائرة الخاصة", img: eJet, p: 70000 },
  carriage: { n: "العربة الملكية", img: eCarriage, p: 55000 },
  car: { n: "فيراري حمراء", img: sCar, p: 30000 },
  pegasus: { n: "الحصان المجنح", img: sPegasus, p: 45000 },
};
export type BubbleKey = "none" | "gold" | "ice";
export const bubbles: Record<BubbleKey, { n: string; img: string; cls: string; p: number }> = {
  none: { n: "افتراضية", img: uMail, cls: "bubble-none", p: 0 },
  gold: { n: "فقاعة ذهبية", img: sBubbleGold, cls: "bubble-gold", p: 8000 },
  ice: { n: "فقاعة الجليد", img: sBubbleIce, cls: "bubble-ice", p: 6000 },
};
export type SidTone = "gold" | "red" | "rainbow" | "pink" | "blue";
export const specialIds: { id: string; tone: SidTone; p: number }[] = [
  { id: "8888", tone: "gold", p: 88000 },
  { id: "777", tone: "red", p: 77000 },
  { id: "1000", tone: "rainbow", p: 100000 },
  { id: "520", tone: "pink", p: 52000 },
  { id: "66666", tone: "blue", p: 66000 },
];
/** Each special-ID tone carries its own named badge. */
export const sidBadge: Record<SidTone, string> = { gold: "KING", red: "ACE", rainbow: "LEGEND", pink: "LOVE", blue: "PRO" };
export const sidTone = (id: string | null): SidTone | null => specialIds.find((s) => s.id === id)?.tone ?? null;
export const roleImg = { owner: rOwner, admin: rAdmin, member: rMember, fan: rFan };

export type User = {
  id: string; uid: string; name: string; avatar: string; frame: FrameKey | null; bubble: BubbleKey; entry: EntryKey | null; sid: string | null;
  level: number; vip: number; gender: "m" | "f"; flag: string; bio: string; fans: number; following: number; charm: number; wealth: number; gifts: [number, number][];
};
export const users: User[] = [];


export type Gift = { img: string; n: string; p: number };
export const gifts: Gift[] = [];

export type StoreKind = "frame" | "entry" | "bubble" | "sid" | "seat";
export type StoreItem = { key: string; kind: StoreKind; img: string; n: string; p: number; days: number };
export const storeCats: { k: StoreKind | "all"; n: string }[] = [
  { k: "all", n: "الكل" }, { k: "frame", n: "إطارات" }, { k: "entry", n: "دخوليات" }, { k: "bubble", n: "فقاعات" }, { k: "sid", n: "أرقام مميزة" }, { k: "seat", n: "مقاعد" },
];
export const storeItems: StoreItem[] = [
  ...(Object.keys(frames) as FrameKey[]).map((k) => ({ key: `frame:${k}`, kind: "frame" as const, img: frames[k].img, n: frames[k].n, p: frames[k].p, days: 7 })),
  ...(Object.keys(entries) as EntryKey[]).map((k) => ({ key: `entry:${k}`, kind: "entry" as const, img: entries[k].img, n: entries[k].n, p: entries[k].p, days: 7 })),
  ...(["gold", "ice"] as BubbleKey[]).map((k) => ({ key: `bubble:${k}`, kind: "bubble" as const, img: bubbles[k].img, n: bubbles[k].n, p: bubbles[k].p, days: 7 })),
  ...specialIds.map((s) => ({ key: `sid:${s.id}`, kind: "sid" as const, img: iId, n: `ID ${s.id}`, p: s.p, days: 30 })),
  { key: "seat:throne", kind: "seat", img: sThrone, n: "عرش الجليد", p: 25000, days: 7 },
  { key: "seat:trophy", kind: "seat", img: sTrophy, n: "كأس الأبطال", p: 20000, days: 7 },
];

/* ---------- animated emoji (room) ---------- */
import emJoy from "@/assets/emoji/joy.webp";
import emLove from "@/assets/emoji/love.webp";
import emFire from "@/assets/emoji/fire.webp";
import emHeart from "@/assets/emoji/heart.webp";
import emClap from "@/assets/emoji/clap.webp";
import emParty from "@/assets/emoji/party.webp";
import emCool from "@/assets/emoji/cool.webp";
import emCry from "@/assets/emoji/cry.webp";
import emKiss from "@/assets/emoji/kiss.webp";
import emRofl from "@/assets/emoji/rofl.webp";
import emLike from "@/assets/emoji/like.webp";
import emRose from "@/assets/emoji/rose.webp";
export const emojis: { k: string; img: string }[] = [
  { k: "joy", img: emJoy }, { k: "rofl", img: emRofl }, { k: "love", img: emLove }, { k: "kiss", img: emKiss },
  { k: "heart", img: emHeart }, { k: "fire", img: emFire }, { k: "clap", img: emClap }, { k: "party", img: emParty },
  { k: "cool", img: emCool }, { k: "cry", img: emCry }, { k: "like", img: emLike }, { k: "rose", img: emRose },
];

/* ---------- login media ---------- */
import loginVideo from "@/assets/media/ice_palace_login.mp4.asset.json";
import loginPoster from "@/assets/media/login-poster.jpg";
// The Android build bundles the video locally and sets VITE_LOGIN_VIDEO.
export const loginMedia = { video: (import.meta.env["VITE_LOGIN_VIDEO"] as string | undefined) ?? loginVideo.url, poster: loginPoster };

/* ---------- gift categories ---------- */
export type GiftTab = "static" | "animated" | "lucky";
export type ShopGift = Gift & { lucky?: boolean; id?: string; animated?: boolean; full?: boolean; mime?: string; soundUrl?: string; bannerStyle?: "glass"|"luxury"|"minimal"|"neon" };
export const luckyGifts: ShopGift[] = [];
/** Total value (price × quantity) at which a gift is broadcast as a luxury banner across rooms. */
export const LUXURY_BANNER_MIN = 5000;
/** Special animated video gifts (falcon flight, ice castle) shown fullscreen when sent. */
export const videoGifts: ShopGift[] = [];
export const giftTabs: { k: GiftTab; n: string; list: ShopGift[] }[] = [
  { k: "static", n: "ثابتة", list: gifts.filter((g) => g.p < 1000) },
  { k: "animated", n: "فاخرة", list: [...gifts.filter((g) => g.p >= 1000), ...videoGifts] },
  { k: "lucky", n: "حظ", list: luckyGifts },
];

/* ---------- badges ---------- */
export const badgeArt = { vip: iBadge, level: iLevel, owner: rOwner, admin: rAdmin, fan: rFan, member: rMember, host: iHost, wealth: uWealth, charm: uCharm, id: iId, gift: gCrown, rocket: gRocket, castle: gCastle, task: iTask };
export const bundledAssets:Record<string,string>={
  'bundled/emoji/heart':emHeart,'bundled/emoji/kiss':emKiss,'bundled/emoji/fire':emFire,'bundled/emoji/party':emParty,'bundled/emoji/rose':emRose,
  ...Object.fromEntries(Object.entries(frames).map(([key,value])=>[`bundled/frame/${key}`,value.img])),
  ...Object.fromEntries(Object.entries(entries).map(([key,value])=>[`bundled/entry/${key}`,value.img])),
  'bundled/bubble/gold':sBubbleGold,'bundled/bubble/ice':sBubbleIce,'bundled/seat/throne':sThrone,'bundled/seat/trophy':sTrophy,'bundled/sid':iId,
};
export function installCatalog(list: readonly {id:string;kind:string;name:string;url:string;price:number;enabled:boolean;description:string;metadata?:unknown}[]) {
  // The room/store UI is cloud-authoritative. Local bundled catalog entries are never
  // promoted into the live catalog; only rows returned by Supabase can be displayed.
  for(const c of list.filter(c=>c.enabled&&c.url)) {
    const key=`cloud-${c.id}`;
    if(c.kind==='frame')Object.assign(frames,{[key]:{n:c.name,img:c.url,p:c.price}});
    if(c.kind==='entry')Object.assign(entries,{[key]:{n:c.name,img:c.url,p:c.price}});
    if(c.kind==='bubble')Object.assign(bubbles,{[key]:{n:c.name,img:c.url,p:c.price,cls:'bubble-ice'}});
  }
  const custom=list.filter(c=>c.kind==='gift'&&c.enabled&&c.url).map(c=>{
    const meta=(c.metadata && typeof c.metadata === "object" && !Array.isArray(c.metadata) ? c.metadata : {}) as Record<string, unknown>;
    return {img:c.url,n:c.name,p:c.price,id:c.id, animated:meta['type']==='animated', lucky:meta['type']==='lucky', full:meta['full']===true, bannerStyle: (meta["banner_style"]==="luxury"||meta["banner_style"]==="minimal"||meta["banner_style"]==="neon"||meta["banner_style"]==="glass") ? meta["banner_style"] as "luxury"|"minimal"|"neon"|"glass" : "luxury"};
  });
  const staticGifts=custom.filter(g=>!g.lucky&&!g.animated);
  const animatedGifts=custom.filter(g=>g.animated&&!g.lucky);
  const lucky=custom.filter(g=>g.lucky);
  for(const tab of giftTabs) {
    tab.list = tab.k==='lucky' ? lucky : tab.k==='animated' ? animatedGifts : staticGifts;
  }
}
