import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { publishCloud, type CatalogItem } from './cloud-state';
import { useAuth } from './session';
import { toast } from './toast';
import { installCatalog, installRooms, bundledAssets, type Room } from './data';
import { stillValid } from './daily';
import bundledStorageAssets from '@/generated/bundled-assets.json';
import bundledAssetIndex from '@/generated/bundled-assets-index.json';

export async function cloudAction(action: string, payload: Record<string, Json>) {
  const { data, error } = await supabase.rpc('app_action', { action, payload });
  if (error) throw new Error(error.message);
  return (data ?? {}) as Record<string, Json>;
}
/** Signed URLs are cached so media does not reload every time cloud data refreshes. */
const signed = new Map<string, { url: string; until: number }>();
const SIGN_SECONDS = 6 * 3600;
export async function signMany(paths: string[], forceRemotePaths: string[] = []) {
  const now = Date.now();
  const bundled = bundledStorageAssets as Record<string, string>;
  const forceRemote = new Set(forceRemotePaths);
  const isBundledPath = (p: string) => !forceRemote.has(p) && !!(bundled[`app-assets:${p}`] || bundled[`sada-app-assets:${p}`]);
  const need = [...new Set(paths)].filter(p => p && !isBundledPath(p) && (signed.get(p)?.until ?? 0) < now);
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
    const manifest = bundledStorageAssets as Record<string, string>;
    const packaged = isBundledPath(path) ? (manifest[`app-assets:${path}`] ?? manifest[`sada-app-assets:${path}`]) : '';
    if (packaged) return packaged;
    return signed.get(path)?.url ?? '';
  };
}
export async function signedAsset(path: string) {
  if (!path) return '';
  return (await signMany([path]))(path);
}

/** Resolve profile uploads stored as media:<path> references in the private media bucket. */
const signedMedia = new Map<string, { url: string; until: number }>();
/** Return the APK copy for any Storage object whose bucket/path is bundled. */
function bundledStorageUrl(value: string | null | undefined): string {
  if (!value) return '';
  const manifest = bundledStorageAssets as Record<string, string>;
  if (value.startsWith('media:')) {
    const objectPath = value.slice(6).replace(/^\/+/, '');
    return manifest[`media:${objectPath}`] ?? '';
  }
  try {
    const parsed = new URL(value);
    const marker = '/storage/v1/object/';
    const index = parsed.pathname.indexOf(marker);
    if (index < 0) return '';
    const parts = parsed.pathname.slice(index + marker.length).split('/');
    if (['sign', 'public', 'authenticated'].includes(parts[0] ?? '')) parts.shift();
    const bucket = parts.shift();
    if (!bucket) return '';
    const objectPath = decodeURIComponent(parts.join('/'));
    return manifest[`${bucket}:${objectPath}`] ?? '';
  } catch { return ''; }
}
export function bundledMediaAsset(value: string | null | undefined): string {
  return bundledStorageUrl(value);
}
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
  // APK-bundled media must never be signed or fetched from Supabase. Resolve it
  // directly from the local manifest and sign only paths absent from the APK.
  const remotePaths = paths.filter(path => !bundledStorageUrl(`media:${path}`));
  const need = remotePaths.filter(path => (signedMedia.get(path)?.until ?? 0) < now);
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
        // Retry a few missing media URLs together instead of serial requests;
        // keep the retry fan-out small for constrained mobile connections.
        for (let retryOffset = 0; retryOffset < missing.length; retryOffset += 8) {
          const retryBatch = missing.slice(retryOffset, retryOffset + 8);
          await Promise.all(retryBatch.map(async path => {
            const { data: one, error: oneError } = await supabase.storage.from('media').createSignedUrl(path, SIGN_SECONDS);
            if (!oneError && one?.signedUrl) signedMedia.set(path, { url: one.signedUrl, until: now + (SIGN_SECONDS - 600) * 1000 });
            else console.warn('[cloud] profile media signing failed:', path, oneError?.message ?? error?.message ?? 'signed URL missing');
          }));
        }
      }
    }
  });
  await Promise.all(workers);
  return (value: string | null | undefined) => {
    if (!value) return '';
    const packaged = bundledStorageUrl(value);
    if (packaged) return packaged;
    const path = mediaStoragePath(value);
    if (!path) return value;
    return signedMedia.get(path)?.url ?? '';
  };
}
export async function signedMediaAsset(value: string | null | undefined) {
  if (!value) return '';
  return (await signMediaMany([value]))(value);
}

