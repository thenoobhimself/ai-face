create function private.token() returns text language sql volatile set search_path=public as $$
 select rtrim(translate(encode(extensions.gen_random_bytes(32),'base64'),'+/','-_'),'=') $$;
create function private.hash(t text) returns text language sql immutable strict set search_path=public as $$
 select encode(extensions.digest(t,'sha256'),'hex') $$;
create function private.log_event(o uuid,a text,e text,t uuid) returns void language sql set search_path=public as $$
 insert into public.audit_log(owner_id,actor,action,target_id) values(o,a,e,t) $$;
create function public.create_invitation() returns jsonb language plpgsql security definer set search_path=public as $$
declare t text=private.token(); i public.invitations; begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 insert into public.invitations(owner_id,token_hash) values(auth.uid(),private.hash(t)) returning * into i;
 perform private.log_event(auth.uid(),'owner','invitation_created',i.id);
 return jsonb_build_object('token',t,'expires_at',i.expires_at); end $$;
create function public.get_invitation(token text) returns jsonb language plpgsql security definer set search_path=public as $$
declare i public.invitations; n text; begin
 if token is null or token !~ '^[A-Za-z0-9_-]{43}$' then return jsonb_build_object('valid',false); end if;
 select * into i from public.invitations where token_hash=private.hash(token) and used_at is null and expires_at>now();
 if not found then return jsonb_build_object('valid',false); end if;
 select display_name into n from public.profiles where id=i.owner_id;
 perform private.log_event(i.owner_id,'guest','invitation_viewed',i.id);
 return jsonb_build_object('valid',true,'owner_display_name',n,'expires_at',i.expires_at); end $$;
