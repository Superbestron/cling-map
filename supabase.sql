create table public.places (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  category text not null,
  status text not null check (status in ('visited', 'wishlist')),
  lat double precision not null,
  lng double precision not null,
  note text not null default '' check (char_length(note) <= 300),
  photo text not null default '',
  address text not null default ''
);

-- Already ran an older version of this file? Add the new columns with:
-- alter table public.places add column if not exists photo text not null default '';
-- alter table public.places add column if not exists address text not null default '';

alter table public.places enable row level security;

create policy "Signed-in members can view places"
  on public.places for select to authenticated using (true);

create policy "Signed-in members can add places"
  on public.places for insert to authenticated with check (true);

create policy "Signed-in members can update places"
  on public.places for update to authenticated using (true) with check (true);

create policy "Signed-in members can delete places"
  on public.places for delete to authenticated using (true);
