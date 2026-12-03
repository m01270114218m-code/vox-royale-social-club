import { useState } from "react";
import { ChevronRight, HelpCircle, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EntryArtwork } from "./EntryArtwork";
import { FullScreenEntry } from "./FullScreenEntry";
import { useEntryPreview } from "./useEntryPreview";
import { DEMO_SESSION, EXTRA_PRIVILEGES, VIP_LEVELS, activeVip, daysLeft, privilegeMinLevel, purchaseKind, type ExtraPrivilegeKey, type PurchaseResponse } from "@/vip-sdk/source";
import { useVipSession } from "@/vip-sdk/sourceVipSession";
import e1 from "@/assets/vip1_emblem.webp.asset.json";
import e2 from "@/assets/vip2_emblem.webp.asset.json";
import e3 from "@/assets/vip3_emblem.webp.asset.json";
import e4 from "@/assets/vip4_emblem_premium.webp.asset.json";
import e5 from "@/assets/vip5_emblem.webp.asset.json";
import e6 from "@/assets/vip6_emblem.webp.asset.json";
import m1 from "@/assets/vip1_mount.webp.asset.json";
import m2 from "@/assets/vip2_mount.webp.asset.json";
import m3 from "@/assets/vip3_mount.webp.asset.json";
import m4 from "@/assets/vip4_mount.webp.asset.json";
import m5 from "@/assets/vip5_mount.webp.asset.json";
import m6 from "@/assets/vip6_mount.webp.asset.json";
import goldCoin from "@/assets/vip-coin.webp";
import pBirthday from "@/assets/perk-birthday.webp";
import pPriority from "@/assets/perk-priority.webp";
import pAward from "@/assets/perk-award.webp";
import pBlock from "@/assets/perk-block-calls.webp";
import pDiscount from "@/assets/perk-discount.webp";
import pStealth from "@/assets/perk-stealth.webp";
import pKick from "@/assets/perk-kick-guard.webp";
import pGifBg from "@/assets/perk-gif-bg.webp";
import pGifAvatar from "@/assets/perk-gif-avatar.webp";
import pRename from "@/assets/perk-rename.webp";
import pMegaphone from "@/assets/perk-megaphone.webp";
import pAntiBan from "@/assets/perk-anti-ban.webp";

const ART = import.meta.glob("../../assets/tiers/*.webp", { eager: true, import: "default" }) as Record<string, string>;
const BADGED_ART = import.meta.glob("../../assets/tiers/*.webp.asset.json", { eager: true, import: "default" }) as Record<string, { url: string }>;
const ENGRAVED_ART = import.meta.glob("../../assets/engraved/*.webp.asset.json", { eager: true, import: "default" }) as Record<string, { url: string }>;
const REFINED_ART = import.meta.glob("../../assets/refined/*.webp.asset.json", { eager: true, import: "default" }) as Record<string, { url: string }>;
const PERSONALIZED_ART = import.meta.glob("../../assets/personalized/*.webp.asset.json", { eager: true, import: "default" }) as Record<string, { url: string }>;
const art = (level: number, kind: string) => PERSONALIZED_ART[`../../assets/personalized/vip${level}_${kind}.webp.asset.json`]?.url ?? REFINED_ART[`../../assets/refined/vip${level}_${kind}.webp.asset.json`]?.url ?? ENGRAVED_ART[`../../assets/engraved/vip${level}_${kind}.webp.asset.json`]?.url ?? BADGED_ART[`../../assets/tiers/vip${level}_${kind}.webp.asset.json`]?.url ?? ART[`../../assets/tiers/vip${level}_${kind}.webp`] ?? "";

const EMBLEMS: Record<number, string> = { 1: e1.url, 2: e2.url, 3: e3.url, 4: e4.url, 5: e5.url, 6: e6.url };
const MOUNTS: Record<number, string> = { 1: m1.url, 2: m2.url, 3: m3.url, 4: m4.url, 5: m5.url, 6: m6.url };
// Levels, prices and privilege rules come from the shared catalog; this file only adds artwork.
const TIERS = [...VIP_LEVELS].reverse().map((l) => ({ level: l.level, price: l.price, extras: l.privilegeCount, emblem: EMBLEMS[l.level] ?? "", mount: MOUNTS[l.level] ?? "" }));

const EXTRA_ICONS: Record<ExtraPrivilegeKey, string> = {
  birthday_gift: pBirthday, room_priority: pPriority, privilege_gift: pAward, block_stranger_calls: pBlock,
  store_discount: pDiscount, stealth: pStealth, kick_guard: pKick, gif_background: pGifBg,
  gif_avatar: pGifAvatar, rename: pRename, server_megaphone: pMegaphone, anti_ban: pAntiBan,
};
const EXTRAS = EXTRA_PRIVILEGES.map((p) => ({ icon: EXTRA_ICONS[p.key], label: p.label, unlockAt: privilegeMinLevel(p.key) }));

