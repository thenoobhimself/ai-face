-- Read-only post-deployment security/cleanup snapshot. No credentials or row content.
select jsonb_build_object(
 'tables', (select jsonb_object_agg(c.relname,c.relrowsecurity)
            from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'),
 'security_definer_paths_pinned', not exists(
   select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','private') and p.prosecdef
   and not coalesce('search_path=public'=any(p.proconfig),false)),
 'public_function_execute_grants', (select count(*) from pg_proc p
   join pg_namespace n on n.oid=p.pronamespace
   cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
   where n.nspname in ('public','private') and a.grantee=0 and a.privilege_type='EXECUTE'),
 'rpc_grants', (select jsonb_agg(jsonb_build_object('function',p.proname,
   'anon',has_function_privilege('anon',p.oid,'EXECUTE'),
   'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
   'service_role',has_function_privilege('service_role',p.oid,'EXECUTE')) order by p.proname)
   from pg_proc p where p.pronamespace='public'::regnamespace),
 'ciphertext_select',jsonb_build_object(
   'anon',has_column_privilege('anon','public.biometric_templates','embedding_enc','SELECT'),
   'authenticated',has_column_privilege('authenticated','public.biometric_templates','embedding_enc','SELECT'),
   'service_role',has_column_privilege('service_role','public.biometric_templates','embedding_enc','SELECT')),
 'private_schema_usage',jsonb_build_object(
   'anon',has_schema_privilege('anon','private','USAGE'),
   'authenticated',has_schema_privilege('authenticated','private','USAGE'),
   'service_role',has_schema_privilege('service_role','private','USAGE')),
 'remaining_rows',jsonb_build_object(
   'profiles',(select count(*) from public.profiles),
   'invitations',(select count(*) from public.invitations),
   'circle_members',(select count(*) from public.circle_members),
   'consents',(select count(*) from public.consents),
   'enrollment_tickets',(select count(*) from public.enrollment_tickets),
   'biometric_templates',(select count(*) from public.biometric_templates),
   'audit_log',(select count(*) from public.audit_log),
   'auth_users',(select count(*) from auth.users)),
 'test_cron_jobs',(select count(*) from cron.job where jobname like 'faceconnect-test-%'),
 'daily_cron',(select jsonb_agg(jsonb_build_object('name',jobname,'schedule',schedule,'active',active,'command',command))
               from cron.job where jobname='faceconnect-cleanup'),
 'cron_timezone',current_setting('cron.timezone',true),
 'media_buckets',(select count(*) from storage.buckets)
) as verification;
