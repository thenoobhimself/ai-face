revoke create on schema public from public, anon, authenticated;
do $$ declare t text; begin
 foreach t in array array['profiles','invitations','circle_members','consents','enrollment_tickets','biometric_templates','audit_log'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant select on public.profiles,public.circle_members,public.audit_log to authenticated;
grant update(display_name,settings) on public.profiles to authenticated;
grant update(display_name,relationship),delete on public.circle_members to authenticated;
grant select(id,owner_id,expires_at,used_at,created_at),delete on public.invitations to authenticated;
grant select(id,member_id,consent_version,allow_face,allow_voice,accepted_at,revoked_at) on public.consents to authenticated;
grant select(id,owner_id,member_id,is_wearer,modality,model,dim,quality,created_at),delete on public.biometric_templates to authenticated;
create policy profile_read on public.profiles for select to authenticated using(id=(select auth.uid()));
create policy profile_update on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy member_read on public.circle_members for select to authenticated using(owner_id=(select auth.uid()));
create policy member_update on public.circle_members for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy member_delete on public.circle_members for delete to authenticated using(owner_id=(select auth.uid()));
create policy invitation_read on public.invitations for select to authenticated using(owner_id=(select auth.uid()));
create policy invitation_delete on public.invitations for delete to authenticated using(owner_id=(select auth.uid()));
create policy consent_read on public.consents for select to authenticated using(exists(select 1 from public.circle_members m where m.id=member_id and m.owner_id=(select auth.uid())));
create policy template_read on public.biometric_templates for select to authenticated using(owner_id=(select auth.uid()));
create policy template_delete on public.biometric_templates for delete to authenticated using(owner_id=(select auth.uid()));
create policy audit_read on public.audit_log for select to authenticated using(owner_id=(select auth.uid()));
