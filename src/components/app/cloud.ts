import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { publishCloud, type CatalogItem } from './cloud-state';
import { useAuth } from './session';
import { toast } from './toast';
import { installCatalog, installRooms, bundledAssets, type Room } from './data';
import { stillValid } from './daily';

export async function cloudAction(action: string, payload: Record<string, Json>) {
  const result = action === 'daily'
    ? await (supabase as any).rpc('claim_daily_reward')
    : await supabase.rpc('app_action', { action, payload });
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? {}) as Record<string, Json>;
}
/** Signed URLs are cached so media does not reload every time cloud data refreshes. */
const signed = new Map<string, { url: string; until: number }>();
const SIGN_SECONDS = 6 * 3600;
export async function signMany(paths: string[]) {
  const now = Date.now();
  const need = [...new Set(paths)].filter(p => p && (signed.get(p)?.until ?? 0) < now);
  const store = (row: { path?: string | null; signedUrl?: string | null }) => {
    if (row.path && row.signedUrl) signed.set(row.path, { url: row.signedUrl, until: now + (SIGN_SECONDS - 600) * 1000 });
  };
  // app-assets is a private bucket: never fall back to a public URL that cannot
  // authorize a private object. Retry failed batches individually to isolate one bad path.
  for (let offset = 0; offset < need.length; offset += 40) {
    const batch = need.slice(offset, offset + 40);
    const { data, error } = await supabase.storage.from('app-assets').createSignedUrls(batch, SIGN_SECONDS);
    if (!error) for (const row of data ?? []) store(row);
    const missing = batch.filter(path => !signed.get(path)?.url);
    if (error || missing.length) {
      if (error) console.warn('[cloud] signed asset batch failed; retrying individually:', error.message);
      for (const path of missing) {
        const { data: one, error: oneError } = await supabase.storage.from('app-assets').createSignedUrl(path, SIGN_SECONDS);
        if (!oneError && one?.signedUrl) store({ path, signedUrl: one.signedUrl });
        else console.warn('[cloud] private asset signing failed:', path, oneError?.message ?? 'signed URL missing');
      }
    }
  }
  return (path: string) => {
    if (!path) return '';
    if (bundledAssets[path]) return bundledAssets[path];
    return signed.get(path)?.url ?? '';
  };
}
export async function signedAsset(path: string) {
  if (!path) return '';
  return (await signMany([path]))(path);
}
const none = Promise.resolve({ data: [], error: null });

