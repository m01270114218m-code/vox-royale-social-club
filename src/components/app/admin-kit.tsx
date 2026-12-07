import { useEffect, useId, useRef, useState, cloneElement, isValidElement, type ReactNode } from 'react';
import { Upload, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { Coin } from './AppShell';
import { avatarAt } from './data';
import { Media, Sheet } from './ui';
import { signMany, type AssetRow, type CloudData } from './cloud';

export const fieldClass = 'h-10 w-full rounded-xl border border-border bg-secondary px-3 text-[12.5px] text-navy outline-none focus:border-primary';

/** Sections an uploaded asset can belong to; they match the store/catalog kinds. */
export const ASSET_SECTIONS: readonly { k: string; n: string }[] = [
  { k: 'emoji', n: 'الإيموجي المتحرك' }, { k: 'gift', n: 'الهدايا' }, { k: 'entry', n: 'الدخوليات' }, { k: 'frame', n: 'الإطارات' }, { k: 'bubble', n: 'الفقاعات' },
  { k: 'seat', n: 'المايكات' }, { k: 'badge', n: 'الشارات' }, { k: 'sid', n: 'الأرقام المميزة' }, { k: 'vip', n: 'VIP' },
  { k: 'level', n: 'المستويات' }, { k: 'voice_wave', n: 'موجات الصوت' }, { k: 'banner', n: 'البنرات' }, { k: 'event', n: 'الفعاليات' }, { k: 'welcome', n: 'الترحيب' },
  { k: 'room_frame', n: 'إطارات الغرف' }, { k: 'music', n: 'الأغاني' }, { k: 'splash', n: 'إعلان الفتح' }, { k: 'font', n: 'الخطوط' }, { k: 'bar_lucky', n: 'شريط الحظ' }, { k: 'bar_luxury', n: 'شريط الهدايا الفاخرة' }, { k: 'general', n: 'عام' },
];
export const sectionName = (k: string) => ASSET_SECTIONS.find(s => s.k === k)?.n ?? k;
/** Kinds a user can own (buy, receive, wear). */
export const OWNABLE = ['frame', 'entry', 'bubble', 'sid', 'seat', 'badge', 'vip'] as const;
export const isOwnable = (kind: string) => (OWNABLE as readonly string[]).includes(kind);
export const ACCEPT = '*/*';
export const MAX_UPLOAD_MB = 50;

const EXT_MIME: Record<string, string> = {
  svga: 'application/x-svga', tgs: 'application/x-tgsticker', lottie: 'application/zip', glb: 'model/gltf-binary', gltf: 'model/gltf+json', zip: 'application/zip', bin: 'application/octet-stream', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/opus', wma: 'audio/x-ms-wma', aiff: 'audio/aiff', aif: 'audio/aiff', amr: 'audio/amr', mid: 'audio/midi', midi: 'audio/midi', caf: 'audio/x-caf', ac3: 'audio/ac3',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/x-m4v', ogv: 'video/ogg', mkv: 'video/x-matroska', avi: 'video/x-msvideo', mpeg: 'video/mpeg', mpg: 'video/mpeg', '3gp': 'video/3gpp', flv: 'video/x-flv', ts: 'video/mp2t', gif: 'image/gif', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif',
  svg: 'image/svg+xml', avif: 'image/avif', apng: 'image/apng', json: 'application/json', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2',
};
/** MIME type stored for an uploaded file; phones often send none for SVGA or audio. */
export function assetMime(name: string, type: string): string {
  const ext = (name.split('.').at(-1) ?? '').toLowerCase();
  if (ext === 'svga') return EXT_MIME['svga']!;
  return type || EXT_MIME[ext] || 'application/octet-stream';
}
export type AssetType = 'image' | 'gif' | 'video' | 'audio' | 'svga' | 'other';
export function assetType(mime: string, source = ''): AssetType {
  const type = String(mime || '').toLowerCase();
  const path = String(source || '').split(/[?#]/, 1)[0] ?? '';
  const ext = path.split('/').pop()?.split('.').pop()?.toLowerCase() ?? '';
  if (type.includes('svga') || ext === 'svga') return 'svga';
  if (type.includes('gif') || ext === 'gif') return 'gif';
  if (type.startsWith('video') || ['mp4','webm','mov','m4v','ogv','mkv','avi','mpeg','mpg','3gp','flv','ts'].includes(ext)) return 'video';
  if (type.startsWith('image') || ['png','jpg','jpeg','webp','svg','avif','apng','bmp','tif','tiff','heic','heif'].includes(ext)) return 'image';
  if (type.startsWith('audio') || ['mp3','wav','ogg','m4a','aac','flac','opus','wma','aiff','aif','amr','mid','midi','caf','ac3'].includes(ext)) return 'audio';
  return 'other';
}
/** Uploads one file into the private library under its section and records it. */
export async function uploadAsset(file: File, section: string, userId: string, name?: string) {
  if (!userId) throw new Error('سجّل الدخول بحساب المسؤول أولاً');
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`الحجم أكبر من ${MAX_UPLOAD_MB}MB`);
  if (!file.size) throw new Error('الملف فارغ');


  // app_assets has required canonical columns in addition to its legacy
  // compatibility columns. Generate a unique stable key for every upload.
  const safeSection = section.toLowerCase().replace(/[^a-z0-9_-]/g, '-') || 'general';
  const ext = (file.name.includes('.') ? file.name.split('.').at(-1)! : 'bin')
    .toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const mime = assetMime(file.name, file.type);
  const id = crypto.randomUUID();
  const path = `library/${safeSection}/${id}.${ext}`;
  const assetKey = `upload/${safeSection}/${id}`;
  const title = (name?.trim() || file.name.replace(/\.[^.]+$/, '') || 'ملف جديد').slice(0, 180);
  // Keep the canonical asset category populated for every section, including
  // custom sections added later by the admin.
  const category = ({
    gift: 'gift',
    voice_wave: 'page_element',
    entry: 'entrance',
    frame: 'frame',
    vip: 'vip',
    banner: 'banner',
    event: 'banner',
    splash: 'banner',
    music: 'sound',
    asset_sounds: 'sound',
    avatar: 'avatar',
    room_frame: 'room_background',
    bubble: 'page_element',
    seat: 'page_element',
    welcome: 'page_element',
    bar_lucky: 'page_element',
    bar_luxury: 'page_element',
    emoji: 'icon',
    badge: 'icon',
    sid: 'icon',
    level: 'icon',
  } as Record<string, string>)[safeSection] ?? 'other';

  const { error: storageError } = await supabase.storage.from('app-assets').upload(path, file, {
    contentType: mime,
    cacheControl: '31536000',
    upsert: false,
  });
  if (storageError) throw new Error(/row-level security|policy|Unauthorized/i.test(storageError.message)
    ? 'الرفع يحتاج حساب مسؤول' : storageError.message);

  const { data, error: dbError } = await supabase.from('app_assets').insert({
    asset_key: assetKey,
    title,
    category,
    storage_path: path,
    mime_type: mime,
    is_active: true,
    sort_order: 0,
    metadata: { source: 'admin-upload', original_name: file.name, section: safeSection },
    section: safeSection,
    name: title,
    path,
    mime,
    created_by: userId,
  }).select('id').single();

  if (dbError) {
    // Do not leave an orphaned Storage object if the metadata row is rejected.
    await supabase.storage.from('app-assets').remove([path]);
    throw new Error(dbError.message);
  }
  return data.id;
}

/** Reduce large still-image uploads before they reach mobile memory/network limits. Animated and non-image formats are preserved byte-for-byte. */
export async function prepareUploadFile(file: File): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('image/') || ['image/gif', 'image/apng', 'image/svg+xml'].includes(mime) ||
      file.size < 350 * 1024 || file.size > 15 * 1024 * 1024 ||
      typeof createImageBitmap !== 'function') return file;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    const edge = Math.max(bitmap.width, bitmap.height);
    if (!edge || bitmap.width * bitmap.height > 18000000) return file;
    const scale = Math.min(1, 1920 / edge);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!blob || blob.size >= file.size * 0.96) return file;
    const base = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], base + '.webp', { type: 'image/webp', lastModified: file.lastModified });
  } catch {
    // Unsupported codecs/devices safely fall back to the untouched original.
    return file;
  } finally {
    bitmap?.close();
  }
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return <div className="space-y-1"><label htmlFor={id} className="block text-[11.5px] font-bold text-navy">{label}</label>{isValidElement<{ id?: string }>(children) ? cloneElement(children, { id }) : children}{hint && <p className="text-[10.5px] text-muted-foreground">{hint}</p>}</div>;
}
export function Block({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return <section className="surface space-y-3 p-3.5"><div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-black text-navy">{title}</h2>{right}</div>{children}</section>;
}
export function Empty({ text }: { text: string }) { return <p className="py-8 text-center text-[12px] text-muted-foreground">{text}</p>; }
export function Pills<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly { k: T; n: string }[] }) {
  return <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">{options.map(o => <button type="button" key={String(o.k)} onClick={() => onChange(o.k)} className={`chip press shrink-0 ${value === o.k ? 'chip-active' : ''}`}>{o.n}</button>)}</div>;
}
const DAY_OPTIONS = [0, 1, 3, 7, 30, 90];
/** Duration in days; 0 means permanent. */
export function DurationPicker({ label, value, onChange, forever = 'دائم' }: { label: string; value: number; onChange: (days: number) => void; forever?: string }) {
  return <Field label={label}><div className="flex flex-wrap items-center gap-1.5">
    {DAY_OPTIONS.map(n => <button type="button" key={n} onClick={() => onChange(n)} className={`chip press ${value === n ? 'chip-active' : ''}`}>{n === 0 ? forever : `${n} يوم`}</button>)}
    <Input aria-label={`${label} بالأيام`} type="number" min="0" max="3650" inputMode="numeric" className={`${fieldClass} h-8 w-20`} value={value || ''} placeholder="أيام" onChange={e => onChange(Math.max(0, Math.min(3650, Math.floor(Number(e.target.value) || 0))))} />
  </div></Field>;
}
/** User lookup by ID with a live preview of who will be affected. */
export function UserPick({ uid, setUid, profiles, label = 'ID المستخدم' }: { uid: string; setUid: (v: string) => void; profiles: CloudData['profiles']; label?: string }) {
  const u = findProfile(profiles, uid);
  return <div className="space-y-1.5"><Field label={label}><Input className={fieldClass} dir="ltr" value={uid} onChange={e => setUid(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="ID" /></Field>
    {uid && (u ? <div className="flex items-center gap-2 rounded-xl bg-primary/10 px-2.5 py-1.5"><img src={u.avatar || avatarAt(0)} alt="" className="h-8 w-8 rounded-full object-cover" /><div className="min-w-0 flex-1"><p className="truncate text-[12.5px] font-black text-navy">{u.name}</p><p className="text-[10.5px] text-muted-foreground" dir="ltr">ID {u.special_id ?? u.uid} · Lv {u.level} · VIP {u.vip}</p></div><Coin n={u.coins} className="text-[11.5px] text-navy" /></div> : <p className="text-[11px] font-bold text-destructive">لا يوجد مستخدم بهذا الـ ID</p>)}
  </div>;
}
export const findProfile = (profiles: CloudData['profiles'], uid: string) => uid ? profiles.find(p => String(p.uid) === uid || p.special_id === uid) : undefined;

/** Grid of library assets to choose from, with one-tap upload straight into the section. */
export function AssetPicker({ assets, section, value, onChange, userId, onUploaded, previewAs, includeAll = false }: { assets: AssetRow[]; section: string; previewAs?: string; includeAll?: boolean; value: string | null | undefined; onChange: (id: string | null) => void; userId: string; onUploaded: () => Promise<unknown> }) {
  const [all, setAll] = useState(includeAll);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(20);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string | null>>({});
  const [previewAsset, setPreviewAsset] = useState<AssetRow | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = assets.filter(a => a.is_active !== false
    && (all || a.section === section || a.id === value)
    && (!search.trim() || a.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  useEffect(() => {
    const pending = list.slice(0, visibleCount).filter(a => !a.url && !(a.id in previewUrls) && !!a.path);
    if (!pending.length) return;
    let active = true;
    void signMany(pending.map(a => a.path)).then(resolve => {
      const next: Record<string, string | null> = {};
      for (const asset of pending) next[asset.id] = resolve(asset.path) || null;
      if (active) setPreviewUrls(current => ({ ...current, ...next }));
    }).catch(() => {
      if (active) setPreviewUrls(current => ({ ...current, ...Object.fromEntries(pending.map(a => [a.id, null])) }));
    });
    return () => { active = false; };
  }, [list, visibleCount, previewUrls]);
  const pick = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true); setError('');
    try {
      // Upload one file at a time to avoid saturating mobile memory and network.
      const ids: string[] = [];
      for (const file of files) ids.push(await uploadAsset(await prepareUploadFile(file), section, userId));
      await onUploaded();
      onChange(ids[0] ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذّر الرفع'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2">
    <div className="flex items-center justify-between gap-2"><span className="text-[11.5px] font-bold text-navy">الأصل · {sectionName(section)}</span><button type="button" className="text-[11px] font-bold text-primary" onClick={() => setAll(v => !v)}>{all ? 'هذا القسم فقط' : 'كل الأقسام'}</button></div>
    <input ref={input} type="file" className="sr-only" aria-label="رفع ملف للقسم" accept={ACCEPT} multiple onChange={e => { void pick(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    <Input value={search} onChange={e => { setSearch(e.target.value); setVisibleCount(20); }} placeholder="ابحث باسم الأصل..." className="h-8 text-xs" />
    <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto">
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="press flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 text-[10.5px] font-black text-primary"><Upload className="h-5 w-5" />{busy ? 'جارٍ الرفع' : 'رفع ملفات'}</button>
      {list.slice(0, visibleCount).map(a => {
        const kind = assetType(a.mime || a.mime_type || '', a.path || a.name || '');
        return <button type="button" key={a.id} title={a.name} onClick={() => { onChange(a.id); setPreviewAsset(a); }} className={`relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-muted p-1 ${a.id === value ? 'ring-2 ring-primary' : ''}`}>
          {kind === 'video' && (a.url || previewUrls[a.id]) ? (
            <video src={a.url || previewUrls[a.id] || ''} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-contain" onLoadedMetadata={e => { try { e.currentTarget.currentTime = 0.04; } catch { /* wait for a decodable first frame */ } }} onSeeked={e => e.currentTarget.pause()} onLoadedData={e => { if (e.currentTarget.currentTime > 0.02) e.currentTarget.pause(); }} />
          ) : (kind === 'image' || kind === 'gif') && (a.url || previewUrls[a.id]) ? (
            <img
              src={a.url || previewUrls[a.id] || ''}
              alt={a.name}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-contain"
            />
          ) : (
            <span className="relative z-[1] px-1 text-center text-[9px] font-bold text-muted-foreground">{kind.toUpperCase()}</span>
          )}
          {a.id === value && <span className="absolute left-1 top-1 z-[2] grid h-4 w-4 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="h-3 w-3" strokeWidth={3} /></span>}
        </button>;
      })}
    </div>
    {list.length > visibleCount && <button type="button" className="w-full rounded-lg bg-secondary py-1.5 text-[11px] font-bold text-navy" onClick={() => setVisibleCount(n => n + 20)}>عرض 20 أصلًا إضافيًا ({list.length - visibleCount} متبقية)</button>}
    <Sheet open={!!previewAsset} onClose={() => setPreviewAsset(null)} title={previewAsset?.name ?? 'معاينة الأصل'}>
      {previewAsset && <div className="space-y-3 px-4 py-3">
        <div className="grid min-h-48 place-items-center overflow-hidden rounded-xl bg-slate-950 p-3">
          {(() => {
            const previewUrl = previewAsset.url || previewUrls[previewAsset.id] || '';
            const previewKind = assetType(previewAsset.mime || previewAsset.mime_type || '', previewAsset.path || previewAsset.name || '');
            if (!previewUrl) return <span className="text-xs font-bold text-white">جارٍ تجهيز المعاينة…</span>;
            if (previewKind === 'audio') return <Media src={previewUrl} mime={previewAsset.mime || previewAsset.mime_type || ''} controls className="w-full" />;
            if (previewKind === 'other') return <span className="text-xs font-bold text-white">لا تتوفر معاينة لهذا النوع</span>;
            if (previewAs === 'frame' || previewAsset.section === 'frame' || previewAsset.category === 'frame') return <div className="relative grid h-36 w-36 place-items-center">
              <img src={avatarAt(0)} alt="صورة مستخدم للمعاينة" className="h-24 w-24 rounded-full object-cover" />
              <Media src={previewUrl} mime={previewAsset.mime || previewAsset.mime_type || ''} alt={previewAsset.name} muted loop controls={false} autoPlay className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
            </div>;
            return <Media src={previewUrl} mime={previewAsset.mime || previewAsset.mime_type || ''} alt={previewAsset.name} muted loop controls={false} autoPlay={previewKind === 'video'} className="max-h-64 w-full object-contain" />;
          })()}
        </div>
        <p className="text-center text-xs font-bold text-navy">{previewAsset.name}</p>
        <p className="text-center text-[10px] text-muted-foreground">{sectionName(previewAsset.section)} · {assetType(previewAsset.mime || previewAsset.mime_type || '', previewAsset.path || previewAsset.name || '').toUpperCase()}</p>
      </div>}
    </Sheet>
    {error && <p className="text-[11px] font-bold text-destructive">{error}</p>}
    {!list.length && <p className="text-[10.5px] text-muted-foreground">لا توجد ملفات في هذا القسم بعد؛ ارفع ملفاً أو اعرض كل الأقسام.</p>}
  </div>;
}
export { Button, Input };
