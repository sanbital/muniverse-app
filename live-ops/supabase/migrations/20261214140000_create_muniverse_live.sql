create table if not exists public.muniverse_live_snapshot (
  id smallint primary key default 1 check (id = 1),
  captured_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  has_screenshot boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.muniverse_live_snapshot enable row level security;
revoke all on public.muniverse_live_snapshot from anon, authenticated;
insert into public.muniverse_live_snapshot(id) values (1) on conflict (id) do nothing;

create table if not exists public.muniverse_live_control (
  id smallint primary key default 1 check (id = 1),
  upload_token text,
  upload_expires_at timestamptz
);
alter table public.muniverse_live_control enable row level security;
revoke all on public.muniverse_live_control from anon, authenticated;
insert into public.muniverse_live_control(id) values (1) on conflict (id) do nothing;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('muniverse-live','muniverse-live',false,1048576,array['image/jpeg'])
on conflict (id) do nothing;