// Supabase's default PostgREST row cap is commonly 1,000. Fetch every asset
// page so every active upload is included in the per-device background manifest.
async function fetchAllAssets() {
  const rows: Database['public']['Tables']['app_assets']['Row'][] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('app_assets')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: rows, error: null };
}
export async function fetchCloud() {
  // Cloud data is loaded in parallel. A transient auth/network issue must not
  // reject the entire app shell and turn every screen into the generic error page.
  let id: string | undefined;
  try {
    const { data: session, error } = await supabase.auth.getUser();
    if (error) console.warn('[cloud] auth lookup failed:', error.message);
    id = session.user?.id;
  } catch (error) {
    console.warn('[cloud] auth lookup unavailable:', error);
  }
  const [catalog, assets, profiles, roles, settings, agencies, hosts, agencyRankings] = await Promise.all([
    supabase.from('app_catalog').select('*').order('position'),
    fetchAllAssets(),
    id ? supabase.from('profiles').select('*').order('uid').limit(1000) : none,
    id ? supabase.from('user_roles').select('*') : none,
    supabase.from('app_settings').select('*'),
    id ? supabase.from('agencies').select('*') : none,
    id ? supabase.from('agency_hosts').select('*') : none,
    id ? supabase.rpc('agency_leaderboard') : none,
  ]);
  const [items, equippedItems, follows, notifications, ledger, roomControlsResult, assetPresentationResult, audit, userRooms] = await Promise.all([
    id ? supabase.from('user_items').select('*') : none,
    id ? (supabase as any).from('public_equipped_items').select('*') : none,
    id ? (supabase as any).from('follows').select('*') : none,
    id ? supabase.from('app_notifications').select('*').order('created_at', { ascending: false }).limit(100) : none,
    id ? supabase.from('coin_ledger').select('*').order('created_at', { ascending: false }).limit(50) : none,
    supabase.from('room_controls').select('*'),
    supabase.from('asset_presentation_controls').select('*'),
    id ? supabase.from('admin_audit').select('*').order('created_at', { ascending: false }).limit(50) : none,
    id ? supabase.from('rooms').select('*').order('created_at', { ascending: false }).limit(60) : none,
  ]);
  const [recharges, roomMembers] = await Promise.all([
    id ? supabase.from('recharge_requests').select('*').order('created_at', { ascending: false }).limit(100) : none,
    id ? supabase.from('room_members').select('room_id,user_id').limit(5000) : none,
  ]);  // Keep optional backend modules isolated: one missing table/policy must not
  // take down login, the profile, or the room list.
  for (const [name, result] of Object.entries({ catalog, assets, profiles, roles, settings, agencies, hosts, agencyRankings, items, equippedItems, follows, notifications, ledger, roomControlsResult, assetPresentationResult, audit, userRooms, recharges, roomMembers })) {
    if (result?.error) console.warn(`[cloud] ${name} query failed:`, result.error.message);
  }
  const now = Date.now();
  let url = (path: string) => signed.get(path)?.url ?? '';
  const activeAssetRows = (assets.data ?? []).filter(a => a.is_active !== false);
  const splashValue = (settings.data ?? []).find(s => s.key === 'splash')?.value;
  const splashAssetId = splashValue && typeof splashValue === 'object' && !Array.isArray(splashValue)
    ? String((splashValue as Record<string, unknown>)['asset_id'] ?? '')
    : '';
  // Before login, sign only the explicitly selected splash asset. Other private
  // application assets remain available only after the user authenticates.
  const signableRows = id ? activeAssetRows : activeAssetRows.filter(a => a.id === splashAssetId && a.path.startsWith('library/splash/'));
  try {
    url = await signMany(signableRows.map(a => a.path));
  } catch (error) {
    console.warn('[cloud] asset signing unavailable:', error);
  }
  // Attach the asset row version to every Storage URL. The silent Android/WebView
  // service worker uses it as a durable cache key and refreshes only changed files.
  const art = activeAssetRows.map(a => {
    const base = url(a.path);
    let versionedUrl = base;
    if (base) {
      try {
        const parsed = new URL(base);
        parsed.searchParams.set('voxv', a.updated_at || a.id);
        versionedUrl = parsed.toString();
      } catch { versionedUrl = base; }
    }
    return { ...a, url: versionedUrl };
  }).filter(a => !!a.url);
  const assetsSyncReady = !!id && !assets.error && art.length === activeAssetRows.length;
  const ownRoles = (roles.data ?? []).filter(r => r.user_id === id).map(r => r.role);
  const isAdmin = ownRoles.includes('admin');
  const ownedCatalogIds = new Set((items.data ?? []).filter(i => i.user_id === id).map(i => i.catalog_id));
  const list: CatalogItem[] = (catalog.data ?? []).filter(c => isAdmin || stillValid(c.publish_until, now) || ownedCatalogIds.has(c.id)).map(c => { const a = art.find(x => x.id === c.asset_id); return { ...c, url: a?.url ?? '', mime: a?.mime ?? '' }; });
  const liveVip = <T extends { vip: number; vip_until: string | null }>(p: T): T => stillValid(p.vip_until, now) ? p : { ...p, vip: 0 };
  const people = (profiles.data ?? []).map(p => liveVip(p as typeof p & { country?: string | null }));
  const own = id ? await supabase.from('profiles').select('*').eq('id', id).maybeSingle() : { data: null };
  const profile = own.data ? liveVip(own.data as typeof own.data & { country?: string | null }) : null;
  const memberCounts = new Map<string, number>();
  for (const member of roomMembers.data ?? []) {
    const roomId = String(member.room_id ?? '');
    if (roomId) memberCounts.set(roomId, (memberCounts.get(roomId) ?? 0) + 1);
  }
  const roomList: Room[] = (userRooms.data ?? []).map(r => {
    const roomRow = r as typeof r & { title?: string | null; cover_url?: string | null; background_url?: string | null; country?: string | null };
    const owner = r.owner_id === id ? profile : people.find(p => p.id === r.owner_id);
    return { id: String(r.room_uid), dbId: r.id, name: roomRow.title?.trim() || r.name?.trim() || 'غرفة صوتية', flag: owner?.country || roomRow.country || '🇪🇬', vip: owner?.vip ?? 0, online: memberCounts.get(String(r.id)) ?? 0, img: roomRow.cover_url || r.cover || "", ...(roomRow.background_url ? { bg: roomRow.background_url } : {}), host: owner?.avatar || "", hostId: r.owner_id === id ? 'me' : r.owner_id, badges: [], tag: 'غرفة', notice: r.notice, cloud: true, ownerId: r.owner_id };
  });
  const myRoom = roomList.find(r => r.ownerId === id) ?? null;
  // install before returning so the first render with this data already resolves rooms and art
  installCatalog(list); installRooms(roomList);
  return { profile, roles: ownRoles, catalog: list, assetsSyncReady, assets: art.map(a => ({ ...a, presentation: (assetPresentationResult.data ?? []).find(p => p.asset_id === a.id) })), profiles: people, allRoles: roles.data ?? [], settings: settings.data ?? [], agencies: agencies.data ?? [], hosts: hosts.data ?? [], agencyRankings: agencyRankings.data ?? [], items: items.data ?? [], equippedItems: equippedItems.data ?? [], follows: follows.data ?? [], notifications: notifications.data ?? [], ledger: ledger.data ?? [], rooms: userRooms.data ?? [], roomControls: roomControlsResult.data ?? [], assetPresentation: assetPresentationResult.data ?? [], audit: audit.data ?? [], roomList, myRoom, recharges: recharges.data ?? [] };
}
export type CloudData = Awaited<ReturnType<typeof fetchCloud>>;
export function useCloud() {
  const auth = useAuth();
  return useQuery({ queryKey: ['cloud', auth?.userId ?? 'public'], queryFn: fetchCloud, staleTime: 10000, refetchInterval: 20000, retry: 1 });
}
const LIVE_APP_TABLES = [
  // High-volume user-owned tables are subscribed below with per-user filters.
  // Listening to every profile, ledger and inbox row made each room gift trigger
  // a full cloud refresh on every active device.
  "app_catalog", "app_assets", "user_items", "user_roles", "app_settings", "follows",
  "rooms", "room_controls", "asset_presentation_controls", "agencies", "agency_hosts", "agency_members",
  "recharge_requests", "user_vips", "vip_packages", "gift_transactions", "room_members", "room_seats",
] as const;

