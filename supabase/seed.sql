-- LOCAL ONLY, synthetic fixtures, no passwords and no real biometrics.
-- The owner is not usable for password login: create a separate user through Auth.
begin;
insert into auth.users(id,email) values('20000000-0000-0000-0000-000000000001','fixture@example.invalid') on conflict do nothing;
update public.profiles set display_name='Demo owner' where id='20000000-0000-0000-0000-000000000001';
do $$ declare m uuid; i int; begin
 for i in 1..3 loop
 insert into public.circle_members(owner_id,display_name,relationship,status)
 values('20000000-0000-0000-0000-000000000001','Synthetic member '||i,'Demo','active') returning id into m;
 insert into public.consents(member_id,consent_version,allow_face,allow_voice,revoke_token_hash)
 values(m,'2026-12-12.v1',true,false,private.hash(private.token()));
 insert into public.biometric_templates(owner_id,member_id,is_wearer,modality,model,dim,embedding_enc)
 values('20000000-0000-0000-0000-000000000001',m,false,'face','SYNTHETIC-NOT-A-BIOMETRIC',512,extensions.gen_random_bytes(64));
 end loop; end $$;
commit;
