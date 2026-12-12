-- FACEConnect: Supabase schema for circles, consent and face embeddings.
-- Run in the Supabase SQL editor.

create extension if not exists vector;

-- One row per person in a user's private circle.
-- Created by the main backend when the invited person accepts and consents.
create table public.circle_members (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users(id) on delete cascade, -- the person with prosopagnosia
  member_user_id   uuid references auth.users(id) on delete set null,       -- invited person, if they have an account
  display_name     text not null,
  relationship     text,
  consent_status   text not null default 'pending'
                   check (consent_status in ('pending', 'granted', 'revoked')),
  consent_version  text,          -- which consent text they accepted
  consented_at     timestamptz,
  revoked_at       timestamptz,
  created_at       timestamptz not null default now()
);
create index on public.circle_members (owner_id, consent_status);

-- QR invitations. Store only a HASH of the token, with an expiry, single use.
create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  member_id   uuid references public.circle_members(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Face templates. Several rows per member (one per accepted photo).
create table public.face_embeddings (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.circle_members(id) on delete cascade,
  embedding   vector(512) not null,
  model_name  text not null,        -- e.g. 'insightface/buffalo_l'; other models are NOT comparable
  quality     jsonb,
  created_at  timestamptz not null default now()
);
create index on public.face_embeddings (member_id);
-- No vector (HNSW/IVF) index on purpose: a circle has tens of rows, the AI
-- service loads them in memory. Add an HNSW index only for large-scale search.

-- Revoking consent deletes the biometric data immediately, in the database
-- itself, even if the AI service is down.
create or replace function public.delete_embeddings_on_revoke()
returns trigger language plpgsql security definer as $$
begin
  if new.consent_status = 'revoked' and old.consent_status is distinct from 'revoked' then
    delete from public.face_embeddings where member_id = new.id;
    new.revoked_at := now();
  end if;
  return new;
end $$;

create trigger trg_delete_embeddings_on_revoke
before update of consent_status on public.circle_members
for each row execute function public.delete_embeddings_on_revoke();

-- Row Level Security --------------------------------------------------------
alter table public.circle_members  enable row level security;
alter table public.invitations     enable row level security;
alter table public.face_embeddings enable row level security;

-- The owner sees and manages their circle.
create policy "owner reads circle"   on public.circle_members for select using (auth.uid() = owner_id);
create policy "owner updates circle" on public.circle_members for update using (auth.uid() = owner_id);
create policy "owner deletes member" on public.circle_members for delete using (auth.uid() = owner_id);

-- The invited person sees their own row and can revoke consent at any time.
create policy "member reads self"   on public.circle_members for select using (auth.uid() = member_user_id);
create policy "member revokes self" on public.circle_members for update
  using (auth.uid() = member_user_id) with check (consent_status = 'revoked');

create policy "owner manages invitations" on public.invitations
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- face_embeddings: NO policy at all => no client (anon/authenticated) can read
-- or write it. Only the AI service, with the service-role key, can.
