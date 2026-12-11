import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SubHeader, Coin } from "@/components/app/AppShell";
import { ui } from "@/components/app/data";
import { useCloud, useCloudActions, signMany } from '@/components/app/cloud';
import { toast } from "@/components/app/toast";
import { BannerCarousel } from "@/components/app/BannerCarousel";

export const Route = createFileRoute("/wallet")({
  head: () => ({ meta: [{ title: "المحفظة | الوحدة العربية" }, { name: "description", content: "رصيد العملات وطلبات الشحن وسجل المعاملات" }, { property: "og:title", content: "المحفظة | الوحدة العربية" }, { property: "og:description", content: "رصيد العملات وطلبات الشحن وسجل المعاملات" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: WalletPage,
});

const packs = [{ c: 8000, p: "$1" }, { c: 42000, p: "$5", b: "+5%" }, { c: 88000, p: "$10", b: "+10%" }, { c: 450000, p: "$50", b: "+12%" }, { c: 920000, p: "$100", b: "+15%" }, { c: 1900000, p: "$200", b: "+20%" }];
const ledgerLabel: Record<string, string> = {
  gift: "هدية", lucky_win: "ربح هدية الحظ", daily: "مكافأة الدخول اليومي",
  recharge: "شحن عملات", credit: "شحن من الإدارة", transfer: "تحويل عملات",
  store_purchase: "شراء من المتجر", vip_purchase: "شراء VIP",
  diamond_exchange: "فك الألماس إلى عملات",
  farm_wheel_bet: "رهان عجلة المزرعة", farm_wheel_win: "مكسب عجلة المزرعة",
};
const walletTransactionLabel: Record<string, string> = {
  roulette_bet: "رهان روليت 77", roulette_win: "مكسب روليت 77",
  farm_wheel_bet: "رهان عجلة المزرعة", farm_wheel_win: "مكسب عجلة المزرعة",
  asset_purchase: "شراء أصل", gift_send: "إرسال هدية", gift_receive: "استقبال هدية",
  store_purchase: "شراء من المتجر", vip_purchase: "شراء VIP",
  recharge: "شحن عملات", credit: "شحن من الإدارة", transfer: "تحويل عملات",
};
const statusLabel: Record<string, string> = { pending: "قيد المراجعة", approved: "تم القبول", rejected: "مرفوض" };
const when = (s: string) => new Date(s).toLocaleString("ar", { dateStyle: "short", timeStyle: "short" });

function AgentCard({agent}:{agent:any}) { return <div className="flex items-center gap-3 rounded-xl bg-secondary/70 p-3"><img src={agent.avatar_path?.startsWith("http")?agent.avatar_path:agent.avatar_url||ui.coin} alt="" className="h-10 w-10 rounded-full object-cover" onError={e=>{e.currentTarget.src=ui.coin;}}/><div className="min-w-0 flex-1"><b className="block truncate text-[12px]">{agent.display_name}</b><p className="text-[10px] text-muted-foreground">رقم الوكيل: {agent.agent_number} · {agent.agency_name||"مستقل"} · {agent.status==="active"?"نشط":"غير متاح"}</p><p className="text-[10px] text-muted-foreground">{agent.contact_phone}</p></div>{agent.whatsapp_url?<a href={agent.whatsapp_url} target="_blank" rel="noreferrer" className="rounded-full bg-primary px-3 py-2 text-[10px] font-bold text-primary-foreground">تواصل</a>:agent.contact_phone?<a href={`tel:${agent.contact_phone}`} className="rounded-full bg-primary px-3 py-2 text-[10px] font-bold text-primary-foreground">اتصال</a>:null}{agent.page_url&&<a href={agent.page_url} target="_blank" rel="noreferrer" className="text-[10px] text-primary underline">الصفحة</a>}</div>; }

function WalletPage() {
  const { data } = useCloud();
  const qc = useQueryClient();
  const act = useCloudActions();
  const me = data?.profile?.id;
  const coins = data?.profile?.coins ?? 0;
  const [sel, setSel] = useState(1);
  const [tab, setTab] = useState(0);
  const [tabOrder,setTabOrder]=useState([0,1,2,3,4]);
  const [draggingTab,setDraggingTab]=useState<number|null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [diamondsToOpen, setDiamondsToOpen] = useState(0);
  const [exchangeBusy, setExchangeBusy] = useState(false);
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [customMode,setCustomMode]=useState(false);
  const [customCoins,setCustomCoins]=useState('10000');
  const rechargeCatalog = useQuery({queryKey:["wallet-recharge-catalog",me],enabled:!!me,staleTime:30000,refetchInterval:60000,queryFn:async()=>{
    const [packages,methods,banners,agents,assigned,packageMethods] = await Promise.all([
      (supabase as any).from("recharge_packages").select("*").eq("is_active",true).order("sort_order"),
      (supabase as any).from("payment_methods").select("*").eq("is_active",true).order("sort_order"),
      (supabase as any).from("recharge_banners").select("*").eq("is_active",true).order("sort_order"),
      (supabase as any).rpc("get_recharge_directory"),
      (supabase as any).rpc("get_my_recharge_agent"),
      (supabase as any).from("recharge_package_methods").select("*"),
    ]);
    for(const r of [packages,methods,banners,agents,assigned,packageMethods])if(r.error)throw r.error;
    const assetIds=[...new Set([...(packages.data??[]).map((x:any)=>x.image_asset_id),...(banners.data??[]).map((x:any)=>x.image_asset_id),...(methods.data??[]).map((x:any)=>x.logo_asset_id)].filter(Boolean))];
    const assetRows=assetIds.length?await (supabase as any).from("app_assets").select("*").in("id",assetIds):{data:[],error:null};
    if(assetRows.error)throw assetRows.error;
    const resolve=await signMany((assetRows.data??[]).map((x:any)=>x.path).filter(Boolean));
    const resolvedAssets=(assetRows.data??[]).map((x:any)=>({...x,url:resolve(x.path)}));
    return {packages:packages.data??[],methods:methods.data??[],banners:banners.data??[],agents:agents.data??[],assigned:assigned.data??null,packageMethods:packageMethods.data??[],assets:resolvedAssets};
  }});
  const rechargeData=rechargeCatalog.data;
  const customQuoteQuery=useQuery({queryKey:['custom-recharge-quote',customCoins],enabled:customMode&&!!me&&Number(customCoins)>0,queryFn:async()=>{const {data,error}=await (supabase as any).rpc('get_custom_recharge_quote',{p_coins:Number(customCoins)});if(error)throw error;return data??{};},staleTime:15000});
  const availablePacks:any[]=rechargeData?.packages?.length?rechargeData.packages:packs;
  const pack:any=availablePacks[Math.min(sel,availablePacks.length-1)]??packs[0];
  const packCoins=Number(pack.total_coins??pack.c??0);
  const countryRaw=String(data?.profile?.country??'').trim();
  const countryCode=({EGYPT:'EG','مصر':'EG',YEMEN:'YE','اليمن':'YE','SAUDI ARABIA':'SA','السعودية':'SA','UNITED ARAB EMIRATES':'AE','الإمارات':'AE'} as Record<string,string>)[countryRaw.toUpperCase()]??countryRaw.toUpperCase();
  const selectedLocalPrice=pack.local_prices?.[countryCode]??pack.local_prices?.[countryRaw];
  const packageCurrency=selectedLocalPrice?.amount!=null?(selectedLocalPrice.currency??'USD'):'USD';
  const packageMethodIds=(rechargeData?.packageMethods??[]).filter((x:any)=>x.package_id===pack.id).map((x:any)=>x.payment_method_id);
  const packageHasMethodRules=packageMethodIds.length>0;
  const availableMethods=(rechargeData?.methods??[]).filter((m:any)=>m.currency_code===(customMode?'USD':packageCurrency)&& (customMode||!packageHasMethodRules||packageMethodIds.includes(m.id)));
  const priceForPack=(p:any)=>{const local=p.local_prices?.[countryCode]??p.local_prices?.[countryRaw];return local?.amount!=null?`${Number(local.amount).toLocaleString('en')} ${local.currency??'EGP'}`:p.price_usd!=null?`$${Number(p.price_usd).toFixed(2)}`:p.p;};
  const packPrice=priceForPack(pack);
  const selectedPayment=availableMethods.find((m:any)=>m.id===paymentMethodId);
  const mine = (data?.recharges ?? []).filter((r) => r.user_id === me);
  const pending = mine.filter((r) => r.status === "pending").length;
  const walletHistory = (() => {
    const ledger = (data?.ledger ?? []).filter(t => t.sender_id === me || t.recipient_id === me);
    const usedLedger = new Set<string>();
    const txKindToLedger: Record<string, string> = {
      farm_wheel_bet: "farm_wheel_bet",
      farm_wheel_win: "farm_wheel_win",
    };
    const giftWalletTransactions = (data?.walletTransactions ?? []).filter(tx =>
      tx.reference_type === "room_gift" && ["gift_send", "gift_receive"].includes(tx.transaction_type)
    );
    const hasGiftWalletEntry = (row: typeof ledger[number]) => giftWalletTransactions.some(tx => {
      const metadata = tx.metadata && typeof tx.metadata === "object" ? tx.metadata as Record<string, unknown> : {};
      if (Math.abs(Number(tx.amount)) !== Math.abs(Number(row.amount))) return false;
      if (Math.abs(Date.parse(row.created_at) - Date.parse(tx.created_at)) > 30000) return false;
      if (tx.transaction_type === "gift_send") {
        return row.sender_id === me && String(metadata["receiver_id"] ?? "") === row.recipient_id;
      }
      return row.recipient_id === me && String(metadata["sender_id"] ?? "") === row.sender_id;
    });
    const extraTransactions = (data?.walletTransactions ?? []).filter(tx => {
      const kind = txKindToLedger[tx.transaction_type];
      if (!kind) return true;
      const match = ledger.find(row => {
        if (usedLedger.has(String(row.id)) || row.kind !== kind) return false;
        if (kind === "gift" && row.sender_id !== me) return false;
        if (Number(row.amount) !== Math.abs(Number(tx.amount))) return false;
        return Math.abs(Date.parse(row.created_at) - Date.parse(tx.created_at)) <= 30000;
      });
      if (match) { usedLedger.add(String(match.id)); return false; }
      return true;
    }).map(tx => ({
      id: `wallet:${tx.id}`,
      created_at: tx.created_at,
      label: walletTransactionLabel[tx.transaction_type] ?? "معاملة محفظة",
      amount: Number(tx.amount) || 0,
      currency: String(tx.currency ?? "coins"),
    }));
    const ledgerTransactions = ledger.filter(tx => !(tx.kind === "gift" && hasGiftWalletEntry(tx))).map(tx => {
      const kind = String(tx.kind ?? "");
      const amount = Math.abs(Number(tx.amount) || 0);
      const outgoing = ["farm_wheel_bet", "store_purchase", "vip_purchase"].includes(kind)
        || (kind === "gift" && tx.sender_id === me)
        || (tx.sender_id === me && tx.recipient_id !== me);
      const incomingGift = kind === "gift" && tx.recipient_id === me && tx.sender_id !== me;
      return {
        id: `ledger:${tx.id}`,
        created_at: tx.created_at,
        label: ledgerLabel[kind] ?? "معاملة عملات",
        amount: outgoing ? -amount : amount,
        currency: incomingGift ? "diamonds" : "coins",
      };
    });
    return [...ledgerTransactions, ...extraTransactions]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  })();
  const request = async () => {
    setBusy(true);
    try{
      if(customMode){
        const {error}=await (supabase as any).rpc("request_custom_recharge",{p_coins:Number(customCoins),p_payment_method_id:paymentMethodId||null,p_note:note.trim()});
        if(error)throw error;
        toast.success("تم إرسال طلب الشحن المخصص للمراجعة");
        setNote("");setTab(1);await qc.invalidateQueries({queryKey:["cloud"]});
      }else if(pack.id){
        const {error}=await (supabase as any).rpc("request_package_recharge",{p_package_id:pack.id,p_payment_method_id:paymentMethodId||null,p_note:note.trim()});
        if(error)throw error;
        toast.success("تم إرسال طلب الشحن للمراجعة");
        setNote("");setTab(1);await qc.invalidateQueries({queryKey:["cloud"]});
      }else if(await act("recharge_request",{coins:packCoins,price:packPrice,note:note.trim()},"تم إرسال طلب الشحن للإدارة")){
        setNote("");setTab(1);
      }
    }catch(e){toast(e instanceof Error?e.message:"تعذّر إرسال طلب الشحن");}
    finally{setBusy(false);}
  };
  return (
    <div>
      <SubHeader title="المحفظة" />
      <div className="space-y-3 px-3.5 pb-6">
        <div className="vip-card relative overflow-hidden rounded-2xl p-3.5 text-primary-foreground shadow-lg">
          <img src={ui.coin} alt="" className="absolute -left-4 -top-3 h-28 w-28 opacity-25" />
          <p className="text-[12px] opacity-80">رصيد العملات</p>
          <p className="text-gold-grad mt-0.5 flex items-center gap-1.5 text-[27px] font-black leading-tight"><img src={ui.coin} alt="" className="h-6 w-6" />{coins.toLocaleString("en")}</p>
          <div className="mt-2 flex items-center justify-between text-[12px]"><Coin n={data?.profile?.diamonds ?? 0} gem /></div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto rounded-2xl bg-secondary/80 p-1.5" dir="rtl">{[0,1,2,3,4].sort((a,b)=>tabOrder.indexOf(a)-tabOrder.indexOf(b)).map((i) => {const labels=["شحن العملات", `طلباتي${pending ? ` (${pending})` : ""}`, "سجل المعاملات", "وكلاء الشحن", "فك الألماس"];return <button key={i} draggable onDragStart={()=>setDraggingTab(i)} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(draggingTab===null||draggingTab===i)return;setTabOrder(order=>{const next=[...order];const from=next.indexOf(draggingTab);const to=next.indexOf(i);next.splice(from,1);next.splice(to,0,draggingTab);return next;});setDraggingTab(null);}} onDragEnd={()=>setDraggingTab(null)} onClick={() => setTab(i)} className={`press shrink-0 rounded-xl px-2.5 py-1.5 text-[9.5px] font-bold transition ${tab === i ? "bg-background text-primary shadow-sm" : "text-muted-foreground"} ${draggingTab===i?"opacity-40":""}`}>{labels[i]}</button>;})}</div>
        {tab === 4 && (
          <div className="surface overflow-hidden rounded-2xl p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[12px] font-bold text-muted-foreground">فك الألماس</p>
                        <p className="mt-0.5 text-[13px] font-black text-navy">تحويل الألماس إلى عملات بنسبة 50%</p>
                      </div>
                      <Coin n={data?.profile?.diamonds ?? 0} gem />
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <input type="number" min="2" step="2" inputMode="numeric" value={diamondsToOpen || ""} onChange={e => setDiamondsToOpen(Math.max(0, Number(e.target.value) || 0))} placeholder="عدد الألماس" className="min-w-0 flex-1 rounded-full bg-secondary px-3 py-2 text-[12px] font-bold text-navy outline-none ring-1 ring-border focus:ring-primary" />
                      <button
                        disabled={exchangeBusy || diamondsToOpen <= 0 || diamondsToOpen > (data?.profile?.diamonds ?? 0) || diamondsToOpen % 2 !== 0}
                        onClick={async () => {
                          setExchangeBusy(true);
                          const exchanged = diamondsToOpen;
                          const { data: coinsAdded, error } = await supabase.rpc("exchange_diamonds_to_coins", { p_diamonds: exchanged });
                          if (error) toast(error.message);
                          else {
                            const { data: balance } = await supabase.from("profiles").select("coins,diamonds").eq("id", me!).maybeSingle();
                            if (balance) qc.setQueriesData({ queryKey: ["cloud"] }, (current: any) => current?.profile?.id === me ? {
                              ...current,
                              profile: { ...current.profile, coins: Number(balance.coins), diamonds: Number(balance.diamonds) },
                              profiles: (current.profiles ?? []).map((person: any) => person.id === me ? { ...person, coins: Number(balance.coins), diamonds: Number(balance.diamonds) } : person),
                            } : current);
                            toast.success(`تم فك ${exchanged.toLocaleString("en")} ألماسة وإضافة ${Number(coinsAdded ?? exchanged / 2).toLocaleString("en")} عملة`);
                            setDiamondsToOpen(0);
                            await qc.invalidateQueries({ queryKey: ["cloud"] });
                          }
                          setExchangeBusy(false);
                        }}
                        className="press shrink-0 rounded-full gold-bg px-4 py-2 text-[12px] font-black text-navy disabled:opacity-50"
                      >{exchangeBusy ? "جارٍ…" : "فك الألماس"}</button>
                    </div>
                    <p className="mt-1 text-[10px] text-muted-foreground">كل 2 ألماسة = 1 عملة. أدخل عددًا زوجيًا.</p>
                  </div>
        )}

        {tab === 0 && (
          <>
            <div className="flex gap-2 rounded-xl bg-secondary p-1"><button type="button" onClick={()=>{setCustomMode(false);setPaymentMethodId('');}} className={`flex-1 rounded-lg py-2 text-[11px] font-bold ${!customMode?'bg-background text-primary shadow':'text-muted-foreground'}`}>الباقات الجاهزة</button><button type="button" onClick={()=>{setCustomMode(true);setPaymentMethodId('');}} className={`flex-1 rounded-lg py-2 text-[11px] font-bold ${customMode?'bg-background text-primary shadow':'text-muted-foreground'}`}>شحن بمبلغ مخصص</button></div>
            {!customMode&&<div className="grid grid-cols-3 gap-2">
              {availablePacks.map((p:any, i:number) => (
                <button key={p.id??p.c} onClick={() => {setSel(i);setPaymentMethodId('');}} className={`press relative flex flex-col items-center gap-0.5 rounded-xl border bg-secondary py-2 ${sel === i ? "border-primary shadow-sm" : "border-transparent"}`}>
                  {(p.b || Number(p.bonus_coins??0)>0) && <span className="absolute -top-1.5 left-1 rounded-full bg-badge px-1.5 text-[9px] font-bold text-primary-foreground">{p.b??`+${Number(p.bonus_coins).toLocaleString("en")} إضافي`}</span>}
                  <img src={(rechargeData?.assets??[]).find((a:any)=>a.id===p.image_asset_id)?.url||ui.coin} alt="" className="h-7 w-7 object-contain" />
                  <span className="text-[12px] font-black text-navy">{Number(p.total_coins??p.c).toLocaleString("en")}</span>
                  <span className="text-[10.5px] font-bold text-muted-foreground">{priceForPack(p)}</span>
                </button>
              ))}
            </div>}
            {customMode&&<div className="surface space-y-2 p-3"><label className="block text-[12px] font-bold text-muted-foreground">عدد العملات المطلوب شحنها<input type="number" min="1" value={customCoins} onChange={e=>setCustomCoins(e.target.value)} className="mt-1 w-full rounded-xl bg-secondary px-3 py-2.5 text-[14px] text-navy outline-none ring-1 ring-border"/></label>{customQuoteQuery.isLoading&&<p className="text-[10px] text-muted-foreground">جارٍ حساب السعر...</p>}{customQuoteQuery.data?.enabled?<div className="flex items-center justify-between rounded-lg bg-primary/5 p-3"><span className="text-[11px]">السعر حسب تسعير الإدارة</span><b className="text-[16px] text-primary">${Number(customQuoteQuery.data.price_usd).toFixed(2)}</b></div>:<p className="text-[10px] text-muted-foreground">{customQuoteQuery.data?.message||'أدخل كمية صحيحة لمعرفة السعر'}</p>}</div>}
            {availableMethods.length>0&&<div className="space-y-2"><p className="text-[12px] font-bold text-muted-foreground">طريقة الدفع</p><div className="grid grid-cols-2 gap-2">{availableMethods.map((m:any)=>{const logo=(rechargeData.assets??[]).find((a:any)=>a.id===m.logo_asset_id);return <button type="button" key={m.id} onClick={()=>setPaymentMethodId(m.id)} className={`flex items-center gap-2 rounded-xl border-2 p-2 text-right ${paymentMethodId===m.id?'border-primary bg-primary/5':'border-transparent bg-secondary'}`}><img src={logo?.url||ui.coin} alt="" className="h-8 w-8 rounded-lg object-contain"/><span className="min-w-0"><b className="block truncate text-[11px]">{m.name}</b><small className="text-[9px] text-muted-foreground">{m.fee_percent}% رسوم</small></span></button>;})}</div>{selectedPayment?.description&&<p className="text-[10px] text-muted-foreground">{selectedPayment.description}</p>}{selectedPayment?.payment_url&&<a href={selectedPayment.payment_url} target="_blank" rel="noreferrer" className="inline-block text-[11px] font-bold text-primary underline">فتح صفحة الدفع أو تعليمات التحويل</a>}{paymentMethodId&&<p className="text-[10px] text-muted-foreground">يتم اعتماد الشحن بعد التحقق من العملية.</p>}</div>}
            <label className="block text-[12px] font-bold text-muted-foreground">ملاحظة للإدارة (اختياري)
              <textarea value={note} maxLength={300} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="مثال: رقم عملية التحويل أو وسيلة الدفع" className="mt-1 w-full resize-none rounded-xl bg-secondary px-3 py-2 text-[13px] text-navy outline-none ring-1 ring-border focus:ring-primary" />
            </label>
            <button disabled={busy || !me || (availableMethods.length>0&&!paymentMethodId) || (customMode&&(!customQuoteQuery.data?.enabled||!Number(customCoins)))} onClick={() => void request()} className="press w-full rounded-full gold-bg py-3 text-[15px] font-black text-navy shadow-md disabled:opacity-60">{busy ? "جارٍ الإرسال…" : customMode?`طلب شحن ${Number(customCoins).toLocaleString("en")} عملة · ${Number(customQuoteQuery.data?.price_usd??0).toFixed(2)}`:`طلب شحن ${packCoins.toLocaleString("en")} · ${packPrice}`}</button>
            <p className="text-center text-[11px] text-muted-foreground">يصل طلبك للإدارة، وتصلك رسالة في «رسمي» عند القبول أو الرفض.</p>
          </>
        )}
        {tab === 1 && (
          <div className="space-y-2">
            {mine.map((r) => (
              <div key={r.id} className="surface space-y-1 p-3">
                <div className="flex items-center justify-between"><Coin n={r.coins} className="text-[14px] text-navy" /><span className={`rounded-full px-2 text-[10.5px] font-black leading-5 ${r.status === "approved" ? "bg-primary/10 text-primary" : r.status === "rejected" ? "bg-destructive/10 text-destructive" : "bg-gold/25 text-navy"}`}>{statusLabel[r.status] ?? r.status}</span></div>
                <p className="text-[10.5px] text-muted-foreground"><span dir="ltr">{r.price}</span> · {when(r.created_at)}</p>
                {r.admin_note && <p className="rounded-lg bg-muted px-2.5 py-1.5 text-[11.5px] text-navy">رد الإدارة: {r.admin_note}</p>}
              </div>
            ))}
            {!mine.length && <p className="py-10 text-center text-[13px] text-muted-foreground">لا توجد طلبات شحن بعد</p>}
          </div>
        )}
        {tab === 2 && (
          <div className="surface divide-y">
            {walletHistory.map(t => {
              const outgoing = t.amount < 0;
              const amount = Math.abs(t.amount);
              return <div key={t.id} className="flex items-center justify-between px-3 py-2.5 text-[12px]">
                <span className="text-navy">{t.label}<span className="block text-[10px] text-muted-foreground">{when(t.created_at)}</span></span>
                <span className={`flex items-center gap-0.5 font-bold ${outgoing ? "text-destructive" : "text-primary"}`} dir="ltr">
                  {outgoing ? "−" : "+"}<Coin n={amount} gem={t.currency === "diamonds"} />
                </span>
              </div>;
            })}
            {!walletHistory.length && <p className="py-10 text-center text-[13px] text-muted-foreground">لا توجد معاملات بعد</p>}
          </div>
        )}
        {tab === 3 && (
          <div className="space-y-3">
            {(() => {const slides=(rechargeData?.banners??[]).map((b:any)=>{const asset=(rechargeData?.assets??[]).find((a:any)=>a.id===b.image_asset_id);return {id:String(b.id),name:String(b.name||'بنر وكيل شحن'),url:String(asset?.url||''),mime:asset?.mime_type||asset?.mime||null,link:b.click_url||null};});const layout=(data?.settings??[]).find((x:any)=>x.key==='wallet_recharge_banner_layout')?.value;const mode=layout&&typeof layout==='object'?(layout as any).mode:'stacked';return slides.length?(mode==='carousel'?<BannerCarousel slides={slides}/>:<div className="space-y-2">{slides.map((slide:any)=><div key={slide.id} className="overflow-hidden rounded-xl">{slide.url?(slide.link?<a href={slide.link} target="_blank" rel="noreferrer" className="block"><img src={slide.url} alt={slide.name} className="max-h-28 w-full object-cover" onError={e=>{e.currentTarget.replaceWith(Object.assign(document.createElement('div'),{className:'vip-card grid min-h-16 place-items-center px-3 text-center text-[11px] font-bold text-night-foreground',textContent:slide.name}));}}/></a>:<img src={slide.url} alt={slide.name} className="max-h-28 w-full object-cover" onError={e=>{e.currentTarget.replaceWith(Object.assign(document.createElement('div'),{className:'vip-card grid min-h-16 place-items-center px-3 text-center text-[11px] font-bold text-night-foreground',textContent:slide.name}));}}/>):<div className="vip-card grid min-h-16 place-items-center px-3 text-center text-[11px] font-bold text-night-foreground">{slide.name}</div>}</div>)}</div>):null;})()}
            {rechargeData?.assigned&&<div className="surface space-y-2 p-3"><b className="text-[13px]">وكيل الشحن المخصص لحسابك</b><AgentCard agent={rechargeData.assigned}/></div>}
            <div className="surface space-y-2 p-3"><b className="text-[13px]">وكلاء الشحن المعتمدون</b>
              {(rechargeData?.agents??[]).map((agent:any)=><AgentCard key={agent.id} agent={agent}/>)}
              {!(rechargeData?.agents??[]).length&&<p className="py-5 text-center text-[11px] text-muted-foreground">لا يوجد وكلاء شحن متاحون حالياً</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
