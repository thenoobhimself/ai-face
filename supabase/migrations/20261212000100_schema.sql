create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;
create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 display_name text not null default '' check(length(display_name)<=100),
 settings jsonb not null default '{}' check(jsonb_typeof(settings)='object'),
 created_at timestamptz not null default now()
);
create table public.invitations (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null default now()+interval '48 hours', used_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.circle_members (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles on delete cascade,
 display_name text not null check(length(trim(display_name)) between 1 and 100),
 relationship text not null default '' check(length(relationship)<=100),
 status text not null default 'pending' check(status in ('pending','active','revoked')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,owner_id)
);
create table public.consents (
 id uuid primary key default gen_random_uuid(), member_id uuid not null unique references public.circle_members on delete cascade,
 consent_version text not null check(consent_version='2026-12-12.v1'),
 allow_face boolean not null, allow_voice boolean not null, accepted_at timestamptz not null default now(),
 revoke_token_hash text not null unique check(revoke_token_hash ~ '^[0-9a-f]{64}$'), revoked_at timestamptz,
 check(allow_face or allow_voice)
);
create table public.enrollment_tickets (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles on delete cascade,
 member_id uuid, modality text not null check(modality in ('face','voice')),
 ticket_hash text not null unique check(ticket_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null default now()+interval '30 minutes', used_at timestamptz,
 saved_at timestamptz, created_at timestamptz not null default now(),
 foreign key(member_id,owner_id) references public.circle_members(id,owner_id) on delete cascade,
 check(member_id is not null or modality='voice')
);
create table public.biometric_templates (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles on delete cascade,
 member_id uuid, is_wearer boolean not null default false,
 modality text not null check(modality in ('face','voice')), model text not null check(length(model) between 1 and 100),
 dim integer not null, embedding_enc bytea not null check(octet_length(embedding_enc) between 29 and 65536),
 quality jsonb not null default '{}' check(jsonb_typeof(quality)='object'), created_at timestamptz not null default now(),
 foreign key(member_id,owner_id) references public.circle_members(id,owner_id) on delete cascade,
 check((is_wearer and member_id is null and modality='voice') or (not is_wearer and member_id is not null)),
 check((modality='face' and dim=512) or (modality='voice' and dim=192))
);
create unique index template_member_model on public.biometric_templates(member_id,modality,model) where member_id is not null;
create unique index template_wearer on public.biometric_templates(owner_id) where is_wearer;
create table public.audit_log (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles on delete cascade,
 actor text not null check(actor in ('owner','guest','ai_server')), action text not null,
 target_id uuid, created_at timestamptz not null default now()
);
create function private.new_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id) values(new.id); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.new_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;
create function private.touch_member() returns trigger language plpgsql set search_path=public as $$
begin new.updated_at=now(); return new; end $$;
create trigger member_updated before update on public.circle_members for each row execute function private.touch_member();
create function private.audit_row() returns trigger language plpgsql security definer set search_path=public as $$
declare r record; o uuid; begin
 if TG_OP='DELETE' then r=old; else r=new; end if;
 if TG_TABLE_NAME='profiles' then o=r.id; else o=r.owner_id; end if;
 insert into public.audit_log(owner_id,actor,action,target_id)
 select o, case when auth.role()='service_role' then 'ai_server' when auth.uid() is not null then 'owner' else 'guest' end,
 lower(TG_TABLE_NAME||'_'||TG_OP),r.id where exists(select 1 from public.profiles where id=o);
 return r; end $$;
create trigger template_audit after insert or delete on public.biometric_templates for each row execute function private.audit_row();
create trigger member_audit after delete on public.circle_members for each row execute function private.audit_row();
create trigger account_audit before delete on public.profiles for each row execute function private.audit_row();
create index invitations_owner on public.invitations(owner_id);
create index invitations_expiry on public.invitations(expires_at);
create index members_owner on public.circle_members(owner_id);
create index tickets_owner on public.enrollment_tickets(owner_id);
create index tickets_member on public.enrollment_tickets(member_id);
create index tickets_expiry on public.enrollment_tickets(expires_at);
create index templates_owner_modality on public.biometric_templates(owner_id,modality);
create index audit_owner_time on public.audit_log(owner_id,created_at);
