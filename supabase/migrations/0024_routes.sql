-- Znane relacije za potni strošek: klik v TripDialog vpiše kilometre.
create table public.kvit_routes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.kvit_households (id) on delete cascade,
  from_place text not null check (length(trim(from_place)) > 0),
  to_place text not null check (length(trim(to_place)) > 0),
  km numeric not null check (km > 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index kvit_routes_household_idx on public.kvit_routes (household_id, created_at);

alter table public.kvit_routes enable row level security;

create policy "kvit_routes all" on public.kvit_routes
  for all to authenticated
  using (household_id = kvit_my_household())
  with check (household_id = kvit_my_household());

-- Začetne relacije (prej v kodi).
insert into kvit_routes (household_id, from_place, to_place, km, created_by, created_at)
  select h.id, r.f, r.t, r.km, null, now() + r.o * interval '1 second'
  from kvit_households h
  cross join (values ('Dom', 'Ljubljana', 60, 0), ('Dom', 'Škofja Loka', 16, 1), ('Dom', 'Selca', 40, 2)) as r (f, t, km, o);
