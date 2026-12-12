create extension if not exists pg_cron;
create function private.cleanup() returns void language plpgsql security definer set search_path=public as $$
begin
 delete from public.invitations where expires_at<now();
 delete from public.enrollment_tickets where expires_at<now();
 delete from public.circle_members m where m.status='pending' and m.created_at<now()-interval '7 days'
 and not exists(select 1 from public.biometric_templates b where b.member_id=m.id);
end $$;
revoke all on function private.cleanup() from public,anon,authenticated,service_role;
select cron.schedule('faceconnect-cleanup','15 2 * * *','select private.cleanup()');