export async function fetchCloudProfilesByIds(ids: string[]) {
  const uniqueIds = [...new Set(ids.map(id => String(id ?? '').trim()).filter(Boolean))];
  if (!uniqueIds.length) return [];
  // Keep PostgREST URL/query sizes bounded even when a large room is opened.
  const batches: string[][] = [];
  for (let offset = 0; offset < uniqueIds.length; offset += 100) batches.push(uniqueIds.slice(offset, offset + 100));
  // Bound profile reads as well as Storage signing. A large room can contain
  // many batches; launching every PostgREST request at once can saturate the
  // connection pool and stall other live room actions on low-memory phones.
  const results: any[] = new Array(batches.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(3, batches.length) }, async () => {
    while (cursor < batches.length) {
      const index = cursor++;
      const batch = batches[index]!;
      results[index] = await (supabase as any).from('profiles').select('*').in('id', batch);
    }
  });
  await Promise.all(workers);
  const rows = results.flatMap((result: any) => {
    if (result.error) throw new Error(result.error.message);
    return result.data ?? [];
  });
  const resolve = await signMediaMany(rows.map((row: any) => row.avatar_url ?? row.avatar ?? ''));
  return rows.map((row: any) => {
    const avatar = resolve(row.avatar_url ?? row.avatar);
    return { ...row, ...(avatar ? { avatar_url: avatar, avatar } : {}) };
  });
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
      if (value.length > 5) refs.add(value);
      // Profile frame fields may store a typed asset reference rather than
      // the raw UUID. Query the underlying app_assets row as well.
      for (const prefix of ['asset-', 'frame-', 'entry-']) {
        if (value.startsWith(prefix) && value.length > prefix.length + 5) refs.add(value.slice(prefix.length));
      }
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
    catalog, _profilesUnused, roles, settings, giftRewardPolicies, agencies, hosts, agencyRankings,
    items, equippedItems, follows, notifications, ledger, roomControlsResult,
    userRooms, _roomMembersUnused, ownResult, ownRecharges, hostCenterSectionsResult,
  ] = await Promise.all([
    supabase.from('app_catalog').select('*').order('position'),
    none, // Profiles are fetched after role lookup so admin access keeps its full user list.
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
    id ? supabase.from('coin_ledger').select('*').order('created_at', { ascending: false }).limit(50) : none,
    supabase.from('room_controls').select('*'),
    id ? supabase.from('rooms').select('*').order('created_at', { ascending: false }).limit(60) : none,
    none, // Room memberships are loaded after the room list so unrelated rooms are not scanned.
    id ? supabase.from('profiles').select('*').eq('id', id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    id ? supabase.from('recharge_requests').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(100) : none,
    id ? (supabase as any).from('host_center_sections').select('config') : none,
  ]);
  const ownRoles = (roles.data ?? []).filter(r => r.user_id === id).map(r => r.role);
  const isAdmin = ownRoles.includes('admin');
  // Keep the signed-in user's base snapshot small. Admins retain the complete
  // existing user-management window; ordinary clients hydrate active-room users
  // separately when they actually enter a room.
  const visibleRoomIds = [...new Set((userRooms.data ?? []).map((room: any) => String(room.id)).filter(Boolean))];
  const roomOwnerIds = [...new Set((userRooms.data ?? [])
    .map((room: any) => String(room.owner_id ?? ''))
    .filter((ownerId: string) => !!ownerId && ownerId !== id))];
  const [profiles, roomMembers, roomOwners] = await Promise.all([
    id ? supabase.from('profiles').select('*').order('uid').limit(isAdmin ? 1000 : 200) : none,
    id && visibleRoomIds.length
      ? (supabase as any).rpc('get_room_member_counts', { p_room_ids: visibleRoomIds })
      : Promise.resolve({ data: [], error: null }),
    id && roomOwnerIds.length
      ? (supabase as any).from('profiles')
          .select('id,uid,name,avatar_url,avatar,country,vip,vip_until')
          .in('id', roomOwnerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  // Run the admin-only queues alongside the asset metadata request instead of
  // waiting for storage signing; ordinary users never pay for these queries.
  const [assets, adminData] = await Promise.all([
    fetchAppAssets(
      catalog.data ?? [],
      settings.data ?? [],
      roomControlsResult.data ?? [],
      [
        ...(hostCenterSectionsResult.data ?? []),
        // Include exact media IDs assigned directly to user profiles. Without
        // this, older VIP/frame uploads outside the recent 120 assets were
        // omitted from the app snapshot and appeared as missing frames.
        ...[...(profiles.data ?? []), ...(roomOwners.data ?? []), ...(ownResult.data ? [ownResult.data] : [])]
          .flatMap(person => Object.entries(person as Record<string, unknown>)
            .filter(([key]) => /(asset|frame|entry|bubble|border|effect|background|seat|mic|badge)/i.test(key))
            .map(([, value]) => value)),
      ],
    ),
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
  for (const [name, result] of Object.entries({ catalog, assets, profiles, roles, settings, giftRewardPolicies, agencies, hosts, agencyRankings, items, equippedItems, follows, notifications, ledger, roomControlsResult, assetPresentationResult, assetSectionResult, presentationAudioAssetsResult, audit, userRooms, recharges, roomMembers, roomOwners, ownRecharges, hostCenterSectionsResult })) {
    if (result?.error) console.warn(`[cloud] ${name} query failed:`, result.error.message);
  }
  const now = Date.now();
  let url = (path: string) => signed.get(path)?.url ?? '';
  // Start from the APK's complete asset catalog, then overlay current cloud
  // metadata where available. This keeps every packaged asset addressable
  // immediately and preserves it if the network query fails or is delayed.
  const packagedAssetRows = bundledAssetIndex as unknown as Database['public']['Tables']['app_assets']['Row'][];
  const packagedRowsById = new Map(packagedAssetRows.map(asset => [String(asset.id), asset]));
  const allAssetRows = [...new Map([
    ...packagedAssetRows,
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
  // Profile snapshots contain many unrelated IDs and strings (social links,
  // counters, preferences, etc.). Scanning every value made startup sign media
  // for unrelated users before the room UI could render. Keep only profile
  // fields that can identify a visual asset; avatars are signed separately.
  const profileRowsForAssets = [
    ...(profiles.data ?? []),
    ...(roomOwners.data ?? []),
    ...(ownResult.data ? [ownResult.data] : []),
  ];
  for (const person of profileRowsForAssets) {
    for (const [key, value] of Object.entries(person as Record<string, unknown>)) {
      if (/(asset|frame|entry|bubble|border|effect|background|seat|mic|badge)/i.test(key)) {
        collectAssetRefs(value);
      }
    }
  }
  collectAssetRefs(roomControlsResult.data ?? []);
  collectAssetRefs(assetPresentationResult.data ?? []);
  collectAssetRefs(catalog.data ?? []);
  const recentAssetIds = new Set(activeAssetRows.slice(0, 120).map(a => String(a.id)));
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
    ...(roomOwners.data ?? []).map((row: any) => row.avatar_url ?? row.avatar ?? ''),
    ...(ownResult.data ? [ownResult.data.avatar_url ?? (ownResult.data as any).avatar ?? ''] : []),
  ]);
  const bundledManifest = bundledStorageAssets as Record<string, string>;
  const isPackagedAssetRow = (asset: (typeof signableRows)[number]) =>
    !!(bundledManifest[`id:${asset.id}`] ||
      bundledManifest[`asset-key:${asset.asset_key ?? ''}`] ||
      bundledManifest[`app-assets:${asset.storage_path || asset.path}`] ||
      bundledManifest[`sada-app-assets:${asset.storage_path || asset.path}`] ||
      bundledManifest[`imchat-avatars:${asset.storage_path || asset.path}`] ||
      bundledManifest[`media:${asset.storage_path || asset.path}`] ||
      bundledManifest[`shadow-live-media:${asset.storage_path || asset.path}`]);
  const remoteAssetRows = signableRows.filter(asset => !isPackagedAssetRow(asset));
  try {
    // Resolve bundled IDs first. Only assets absent from the APK need signing.
    url = await signMany(remoteAssetRows.map(a => a.path));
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
    // Prefer the immutable APK mapping by Supabase UUID, then asset_key/path.
    // A packaged asset never waits for URL signing or a Storage round trip.
    const manifest = bundledStorageAssets as Record<string, string>;
    const packaged = manifest[`id:${a.id}`] ||
      manifest[`asset-key:${a.asset_key ?? ''}`] ||
      manifest[`app-assets:${a.storage_path || a.path}`] ||
      manifest[`sada-app-assets:${a.storage_path || a.path}`] ||
      manifest[`imchat-avatars:${a.storage_path || a.path}`] ||
      manifest[`media:${a.storage_path || a.path}`] ||
      manifest[`shadow-live-media:${a.storage_path || a.path}`];
    const base = packaged || url(a.path);
    let versionedUrl = base;
    // Version remote cache entries only. APK paths are immutable and should be
    // served directly with no URL signing, freshness check, or extra request.
    if (base && !packaged) {
      try {
        const parsed = new URL(base);
        parsed.searchParams.set('voxv', a.updated_at || a.id);
        versionedUrl = parsed.toString();
      } catch { versionedUrl = base; }
    }
    return { ...a, url: versionedUrl, mime: assetMime(a) };
  });
  const assetsSyncReady = !!id && !assets.error && signableRows.every(a => isPackagedAssetRow(a) || !!url(a.path));
  const ownedCatalogIds = new Set((items.data ?? []).filter(i => i.user_id === id).map(i => i.catalog_id));
  // Keep catalog rows for assets currently equipped by any user, even after
  // their store publication window expires. Other users' avatars must still
  // resolve the exact frame/entry/bubble they already own and wear.
  const equippedCatalogIds = new Set((equippedItems.data ?? []).map((i: { catalog_id?: string | null }) => String(i.catalog_id ?? '')));
  // Build lookup maps once; repeated Array.find scans made large asset catalogs
  // quadratic on startup, especially on lower-end Android WebViews.
  const artById = new Map(art.map(asset => [String(asset.id), asset]));
  const artByKey = new Map(art.filter(asset => asset.asset_key).map(asset => [String(asset.asset_key), asset]));
  const presentationByAsset = new Map((assetPresentationResult.data ?? []).map((row: any) => [String(row.asset_id), row]));
  const list: CatalogItem[] = (catalog.data ?? []).filter(c =>
    isAdmin || stillValid(c.publish_until, now) || ownedCatalogIds.has(c.id) || equippedCatalogIds.has(c.id)
  ).map(c => {
    const asset = artById.get(String(c.asset_id)) ?? artByKey.get(String(c.asset_id));
    return { ...c, url: asset?.url ?? '', mime: assetMime(asset ?? { path: '' }, c.metadata) };
  });
  const liveVip = <T extends { vip: number; vip_until: string | null }>(p: T): T => stillValid(p.vip_until, now) ? p : { ...p, vip: 0 };
  const peopleRows = [...(profiles.data ?? [])];
  const knownPeopleIds = new Set(peopleRows.map(person => String(person.id)));
  for (const owner of roomOwners.data ?? []) {
    if (!knownPeopleIds.has(String(owner.id))) {
      peopleRows.push(owner);
      knownPeopleIds.add(String(owner.id));
    }
  }
  const people = peopleRows.map(p => {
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
  for (const count of roomMembers.data ?? []) {
    const roomId = String(count.room_id ?? '');
    if (roomId) memberCounts.set(roomId, Math.max(0, Number(count.online_count ?? 0)));
  }
  const peopleById = new Map(people.map(person => [String(person.id), person]));
  const roomList: Room[] = (userRooms.data ?? []).map(r => {
    const roomRow = r as typeof r & { title?: string | null; cover_url?: string | null; background_url?: string | null; country?: string | null };
    const owner = r.owner_id === id ? profile : peopleById.get(String(r.owner_id));
    return { id: String(r.room_uid), dbId: r.id, name: roomRow.title?.trim() || r.name?.trim() || 'غرفة صوتية', flag: owner?.country || roomRow.country || '🇪🇬', vip: owner?.vip ?? 0, online: memberCounts.get(String(r.id)) ?? 0, img: roomRow.cover_url || r.cover || owner?.avatar || "", ...(roomRow.background_url ? { bg: roomRow.background_url } : {}), host: owner?.avatar || "", hostId: r.owner_id === id ? 'me' : r.owner_id, badges: [], tag: 'غرفة', notice: r.notice, cloud: true, ownerId: r.owner_id };
  });
  const myRoom = roomList.find(r => r.ownerId === id) ?? null;
  // install before returning so the first render with this data already resolves rooms and art
  installCatalog(list); installRooms(roomList);
  const sectionsByAsset = new Map<string, string[]>();
  for (const assignment of assetSectionResult.data ?? []) {
    const assetId = String(assignment.asset_id);
    const sections = sectionsByAsset.get(assetId);
    if (sections) sections.push(String(assignment.section));
    else sectionsByAsset.set(assetId, [String(assignment.section)]);
  }
  return { profile, roles: ownRoles, catalog: list, giftRewardPolicies: giftRewardPolicies.data ?? [], assetsSyncReady, assets: art.map(a => ({ ...a, sections: sectionsByAsset.get(String(a.id)) ?? [a.section || 'general'], presentation: presentationByAsset.get(String(a.id)) })), profiles: people, allRoles: roles.data ?? [], settings: settings.data ?? [], agencies: agencies.data ?? [], hosts: hosts.data ?? [], agencyRankings: agencyRankings.data ?? [], items: items.data ?? [], equippedItems: equippedItems.data ?? [], follows: follows.data ?? [], notifications: notifications.data ?? [], ledger: ledger.data ?? [], rooms: userRooms.data ?? [], roomControls: roomControlsResult.data ?? [], assetPresentation: assetPresentationResult.data ?? [], audit: audit.data ?? [], roomList, myRoom, recharges: isAdmin ? (recharges.data ?? []) : (ownRecharges.data ?? []) };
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
  "app_catalog", "user_roles", "app_settings", "gift_reward_policies", "gift_reward_assignments", "app_supervisor_permissions",
  "rooms", "room_controls", "agencies", "agency_hosts", "agency_members", "app_assets", "asset_presentation_controls", "asset_section_assignments",
  "recharge_requests", "user_vips", "vip_packages", "host_center_sections", "withdrawal_methods",
] as const;

export function CloudBridge() {
  const { data } = useCloud();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const cloudQueryKey = ["cloud", auth?.userId ?? "public"] as const;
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
  }, [data]);
  // Cache new cloud assets only when the app actually requests them. The
  // service worker's fetch handler commits complete responses atomically;
  // bulk-prefetching the whole catalog at login delayed first paint and flooded
  // low-memory phones with downloads.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/asset-cache-sw.js').catch(error => {
      console.warn('[assets] local cache registration unavailable:', error);
    });
  }, []);
  // Room presence changes much more often than room metadata. Refresh only
  // the aggregate counts on a small interval instead of refetching the full
  // cloud snapshot or leaving the home-page counts stale for ten minutes.
  useEffect(() => {
    const roomIds = [...new Set((data?.roomList ?? []).map(room => String(room.dbId ?? '')).filter(Boolean))];
    if (!roomIds.length) return;
    let active = true;
    let inFlight = false;
    const refreshCounts = async () => {
      if (!active || inFlight || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) return;
      inFlight = true;
      try {
        const { data: rows, error } = await (supabase as any).rpc('get_room_member_counts', { p_room_ids: roomIds });
        if (!active || error || !Array.isArray(rows)) return;
        const counts = new Map<string, number>(rows.map((row: any) => [String(row.room_id), Math.max(0, Number(row.online_count ?? 0))] as [string, number]));
        queryClient.setQueryData<CloudData>(["cloud", auth?.userId ?? "public"], current => {
          if (!current) return current;
          let changed = false;
          const roomList = current.roomList.map(room => {
            if (!room.dbId) return room;
            const count = counts.get(String(room.dbId));
            if (count === undefined || count === room.online) return room;
            changed = true;
            return { ...room, online: count };
          });
          return changed ? { ...current, roomList } : current;
        });
      } catch (error) {
        console.warn('[cloud] room presence count refresh failed:', error);
      } finally {
        inFlight = false;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refreshCounts();
    };
    const timer = setInterval(() => { void refreshCounts(); }, 60_000);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [data?.roomList, queryClient, auth?.userId]);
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
        let equippedItems = (current.equippedItems ?? []).filter((item: any) => String(item.id) !== itemId);
        if (!deleted && row && row['equipped'] === true &&
          (!row['expires_at'] || Date.parse(String(row['expires_at'])) > Date.now())) {
          equippedItems = [...equippedItems, row];
        }
        return { ...current, items, equippedItems };
      });
    });
    // Follow/unfollow is a frequent social action. Patch the relationship list
    // locally instead of invalidating the entire cloud snapshot (profiles, assets,
    // rooms, inventory and wallet) for every tap.
    channel = channel.on("postgres_changes", {
      event: "*", schema: "public", table: "follows",
    }, (payload: any) => {
      const row = (payload.new ?? payload.old) as Record<string, any> | undefined;
      const followerId = String(row?.['follower_id'] ?? "");
      const followingId = String(row?.['following_id'] ?? "");
      if (!followerId || !followingId) return;
      const deleted = payload.eventType === "DELETE";
      queryClient.setQueryData(cloudQueryKey, (current: any) => {
        if (!current) return current;
        const existing = current.follows ?? [];
        const matches = (item: any) =>
          String(item.follower_id) === followerId && String(item.following_id) === followingId;
        const follows = existing.filter((item: any) => !matches(item));
        if (!deleted && payload.new) follows.push(payload.new);
        if (follows.length === existing.length && follows.every((item: any, index: number) => item === existing[index])) return current;
        return { ...current, follows };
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
      const meaningful = [
        "name", "display_name", "username", "avatar_url", "avatar", "bio", "country",
        "vip", "vip_until", "level", "special_id", "coins", "diamonds", "gift_value", "gift_received_points",
        "role", "account_status", "banned", "name_color", "id_color",
      ];
      queryClient.setQueryData(cloudQueryKey, (current: any) => {
        if (!current) return current;
        const existing = (current.profiles ?? []).find((profile: any) => profile.id === id);
        const isOwnProfile = current.profile?.id === id;
        // This Realtime channel observes profile changes globally. Do not append
        // unrelated users to every client's cache: room participants are loaded
        // on demand by RoomView, and the base snapshot already contains the
        // profiles needed for the room directory.
        if (!existing && !isOwnProfile) return current;
        const changed = meaningful.some(key => (existing ?? current.profile)[key] !== row[key]);
        if (!changed) return current;
        const normalized = row['vip_until'] && Date.parse(row['vip_until']) <= Date.now() ? { ...row, vip: 0 } : row;
        const profiles = existing
          ? (current.profiles ?? []).map((profile: any) => profile.id === id ? { ...profile, ...normalized } : profile)
          : (current.profiles ?? []);
        return {
          ...current,
          profiles,
          profile: current.profile?.id === id ? { ...current.profile, ...normalized } : current.profile,
        };
      });
    });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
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
