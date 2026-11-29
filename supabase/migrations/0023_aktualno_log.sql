-- Dnevnik sprememb Aktualno: vsak vpis, urejanje, brisanje, potrditev,
-- zavrnitev in poravnava skupnih stroškov, vnosov skupnih avtov s ceno,
-- potnih stroškov in plačil (poravnav). `people` = vpleteni (imena), da vsak
-- vidi samo vnose, ki ga zadevajo. Piše ga samo baza (sprožilci).
create table public.kvit_aktualno_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.kvit_households (id) on delete cascade,
  source text not null check (source in ('strosek', 'avto', 'pot', 'placilo')),
  row_id uuid not null,
  action text not null check (action in (
    'dodano', 'urejeno', 'izbrisano', 'potrjeno', 'zavrnjeno', 'poravnano', 'odprto'
  )),
  people text[] not null,
  actor uuid default auth.uid(),
  old jsonb,
  new jsonb,
  at timestamptz not null default clock_timestamp()
);
create index kvit_aktualno_log_household_idx on public.kvit_aktualno_log (household_id, at desc);

alter table public.kvit_aktualno_log enable row level security;

create policy "kvit_aktualno_log select" on public.kvit_aktualno_log
  for select to authenticated using (household_id = kvit_my_household());

create or replace function public.kvit_aktualno_log_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_source text;
  v_household uuid;
  v_people text[];
  v_action text;
  v_car kvit_cars;
  v_core text[]; -- polja, katerih sprememba je „urejeno“
begin
  if tg_table_name = 'kvit_shared_expenses' then
    v_source := 'strosek';
    v_household := (v_row->>'household_id')::uuid;
    v_people := array[v_row->>'paid_by', v_row->>'owed_by'];
    v_core := array['label', 'amount', 'paid_by', 'owed_by', 'share', 'day', 'extra_people'];
  elsif tg_table_name = 'kvit_car_records' then
    -- Samo vnosi s ceno na avtih z več lastniki ali s plačnikom, ki ni lastnik.
    if coalesce((v_new->>'price')::numeric, 0) <= 0 and coalesce((v_old->>'price')::numeric, 0) <= 0 then
      return null;
    end if;
    select * into v_car from kvit_cars where id = (v_row->>'car_id')::uuid;
    if v_car.id is null then return null; end if;
    v_people := array(select distinct n from unnest(v_car.owners || array[v_row->>'paid_by']) n where coalesce(n, '') <> '');
    if cardinality(v_people) < 2 then return null; end if;
    v_source := 'avto';
    v_household := v_car.household_id;
    v_row := v_row || jsonb_build_object('car', v_car.name);
    if v_new is not null then v_new := v_new || jsonb_build_object('car', v_car.name); end if;
    if v_old is not null then v_old := v_old || jsonb_build_object('car', v_car.name); end if;
    v_core := array['description', 'price', 'paid_by', 'day'];
  elsif tg_table_name = 'kvit_trips' then
    v_source := 'pot';
    v_household := (v_row->>'household_id')::uuid;
    v_people := array[v_row->>'driver_name', v_row->>'to_name'];
    select * into v_car from kvit_cars where id = (v_row->>'car_id')::uuid;
    if v_new is not null then v_new := v_new || jsonb_build_object('car', v_car.name); end if;
    if v_old is not null then v_old := v_old || jsonb_build_object('car', v_car.name); end if;
    v_core := array['km', 'consumption', 'fuel_price', 'amount', 'day', 'note', 'driver_name', 'from_debt'];
  else
    v_source := 'placilo';
    v_household := (v_row->>'household_id')::uuid;
    v_people := array[v_row->>'from_name', v_row->>'to_name'];
    v_core := array['amount'];
  end if;

  if tg_op = 'INSERT' then
    v_action := 'dodano';
  elsif tg_op = 'DELETE' then
    v_action := 'izbrisano';
  elsif exists (select 1 from unnest(v_core) k where v_old->k is distinct from v_new->k) then
    v_action := 'urejeno';
  elsif v_old->'status' is distinct from v_new->'status' and v_new->>'status' = 'confirmed' then
    v_action := 'potrjeno';
  elsif v_old->'status' is distinct from v_new->'status' and v_new->>'status' = 'rejected' then
    v_action := 'zavrnjeno';
  elsif v_old->'settled' is distinct from v_new->'settled' then
    v_action := case when (v_new->>'settled')::boolean then 'poravnano' else 'odprto' end;
  elsif v_old->'settled_pairs' is distinct from v_new->'settled_pairs' then
    v_action := 'poravnano'; -- delna poravnava (0021): poravnan en par
  else
    return null;
  end if;

  insert into kvit_aktualno_log (household_id, source, row_id, action, people, old, new)
    values (v_household, v_source, (v_row->>'id')::uuid, v_action, v_people, v_old, v_new);
  return null;
end;
$$;

create trigger kvit_aktualno_log after insert or update or delete on public.kvit_shared_expenses
  for each row execute function public.kvit_aktualno_log_row();
create trigger kvit_aktualno_log after insert or update or delete on public.kvit_car_records
  for each row execute function public.kvit_aktualno_log_row();
create trigger kvit_aktualno_log after insert or update or delete on public.kvit_trips
  for each row execute function public.kvit_aktualno_log_row();
create trigger kvit_aktualno_log after insert or update or delete on public.kvit_car_settlements
  for each row execute function public.kvit_aktualno_log_row();

revoke execute on function public.kvit_aktualno_log_row() from public, anon, authenticated;

alter publication supabase_realtime add table public.kvit_aktualno_log;

-- Začetno stanje: obstoječi vnosi kot „dodano“ ob času vpisa.
insert into kvit_aktualno_log (household_id, source, row_id, action, people, actor, new, at)
  select household_id, 'strosek', id, 'dodano', array[paid_by, owed_by], created_by, to_jsonb(e), created_at
  from kvit_shared_expenses e;
insert into kvit_aktualno_log (household_id, source, row_id, action, people, actor, new, at)
  select household_id, 'pot', t.id, 'dodano', array[driver_name, to_name], created_by,
         to_jsonb(t) || jsonb_build_object('car', (select name from kvit_cars where id = t.car_id)), created_at
  from kvit_trips t;
insert into kvit_aktualno_log (household_id, source, row_id, action, people, actor, new, at)
  select household_id, 'placilo', id, 'dodano', array[from_name, to_name], created_by, to_jsonb(s), created_at
  from kvit_car_settlements s;
insert into kvit_aktualno_log (household_id, source, row_id, action, people, actor, new, at)
  select c.household_id, 'avto', r.id, 'dodano',
         array(select distinct n from unnest(c.owners || array[r.paid_by]) n where coalesce(n, '') <> ''),
         r.created_by, to_jsonb(r) || jsonb_build_object('car', c.name), r.created_at
  from kvit_car_records r join kvit_cars c on c.id = r.car_id
  where coalesce(r.price, 0) > 0
    and cardinality(array(select distinct n from unnest(c.owners || array[r.paid_by]) n where coalesce(n, '') <> '')) > 1;
