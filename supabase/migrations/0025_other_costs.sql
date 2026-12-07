-- Ostalo: nepogosti stroški gospodinjstva (npr. dimnikar). Ime vpiše
-- uporabnik; znesek gre v mesec `month` (months = 1) ali se razdeli na 12
-- mesecev od `month` naprej (months = 12). V obračunu na /lajf je vrstica
-- „Ostalo“ pod RTV prispevkom in šteje v vsoto, ki se deli na tri.
create table public.kvit_other_costs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default kvit_my_household()
    references public.kvit_households (id) on delete cascade,
  label text not null check (length(trim(label)) > 0),
  amount numeric(10,2) not null check (amount > 0),
  month date not null check (extract(day from month) = 1),
  months smallint not null default 1 check (months in (1, 12)),
  note text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.kvit_other_costs enable row level security;

create policy "kvit_other_costs all" on public.kvit_other_costs
  for all to authenticated using (household_id = kvit_my_household())
  with check (household_id = kvit_my_household());

alter publication supabase_realtime add table public.kvit_other_costs;