const BUY_LABEL = { buy: "شراء", renew: "تجديد", upgrade: "ترقية", blocked: "شراء" } as const;

const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  x: Math.round(Math.cos((i / 22) * Math.PI * 2) * (70 + (i % 4) * 22)),
  y: Math.round(Math.sin((i / 22) * Math.PI * 2) * (60 + (i % 3) * 24)),
  r: (i * 47) % 360, dl: (i % 5) * 0.04, w: 4 + (i % 3) * 2,
}));

const STARS = Array.from({ length: 34 }, (_, i) => ({
  left: (i * 37) % 100, top: (i * 53) % 100, size: 1 + (i % 2), d: 2 + (i % 5) * 0.7, dl: (i % 7) * 0.4,
}));

function Ornament({ children }: { children: string }) {
  return (
    <div className="section-ornament" aria-label={children}>
      <span aria-hidden="true" />
      <h2>{children}</h2>
      <span aria-hidden="true" />
    </div>
  );
}

function Item({ label, children, level }: { label: string; children: React.ReactNode; level: number }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" type="button" aria-label={label} className="privilege-item vip-item-button">
          <div className="vip-item-art">{children}</div>
          <span>{label}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className={`tier-${level} vip-perk-dialog`} aria-describedby={undefined}>
        <DialogTitle className="vip-dialog-title">{label}</DialogTitle>
        <div className="vip-perk-enlarged">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export function VipScreen() {
  const [level, setLevel] = useState(6);
  const { entry, playEntry, clearEntry } = useEntryPreview();
  const { session, mode, purchase, close, openRecharge } = useVipSession();
  const [bought, setBought] = useState(false);
  const [buying, setBuying] = useState(false);
  const [failure, setFailure] = useState<Extract<PurchaseResponse, { ok: false }> | null>(null);
  const [help, setHelp] = useState(false);
  const [hint, setHint] = useState<{ i: number; n: number } | null>(null);
  const [extraPreview, setExtraPreview] = useState<number | null>(null);
  const tier = TIERS.find((t) => t.level === level) ?? TIERS[0];
  if (!tier) return null;
  // Until the member loads (and during server render) the sample member keeps the previews populated.
  const user = session?.user ?? DEMO_SESSION.user;
  const displayId = user.displayId ?? `8888${level}`;
  const avatar = user.avatarUrl ?? pGifAvatar;
  const now = new Date();
  const membership = session ? activeVip(session.vip, now) : null;
  const kind = purchaseKind(session?.vip ?? null, level, now);
  const closeDialogs = () => { setBought(false); setHelp(false); setFailure(null); };
  const buy = async () => {
    if (buying || kind === "blocked") return;
    setBuying(true);
    const result = await purchase(level);
    setBuying(false);
    if (result.ok) setBought(true); else setFailure(result);
  };

  return (
    <main className={`tier-${level} min-h-screen bg-night font-display text-vip-ivory`} dir="rtl">
        <div className="vip-stage relative mx-auto min-h-screen max-w-[430px] overflow-hidden pb-28">
        <div className="vip-beam pointer-events-none absolute inset-x-0 top-0 h-[390px]" />
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {STARS.map((s, i) => (
            <span key={i} className="star" style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, ["--d" as string]: `${s.d}s`, ["--dl" as string]: `${s.dl}s` }} />
          ))}
        </div>

        <div className="hidden" aria-hidden="true">{TIERS.map((t) => <img key={t.level} src={t.emblem} alt="" />)}</div>

        <header className="relative z-10 grid h-11 grid-cols-[72px_1fr_72px] items-center px-3">
          <div className="flex items-center">
            <button type="button" aria-label="مساعدة" onClick={() => setHelp(true)} className="vip-icon-button">
              <HelpCircle className="size-[18px]" />
            </button>
          </div>
          <h1 className="vip-title">VIP</h1>
          <button type="button" aria-label="رجوع" onClick={() => { if (!close()) window.history.back(); }} className="vip-icon-button justify-self-end">
            <ChevronRight className="size-6" />
          </button>
        </header>

        <nav dir="ltr" aria-label="مستويات VIP" className="vip-level-selector relative z-10">
          {TIERS.map((t) => (
            <button key={t.level} type="button" onClick={() => { clearEntry(); setLevel(t.level); closeDialogs(); setHint(null); }} aria-pressed={t.level === level}
              className={`vip-tab ${t.level === level ? "vip-tab-active" : ""}`}>
              VIP{t.level}
            </button>
          ))}
        </nav>

        {session && (
          <div className="vip-status relative z-10" role="status">
            <span className="vip-status-balance"><img src={goldCoin} alt="" /><bdi>{session.balance.toLocaleString("en-US")}</bdi></span>
            <span>{membership ? <>مستواك <bdi className="font-latin">VIP{membership.level}</bdi> · باقي {daysLeft(membership, now)} يوماً</> : "لست عضواً في VIP بعد"}</span>
          </div>
        )}

        <section className="relative z-10 mt-1" aria-labelledby="privileges-title">
          <div className="wing-showcase relative mx-auto h-[128px] w-full overflow-visible">
            <span key={`f${level}`} className="tier-flash" aria-hidden="true" />
            <img key={`m${level}`} src={tier.emblem} alt={`شارة VIP${level}`} className="winged-emblem entrance glow-pulse" fetchPriority="high" />
          </div>
          <div id="privileges-title"><Ornament>تأثير الامتياز</Ornament></div>

          <div key={`p${level}`} className="vip-privileges-panel stagger px-3 pb-5 pt-1">
            <div className="vip-privilege-grid">
              <Item label="لقب VIP" level={level}>
                <img src={art(level, "title")} alt={`لقب VIP${level}`} className="vip-title-art" />
              </Item>
              <Item label="الإطار الحصري" level={level}>
                <div className="vip-frame" aria-label={`إطار VIP${level}`}>
                  <span className={`vip-frame-inner ${user.avatarUrl ? "vip-frame-photo" : ""}`}><img src={avatar} alt="" loading="lazy" /></span>
                  <img src={art(level, "frame")} alt="" className="vip-frame-art glow-pulse" loading="lazy" />
                </div>
              </Item>
              <Item label="بطاقة مميزة" level={level}>
                <div className="vip-card shine">
                  <img src={art(level, "card")} alt="" className="vip-card-bg" loading="lazy" />
                  <img src={tier.emblem} alt="" className="vip-card-crest" loading="lazy" />
                  <span className="vip-card-name vip-name">{user.name}</span><span className="vip-card-id">ID {displayId}</span>
                </div>
              </Item>
              <div className="col-span-3">
                <Button variant="ghost" type="button" onClick={() => playEntry("bar")} className="privilege-item vip-entry-trigger w-full" aria-label={`تشغيل دخول VIP${level} إلى الغرفة`}>
                  <div className="vip-entry-track">
                    <EntryArtwork image={art(level, "bar")} level={level} name={user.name} />
                  </div>
                  <span>شريط الدخول</span>
                </Button>
              </div>
              <Item label="فقاعة الدردشة" level={level}>
                <div className="vip-bubble bubble-bob">
                  <img src={art(level, "bubble")} alt={`فقاعة VIP${level}`} className="vip-bubble-art" loading="lazy" />
                  <span className="vip-bubble-text">مرحباً 👋</span>
                </div>
              </Item>
                <Item label="الاسم الملون" level={level}><span className="vip-name vip-name-lg">{user.name}</span></Item>
                <Button variant="ghost" type="button" onClick={() => playEntry("mount")} className="privilege-item vip-item-button" aria-label="تشغيل تأثير الدخولية">
                  <div className="vip-item-art">
                    <img key={`r${level}`} src={art(level, "entrance") || tier.mount} alt={`دخولية VIP${level}`} className="vip-entrance-art" loading="lazy" />
                  </div>
                  <span>الدخولية</span>
                </Button>
            </div>
          </div>
        </section>

        <section className="relative z-10 mx-3 mt-5" aria-labelledby="more-title">
          <div className="gold-divider" />
          <div className="more-panel px-3 pb-5">
            <div id="more-title"><Ornament>المزيد من الامتيازات</Ornament></div>
            <div key={`x${level}`} className="stagger grid grid-cols-3 gap-x-2 gap-y-4">
              {EXTRAS.map(({ icon, label }, i) => {
                const on = i < tier.extras;
                return (
                  <button key={label} type="button" style={{ ["--i" as string]: i }}
                    className={`extra-item ${on ? "" : "extra-item-locked"}`}
                    aria-label={on ? label : `${label} — يفتح في VIP${EXTRAS[i]?.unlockAt}`}
                    onClick={() => { if (on) { setExtraPreview(i); return; } setHint((h) => ({ i, n: (h?.n ?? 0) + 1 })); }}>
                    <div className="extra-icon">
                      <img src={icon} alt="" width={40} height={40} loading="lazy" />
                      {!on && <span className="extra-lock" aria-hidden="true"><Lock className="size-2.5" /></span>}
                    </div>
                    <span>{label}</span>
                    {!on && <bdi className="extra-unlock">VIP{EXTRAS[i]?.unlockAt}+</bdi>}
                    {hint?.i === i && (
                      <span key={hint.n} className="extra-hint" role="status" onAnimationEnd={() => setHint(null)}>يفتح في VIP{EXTRAS[i]?.unlockAt}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="vip-purchase-bar" aria-label={`شراء VIP${level}`}>
          <button type="button" onClick={() => { void buy(); }} disabled={buying || kind === "blocked"} aria-busy={buying} className="btn-tier shine vip-buy-button">
            <span className="vip-buy-label">{BUY_LABEL[kind]}</span>
            <span className="vip-buy-tier">VIP{level}</span>
          </button>
          <div className="vip-price" aria-label={`${tier.price} كوينز لمدة 30 يوماً`}>
            <span className="vip-coin-wrap"><img src={goldCoin} alt="" className="vip-coin-icon" /></span>
            <bdi className="vip-price-value">{tier.price.toLocaleString("en-US")}</bdi>
            <span className="vip-price-period">كوينز / 30 يوماً</span>
          </div>
        </div>

        {entry && (
          <FullScreenEntry key={entry.id} level={level} kind={entry.kind}
            image={entry.kind === "mount" ? art(level, "entrance") || tier.mount : tier.emblem}
            bar={art(level, "bar")} name={user.name}
            onClose={clearEntry} onReplay={() => playEntry(entry.kind)} />
        )}

        <Dialog open={extraPreview !== null} onOpenChange={(open) => { if (!open) setExtraPreview(null); }}>
          <DialogContent className={`tier-${level} vip-perk-dialog`} aria-describedby={undefined}>
            <DialogTitle className="vip-dialog-title">{extraPreview === null ? "" : EXTRAS[extraPreview]?.label}</DialogTitle>
            <div className="vip-perk-enlarged">
              {extraPreview !== null && <img src={EXTRAS[extraPreview]?.icon} alt={EXTRAS[extraPreview]?.label ?? ""} className="vip-extra-preview-art float" />}
            </div>
          </DialogContent>
        </Dialog>

        {(bought || help || failure) && (
          <div className="vip-dialog-backdrop" role="presentation" onClick={closeDialogs}>
            <div className="gold-border vip-dialog dialog-pop" role="dialog" aria-modal="true" aria-label={help ? "مساعدة VIP" : failure ? "تعذّر الشراء" : `تفعيل VIP${level}`} onClick={(event) => event.stopPropagation()}>
              <button type="button" aria-label="إغلاق" onClick={closeDialogs} className="vip-icon-button absolute left-3 top-3"><X className="size-4" /></button>
              {help ? (
                <>
                  <HelpCircle className="mx-auto size-10 text-gold" />
                  <h2 className="vip-dialog-title mt-3">امتيازات VIP</h2>
                  <p className="mt-2 text-xs leading-6 text-vip-ivory/85">اختر المستوى لاستعراض شارته وركوبته وإطاره ودخوليته. اضغط على الركوبة أو تأثير الدخول لمشاهدة الحركة.</p>
                </>
              ) : failure ? (
                <>
                  <img src={goldCoin} alt="" className="mx-auto size-12 object-contain" />
                  <h2 className="vip-dialog-title mt-3">{failure.reason === "insufficient_balance" ? "رصيدك غير كافٍ" : failure.reason === "lower_level" ? "لديك مستوى أعلى فعّال" : "تعذّر إتمام الشراء"}</h2>
                  <p className="mt-2 text-xs leading-6 text-vip-ivory/85">
                    {failure.reason === "insufficient_balance"
                      ? <>ينقصك <bdi className="font-latin text-gold">{(failure.missing ?? Math.max(0, tier.price - (session?.balance ?? 0))).toLocaleString("en-US")}</bdi> كوينز لشراء VIP{level}.</>
                      : failure.reason === "lower_level" ? "يمكنك تجديد مستواك الحالي أو الترقية إلى مستوى أعلى." : "لم يُخصم شيء من رصيدك. حاول مرة أخرى."}
                  </p>
                  {failure.reason === "insufficient_balance" && mode === "bridge" && (
                    <button type="button" onClick={() => { openRecharge(); closeDialogs(); }} className="btn-tier vip-recharge-button">شحن الرصيد</button>
                  )}
                </>
              ) : (
                <>
                  <div className="relative mx-auto size-28">
                    <span className="buy-burst" aria-hidden="true" />
                    {CONFETTI.map((c, i) => (
                      <span key={i} className="confetti" aria-hidden="true" style={{ ["--x" as string]: `${c.x}px`, ["--y" as string]: `${c.y}px`, ["--r" as string]: `${c.r}deg`, ["--dl" as string]: `${c.dl}s`, width: c.w, height: c.w * 1.8 }} />
                    ))}
                    <img src={tier.emblem} alt="" className="entrance glow-pulse relative size-28 object-contain" />
                  </div>
                  <h2 className="vip-dialog-title mt-2">تم تفعيل VIP{level}</h2>
                  <p className="mt-1 text-[11px] text-gold/80">{mode === "demo" ? "عرض تجريبي لمدة 30 يوماً" : `ساري لمدة ${daysLeft(membership, now)} يوماً`}</p>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