export function CloudBridge() {
  const { data } = useCloud();
  const queryClient = useQueryClient();
  const lastAssetManifest = useRef('');
  const assetRetryTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!data) return;
    installCatalog(data.catalog);
    installRooms(data.roomList);
    publishCloud({ settings: data.settings, profile: data.profile, roles: data.roles, catalog: data.catalog, assets: data.assets.map(a => ({ id: a.id, asset_key: a.asset_key, url: a.url, mime: a.mime_type })), profiles: data.profiles, items: data.items, equippedItems: data.equippedItems, follows: data.follows });
    // Background-only synchronization: no UI, toast, or loading state. Files are
    // retained on-device and versioned so replacing an upload downloads only its
    // new bytes; removed/disabled assets are pruned only from an authoritative manifest.
    if (data.assetsSyncReady && data.profile?.id && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const urls = data.assets.map(a => a.url).filter(Boolean);
      const manifest = urls.join('\n');
      if (manifest !== lastAssetManifest.current) {
        lastAssetManifest.current = manifest;
        void (async () => {
          try {
            if (navigator.storage?.persist) await navigator.storage.persist();
            const registration = await navigator.serviceWorker.register('/asset-cache-sw.js');
            await navigator.serviceWorker.ready;
            const worker = navigator.serviceWorker.controller ?? registration.active ?? registration.waiting;
            if (!worker) throw new Error('Asset cache worker is not active yet');
            worker.postMessage({ type: 'VOX_SYNC_ASSETS', urls, authoritative: data.assetsSyncReady });
          } catch (error) {
            lastAssetManifest.current = '';
            console.warn('[assets] background cache sync unavailable:', error);
          }
        })();
      }
    }
  }, [data]);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onAssetSyncMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'VOX_ASSETS_SYNCED' || !event.data.failed) return;
      lastAssetManifest.current = '';
      if (assetRetryTimer.current !== undefined) window.clearTimeout(assetRetryTimer.current);
      // Retry silently after a short pause; do not loop rapidly on a bad URL or
      // a temporary Storage outage.
      assetRetryTimer.current = window.setTimeout(() => {
        assetRetryTimer.current = undefined;
        void queryClient.invalidateQueries({ queryKey: ['cloud'] });
      }, 15000);
    };
    navigator.serviceWorker.addEventListener('message', onAssetSyncMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onAssetSyncMessage);
      if (assetRetryTimer.current !== undefined) window.clearTimeout(assetRetryTimer.current);
    };
  }, [queryClient]);

  // Keep a real server timestamp for app-wide online status, including users
  // who are not currently inside a voice room.
  useEffect(() => {
    if (!data?.profile?.id) return;
    const heartbeat = () => { void cloudAction("activity", { kind: "app" }).catch(error => console.warn("[cloud] app heartbeat failed:", error)); };
    heartbeat();
    const timer = window.setInterval(heartbeat, 30000);
    return () => window.clearInterval(timer);
  }, [data?.profile?.id]);
  const ownProfileId = data?.profile?.id;
  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void queryClient.invalidateQueries({ queryKey: ["cloud"] }); }, 500);
    };
    let channel = supabase.channel("sada-app-live-data");
    for (const table of LIVE_APP_TABLES) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    if (ownProfileId) {
      // Wallet, profile and inbox changes only refresh the account that owns
      // the row. A gift sent to one person must not reload every user's cloud.
      channel = channel
        .on("postgres_changes", { event: "*", schema: "public", table: "profiles", filter: `id=eq.${ownProfileId}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "coin_ledger", filter: `sender_id=eq.${ownProfileId}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "coin_ledger", filter: `recipient_id=eq.${ownProfileId}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "app_notifications", filter: `user_id=eq.${ownProfileId}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "app_notifications", filter: "user_id=is.null" }, refresh);
    }
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        // Reconcile a fresh snapshot after every successful connection/reconnection.
        refresh();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("[cloud] live data subscription:", status);
        refresh();
      }
    });
    const onForeground = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onOnline = () => refresh();
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("online", onOnline);
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, ownProfileId]);
  return null;
}
export function useCloudActions() {
  const qc = useQueryClient();
  return async (action: string, payload: Record<string, Json>, done = 'تم حفظ التغيير') => {
    try { await cloudAction(action, payload); await qc.invalidateQueries({ queryKey: ['cloud'] }); if (done) toast.success(done); return true; }
    catch (e) { toast(e instanceof Error ? e.message : 'تعذّر الحفظ'); return false; }
  };
}
export type CatalogInsert = Database['public']['Tables']['app_catalog']['Insert'];
export type AssetRow = CloudData['assets'][number];
