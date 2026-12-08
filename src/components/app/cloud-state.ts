import { useSyncExternalStore } from 'react';
import type { Database } from '@/integrations/supabase/types';
import bundledAssetIndex from '@/generated/bundled-assets-index.json';
export type CloudProfile = Database['public']['Tables']['profiles']['Row'];
export type CatalogItem = Database['public']['Tables']['app_catalog']['Row'] & { url: string; mime?: string };
export type CloudAsset = { id: string; asset_key: string; url: string; path?: string; storage_path?: string; mime_type?: string | null; mime?: string | null; updated_at?: string | null; name?: string; title?: string; category?: string; section?: string; is_active?: boolean; metadata?: unknown; presentation?: Record<string, unknown> | null };
export type CloudState = { settings: Array<{ key: string; value: Database['public']['Tables']['app_settings']['Row']['value'] }>; profile: CloudProfile | null; roles: string[]; catalog: CatalogItem[]; assets: CloudAsset[]; profiles: CloudProfile[]; items: Database['public']['Tables']['user_items']['Row'][]; equippedItems: Array<{ id: string; user_id: string; catalog_id: string; equipped: boolean; expires_at: string | null }>; follows: Array<{ follower_id: string; following_id: string; created_at: string }> };
type BundledAssetIndexRow = { id: string; asset_key: string; url: string; path?: string; storage_path?: string; mime_type?: string | null; mime?: string | null; updated_at?: string | null; name?: string; title?: string; category?: string; section?: string; is_active?: boolean; metadata?: unknown };
// Hydrate the APK index synchronously at module load; cloud metadata only enriches it later.
const packagedAssets: CloudAsset[] = (bundledAssetIndex as BundledAssetIndexRow[]).map(asset => ({ ...asset }));
const empty: CloudState = { settings: [], profile: null, roles: [], catalog: [], assets: packagedAssets, profiles: [], items: [], equippedItems: [], follows: [] };
let state = empty;
const listeners = new Set<() => void>();
export const readCloud = () => state;

// Supabase returns fresh object instances even when nothing changed. Publishing
// those instances used to invalidate every avatar/frame/gift subscriber on each
// refresh, causing visible disappear/reappear cycles and expensive WebView work.
// Retain the previous immutable slice when its actual data is unchanged.
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  try { return JSON.stringify(a) === JSON.stringify(b); }
  catch { return false; }
}
export function publishCloud(next: CloudState) {
  let changed = false;
  const stable = { ...next } as CloudState;
  for (const key of Object.keys(next) as (keyof CloudState)[]) {
    if (sameValue(state[key], next[key])) {
      (stable as any)[key] = state[key];
    } else {
      changed = true;
    }
  }
  if (!changed) return;
  state = stable;
  listeners.forEach(fn => fn());
}
const subscribeCloud = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function useCloudState() {
  return useSyncExternalStore(subscribeCloud, readCloud, () => empty);
}
/** Subscribe only to one immutable slice so unrelated live updates do not rerender every avatar and badge. */
export function useCloudStateSlice<K extends keyof CloudState>(key: K): CloudState[K] {
  return useSyncExternalStore(subscribeCloud, () => state[key], () => empty[key]);
}