create function public.accept_invitation(token text,display_name text,relationship text,consent_version text,allow_face boolean,allow_voice boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare i public.invitations; m uuid; r text=private.token(); f text; v text; begin
 if token is null or token !~ '^[A-Za-z0-9_-]{43}$' or display_name is null or length(trim(display_name)) not between 1 and 100
 or relationship is null or length(relationship)>100 or consent_version is distinct from '2026-12-12.v1'
 or allow_face is null or allow_voice is null or not(allow_face or allow_voice) then raise exception 'invalid_input'; end if;
 update public.invitations set used_at=now() where token_hash=private.hash(token) and used_at is null and expires_at>now() returning * into i;
 if not found then raise exception 'invalid_or_expired_invitation'; end if;
 insert into public.circle_members(owner_id,display_name,relationship) values(i.owner_id,trim(display_name),relationship) returning id into m;
 insert into public.consents(member_id,consent_version,allow_face,allow_voice,revoke_token_hash)
 values(m,consent_version,allow_face,allow_voice,private.hash(r));
 if allow_face then f=private.token(); insert into public.enrollment_tickets(owner_id,member_id,modality,ticket_hash) values(i.owner_id,m,'face',private.hash(f)); end if;
 if allow_voice then v=private.token(); insert into public.enrollment_tickets(owner_id,member_id,modality,ticket_hash) values(i.owner_id,m,'voice',private.hash(v)); end if;
 perform private.log_event(i.owner_id,'guest','consent_given',m);
 return jsonb_strip_nulls(jsonb_build_object('member_id',m,'face_ticket',f,'voice_ticket',v,'revoke_token',r)); end $$;
create function public.create_wearer_ticket() returns jsonb language plpgsql security definer set search_path=public as $$
declare t text=private.token(); i uuid; begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 insert into public.enrollment_tickets(owner_id,modality,ticket_hash) values(auth.uid(),'voice',private.hash(t)) returning id into i;
 perform private.log_event(auth.uid(),'owner','wearer_ticket_created',i);
 return jsonb_build_object('ticket',t); end $$;
create function public.validate_enrollment_ticket(ticket text) returns jsonb language plpgsql security definer set search_path=public as $$
declare t public.enrollment_tickets; c public.consents; begin
 if ticket is null or ticket !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'invalid_ticket'; end if;
 select * into t from public.enrollment_tickets where ticket_hash=private.hash(ticket);
 if not found then raise exception 'invalid_ticket'; end if;
 if t.member_id is not null then
  select * into c from public.consents where member_id=t.member_id for update;
  if not found or c.revoked_at is not null or not(case when t.modality='face' then c.allow_face else c.allow_voice end) then raise exception 'consent_required'; end if;
 end if;
 update public.enrollment_tickets set used_at=now() where id=t.id and used_at is null and expires_at>now() returning * into t;
 if not found then raise exception 'invalid_or_expired_ticket'; end if;
 perform private.log_event(t.owner_id,'ai_server','ticket_validated',t.id);
 return jsonb_build_object('member_id',t.member_id,'owner_id',t.owner_id,'modality',t.modality); end $$;
create function public.save_template(owner_id uuid,member_id uuid,is_wearer boolean,modality text,model text,dim integer,embedding_enc bytea,quality jsonb default '{}')
returns uuid language plpgsql security definer set search_path=public as $$
declare c public.consents; t uuid; result uuid; begin
 if owner_id is null or is_wearer is null or modality is null or model is null or dim is null or embedding_enc is null or quality is null
 or not ((is_wearer and member_id is null and modality='voice') or (not is_wearer and member_id is not null)) then raise exception 'invalid_input'; end if;
 if member_id is not null then
  select c0.* into c from public.consents c0 join public.circle_members m on m.id=c0.member_id
  where m.id=save_template.member_id and m.owner_id=save_template.owner_id for update of c0;
  if not found or c.revoked_at is not null or not(case when modality='face' then c.allow_face when modality='voice' then c.allow_voice else false end) then raise exception 'consent_required'; end if;
 else perform 1 from public.profiles p where p.id=save_template.owner_id for update; end if;
 select e.id into t from public.enrollment_tickets e where e.owner_id=save_template.owner_id
 and e.member_id is not distinct from save_template.member_id and e.modality=save_template.modality
 and e.used_at is not null and e.saved_at is null and e.expires_at>now() order by e.used_at desc limit 1 for update;
 if not found then raise exception 'validated_ticket_required'; end if;
 update public.enrollment_tickets set saved_at=now() where id=t;
 delete from public.biometric_templates b where b.owner_id=save_template.owner_id
 and ((save_template.is_wearer and b.is_wearer) or (b.member_id=save_template.member_id and b.modality=save_template.modality and b.model=save_template.model));
 insert into public.biometric_templates(owner_id,member_id,is_wearer,modality,model,dim,embedding_enc,quality)
 values(owner_id,member_id,is_wearer,modality,model,dim,embedding_enc,quality) returning id into result;
 update public.circle_members m set status='active' where m.id=save_template.member_id;
 return result; end $$;
create function public.get_circle_templates(owner_id uuid,modality text)
returns table(member_id uuid,display_name text,relationship text,model text,dim integer,embedding_enc bytea,is_wearer boolean)
language plpgsql security definer set search_path=public as $$
begin
 if owner_id is null or modality is null or modality not in ('face','voice') then raise exception 'invalid_input'; end if;
 perform private.log_event(owner_id,'ai_server','templates_loaded',owner_id);
 return query select b.member_id,p.display_name,coalesce(m.relationship,''),b.model,b.dim,b.embedding_enc,b.is_wearer
 from public.biometric_templates b join public.profiles p0 on p0.id=b.owner_id
 left join public.circle_members m on m.id=b.member_id
 left join public.consents c on c.member_id=m.id
 cross join lateral (select case when b.is_wearer then p0.display_name else m.display_name end as display_name) p
 where b.owner_id=get_circle_templates.owner_id and b.modality=get_circle_templates.modality
 and (b.is_wearer or (m.status='active' and c.revoked_at is null and case when b.modality='face' then c.allow_face else c.allow_voice end));
end $$;
create function private.revoke(m uuid,a text) returns void language plpgsql set search_path=public as $$
declare o uuid; begin
 select owner_id into o from public.circle_members where id=m;
 perform 1 from public.consents where member_id=m for update;
 update public.consents set revoked_at=coalesce(revoked_at,now()) where member_id=m;
 delete from public.enrollment_tickets where member_id=m;
 delete from public.biometric_templates where member_id=m;
 update public.circle_members set status='revoked' where id=m;
 perform private.log_event(o,a,'consent_revoked',m); end $$;
create function public.revoke_member(member_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not exists(select 1 from public.circle_members m where m.id=member_id and m.owner_id=auth.uid()) then raise exception 'member_not_found'; end if;
 perform private.revoke(member_id,'owner'); end $$;
create function public.revoke_consent(revoke_token text) returns void language plpgsql security definer set search_path=public as $$
declare m uuid; begin
 if revoke_token is null or revoke_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'invalid_token'; end if;
 select member_id into m from public.consents where revoke_token_hash=private.hash(revoke_token);
 if not found then raise exception 'invalid_token'; end if;
 perform private.revoke(m,'guest'); end $$;
create function public.delete_my_account() returns void language plpgsql security definer set search_path=public as $$
begin if auth.uid() is null then raise exception 'authentication_required'; end if;
 delete from auth.users where id=auth.uid(); end $$;
-- Functions are executable by PUBLIC by default: explicitly close every entry point.
revoke all on all functions in schema private from public,anon,authenticated,service_role;
revoke all on function public.create_invitation(),public.get_invitation(text),public.accept_invitation(text,text,text,text,boolean,boolean),public.create_wearer_ticket(),public.validate_enrollment_ticket(text),public.save_template(uuid,uuid,boolean,text,text,integer,bytea,jsonb),public.get_circle_templates(uuid,text),public.revoke_member(uuid),public.revoke_consent(text),public.delete_my_account() from public,anon,authenticated,service_role;
grant execute on function public.create_invitation(),public.create_wearer_ticket(),public.revoke_member(uuid),public.delete_my_account() to authenticated;
grant execute on function public.get_invitation(text),public.accept_invitation(text,text,text,text,boolean,boolean),public.revoke_consent(text) to anon,authenticated;
grant execute on function public.validate_enrollment_ticket(text),public.save_template(uuid,uuid,boolean,text,text,integer,bytea,jsonb),public.get_circle_templates(uuid,text) to service_role;
