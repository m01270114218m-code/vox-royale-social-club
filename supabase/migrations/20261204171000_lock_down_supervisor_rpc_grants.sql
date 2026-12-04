revoke all on function public.get_my_supervisor_permissions() from public, anon;
grant execute on function public.get_my_supervisor_permissions() to authenticated;
revoke all on function public.supervisor_send_item(text,uuid,integer) from public, anon;
grant execute on function public.supervisor_send_item(text,uuid,integer) to authenticated;
revoke all on function public.supervisor_send_notification(text,text,text,text,bigint) from public, anon;
grant execute on function public.supervisor_send_notification(text,text,text,text,bigint) to authenticated;