-- Keep the canonical case-insensitive unique index for profile special IDs.
-- The duplicate index enforced the same predicate and added write/storage overhead.
drop index if exists public.profiles_special_id_unique_idx;
