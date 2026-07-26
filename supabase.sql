create table public.places (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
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
-- alter table public.places add column if not exists updated_at timestamptz not null default now();
-- update public.places set updated_at = created_at;   -- backfill so the feed shows real creation times

-- Keep updated_at fresh automatically on every edit.
create or replace function public.set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists places_set_updated_at on public.places;
create trigger places_set_updated_at before update on public.places
  for each row execute function public.set_updated_at();

alter table public.places enable row level security;

-- Only this exact shared account can see or change the map. Its username part
-- pairs with accountDomain in script.js (jan_tze + gmail.com).
create policy "Only us can view places" on public.places for select to authenticated
  using ((auth.jwt() ->> 'email') = '*@gmail.com');

create policy "Only us can add places" on public.places for insert to authenticated
  with check ((auth.jwt() ->> 'email') = '*@gmail.com');

create policy "Only us can update places" on public.places for update to authenticated
  using ((auth.jwt() ->> 'email') = '*@gmail.com')
  with check ((auth.jwt() ->> 'email') = '*@gmail.com');

create policy "Only us can delete places" on public.places for delete to authenticated
  using ((auth.jwt() ->> 'email') = '*@gmail.com');
