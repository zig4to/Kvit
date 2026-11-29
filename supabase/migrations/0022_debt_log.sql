-- Dnevnik sprememb Skupnega dolga: vsak vpis, urejanje, brisanje dolga in
-- odplačila ter potrditev/zavrnitev odplačila. Piše ga samo baza (sprožilci,
-- security definer), zato ga odjemalec ne more ponarediti ali izbrisati.
create table public.kvit_debt_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.kvit_households (id) on delete cascade,
  debt_user_id uuid not null, -- čigav dolg (sin)
  debt_id uuid not null, -- brez FK: zapis ostane tudi po brisanju dolga
  payment_id uuid,
  action text not null check (action in (
    'dolg_dodan', 'dolg_urejen', 'dolg_izbrisan',
    'odplacilo_dodano', 'odplacilo_urejeno', 'odplacilo_izbrisano',
    'odplacilo_potrjeno', 'odplacilo_zavrnjeno'
  )),
  actor uuid default auth.uid(), -- kdo je spremenil
  old jsonb,
  new jsonb,
  at timestamptz not null default clock_timestamp() -- več sprememb v eni transakciji ostane v vrstnem redu
);
create index kvit_debt_log_household_idx on public.kvit_debt_log (household_id, debt_user_id, at desc);

alter table public.kvit_debt_log enable row level security;

create policy "kvit_debt_log select" on public.kvit_debt_log
  for select to authenticated using (household_id = kvit_my_household());

create or replace function public.kvit_debt_log_debts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into kvit_debt_log (household_id, debt_user_id, debt_id, action, new)
      values (new.household_id, new.user_id, new.id, 'dolg_dodan',
              jsonb_build_object('label', new.label, 'amount', new.amount, 'started_on', new.started_on));
  elsif tg_op = 'UPDATE' then
    if (new.label, new.amount, new.started_on) is distinct from (old.label, old.amount, old.started_on) then
      insert into kvit_debt_log (household_id, debt_user_id, debt_id, action, old, new)
        values (new.household_id, new.user_id, new.id, 'dolg_urejen',
                jsonb_build_object('label', old.label, 'amount', old.amount, 'started_on', old.started_on),
                jsonb_build_object('label', new.label, 'amount', new.amount, 'started_on', new.started_on));
    end if;
  else
    insert into kvit_debt_log (household_id, debt_user_id, debt_id, action, old)
      values (old.household_id, old.user_id, old.id, 'dolg_izbrisan',
              jsonb_build_object('label', old.label, 'amount', old.amount, 'started_on', old.started_on));
  end if;
  return null;
end;
$$;

create or replace function public.kvit_debt_log_payments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt kvit_debts;
  v_row kvit_debt_payments;
  v_action text;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  select * into v_debt from kvit_debts where id = v_row.debt_id;
  if v_debt.id is null then
    return null; -- dolg je izbrisan (kaskada) — zabeleženo kot dolg_izbrisan
  end if;
  if tg_op = 'INSERT' then
    v_action := 'odplacilo_dodano';
  elsif tg_op = 'DELETE' then
    v_action := 'odplacilo_izbrisano';
  elsif (new.amount, new.day, new.note, new.debt_id) is distinct from (old.amount, old.day, old.note, old.debt_id) then
    v_action := 'odplacilo_urejeno';
  elsif new.status is distinct from old.status and new.status = 'confirmed' then
    v_action := 'odplacilo_potrjeno';
  elsif new.status is distinct from old.status and new.status = 'rejected' then
    v_action := 'odplacilo_zavrnjeno';
  else
    return null;
  end if;
  insert into kvit_debt_log (household_id, debt_user_id, debt_id, payment_id, action, old, new)
    values (v_debt.household_id, v_debt.user_id, v_debt.id, v_row.id, v_action,
            case when tg_op <> 'INSERT' then jsonb_build_object('amount', old.amount, 'day', old.day, 'note', old.note, 'status', old.status) end,
            case when tg_op <> 'DELETE' then jsonb_build_object('amount', new.amount, 'day', new.day, 'note', new.note, 'status', new.status) end);
  return null;
end;
$$;

create trigger kvit_debt_log_debts
  after insert or update or delete on public.kvit_debts
  for each row execute function public.kvit_debt_log_debts();

create trigger kvit_debt_log_payments
  after insert or update or delete on public.kvit_debt_payments
  for each row execute function public.kvit_debt_log_payments();

revoke execute on function public.kvit_debt_log_debts() from public, anon, authenticated;
revoke execute on function public.kvit_debt_log_payments() from public, anon, authenticated;

alter publication supabase_realtime add table public.kvit_debt_log;

-- Začetno stanje: obstoječi dolgovi in odplačila kot „dodano“ ob času vpisa.
insert into kvit_debt_log (household_id, debt_user_id, debt_id, action, actor, new, at)
  select household_id, user_id, id, 'dolg_dodan', user_id,
         jsonb_build_object('label', label, 'amount', amount, 'started_on', started_on), created_at
  from kvit_debts;
insert into kvit_debt_log (household_id, debt_user_id, debt_id, payment_id, action, actor, new, at)
  select d.household_id, d.user_id, d.id, p.id, 'odplacilo_dodano', p.created_by,
         jsonb_build_object('amount', p.amount, 'day', p.day, 'note', p.note, 'status', p.status), p.created_at
  from kvit_debt_payments p join kvit_debts d on d.id = p.debt_id;
