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
  const { data, error } = await supabase.rpc('app_action', { action, payload });
  if (error) throw new Error(error.message);
  return (data ?? {}) as Record<string, Json>;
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
  // Sign in a small bounded pool: sequential batches delayed startup, while an
  // unbounded Promise.all can overwhelm low-memory Android devices.
  const batches: string[][] = [];
  for (let offset = 0; offset < need.length; offset += 40) batches.push(need.slice(offset, offset + 40));
  let cursor = 0;
  const workers = Array.from({ length: Math.min(3, batches.length) }, async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor++]!;
      const { data, error } = await supabase.storage.from('app-assets').createSignedUrls(batch, SIGN_SECONDS);
      if (!error) for (const row of data ?? []) store(row);
      const missing = batch.filter(path => !signed.get(path)?.url);
      if (error || missing.length) {
        if (error) console.warn('[cloud] signed asset batch failed; retrying individually:', error.message);
        for (let retryOffset = 0; retryOffset < missing.length; retryOffset += 8) {
          const retryBatch = missing.slice(retryOffset, retryOffset + 8);
          await Promise.all(retryBatch.map(async path => {
            const { data: one, error: oneError } = await supabase.storage.from('app-assets').createSignedUrl(path, SIGN_SECONDS);
            if (!oneError && one?.signedUrl) store({ path, signedUrl: one.signedUrl });
            else console.warn('[cloud] private asset signing failed:', path, oneError?.message ?? 'signed URL missing');
          }));
        }
      }
    }
  });
  await Promise.all(workers);
  return (path: string) => {
    if (!path) return '';
    if (bundledAssets[path]) return bundledAssets[path];
    return signed.get(path)?.url ?? '';
  };
}
export async function signedAsset(path: string, forceRefresh = false) {
  if (!path) return '';
  if (forceRefresh) signed.delete(path);
  return (await signMany([path]))(path);
}

