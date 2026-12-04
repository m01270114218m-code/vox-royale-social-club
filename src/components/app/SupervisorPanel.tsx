import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCloud, type CloudData } from "./cloud";
import { toast } from "./toast";

type Mode = "permissions" | "items" | "notifications";
type Profile = CloudData["profiles"][number];
type Props = {
  mode: Mode;
  profiles?: Profile[];
  roles?: Array<{ user_id: string; role: string }>;
  adminId?: string;
  canSendCoins?: boolean;
};

const field = "min-h-10 w-full rounded-xl border border-border bg-background px-3 py-2 text-[12px] text-navy outline-none focus:border-primary";
const panel = "space-y-3 rounded-2xl border border-border/70 bg-card p-3";

export function SupervisorPanel({ mode, profiles: suppliedProfiles, roles = [], adminId = "", canSendCoins = false }: Props) {
  const query = useCloud();
  const d = query.data;
  const profiles = suppliedProfiles ?? d?.profiles ?? [];
  const [uid, setUid] = useState("");
  const user = profiles.find(p => String(p.uid) === uid || p.special_id === uid);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [itemId, setItemId] = useState("");
  const [days, setDays] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("official");
  const [coins, setCoins] = useState("0");
  const isSupervisor = !!user && roles.some(r => r.user_id === user.id && r.role === "supervisor");
  const items = useMemo(() => (d?.catalog ?? []).filter(item => item.enabled && ["gift", "frame", "entry", "bubble", "seat", "badge", "vip", "level"].includes(item.kind)), [d?.catalog]);

  useEffect(() => {
    if (mode !== "permissions" || !user || !isSupervisor) { setPermissions({}); return; }
    let active = true;
    setLoading(true);
    void (supabase as any).from("app_supervisor_permissions").select("permissions").eq("user_id", user.id).maybeSingle()
      .then(({ data, error }: { data: { permissions?: unknown } | null; error: { message: string } | null }) => {
        if (!active) return;
        if (error) toast(error.message);
        setPermissions(data?.permissions && typeof data.permissions === "object" ? data.permissions as Record<string, boolean> : {});
        setLoading(false);
      });
    return () => { active = false; };
  }, [mode, user?.id, isSupervisor]);

  const savePermissions = async () => {
    if (!user || !isSupervisor) return;
    setSaving(true);
    const { error } = await (supabase as any).from("app_supervisor_permissions").upsert({
      user_id: user.id, permissions, updated_by: adminId || null, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    setSaving(false);
    if (error) toast(error.message); else toast.success("تم حفظ صلاحيات المشرف");
  };

  const sendItem = async () => {
    const item = items.find(x => x.id === itemId);
    if (!user || !item || saving) return;
    setSaving(true);
    const { error } = await (supabase as any).rpc("supervisor_send_item", {
      p_target_uid: String(user.uid), p_catalog_id: item.id, p_days: days,
    });
    setSaving(false);
    if (error) toast(error.message); else { toast.success("تم إرسال العنصر إلى " + user.name); setItemId(""); }
  };

  const sendNotification = async () => {
    if (!title.trim() || !body.trim() || (uid && !user) || (Number(coins) > 0 && (!canSendCoins || !uid))) return;
    setSaving(true);
    const { error } = await (supabase as any).rpc("supervisor_send_notification", {
      p_target_uid: uid || null, p_title: title, p_body: body, p_kind: kind,
      p_coins: canSendCoins ? Math.max(0, Number(coins) || 0) : 0,
    });
    setSaving(false);
    if (error) toast(error.message); else { toast.success(uid ? "تم إرسال الرسالة إلى المستخدم" : "تم إرسال الرسالة للجميع"); setTitle(""); setBody(""); setCoins("0"); }
  };

  return <section className={panel}>
    {mode === "permissions" ? <>
      <h3 className="text-[14px] font-black text-navy">صلاحيات مشرف لوحة التحكم</h3>
      <p className="text-[11px] leading-relaxed text-muted-foreground">اختر حسابًا مُفعّلًا له دور «مشرف لوحة التحكم»، ثم حدد مهام الإرسال فقط. لا يستطيع المشرف إضافة أو تعديل أو حذف الأصول أو إعدادات التطبيق.</p>
      <select className={field} value={uid} onChange={e => setUid(e.target.value)}><option value="">اختر حساب المشرف</option>{profiles.map(p => <option key={p.id} value={String(p.uid)}>{p.name} · ID {p.special_id ?? p.uid}</option>)}</select>
      {!isSupervisor ? <p className="text-[11px] text-muted-foreground">فعّل دور مشرف لوحة التحكم للحساب أولًا من قائمة الصلاحيات.</p> : loading ? <p className="text-[11px] text-muted-foreground">جارٍ تحميل الصلاحيات…</p> : <>
        {[
          { key: "send_items", label: "إرسال العناصر المنشورة للمستخدمين" },
          { key: "send_notifications", label: "إرسال الرسائل والإشعارات للمستخدمين أو للجميع" },
          { key: "send_coins", label: "إرفاق عملات بالرسالة لمستخدم محدد" },
        ].map(option => <label key={option.key} className="flex items-center gap-2 border-b border-border/60 py-2 text-[12px] font-semibold text-navy last:border-0"><input type="checkbox" checked={!!permissions[option.key]} onChange={e => setPermissions(prev => ({ ...prev, [option.key]: e.target.checked }))} />{option.label}</label>)}
        <button className="h-10 rounded-xl bg-primary px-4 text-[12px] font-black text-primary-foreground disabled:opacity-50" disabled={saving} onClick={() => void savePermissions()}>{saving ? "جارٍ الحفظ…" : "حفظ صلاحيات المشرف"}</button>
      </>}
    </> : <>
      <h3 className="text-[14px] font-black text-navy">{mode === "items" ? "إرسال عنصر موجود" : "إرسال رسالة أو إشعار"}</h3>
      <p className="text-[11px] text-muted-foreground">هذه الصفحة للإرسال فقط. لا تحتوي على أدوات رفع أو إنشاء أو تعديل الأصول.</p>
      <select className={field} value={uid} onChange={e => setUid(e.target.value)}><option value="">{mode === "notifications" ? "كل المستخدمين" : "اختر المستخدم المستلم"}</option>{profiles.map(p => <option key={p.id} value={String(p.uid)}>{p.name} · ID {p.special_id ?? p.uid}</option>)}</select>
      {mode === "items" ? <>
        <select className={field} value={itemId} onChange={e => { setItemId(e.target.value); setDays(items.find(x => x.id === e.target.value)?.duration_days ?? 0); }}><option value="">اختر عنصرًا منشورًا</option>{items.map(item => <option key={item.id} value={item.id}>{item.kind} · {item.name}</option>)}</select>
        <label className="block text-[11px] font-bold text-muted-foreground">مدة العنصر بالأيام (0 = حسب إعداد العنصر)<input className={field + " mt-1"} type="number" min="0" value={days} onChange={e => setDays(Math.max(0, Number(e.target.value) || 0))} /></label>
        <button className="h-10 rounded-xl bg-primary px-4 text-[12px] font-black text-primary-foreground disabled:opacity-50" disabled={!user || !itemId || saving} onClick={() => void sendItem()}>{saving ? "جارٍ الإرسال…" : "إرسال العنصر"}</button>
      </> : <>
        <select className={field} value={kind} onChange={e => setKind(e.target.value)}><option value="official">رسمي</option><option value="notification">إشعار</option><option value="reward">مكافأة</option></select>
        <input className={field} maxLength={80} placeholder="عنوان الرسالة" value={title} onChange={e => setTitle(e.target.value)} />
        <textarea className={field + " min-h-24"} maxLength={600} placeholder="نص الرسالة" value={body} onChange={e => setBody(e.target.value)} />
        {canSendCoins && <label className="block text-[11px] font-bold text-muted-foreground">عملات إضافية للمستلم المحدد فقط<input className={field + " mt-1"} type="number" min="0" value={coins} onChange={e => setCoins(e.target.value)} /></label>}
        <button className="h-10 rounded-xl bg-primary px-4 text-[12px] font-black text-primary-foreground disabled:opacity-50" disabled={!title.trim() || !body.trim() || (Number(coins) > 0 && !uid) || saving} onClick={() => void sendNotification()}>{saving ? "جارٍ الإرسال…" : "إرسال"}</button>
      </>}
    </>}
  </section>;
}
