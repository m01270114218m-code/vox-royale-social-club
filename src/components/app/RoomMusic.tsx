import { useEffect, useRef, useState } from 'react';
import { Music2, Play, Pause, SkipBack, SkipForward, Volume2, Repeat, Shuffle, Plus, Loader2 } from 'lucide-react';
import { Sheet } from './ui';
import { toast } from './toast';
import { useCloudState } from './cloud-state';
import { supabase } from '@/integrations/supabase/client';

type Track = { id: string; name: string; url: string };
type UploadedTrack = { id: string; name: string; url: string; storage_path: string; uploader_id: string };
const fmt = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;

/** Room music player: only public catalog URLs are shared, so every room member can stream the same track. */
export function RoomMusic({ open, onClose, roomId }: { open: boolean; onClose: () => void; roomId: string }) {
  const { catalog } = useCloudState();
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [uploadedTracks, setUploadedTracks] = useState<UploadedTrack[]>([]);
  const [uploading, setUploading] = useState(false);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.7);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [repeat, setRepeat] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const wantPlay = useRef(false);
  const pendingTime = useRef<number | null>(null);
  const syncingRemote = useRef(false);
  const playbackOwner = useRef(false);
  const currentIdRef = useRef<string | null>(null);
  const volumeRef = useRef(volume);
  currentIdRef.current = currentId;
  volumeRef.current = volume;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const tracks: Track[] = [...catalog.filter(c => c.kind === 'music' && c.enabled && c.url).map(c => ({ id: c.id, name: c.name, url: c.url })), ...uploadedTracks.map(t => ({ id: t.id, name: t.name, url: t.url }))];
  const index = Math.max(0, tracks.findIndex(t => t.id === currentId));
  const current = tracks.find(t => t.id === currentId) ?? null;
  const currentUploaded = uploadedTracks.find(t => t.id === currentId) ?? null;
  const canControl = !currentUploaded || currentUploaded.uploader_id === myUserId;
  useEffect(() => {
    if (!roomId) return;
    let alive = true;
    void supabase.from('room_music_tracks').select('id,name,public_url,storage_path,uploader_id').eq('room_id', roomId).order('created_at', { ascending: true }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { console.warn('room music list', error.message); return; }
      void supabase.auth.getUser().then(({ data }) => setMyUserId(data.user?.id ?? null));
      setUploadedTracks((data ?? []).map(t => ({ id: t.id, name: t.name, url: t.public_url, storage_path: t.storage_path, uploader_id: t.uploader_id })));
    });
    return () => { alive = false; };
  }, [roomId]);
  const uploadFromDevice = async (file?: File) => {
    if (!file || uploading) return;
    const allowed = /\.(mp3|m4a|aac|wav|ogg|opus|flac|webm)$/i.test(file.name) || /^audio\//i.test(file.type);
    if (!allowed) { toast('اختر ملفاً صوتياً مثل MP3 أو M4A أو WAV'); return; }
    if (file.size > 50 * 1024 * 1024) { toast('حجم الأغنية يجب ألا يتجاوز 50 ميجابايت'); return; }
    setUploading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('سجّل الدخول أولاً');
      setMyUserId(auth.user.id);
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp3';
      const path = 'room-music/' + roomId + '/' + auth.user.id + '/' + crypto.randomUUID() + '.' + ext;
      const { error: uploadError } = await supabase.storage.from('sada-app-assets').upload(path, file, { contentType: file.type || 'audio/mpeg', upsert: false, cacheControl: '3600' });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('sada-app-assets').getPublicUrl(path);
      const title = file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'أغنية جديدة';
      const { data: row, error: insertError } = await supabase.from('room_music_tracks').insert({ room_id: roomId, uploader_id: auth.user.id, name: title, storage_path: path, public_url: publicData.publicUrl, mime_type: file.type || 'audio/mpeg', size_bytes: file.size }).select('id,name,public_url,storage_path,uploader_id').single();
      if (insertError) { await supabase.storage.from('sada-app-assets').remove([path]); throw insertError; }
      const track = { id: row.id, name: row.name, url: row.public_url, storage_path: row.storage_path, uploader_id: row.uploader_id };
      setUploadedTracks(old => [...old, track]);
      void channelRef.current?.send({ type: 'broadcast', event: 'music-track-added', payload: track });
      toast('تمت إضافة الأغنية وأصبحت متاحة لأعضاء الغرفة');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تعذرت إضافة الأغنية');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };
  useEffect(() => {
    if (!roomId) return;
    const channel = supabase.channel(`room-music:${roomId}`);
    channelRef.current = channel;
    channel.on('broadcast', { event: 'music' }, ({ payload }) => {
      const p = payload as { id?: string; playing?: boolean; time?: number; volume?: number; controllerId?: string };
      if (!p.id || !tracks.some(t => t.id === p.id)) return;
      playbackOwner.current = !!p.controllerId && p.controllerId === myUserId;
      syncingRemote.current = true;
      setCurrentId(p.id);
      if (typeof p.volume === 'number') setVolume(Math.max(0, Math.min(1, p.volume)));
      wantPlay.current = p.playing === true;
      const el = audio.current;
      pendingTime.current = typeof p.time === 'number' ? Math.max(0, p.time) : null;
      if (el && currentIdRef.current === p.id) {
        if (pendingTime.current !== null && Math.abs(el.currentTime - pendingTime.current) > 1.25) {
          try { el.currentTime = pendingTime.current; } catch { /* wait for metadata */ }
        }
        if (p.playing === true) void el.play().catch(() => { /* Android autoplay policy may require one room interaction. */ });
        else if (p.playing === false) el.pause();
      }
      if (el && p.playing === false) el.pause();
      window.setTimeout(() => { syncingRemote.current = false; }, 180);
    });
    channel.on('broadcast', { event: 'music-track-added' }, ({ payload }) => {
      const track = payload as UploadedTrack;
      if (track?.id && track?.url) setUploadedTracks(old => old.some(t => t.id === track.id) ? old : [...old, track]);
    });
    channel.on('broadcast', { event: 'music-sync-request' }, () => {
      if (!playbackOwner.current || !currentIdRef.current) return;
      const el = audio.current;
      void channel.send({ type: 'broadcast', event: 'music', payload: { id: currentIdRef.current, playing: !!el && !el.paused, time: el?.currentTime ?? 0, volume: volumeRef.current } });
    });
    channel.subscribe(async status => {
      if (status === 'SUBSCRIBED') await channel.send({ type: 'broadcast', event: 'music-sync-request', payload: { at: Date.now() } });
    });
    return () => { channelRef.current = null; void supabase.removeChannel(channel); };
  }, [roomId, tracks.map(t => t.id).join('|'), myUserId]);
  const broadcast = (payload: { id?: string; playing?: boolean; time?: number; volume?: number }) => {
    if (!channelRef.current || syncingRemote.current) return;
    void channelRef.current.send({ type: 'broadcast', event: 'music', payload: { ...payload, controllerId: myUserId } });
  };
  useEffect(() => { if (audio.current) audio.current.volume = volume; }, [volume]);
  const play = async () => { const el = audio.current; if (!el || !currentId || !canControl) return; playbackOwner.current = true; wantPlay.current = true; try { await el.play(); broadcast({ id: currentId, playing: true, time: el.currentTime, volume }); } catch { toast('اضغط تشغيل مرة واحدة للسماح بسماع موسيقى الغرفة'); setPlaying(false); } };
  const select = (id: string) => { const selected = uploadedTracks.find(t => t.id === id); if (selected && selected.uploader_id !== myUserId) return; playbackOwner.current = true; wantPlay.current = true; setTime(0); setDuration(0); if (id === currentId) void play(); else { setCurrentId(id); broadcast({ id, playing: true, time: 0, volume }); } };
  const step = (delta: number) => { if (!tracks.length || !canControl) return; const next = shuffle && tracks.length > 1 ? (index + 1 + Math.floor(Math.random() * (tracks.length - 1))) % tracks.length : (index + delta + tracks.length) % tracks.length; select(tracks[next]!.id); };
  useEffect(() => {
    if (!playing || !playbackOwner.current || !currentId) return;
    const timer = window.setInterval(() => { const el = audio.current; if (el && !el.paused) broadcast({ id: currentId, playing: true, time: el.currentTime, volume }); }, 2500);
    return () => window.clearInterval(timer);
  }, [playing, currentId, volume]);
  return <>
    <audio ref={audio} src={current?.url} loop={repeat} onCanPlay={() => { const el = audio.current; if (pendingTime.current !== null && el) { try { el.currentTime = pendingTime.current; } catch { /* metadata may not be ready */ } pendingTime.current = null; } if (wantPlay.current) { wantPlay.current = false; void el?.play().catch(() => toast('اضغط تشغيل للسماح بسماع موسيقى الغرفة')); } }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onLoadedMetadata={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onEnded={() => step(1)} onError={() => { if (current) toast('تعذّر تشغيل الملف على هذا الجهاز'); }} />
    <Sheet open={open} onClose={onClose} dark title="موسيقى الغرفة"><div className="space-y-4 px-4 pt-1">
      <div className="flex items-center gap-3.5">
        <span className={`music-disc relative grid h-[76px] w-[76px] shrink-0 place-items-center rounded-full ${playing ? 'music-disc-on' : ''}`}><Music2 className="h-5 w-5 text-gold" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-bold text-gold">{playing ? 'يُشغَّل الآن' : current ? 'متوقف مؤقتاً' : 'اختر أغنية'}</p>
          <p className="truncate text-[15px] font-black">{current?.name ?? 'قائمة الأغاني'}</p>
          <div className="mt-1.5 flex items-center gap-2 text-[10px] opacity-80" dir="ltr"><span className="w-7 text-end">{fmt(time)}</span><input aria-label="موضع الأغنية" type="range" min="0" max={duration || 1} value={time} step="0.1" disabled={!duration} className="min-w-0 flex-1 accent-[var(--gold)]" onChange={e => { if (audio.current) audio.current.currentTime = Number(e.target.value); setTime(Number(e.target.value)); }} /><span className="w-7">{fmt(duration)}</span></div>
        </div>
      </div>
      <div className="flex items-center justify-between px-2" dir="ltr">
        <button type="button" aria-label="تشغيل عشوائي" aria-pressed={shuffle} onClick={() => setShuffle(v => !v)} className={`press grid h-9 w-9 place-items-center rounded-full ${shuffle ? 'text-gold' : 'opacity-60'}`}><Shuffle className="h-4 w-4" /></button>
        <button type="button" aria-label="الأغنية السابقة" disabled={!tracks.length || !canControl} onClick={() => step(-1)} className="press grid h-10 w-10 place-items-center rounded-full night-glass disabled:opacity-40"><SkipBack className="h-[18px] w-[18px]" /></button>
        <button type="button" aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'} disabled={!tracks.length || !canControl} onClick={() => { if (playing) { playbackOwner.current = true; audio.current?.pause(); broadcast({ ...(currentId ? { id: currentId } : {}), playing: false, time: audio.current?.currentTime ?? 0, volume }); } else if (current) void play(); else select(tracks[0]!.id); }} className="press grid h-14 w-14 place-items-center rounded-full gold-bg text-navy shadow-lg disabled:opacity-50">{playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 translate-x-0.5" />}</button>
        <button type="button" aria-label="الأغنية التالية" disabled={!tracks.length || !canControl} onClick={() => step(1)} className="press grid h-10 w-10 place-items-center rounded-full night-glass disabled:opacity-40"><SkipForward className="h-[18px] w-[18px]" /></button>
        <button type="button" aria-label="تكرار الأغنية" aria-pressed={repeat} onClick={() => setRepeat(v => !v)} className={`press grid h-9 w-9 place-items-center rounded-full ${repeat ? 'text-gold' : 'opacity-60'}`}><Repeat className="h-4 w-4" /></button>
      </div>
      <div className="flex items-center gap-3 rounded-full night-glass px-3 py-2"><Volume2 className="h-4 w-4 shrink-0 text-ice" /><input aria-label="مستوى الصوت" type="range" min="0" max="1" step="0.01" value={volume} className="min-w-0 flex-1 accent-[var(--gold)]" onChange={e => { const v = Number(e.target.value); setVolume(v); broadcast({ ...(currentId ? { id: currentId } : {}), playing, time: audio.current?.currentTime ?? 0, volume: v }); }} dir="ltr" /><span className="w-8 text-[10.5px] font-bold" dir="ltr">{Math.round(volume * 100)}%</span></div>
      <div className="flex items-center justify-between gap-2"><p className="text-[13px] font-black">أغاني الغرفة المشتركة ({tracks.length})</p><button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className="press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full gold-bg px-3 text-[11px] font-black text-navy disabled:opacity-60">{uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}{uploading ? "جارٍ الرفع" : "إضافة من الجهاز"}</button><span className="hidden text-[10px] text-gold sm:inline">تُسمع لكل الموجودين</span></div>
      <input ref={fileInput} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac" className="hidden" aria-label="اختيار أغنية من الجهاز" onChange={e => void uploadFromDevice(e.target.files?.[0])} />
      <div className="max-h-56 space-y-1.5 overflow-y-auto pb-1">
        {tracks.map((t, i) => { const on = t.id === currentId; return <div key={t.id} className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${on ? 'bg-night-foreground/15 ring-1 ring-gold/60' : 'night-glass'}`}>
          <button type="button" onClick={() => select(t.id)} disabled={!!uploadedTracks.find(u => u.id === t.id && u.uploader_id !== myUserId)} className="flex min-w-0 flex-1 items-center gap-2.5 text-start">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-black ${on ? 'gold-bg text-navy' : 'bg-night-foreground/10'}`}>{on && playing ? <span className="eq"><i /><i /><i /></span> : i + 1}</span>
            <span className="min-w-0"><span className={`block truncate text-[12.5px] font-bold ${on ? 'text-gold' : ''}`}>{t.name}</span><span className="block text-[10px] opacity-60">موسيقى مشتركة بالغرفة</span></span>
          </button>
        </div>; })}
        {!tracks.length && <p className="py-8 text-center text-[12px] opacity-70">لا توجد أغانٍ بعد؛ أضف أغنية من جهازك</p>}
      </div>
    </div></Sheet>
  </>;
}