/** Resolve profile uploads stored as media:<path> references in the private media bucket. */
const signedMedia = new Map<string, { url: string; until: number }>();
const mediaStoragePath = (value: string): string | null => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (raw.startsWith('media:')) {
    let path = raw.slice(6);
    while (path.startsWith('/')) path = path.slice(1);
    return path || null;
  }
  if (!raw.startsWith('https://') && !raw.startsWith('http://')) return null;
  try {
    const parsed = new URL(raw);
    const marker = '/storage/v1/object/';
    const index = parsed.pathname.indexOf(marker);
    if (index < 0) return null;
    const parts = parsed.pathname.slice(index + marker.length).split('/');
    const access = parts.shift();
    const bucket = parts.shift();
    if (bucket !== 'media' || access === 'public') return null;
    let path = parts.join('/');
    while (path.startsWith('/')) path = path.slice(1);
    return decodeURIComponent(path) || null;
  } catch { return null; }
};
export async function signMediaMany(values: string[]) {
  const paths = [...new Set(values.map(value => mediaStoragePath(value)).filter((path): path is string => !!path))];
  const now = Date.now();
  const need = paths.filter(path => (signedMedia.get(path)?.until ?? 0) < now);
  const batches: string[][] = [];
  for (let offset = 0; offset < need.length; offset += 40) batches.push(need.slice(offset, offset + 40));
  let cursor = 0;
  const workers = Array.from({ length: Math.min(3, batches.length) }, async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor++]!;
      const { data, error } = await supabase.storage.from('media').createSignedUrls(batch, SIGN_SECONDS);
      if (!error) for (const row of data ?? []) {
        if (row.path && row.signedUrl) signedMedia.set(row.path, { url: row.signedUrl, until: now + (SIGN_SECONDS - 600) * 1000 });
      }
      const missing = batch.filter(path => !signedMedia.get(path)?.url || (signedMedia.get(path)?.until ?? 0) < now);
      if (error || missing.length) {
        for (const path of missing) {
          const { data: one, error: oneError } = await supabase.storage.from('media').createSignedUrl(path, SIGN_SECONDS);
          if (!oneError && one?.signedUrl) signedMedia.set(path, { url: one.signedUrl, until: now + (SIGN_SECONDS - 600) * 1000 });
          else console.warn('[cloud] profile media signing failed:', path, oneError?.message ?? error?.message ?? 'signed URL missing');
        }
      }
    }
  });
  await Promise.all(workers);
  return (value: string | null | undefined) => {
    if (!value) return '';
    const path = mediaStoragePath(value);
    if (!path) return value;
    return signedMedia.get(path)?.url ?? '';
  };
}
export async function signedMediaAsset(value: string | null | undefined, forceRefresh = false) {
  if (!value) return '';
  const path = mediaStoragePath(value);
  if (forceRefresh && path) signedMedia.delete(path);
  return (await signMediaMany([value]))(value);
}
function assetMime(row: { mime_type?: string | null; mime?: string | null; path?: string | null }, metadata?: unknown): string {
  const meta = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata as Record<string, unknown> : {};
  let path = String(row.path ?? '').split(/[?#]/, 1)[0] ?? '';
  try { path = decodeURIComponent(path); } catch { /* use the stored path unchanged */ }
  const ext = path.split('/').pop()?.split('.').pop()?.toLowerCase() ?? '';
  const byExtension: Record<string, string> = {
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', ogg: 'audio/ogg', mkv: 'video/x-matroska', avi: 'video/x-msvideo', '3gp': 'video/3gpp', mpg: 'video/mpeg', mpeg: 'video/mpeg', ts: 'video/mp2t', flv: 'video/x-flv',
    gif: 'image/gif', apng: 'image/apng', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif',
    svga: 'application/x-svga', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/opus', mid: 'audio/midi', midi: 'audio/midi'
  };
  // The stored path is the most reliable discriminator when a mobile uploader
  // writes a generic or incorrect MIME value for an otherwise named media file.
  if (byExtension[ext]) return byExtension[ext]!;
  const declared = String(meta['media_type'] ?? meta['type'] ?? meta['format'] ?? '').toLowerCase();
  if (declared === 'video') return 'video/mp4';
  if (declared === 'svga') return 'application/x-svga';
  if (declared === 'gif') return 'image/gif';
  if (declared === 'audio') return 'audio/mpeg';
  const candidates = [row.mime_type, row.mime, meta['mime_type'], meta['mime']];
  const explicit = candidates.find(value => typeof value === 'string' && value.trim() && !['application/octet-stream', 'binary/octet-stream', 'application/x-download'].includes(value.trim().toLowerCase()));
  if (typeof explicit === 'string') return explicit.trim().toLowerCase();
  return String(row.mime_type ?? row.mime ?? '').trim().toLowerCase();
}
const none = Promise.resolve({ data: [], error: null });

// Load only the recent app library plus assets explicitly referenced by
// catalog/settings. The complete library is fetched lazily inside the admin
// asset manager, not on every screen or every realtime refresh.
async function fetchAppAssets(catalog: any[], settings: any[], roomControls: any[], extraRefs: unknown[] = []) {
  const refs = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value === 'string') {
      const raw = value.trim();
      // Some app_settings rows contain serialized JSON inside the JSONB value.
      // Parse that layer so referenced VIP/profile-card asset UUIDs are fetched
      // and signed instead of being missed by the asset preloader.
      if ((raw.startsWith('{') || raw.startsWith('[')) && raw.length < 500000) {
        try { collect(JSON.parse(raw)); return; } catch { /* treat as a normal reference */ }
      }
      if (raw.length > 5) refs.add(raw);
      return;
    }
    if (Array.isArray(value)) { for (const item of value) collect(item); return; }
    if (value && typeof value === 'object') for (const item of Object.values(value as Record<string, unknown>)) collect(item);
  };
  collect(catalog);
  collect(settings);
  collect(roomControls);
  collect(extraRefs);
  const values = [...refs];
  const ids = values.filter(value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
  const keys = [...new Set([...values.filter(value => value.includes('/')), 'host_center_header', 'host_agency_center_header', 'bd_center_header', 'recharge_agent_center_header'])];
  const [recent, byId, byKey] = await Promise.all([
    supabase.from('app_assets').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(120),
    ids.length ? supabase.from('app_assets').select('*').in('id', ids) : none,
    keys.length ? supabase.from('app_assets').select('*').in('asset_key', keys) : none,
  ]);
  const error = recent.error || byId.error || byKey.error || null;
  if (error) return { data: null, error };
  const merged = new Map<string, Database['public']['Tables']['app_assets']['Row']>();
  for (const row of [...(recent.data ?? []), ...(byId.data ?? []), ...(byKey.data ?? [])]) merged.set(String(row.id), row);
  return { data: [...merged.values()], error: null };
}
export async function fetchCloud() {
  // Cloud data is loaded in parallel. A transient auth/network issue must not
  // reject the entire app shell and turn every screen into the generic error page.
  let id: string | undefined;
  try {
    // getSession reads the already-restored local session; getUser added an
    // avoidable network round-trip to every cloud refresh before any data query.
    const { data: session, error } = await supabase.auth.getSession();
    if (error) console.warn('[cloud] auth session lookup failed:', error.message);
    id = session.session?.user?.id;
  } catch (error) {
    console.warn('[cloud] auth session unavailable:', error);
  }
  // One request wave: the old implementation waited for three sequential
  // Promise.all groups before it even began loading asset metadata.
  const [
    catalog, profiles, roles, settings, giftRewardPolicies, agencies, hosts, agencyRankings,
    items, equippedItems, follows, notifications, ledger, walletTransactions, roomControlsResult,
    userRooms, roomMembers, ownResult, ownRecharges, hostCenterSectionsResult,
  ] = await Promise.all([
    supabase.from('app_catalog').select('*').order('position'),
    id ? supabase.from('profiles').select('*').order('uid').limit(1000) : none,
    id ? supabase.from('user_roles').select('*') : none,
    supabase.from('app_settings').select('*'),
    id ? (supabase as any).from('gift_reward_policies').select('*') : none,
    id ? supabase.from('agencies').select('*') : none,
    id ? supabase.from('agency_hosts').select('*') : none,
    id ? supabase.rpc('agency_leaderboard') : none,
    id ? supabase.from('user_items').select('*') : none,
    id ? (supabase as any).from('public_equipped_items').select('*') : none,
    id ? (supabase as any).from('follows').select('*') : none,
    id ? supabase.from('app_notifications').select('*').order('created_at', { ascending: false }).limit(100) : none,
    id ? supabase.from('coin_ledger').select('*').or(`sender_id.eq.${id},recipient_id.eq.${id}`).order('created_at', { ascending: false }).limit(100) : none,
    id ? supabase.from('wallet_transactions').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(100) : none,
    supabase.from('room_controls').select('*'),
    id ? supabase.from('rooms').select('*').order('created_at', { ascending: false }).limit(60) : none,
    id ? supabase.from('room_members').select('room_id,user_id').limit(5000) : none,
    id ? supabase.from('profiles').select('*').eq('id', id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    id ? supabase.from('recharge_requests').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(100) : none,
    id ? (supabase as any).from('host_center_sections').select('config') : none,
  ]);
  const ownRoles = (roles.data ?? []).filter(r => r.user_id === id).map(r => r.role);
  const isAdmin = ownRoles.includes('admin');
  // Run the admin-only queues alongside the asset metadata request instead of
  // waiting for storage signing; ordinary users never pay for these queries.
  const [assets, adminData] = await Promise.all([
    fetchAppAssets(catalog.data ?? [], settings.data ?? [], roomControlsResult.data ?? [], hostCenterSectionsResult.data ?? []),
    isAdmin
      ? Promise.all([
          supabase.from('admin_audit').select('*').order('created_at', { ascending: false }).limit(50),
          supabase.from('recharge_requests').select('*').order('created_at', { ascending: false }).limit(100),
        ])
      : Promise.resolve([{ data: [], error: null }, { data: [], error: null }]),
  ]);
  const [audit, recharges] = adminData;
  const assetIdsForPresentation = (assets.data ?? []).map(asset => asset.id);
  const [assetPresentationResult, assetSectionResult] = await Promise.all([
    assetIdsForPresentation.length
      ? supabase.from('asset_presentation_controls').select('*').in('asset_id', assetIdsForPresentation)
      : Promise.resolve({ data: [], error: null }),
    (supabase as any).from('asset_section_assignments').select('asset_id,section'),
  ]);
  // Presentation audio is referenced by asset_presentation_controls, not by
  // app_catalog/settings. Fetch those exact audio rows too, or gift/entry audio
  // silently disappears from the receiver's room after an admin assigns it.
  const presentationAudioIds = [...new Set((assetPresentationResult.data ?? [])
    .map((row: any) => row.audio_asset_id)
    .filter((id: unknown): id is string => typeof id === 'string' && !!id))];
  const presentationAudioAssetsResult = presentationAudioIds.length
    ? await supabase.from('app_assets').select('*').in('id', presentationAudioIds)
    : { data: [], error: null };
  // Admin-only audit and recharge queries were started in parallel with asset metadata above.
  // Keep optional backend modules isolated: one missing table/policy must not
  // take down login, the profile, or the room list.
  for (const [name, result] of Object.entries({ catalog, assets, profiles, roles, settings, giftRewardPolicies, agencies, hosts, agencyRankings, items, equippedItems, follows, notifications, ledger, roomControlsResult, assetPresentationResult, assetSectionResult, presentationAudioAssetsResult, audit, userRooms, recharges, roomMembers, ownRecharges, hostCenterSectionsResult })) {
    if (result?.error) console.warn(`[cloud] ${name} query failed:`, result.error.message);
  }
  const now = Date.now();
  let url = (path: string) => signed.get(path)?.url ?? '';
  // Supabase remains the source of cloud-managed assets. The app resolves
  // these rows from Supabase Storage using signed URLs; they are not APK files.
  const allAssetRows = [...new Map([
    ...(assets.data ?? []),
    ...(presentationAudioAssetsResult.data ?? []),
  ].map(asset => [String(asset.id), asset])).values()];
  const activeAssetRows = allAssetRows.filter(a => a.is_active !== false);
  const splashValue = (settings.data ?? []).find(s => s.key === 'splash')?.value;
  const splashAssetId = splashValue && typeof splashValue === 'object' && !Array.isArray(splashValue)
    ? String((splashValue as Record<string, unknown>)['asset_id'] ?? '')
    : '';
  // Sign only assets actually referenced by the app plus a small recent window
  // for the admin library. Signing 1,000+ unused uploads on every refresh caused
  // dozens of Storage requests and made low-memory Android devices stutter.
  // References may point to an asset that was later marked inactive in the
  // library. If a catalog item is still equipped/published, its exact Storage
  // object must remain resolvable; inactivity must not silently blank the media.
  const knownIds = new Set(allAssetRows.map(a => String(a.id)));
  const knownKeys = new Set(allAssetRows.map(a => String(a.asset_key ?? '')).filter(Boolean));
  const referenced = new Set<string>();
  const collectAssetRefs = (value: unknown): void => {
    if (typeof value === 'string') {
      if (knownIds.has(value) || knownKeys.has(value)) referenced.add(value);
      // Profile/VIP fields commonly store direct uploads with an "asset-" prefix.
      // Strip the prefix so the exact referenced object is signed for every user.
      for (const prefix of ['asset-', 'frame-', 'entry-']) {
        if (value.startsWith(prefix)) {
          const key = value.slice(prefix.length);
          if (knownIds.has(key) || knownKeys.has(key)) referenced.add(key);
        }
      }
      return;
    }
    if (Array.isArray(value)) { for (const item of value) collectAssetRefs(item); return; }
    if (value && typeof value === 'object') for (const item of Object.values(value as Record<string, unknown>)) collectAssetRefs(item);
  };
  collectAssetRefs(settings.data ?? []);
  collectAssetRefs(profiles.data ?? []);
  collectAssetRefs(roomControlsResult.data ?? []);
  collectAssetRefs(assetPresentationResult.data ?? []);
  collectAssetRefs(catalog.data ?? []);
  // Before login, sign only the explicitly selected splash asset.
  const presentationAudioAssetIdSet = new Set(presentationAudioIds);
  const referencedRows = allAssetRows.filter(a =>
    referenced.has(String(a.id)) ||
    referenced.has(String(a.asset_key ?? '')) ||
    presentationAudioAssetIdSet.has(String(a.id))
  );
  // Only sign assets that are actually used by the running app. The admin
  // library signs visible previews on demand through AssetPicker; signing 120
  // unrelated recent uploads on every cold start adds latency without helping
  // the user-facing screens.
  const signableRows = id
    ? referencedRows
    : allAssetRows.filter(a => a.id === splashAssetId && a.path.startsWith('library/splash/'));
  const profileMediaPromise = signMediaMany([
    ...(profiles.data ?? []).map(row => row.avatar_url ?? (row as any).avatar ?? ''),
    ...(ownResult.data ? [ownResult.data.avatar_url ?? (ownResult.data as any).avatar ?? ''] : []),
  ]);
  try {
    url = await signMany(signableRows.map(a => a.path));
  } catch (error) {
    console.warn('[cloud] asset signing unavailable:', error);
  }
  const resolveProfileMedia = await profileMediaPromise;
  // Attach the asset row version to every Storage URL. The silent Android/WebView
  // service worker uses it as a durable cache key and refreshes only changed files.
  const displayAssetRows = id
    ? [...new Map([...activeAssetRows, ...referencedRows].map(a => [String(a.id), a])).values()]
    : signableRows;
  const art = displayAssetRows.map(a => {
    const base = url(a.path);
    let versionedUrl = base;
    if (base) {
      try {
        const parsed = new URL(base);
        parsed.searchParams.set('voxv', a.updated_at || a.id);
        versionedUrl = parsed.toString();
      } catch { versionedUrl = base; }
    }
    return { ...a, url: versionedUrl, mime: assetMime(a) };
  });
  const assetsSyncReady = !!id && !assets.error && signableRows.every(a => !!url(a.path));
  const ownedCatalogIds = new Set((items.data ?? []).filter(i => i.user_id === id).map(i => i.catalog_id));
  // Keep catalog rows for assets currently equipped by any user, even after
  // their store publication window expires. Other users' avatars must still
  // resolve the exact frame/entry/bubble they already own and wear.
  const equippedCatalogIds = new Set((equippedItems.data ?? []).map((i: { catalog_id?: string | null }) => String(i.catalog_id ?? '')));
  const list: CatalogItem[] = (catalog.data ?? []).filter(c =>
    isAdmin || stillValid(c.publish_until, now) || ownedCatalogIds.has(c.id) || equippedCatalogIds.has(c.id)
  ).map(c => { const a = art.find(x => x.id === c.asset_id || x.asset_key === c.asset_id); return { ...c, url: a?.url ?? '', mime: assetMime(a ?? { path: '' }, c.metadata) }; });
  const liveVip = <T extends { vip: number; vip_until: string | null }>(p: T): T => stillValid(p.vip_until, now) ? p : { ...p, vip: 0 };
  const people = (profiles.data ?? []).map(p => {
    const live = liveVip(p as typeof p & { country?: string | null });
    const avatar = resolveProfileMedia(live.avatar_url ?? (live as any).avatar);
    return { ...live, ...(avatar ? { avatar_url: avatar, avatar } : {}) };
  });
  const own = ownResult;
  const profile = own.data ? (() => {
    const live = liveVip(own.data as typeof own.data & { country?: string | null });
    const avatar = resolveProfileMedia(live.avatar_url ?? (live as any).avatar);
    return { ...live, ...(avatar ? { avatar_url: avatar, avatar } : {}) };
  })() : null;
  const memberCounts = new Map<string, number>();
  for (const member of roomMembers.data ?? []) {
    const roomId = String(member.room_id ?? '');
    if (roomId) memberCounts.set(roomId, (memberCounts.get(roomId) ?? 0) + 1);
  }
  const roomList: Room[] = (userRooms.data ?? []).map(r => {
    const roomRow = r as typeof r & { title?: string | null; cover_url?: string | null; background_url?: string | null; country?: string | null };
    const owner = r.owner_id === id ? profile : people.find(p => p.id === r.owner_id);
    return { id: String(r.room_uid), dbId: r.id, name: roomRow.title?.trim() || r.name?.trim() || 'غرفة صوتية', flag: owner?.country || roomRow.country || '🇪🇬', vip: owner?.vip ?? 0, online: memberCounts.get(String(r.id)) ?? 0, img: roomRow.cover_url || r.cover || owner?.avatar || "", ...(roomRow.background_url ? { bg: roomRow.background_url } : {}), host: owner?.avatar || "", hostId: r.owner_id === id ? 'me' : r.owner_id, badges: [], tag: 'غرفة', notice: r.notice, cloud: true, ownerId: r.owner_id };
  });
  const myRoom = roomList.find(r => r.ownerId === id) ?? null;
  // install before returning so the first render with this data already resolves rooms and art
  installCatalog(list); installRooms(roomList);
  const sectionsByAsset = new Map<string, string[]>();
  for (const assignment of assetSectionResult.data ?? []) {
    const assetId = String(assignment.asset_id);
    sectionsByAsset.set(assetId, [...(sectionsByAsset.get(assetId) ?? []), String(assignment.section)]);
  }
  return { profile, roles: ownRoles, catalog: list, giftRewardPolicies: giftRewardPolicies.data ?? [], assetsSyncReady, assets: art.map(a => ({ ...a, sections: sectionsByAsset.get(String(a.id)) ?? [a.section || 'general'], presentation: (assetPresentationResult.data ?? []).find(p => p.asset_id === a.id) })), profiles: people, allRoles: roles.data ?? [], settings: settings.data ?? [], agencies: agencies.data ?? [], hosts: hosts.data ?? [], agencyRankings: agencyRankings.data ?? [], items: items.data ?? [], equippedItems: equippedItems.data ?? [], follows: follows.data ?? [], notifications: notifications.data ?? [], ledger: ledger.data ?? [], walletTransactions: walletTransactions.data ?? [], rooms: userRooms.data ?? [], roomControls: roomControlsResult.data ?? [], assetPresentation: assetPresentationResult.data ?? [], audit: audit.data ?? [], roomList, myRoom, recharges: isAdmin ? (recharges.data ?? []) : (ownRecharges.data ?? []) };
}
export type CloudData = Awaited<ReturnType<typeof fetchCloud>>;
export function useCloud() {
  const auth = useAuth();
  // A retry replays the entire parallel snapshot wave; under pool pressure that
  // doubles the number of requests precisely when the backend is saturated.
  return useQuery({ queryKey: ['cloud', auth?.userId ?? 'public'], queryFn: fetchCloud, staleTime: 300000, refetchInterval: 600000, refetchOnWindowFocus: false, retry: 0 });
}
const LIVE_APP_TABLES = [
  // Only low-frequency shared configuration changes invalidate the full
  // snapshot. Gift events, notifications, inventory, and profile balances use
  // incremental realtime patches instead of repeating every startup query.
  "app_catalog", "user_roles", "app_settings", "gift_reward_policies", "gift_reward_assignments", "app_supervisor_permissions", "follows",
  "rooms", "room_controls", "agencies", "agency_hosts", "agency_members", "app_assets", "asset_presentation_controls", "asset_section_assignments",
  "recharge_requests", "user_vips", "vip_packages", "host_center_sections", "withdrawal_methods",
] as const;

export function CloudBridge() {
  const { data } = useCloud();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const cloudQueryKey = ["cloud", auth?.userId ?? "public"] as const;
  const assetWorkerRegistered = useRef(false);
  const lastAssetSyncKey = useRef('');
  const publishedAssetsRef = useRef<{ source: CloudData['assets']; value: ReturnType<typeof readCloud>['assets'] } | null>(null);
  useEffect(() => {
    if (!data) return;
    installCatalog(data.catalog);
    installRooms(data.roomList);
    const sourceAssets = data.assets;
    const cachedAssets = publishedAssetsRef.current;
    const publishedAssets = cachedAssets?.source === sourceAssets
      ? cachedAssets.value
      : sourceAssets.map(a => ({ id: a.id, asset_key: a.asset_key, url: a.url, mime: a.mime, presentation: a.presentation ?? null }));
    if (cachedAssets?.source !== sourceAssets) publishedAssetsRef.current = { source: sourceAssets, value: publishedAssets };
    publishCloud({ settings: data.settings, profile: data.profile, roles: data.roles, catalog: data.catalog, assets: publishedAssets, profiles: data.profiles, items: data.items, equippedItems: data.equippedItems, follows: data.follows });
    // The APK manifest is checked first by signMany(). Any cloud-only assets
    // currently assigned to the app are downloaded once into the device's
    // persistent WebView cache; subsequent displays read the local copy.
    if (data.profile?.id && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const urls = [...new Set(data.assets.map(asset => asset.url).filter(url =>
        typeof url === 'string' && url.includes('/storage/v1/object/') &&
        /\/(?:sign|public|authenticated)\/(?:app-assets|sada-app-assets)\//.test(url)
      ))];
      const sync = (registeredWorker?: ServiceWorker | null) => {
        // The active worker can receive warm-up messages before this tab is
        // controlled (first install); waiting for controller caused the first
        // session to miss the initial persistent asset preload.
        const worker = navigator.serviceWorker.controller || registeredWorker || null;
        if (!worker || !urls.length) return;
        // Realtime profile, wallet and room updates can publish a new CloudData
        // object without changing the assigned asset set. Do not rescan every
        // cached image/video on each such update.
        const syncKey = urls.map(value => {
          try {
            const parsed = new URL(value);
            return parsed.pathname + '|v=' + (parsed.searchParams.get('voxv') || '1');
          } catch {
            return value;
          }
        }).sort().join('\n');
        if (syncKey === lastAssetSyncKey.current) return;
        lastAssetSyncKey.current = syncKey;
        // Cache a small first wave after the UI settles; every other asset is still cached on first use by the fetch handler.
        const warmupUrls = urls.slice(0, 120);
        const warmup = () => worker.postMessage({ type: 'VOX_SYNC_ASSETS', urls: warmupUrls, authoritative: false });
        const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };
        if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(warmup, { timeout: 8000 });
        else window.setTimeout(warmup, 2500);
      };
      if (!assetWorkerRegistered.current) {
        assetWorkerRegistered.current = true;
        void navigator.serviceWorker.register('/asset-cache-sw.js').then(async registration => {
          await navigator.serviceWorker.ready;
          sync(registration.active);
        }).catch(error => {
          assetWorkerRegistered.current = false;
          console.warn('[assets] local cache registration unavailable:', error);
        });
      } else {
        if (navigator.serviceWorker.controller) sync();
        else void navigator.serviceWorker.ready.then(registration => sync(registration.active)).catch(() => undefined);
      }
    }
  }, [data]);
  // Keep a real server timestamp for app-wide online status, including users
  // who are not currently inside a voice room.
  useEffect(() => {
    if (!data?.profile?.id) return;
    const heartbeat = () => { void cloudAction("activity", { kind: "app" }).catch(error => console.warn("[cloud] app heartbeat failed:", error)); };
    heartbeat();
    const timer = window.setInterval(heartbeat, 30000);
    return () => window.clearInterval(timer);
  }, [data?.profile?.id]);
  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: cloudQueryKey, exact: true });
      }, 700);
    };
    let channel = supabase.channel("sada-app-live-data");
    for (const table of LIVE_APP_TABLES) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    // Profile heartbeats and balance/name updates are frequent. Patch the
    // existing snapshot instead of refetching catalog, assets, wallet and rooms
    // on every profile UPDATE.
    // Gift sends create one notification per receiver. Keep the receiver's
    // inbox current without triggering a full cloud snapshot for each gift.
    channel = (channel as any).on("postgres_changes", {
      event: "*", schema: "public", table: "app_notifications",
      filter: auth?.userId ? `user_id=eq.${auth.userId}` : undefined,
    }, (payload: any) => {
      const row = payload.new as Record<string, any> | undefined;
      const previous = payload.old as Record<string, any> | undefined;
      const notificationId = String(row?.['id'] ?? previous?.['id'] ?? "");
      if (!notificationId) return;
      const deleted = payload.eventType === "DELETE";
      queryClient.setQueryData(cloudQueryKey, (current: any) => {
        if (!current) return current;
        let notifications = (current.notifications ?? []).filter((item: any) => String(item.id) !== notificationId);
        if (!deleted && row && row['user_id'] === auth?.userId) {
          notifications = [row, ...notifications].sort((a: any, b: any) =>
            Date.parse(String(b.created_at ?? 0)) - Date.parse(String(a.created_at ?? 0))
          ).slice(0, 100);
        }
        return { ...current, notifications };
      });
    });
    // user_items is high-volume during gift-bag sends. Patch the sender's
    // inventory and every user's equipped items in place instead of refetching
    // the complete app snapshot for each row update.
    channel = channel.on("postgres_changes", { event: "*", schema: "public", table: "user_items" }, (payload: any) => {
      const row = payload.new as Record<string, any> | undefined;
      const previous = payload.old as Record<string, any> | undefined;
      const itemId = String(row?.['id'] ?? previous?.['id'] ?? "");
      const ownerId = String(row?.['user_id'] ?? previous?.['user_id'] ?? "");
      if (!itemId) return;
      const deleted = payload.eventType === "DELETE";
      queryClient.setQueryData(cloudQueryKey, (current: any) => {
        if (!current) return current;
        let items = current.items ?? [];
        if (ownerId && ownerId === auth?.userId) {
          items = items.filter((item: any) => String(item.id) !== itemId);
          if (!deleted && row) items = [...items, row];
        }
        // Apply the new equipped cosmetic immediately. If the new row arrives
        // before the database event that unequips the previous item, remove the
        // previous item of the same cosmetic kind now so every client renders
        // exactly one active frame/entry/bubble/seat/SID/VIP.
        let equippedItems = (current.equippedItems ?? []).filter((item: any) => String(item.id) !== itemId);
        if (!deleted && row && row['equipped'] === true &&
          (!row['expires_at'] || Date.parse(String(row['expires_at'])) > Date.now())) {
          const nextCatalog = (current.catalog ?? []).find((item: any) => String(item.id) === String(row['catalog_id']));
          const exclusiveKinds = new Set(['frame', 'entry', 'bubble', 'seat', 'sid', 'vip']);
          if (ownerId && nextCatalog && exclusiveKinds.has(String(nextCatalog.kind))) {
            equippedItems = equippedItems.filter((item: any) => {
              if (String(item.user_id) !== ownerId) return true;
              const previousCatalog = (current.catalog ?? []).find((catalogItem: any) => String(catalogItem.id) === String(item.catalog_id));
              return String(previousCatalog?.kind ?? '') !== String(nextCatalog.kind);
            });
          }
          equippedItems = [...equippedItems, row];
        }
        return { ...current, items, equippedItems };
      });
    });
    channel = channel.on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload: any) => {
      const row = payload.new as Record<string, any> | undefined;
      const id = String(row?.['id'] ?? payload.old?.['id'] ?? "");
      if (!id) return;
      if (payload.eventType === "DELETE") {
        queryClient.setQueryData(cloudQueryKey, (current: any) => current ? {
          ...current,
          profiles: (current.profiles ?? []).filter((profile: any) => profile.id !== id),
          profile: current.profile?.id === id ? null : current.profile,
        } : current);
        return;
      }
      if (!row) return;
      // A profile timestamp bump is the cross-user signal for cosmetic changes.
      // Other users cannot receive another person's private user_items events,
      // so refresh that user's public equipped-items view here as well.
      let refreshEquippedCosmetics = false;
      queryClient.setQueryData(cloudQueryKey, (current: any) => {
        if (!current) return current;
        const existing = (current.profiles ?? []).find((profile: any) => profile.id === id);
        refreshEquippedCosmetics = !existing || existing.updated_at !== row['updated_at'];
        const changed = !existing || Object.keys(row).some(key => existing[key] !== row[key]);
        if (!changed && current.profile?.id !== id) return current;
        const normalized = row['vip_until'] && Date.parse(row['vip_until']) <= Date.now() ? { ...row, vip: 0 } : row;
        const profiles = existing
          ? (current.profiles ?? []).map((profile: any) => profile.id === id ? { ...profile, ...normalized } : profile)
          : [...(current.profiles ?? []), normalized];
        return {
          ...current,
          profiles,
          profile: current.profile?.id === id ? { ...current.profile, ...normalized } : current.profile,
        };
      });
      if (refreshEquippedCosmetics) {
        void (supabase as any).from('public_equipped_items').select('*').eq('user_id', id).then(({ data: rows, error }: any) => {
          if (error) {
            console.warn('[cloud] equipped cosmetics refresh failed:', error.message);
            return;
          }
          queryClient.setQueryData(cloudQueryKey, (current: any) => current ? ({
            ...current,
            equippedItems: [
              ...(current.equippedItems ?? []).filter((item: any) => String(item.user_id) !== id),
              ...(rows ?? []),
            ],
          }) : current);
        });
      }
    });
    // Wallet rows are the authoritative fast path for coin/diamond changes.
    // Mirror them into the profile cache immediately; profile UPDATE remains
    // the canonical fallback for older wallet operations.
    channel = channel.on("postgres_changes", { event: "*", schema: "public", table: "wallets" }, (payload: any) => {
      const row = payload.new as Record<string, any> | undefined;
      const previous = payload.old as Record<string, any> | undefined;
      const userId = String(row?.['user_id'] ?? previous?.['user_id'] ?? "");
      if (!userId || payload.eventType === "DELETE" || !row) return;
      queryClient.setQueryData(cloudQueryKey, (current: any) => {
        if (!current) return current;
        const patch = {
          ...(row['coins'] !== undefined ? { coins: Number(row['coins']) || 0 } : {}),
          ...(row['diamonds'] !== undefined ? { diamonds: Number(row['diamonds']) || 0 } : {}),
        };
        return {
          ...current,
          profiles: (current.profiles ?? []).map((profile: any) => profile.id === userId ? { ...profile, ...patch } : profile),
          profile: current.profile?.id === userId ? { ...current.profile, ...patch } : current.profile,
        };
      });
    });
    // Financial ledger events are a second, transaction-driven signal.
    // After any confirmed debit/credit, read the server's current profile balance
    // and mirror it into the live app cache instead of waiting for a later snapshot.
    let balanceRefreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshOwnBalances = () => {
      const userId = auth?.userId;
      if (!userId) return;
      if (balanceRefreshTimer) clearTimeout(balanceRefreshTimer);
      balanceRefreshTimer = setTimeout(() => {
        void (async () => {
          const [profileResult, walletResult] = await Promise.all([
            supabase.from("profiles").select("coins,diamonds").eq("id", userId).maybeSingle(),
            supabase.from("wallets").select("coins,diamonds").eq("user_id", userId).maybeSingle(),
          ]);
          const balance = profileResult.data ?? walletResult.data;
          if (!balance) {
            if (profileResult.error) console.warn("[wallet] authoritative balance refresh failed:", profileResult.error.message);
            if (walletResult.error) console.warn("[wallet] wallet mirror refresh failed:", walletResult.error.message);
            return;
          }
          const patch = {
            coins: Number(balance.coins ?? 0),
            diamonds: Number(balance.diamonds ?? 0),
          };
          queryClient.setQueryData(cloudQueryKey, (current: any) => {
            if (!current) return current;
            return {
              ...current,
              profile: current.profile?.id === userId ? { ...current.profile, ...patch } : current.profile,
              profiles: (current.profiles ?? []).map((person: any) =>
                person.id === userId ? { ...person, ...patch } : person
              ),
            };
          });
        })().catch(error => console.warn("[wallet] balance refresh failed:", error));
      }, 90);
    };
    if (auth?.userId) {
      const patchLedger = (payload: any) => {
        const row = payload.new as Record<string, any> | undefined;
        const previous = payload.old as Record<string, any> | undefined;
        const rowId = String(row?.id ?? previous?.id ?? "");
        if (!rowId) return;
        queryClient.setQueryData(cloudQueryKey, (current: any) => {
          if (!current) return current;
          const rows = (current.ledger ?? []).filter((item: any) => String(item.id) !== rowId);
          if (payload.eventType !== "DELETE" && row) rows.unshift(row);
          rows.sort((a: any, b: any) => Date.parse(String(b.created_at ?? 0)) - Date.parse(String(a.created_at ?? 0)));
          return { ...current, ledger: rows.slice(0, 100) };
        });
        refreshOwnBalances();
      };
      const patchWalletTransaction = (payload: any) => {
        const row = payload.new as Record<string, any> | undefined;
        const previous = payload.old as Record<string, any> | undefined;
        const rowId = String(row?.id ?? previous?.id ?? "");
        if (!rowId) return;
        queryClient.setQueryData(cloudQueryKey, (current: any) => {
          if (!current) return current;
          const rows = (current.walletTransactions ?? []).filter((item: any) => String(item.id) !== rowId);
          if (payload.eventType !== "DELETE" && row?.user_id === auth?.userId) rows.unshift(row);
          rows.sort((a: any, b: any) => Date.parse(String(b.created_at ?? 0)) - Date.parse(String(a.created_at ?? 0)));
          return { ...current, walletTransactions: rows.slice(0, 100) };
        });
        refreshOwnBalances();
      };
      channel = (channel as any)
        .on("postgres_changes", { event: "*", schema: "public", table: "coin_ledger", filter: `sender_id=eq.${auth.userId}` }, patchLedger)
        .on("postgres_changes", { event: "*", schema: "public", table: "coin_ledger", filter: `recipient_id=eq.${auth.userId}` }, patchLedger)
        .on("postgres_changes", { event: "*", schema: "public", table: "wallet_transactions", filter: `user_id=eq.${auth.userId}` }, patchWalletTransaction);
    }
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        refreshOwnBalances();
        // The initial query is already running/fresh on first mount. Avoid a
        // second full snapshot fetch immediately after the first one completes.
        const state = queryClient.getQueryState(cloudQueryKey);
        if (state?.fetchStatus !== 'fetching' && (!state?.dataUpdatedAt || Date.now() - state.dataUpdatedAt > 300_000)) refresh();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("[cloud] live data subscription:", status);
        refresh();
      }
    });
    const refreshIfStale = () => {
      const state = queryClient.getQueryState(cloudQueryKey);
      if (state?.fetchStatus !== 'fetching' && (!state?.dataUpdatedAt || Date.now() - state.dataUpdatedAt > 300_000)) refresh();
    };
    const onForeground = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    const onOnline = () => refreshIfStale();
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("online", onOnline);
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      if (balanceRefreshTimer) clearTimeout(balanceRefreshTimer);
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, auth?.userId]);
  return null;
}
export function useCloudActions() {
  const qc = useQueryClient();
  return async (action: string, payload: Record<string, Json>, done = 'تم حفظ التغيير') => {
    try {
      await cloudAction(action, payload);
      // Equip/remove operations are already committed by the server. Mirror
      // that confirmed result into the local cache immediately so avatars and
      // profile cards do not wait for a full cloud refresh.
      if (action === 'equip' || action === 'unequip' || action === 'discard_item') {
        const requestedId = String(payload['id'] ?? '');
        qc.setQueriesData({ queryKey: ['cloud'] }, (previous: any) => {
          if (!previous?.profile?.id || !requestedId) return previous;
          const ownId = previous.profile.id;
          const discarded = action === 'discard_item'
            ? (previous.items ?? []).find((item: any) => item.id === requestedId && item.user_id === ownId)
            : null;
          const catalogId = action === 'discard_item' ? String(discarded?.catalog_id ?? '') : requestedId;
          const catalogItem = (previous.catalog ?? []).find((item: any) => item.id === catalogId);
          if (!catalogItem) return previous;
          const sameKindIds = action === 'equip'
            ? new Set((previous.catalog ?? []).filter((item: any) => item.kind === catalogItem.kind).map((item: any) => item.id))
            : new Set([catalogId]);
          let items = (previous.items ?? []).map((item: any) => {
            if (item.user_id !== ownId) return item;
            if (action === 'discard_item' && item.id === requestedId) return null;
            if (sameKindIds.has(item.catalog_id)) return { ...item, equipped: action === 'equip' && item.catalog_id === catalogId };
            return item;
          }).filter(Boolean);
          let equippedItems = (previous.equippedItems ?? []).filter((item: any) => {
            if (item.user_id !== ownId) return true;
            if (action === 'discard_item' && item.id === requestedId) return false;
            if (sameKindIds.has(item.catalog_id)) return false;
            return true;
          });
          if (action === 'equip') {
            const ownItem = items.find((item: any) => item.user_id === ownId && item.catalog_id === catalogId);
            if (ownItem) equippedItems.push({ id: ownItem.id, user_id: ownId, catalog_id: catalogId, equipped: true, expires_at: ownItem.expires_at });
          }
          let profile = previous.profile;
          if (catalogItem.kind === 'vip' && action === 'unequip') profile = { ...profile, vip: 0, vip_until: null };
          if (catalogItem.kind === 'vip' && action === 'equip') profile = { ...profile, vip: catalogItem.rank, vip_until: items.find((item: any) => item.user_id === ownId && item.catalog_id === catalogId)?.expires_at ?? profile.vip_until };
          if (catalogItem.kind === 'sid' && action === 'unequip') profile = { ...profile, special_id: null };
          if (catalogItem.kind === 'sid' && action === 'equip') profile = { ...profile, special_id: catalogItem.name };
          return { ...previous, profile, items, equippedItems };
        });
      }
      void qc.invalidateQueries({ queryKey: ['cloud'] }).catch(error => console.warn('[cloud] background refresh failed:', error));
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'تعذّر الحفظ');
      return false;
    }
  };
}
export type CatalogInsert = Database['public']['Tables']['app_catalog']['Insert'];
export type AssetRow = CloudData['assets'][number] & { sections?: string[] };
