create table if not exists public.room_music_tracks (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  uploader_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  storage_path text not null unique,
  public_url text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.room_music_tracks enable row level security;
drop policy if exists room_music_tracks_room_read on public.room_music_tracks;
create policy room_music_tracks_room_read on public.room_music_tracks for select to authenticated
using (exists(select 1 from public.room_members m where m.room_id=room_music_tracks.room_id and m.user_id=auth.uid()));
drop policy if exists room_music_tracks_member_insert on public.room_music_tracks;
create policy room_music_tracks_member_insert on public.room_music_tracks for insert to authenticated
with check (uploader_id=auth.uid() and exists(select 1 from public.room_members m where m.room_id=room_music_tracks.room_id and m.user_id=auth.uid()));
drop policy if exists room_music_tracks_owner_delete on public.room_music_tracks;
create policy room_music_tracks_owner_delete on public.room_music_tracks for delete to authenticated
using (uploader_id=auth.uid());
drop policy if exists room_music_upload_member on storage.objects;
create policy room_music_upload_member on storage.objects for insert to authenticated
with check (bucket_id='sada-app-assets' and (storage.foldername(name))[1]='room-music'
 and exists(select 1 from public.room_members m where m.room_id::text=(storage.foldername(name))[2] and m.user_id=auth.uid())
 and (storage.foldername(name))[3]=auth.uid()::text);
drop policy if exists room_music_delete_owner on storage.objects;
create policy room_music_delete_owner on storage.objects for delete to authenticated
using (bucket_id='sada-app-assets' and (storage.foldername(name))[1]='room-music' and (storage.foldername(name))[3]=auth.uid()::text);
