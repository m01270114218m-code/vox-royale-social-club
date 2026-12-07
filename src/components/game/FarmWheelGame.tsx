import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCloud } from "@/components/app/cloud";

const art = {
  sky: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/sky.webp", bird: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/bird.webp", cabin: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/cabin.webp", lion: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/lion.webp",
  coin: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/coin.webp", chip: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/chip.webp", trophy: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/trophy.webp", help: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/btn-help.webp",
  music: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/btn-music.webp", close: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/btn-close.webp", salad: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/salad.webp", pizza: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/pizza.webp",
  chicken: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/chicken.webp", octopus: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/octopus.webp", fish: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/fish.webp", meat: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/meat.webp",
  grapes: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/grapes.webp", lettuce: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/lettuce.webp", corn: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/corn.webp", strawberry: "https://raw.githubusercontent.com/m01270114218m-code/remix-of-3d-game-design-studio/main/src/assets/game/strawberry.webp",
};
const foods = [
  { id:"chicken",name:"دجاج",mult:45 },{ id:"octopus",name:"أخطبوط",mult:25 },
  { id:"fish",name:"سمك",mult:15 },{ id:"meat",name:"لحم",mult:15 },
  { id:"grapes",name:"عنب",mult:5 },{ id:"lettuce",name:"خس",mult:5 },
  { id:"corn",name:"ذرة",mult:5 },{ id:"strawberry",name:"فراولة",mult:5 },
] as const;
const fmt=(n:number)=>Math.max(0,Math.floor(n)).toLocaleString("en-US");
type Config={enabled?:boolean;bet_seconds?:number;spin_seconds?:number;multipliers?:Record<string,number>;};
export function FarmWheelGame({ embedded = false }: { embedded?: boolean }){
  const cloud=useCloud();
  const [balance,setBalance]=useState(Number(cloud.data?.profile?.coins??0));
  const [bets,setBets]=useState<Record<string,number>>({});
  const [chip,setChip]=useState(1000);
  const [seconds,setSeconds]=useState(20);
  const [phase,setPhase]=useState<"betting"|"spinning"|"result">("betting");
  const [outcome,setOutcome]=useState<string|null>(null);
  const [won,setWon]=useState(0);
  const [notice,setNotice]=useState("");
  const [config,setConfig]=useState<Config>({});
  const [soundOn,setSoundOn]=useState(true);
  const total=Object.values(bets).reduce((a,b)=>a+b,0);
  const multipliers=config.multipliers??{};
  const maxItems=Object.keys(bets).filter(k=>bets[k]>0).length;
  useEffect(()=>{setBalance(Number(cloud.data?.profile?.coins??0));},[cloud.data?.profile?.coins]);
  useEffect(()=>{let active=true;void supabase.from("app_settings").select("value").eq("key","farm_wheel_game").maybeSingle().then(({data})=>{if(active&&data?.value)setConfig(data.value as Config);});return()=>{active=false;};},[]);
  useEffect(()=>{if(phase!=="betting"||config.enabled===false)return;const timer=window.setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);return()=>window.clearInterval(timer);},[phase,config.enabled]);
  useEffect(()=>{if(phase==="betting"&&seconds===0&&total>0)void spin();else if(phase==="betting"&&seconds===0&&total===0)setSeconds(Number(config.bet_seconds??20));},[seconds,phase]);
  const positions=useMemo(()=>foods.map((food,i)=>{const angle=(-90+i*45)*Math.PI/180;return {food,left:50+28*Math.cos(angle),top:55+28*Math.sin(angle)};}),[]);
  function place(id:string){
    if(phase!=="betting"||config.enabled===false)return;
    if(!bets[id]&&maxItems>=6){setNotice("الحد الأقصى 6 خانات في الجولة");return;}
    if(total+chip>balance){setNotice("رصيدك غير كافٍ لهذه الرهان");return;}
    setNotice("");setBets(old=>({...old,[id]:(old[id]??0)+chip}));
  }
  async function spin(){
    if(phase!=="betting"||total<=0)return;
    setPhase("spinning");setNotice("");
    const key=crypto.randomUUID();
    const payload=Object.entries(bets).filter(([,amount])=>amount>0).map(([selection,amount])=>({selection,amount}));
    try{
      const {data,error}=await (supabase as any).rpc("farm_wheel_play_round",{p_bets:payload,p_idempotency_key:key});
      if(error)throw error;
      const result=data as {outcome:string;balance:number;staked:number;won:number};
      setOutcome(result.outcome);setWon(Number(result.won));setBalance(Number(result.balance));
      window.setTimeout(()=>{setPhase("result");window.setTimeout(()=>{setBets({});setOutcome(null);setWon(0);setSeconds(Number(config.bet_seconds??20));setPhase("betting");},3500);},Number(config.spin_seconds??5)*1000);
    }catch(e){setPhase("betting");setSeconds(Number(config.bet_seconds??20));setNotice(e instanceof Error?e.message:"تعذر تنفيذ الجولة. تحقق من الرصيد والاتصال.");}
  }
  return <main dir="ltr" className={`fw-root ${embedded ? "fw-embedded" : ""}`}>
    <div className="fw-sheet" style={{backgroundImage:`url(${art.sky})`}}>
      <div className="fw-top"><span>الجولة التالية</span><div className="fw-tools"><button onClick={()=>setSoundOn(v=>!v)} aria-label="الصوت"><img src={art.music}/></button><button onClick={()=>setNotice("اختر الطعام من العجلة ثم حدد قيمة الرهان واضغط عليه.")} aria-label="المساعدة"><img src={art.help}/></button></div></div>
      <div className="fw-wheel">
        <div className="fw-legs"></div>
        {positions.map(({food,left,top})=><button key={food.id} className={`fw-cabin ${outcome===food.id?"fw-winner":""}`} style={{left:`${left}%`,top:`${top}%`}} onClick={()=>place(food.id)} disabled={phase!=="betting"||config.enabled===false}>
          <img className="fw-cabin-img" src={art.cabin}/><img className="fw-food" src={art[food.id as keyof typeof art]}/>
          <b>x{Number(multipliers[food.id]??food.mult)}</b>{bets[food.id]?<small><img src={art.coin}/>{fmt(bets[food.id])}</small>:null}
        </button>)}
        <div className="fw-hub"><img src={art.lion}/><strong>{phase==="betting"?seconds:phase==="spinning"?"…":won>0?"فوز!":"انتهت"}</strong></div>
      </div>
      <div className="fw-status"><div><span>رصيدك</span><b><img src={art.coin}/>{fmt(balance)}</b></div><div><span>إجمالي الرهان</span><b>{fmt(total)}</b></div><div><span>المكسب</span><b>{fmt(won)}</b></div></div>
      <div className="fw-chips">{[1000,5000,20000,100000].map(v=><button key={v} className={chip===v?"active":""} onClick={()=>setChip(v)}>{v>=1000?`${v/1000}K`:v}</button>)}</div>
      <div className="fw-actions"><button onClick={()=>setBets({})} disabled={phase!=="betting"||!total}>مسح الرهانات</button><button onClick={()=>void spin()} disabled={phase!=="betting"||!total||config.enabled===false}>{phase==="spinning"?"جاري الدوران":"ابدأ الجولة"}</button></div>
      {notice&&<button className="fw-notice" onClick={()=>setNotice("")}>{notice}</button>}
      {outcome&&phase==="result"&&<div className="fw-result"><img src={art[outcome as keyof typeof art]}/><b>{foods.find(f=>f.id===outcome)?.name} · {won>0?"مبروك!":"حظ أوفر"}</b></div>}
      {config.enabled===false&&<div className="fw-disabled">اللعبة متوقفة مؤقتًا من الإدارة</div>}
    </div>
    <style>{`
      .fw-root{min-height:calc(100dvh - 105px);display:flex;justify-content:center;align-items:flex-start;background:#14233d;padding:8px 0 24px;font-family:system-ui,sans-serif;color:#fff}
      .fw-root.fw-embedded{min-height:100%;height:100%;overflow-y:auto;background:transparent;padding:88px 0 24px}
      .fw-root.fw-embedded .fw-sheet{border-radius:20px 20px 0 0}
      .fw-sheet{width:min(100%,460px);min-height:700px;background-color:#77b6d0;background-size:cover;background-position:top center;border-radius:20px 20px 0 0;overflow:hidden;padding:12px 12px 18px;box-shadow:0 10px 30px #0005;position:relative}
      .fw-top{display:flex;align-items:center;justify-content:space-between;font-weight:900;font-size:13px}.fw-tools{display:flex;gap:8px}.fw-tools button{width:38px;height:38px;background:none;border:0}.fw-tools img{width:100%;height:100%;object-fit:contain}
      .fw-wheel{height:min(100vw,420px);max-height:420px;position:relative;margin:10px auto 0;aspect-ratio:1}
      .fw-legs{position:absolute;inset:22% 22%;border:9px solid #71411e;border-radius:50%;background:radial-gradient(circle,#704321 0 28%,#d49a42 29% 34%,#704321 35% 39%,transparent 40%);box-shadow:inset 0 0 0 6px #f4cb68,0 8px 14px #33200d88}
      .fw-cabin{position:absolute;width:17%;height:19%;transform:translate(-50%,-50%);border:0;background:transparent;padding:0;z-index:2}
      .fw-cabin-img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 3px 3px #0007)}
      .fw-food{position:absolute;width:68%;height:68%;object-fit:contain;left:16%;top:-15%;filter:drop-shadow(0 2px 2px #0008)}
      .fw-cabin b{position:absolute;right:-12%;top:30%;font-size:12px;color:#ffe58a;text-shadow:1px 2px #39200e}
      .fw-cabin small{position:absolute;bottom:0;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:2px;background:#2b1c13e8;border-radius:12px;padding:2px 5px;font-size:9px;white-space:nowrap}
      .fw-cabin small img{width:12px;height:12px}.fw-winner{filter:brightness(1.3) drop-shadow(0 0 10px #fff17a);z-index:5}
      .fw-hub{position:absolute;left:50%;top:55%;transform:translate(-50%,-50%);width:27%;height:27%;border-radius:50%;border:7px solid #efc45b;background:linear-gradient(#81502b,#422714);display:grid;place-items:center;box-shadow:0 4px 12px #0008}
      .fw-hub img{position:absolute;bottom:7%;width:85%;height:85%;object-fit:contain}.fw-hub strong{position:absolute;bottom:-18%;background:#dcae49;color:#fff;border:3px solid #81502b;border-radius:50px;padding:4px 10px;font-size:14px;text-shadow:1px 1px #422714;white-space:nowrap}
      .fw-status{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}.fw-status>div{background:#392719c9;border:1px solid #e6bd64;border-radius:12px;padding:7px;text-align:center}.fw-status span{display:block;font-size:10px;color:#f9df9d}.fw-status b{display:flex;align-items:center;justify-content:center;gap:4px;font-size:13px}.fw-status img{width:18px;height:18px;object-fit:contain}
      .fw-chips{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:10px 0}.fw-chips button{border:2px solid #855124;background:linear-gradient(#fff1b2,#d49a39);color:#45280e;border-radius:20px;padding:9px 2px;font-weight:1000}.fw-chips button.active{outline:3px solid #fff3a0;transform:translateY(-2px)}
      .fw-actions{display:grid;grid-template-columns:1fr 1.3fr;gap:8px}.fw-actions button{border:1px solid #ffe5a0;border-radius:14px;padding:12px 6px;background:linear-gradient(#a45a36,#71351f);color:white;font-weight:900}.fw-actions button:last-child{background:linear-gradient(#75b63e,#376e24)}.fw-actions button:disabled{opacity:.5}
      .fw-notice,.fw-disabled{display:block;width:100%;margin-top:10px;padding:10px;border-radius:12px;background:#421f1f;color:#fff3cf;text-align:center;font-size:12px}.fw-result{position:absolute;inset:20% 12%;z-index:10;background:#1d261de8;border:3px solid #e8c05d;border-radius:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;font-size:18px}.fw-result img{width:100px;height:100px;object-fit:contain}
    `}</style>
  </main>;
}
