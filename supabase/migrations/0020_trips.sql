-- Potni stroški: kdor si sposodi avto drugega uporabnika, mu plača gorivo
-- (km × poraba / 100 × cena goriva). Vnese lahko katerakoli stran, druga
-- potrdi. Potrjen strošek gre v Aktualno (poravna se prek kvit_car_settlements,
-- record_ids vsebuje tudi id-je potnih stroškov) ali — ko mama dolguje sinu —
-- se odbije od sinovega Skupnega dolga (potrjeno odplačilo).

-- Uporabnik avta (kdo ga vozi in plačuje gorivo), gorivo, povprečna poraba.
alter table public.kvit_cars
  add column if not exists driver text,
  add column if not exists fuel text check (fuel in ('bencin', 'dizel')),
  add column if not exists consumption real check (consumption > 0 and consumption < 50);

update public.kvit_cars set driver = 'Žiga', fuel = 'dizel', consumption = 6.5 where name = 'Passat';
update public.kvit_cars set driver = 'Nejc', fuel = 'dizel', consumption = 6.0 where name = 'Berlingo';
update public.kvit_cars set driver = 'Mama', fuel = 'dizel', consumption = 5.3 where name = 'Megane';

create table public.kvit_trips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default kvit_my_household()
    references public.kvit_households (id) on delete cascade,
  car_id uuid not null references public.kvit_cars (id) on delete cascade,
  driver_name text not null, -- kdo je vozil (dolžnik)
  to_name text not null, -- uporabnik avta (upnik)
  km numeric(10,1) not null check (km > 0),
  consumption real not null check (consumption > 0),
  fuel_price numeric(6,3) not null check (fuel_price > 0),
  amount numeric(10,2) not null check (amount > 0),
  day date not null default current_date,
  note text not null default '',
  from_debt boolean not null default false, -- odbij od sinovega Skupnega dolga
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  settled boolean not null default false,
  debt_payment_id uuid references public.kvit_debt_payments (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  check (driver_name <> to_name)
);
create index kvit_trips_household_idx on public.kvit_trips (household_id, status, settled);

alter table public.kvit_trips enable row level security;

create policy "kvit_trips all" on public.kvit_trips
  for all to authenticated using (household_id = kvit_my_household())
  with check (household_id = kvit_my_household());

alter publication supabase_realtime add table public.kvit_trips;

-- Odplačilo iz potnega stroška je potrjeno takoj (potrdila sta ga obe strani),
-- tudi ko RPC kliče sin.
create or replace function public.kvit_debt_payments_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
begin
  if current_setting('kvit.trip', true) = '1' then
    return new;
  end if;
  select household_id into v_household from kvit_debts where id = new.debt_id;
  if not exists (select 1 from kvit_members where household_id = v_household and role = 'mama') then
    new.status := 'confirmed';
    return new;
  end if;
  if exists (
    select 1 from kvit_members
    where user_id = auth.uid() and role = 'mama' and household_id = v_household
  ) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.resolved_at := null;
  elsif new.amount is distinct from old.amount
     or new.day is distinct from old.day
     or new.debt_id is distinct from old.debt_id then
    new.status := 'pending';
    new.resolved_at := null;
  else
    new.status := old.status;
    new.resolved_at := old.resolved_at;
  end if;
  return new;
end;
$$;

-- Druga stran (ne tisti, ki je vnesel) potrdi potni strošek. Pri from_debt
-- (mama dolguje sinu) se zapiše potrjeno odplačilo v najstarejši sinov dolg z
-- ostankom in strošek je s tem poravnan.
create or replace function public.kvit_confirm_trip(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip kvit_trips;
  v_me text;
  v_son uuid;
  v_debt uuid;
  v_car text;
  v_payment uuid;
begin
  select * into v_trip from kvit_trips where id = p_id;
  if v_trip.id is null or v_trip.household_id <> kvit_my_household() then
    raise exception 'Potni strošek ne obstaja.';
  end if;
  if v_trip.status <> 'pending' then
    raise exception 'Potni strošek ne čaka več na potrditev.';
  end if;
  select (regexp_split_to_array(trim(display_name), '\s+'))[1] into v_me
    from kvit_members where user_id = auth.uid();
  if v_me is null or v_me not in (v_trip.driver_name, v_trip.to_name) or v_trip.created_by = auth.uid() then
    raise exception 'Potni strošek lahko potrdi samo druga stran.';
  end if;

  if v_trip.from_debt then
    select user_id into v_son from kvit_members
      where household_id = v_trip.household_id and role = 'sin'
        and (regexp_split_to_array(trim(display_name), '\s+'))[1] = v_trip.to_name;
    select d.id into v_debt from kvit_debts d
      where d.user_id = v_son
        and d.amount > coalesce((select sum(p.amount) from kvit_debt_payments p
                                 where p.debt_id = d.id and p.status = 'confirmed'), 0)
      order by d.started_on nulls last, d.created_at
      limit 1;
    if v_debt is null then
      raise exception '% nima odprtega dolga.', v_trip.to_name;
    end if;
    select name into v_car from kvit_cars where id = v_trip.car_id;
    perform set_config('kvit.trip', '1', true);
    insert into kvit_debt_payments (debt_id, amount, day, note, status, resolved_at, created_by)
      values (v_debt, v_trip.amount, v_trip.day,
              'Potni strošek · ' || coalesce(v_car, 'avto') || ' · ' || replace(regexp_replace(v_trip.km::text, '\.0$', ''), '.', ',') || ' km',
              'confirmed', now(), auth.uid())
      returning id into v_payment;
    perform set_config('kvit.trip', '', true);
  end if;

  update kvit_trips
    set status = 'confirmed', resolved_by = auth.uid(), resolved_at = now(),
        settled = v_trip.from_debt, debt_payment_id = v_payment
    where id = p_id;
end;
$$;

revoke execute on function public.kvit_confirm_trip(uuid) from public, anon;
grant execute on function public.kvit_confirm_trip(uuid) to authenticated;
