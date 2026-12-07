import { useSyncExternalStore } from 'react';
import type { Database } from '@/integrations/supabase/types';
export type CloudProfile = Database['public']['Tables']['profiles']['Row'];
export type CatalogItem = Database['public']['Tables']['app_catalog']['Row'] & { url: string; mime?: string };
export type CloudAsset = { id: string; asset_key: string; url: string; mime?: string | null; presentation?: Record<string, unknown> | null };
export type CloudState = { settings: Array<{ key: string; value: Database['public']['Tables']['app_settings']['Row']['value'] }>; profile: CloudProfile | null; roles: string[]; catalog: CatalogItem[]; assets: CloudAsset[]; profiles: CloudProfile[]; items: Database['public']['Tables']['user_items']['Row'][]; equippedItems: Array<{ id: string; user_id: string; catalog_id: string; equipped: boolean; expires_at: string | null }>; follows: Array<{ follower_id: string; following_id: string; created_at: string }> };
const empty: CloudState = { settings: [], profile: null, roles: [], catalog: [], assets: [], profiles: [], items: [], equippedItems: [], follows: [] };
let state = empty;
const listeners = new Set<() => void>();
export const readCloud = () => state;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleCloudExpiry() {
  if (expiryTimer) clearTimeout(expiryTimer);
  const now = Date.now();
  const expiries = [
    ...state.items.map(item => item.expires_at),
    ...state.equippedItems.map(item => item.expires_at),
    ...state.profiles.map(profile => profile.vip_until),
    state.profile?.vip_until ?? null,
  ].map(value => value ? Date.parse(value) : NaN).filter(value => Number.isFinite(value) && value > now);
  if (!expiries.length) return;
  const delay = Math.min(2_147_000_000, Math.max(1, Math.min(...expiries) - now + 25));
  expiryTimer = setTimeout(() => {
    listeners.forEach(fn => fn());
    scheduleCloudExpiry();
  }, delay);
}
export function publishCloud(next: CloudState) {
  state = next;
  scheduleCloudExpiry();
  listeners.forEach(fn => fn());
}
export function useCloudState() { return useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); },readCloud,() => empty); }