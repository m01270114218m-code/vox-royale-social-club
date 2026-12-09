-- Scope helper RPCs to the caller so SECURITY DEFINER helpers cannot be used
-- to enumerate another user's roles or private-conversation membership.
create or replace function public.has_role(uid uuid, wanted text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
     and (
       uid = auth.uid()
       or exists (
         select 1 from public.user_roles actor_role
         where actor_role.user_id = auth.uid()
           and actor_role.role::text in ('admin', 'super_admin')
       )
       or exists (
         select 1 from public.admin_roles actor_role
         where actor_role.user_id = auth.uid()
           and actor_role.role::text in ('admin', 'super_admin')
       )
     )
     and (
       exists (
         select 1 from public.user_roles target_role
         where target_role.user_id = uid
           and target_role.role::text = wanted
       )
       or exists (
         select 1 from public.admin_roles target_role
         where target_role.user_id = uid
           and target_role.role::text = wanted
       )
     );
$function$;

create or replace function public.is_private_conversation_member(
  p_conversation_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
     and p_user_id = auth.uid()
     and exists (
       select 1
       from public.private_conversation_members m
       where m.conversation_id = p_conversation_id
         and m.user_id = p_user_id
     );
$function$;

revoke execute on function public.has_role(uuid, text) from public, anon;
grant execute on function public.has_role(uuid, text) to authenticated;

revoke execute on function public.is_private_conversation_member(uuid, uuid) from public, anon;
grant execute on function public.is_private_conversation_member(uuid, uuid) to authenticated;
