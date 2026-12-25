-- Obvestila (Web Push): naročnine naprav. Vsak uporabnik vidi in ureja samo
-- svoje; strežnik ob novi prošnji za potrditev prebere naročnine prejemnika
-- prek RPC kvit_push_targets (security definer, samo isto gospodinjstvo).
create table public.kvit_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default kvit_my_household()
    references public.kvit_households (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.kvit_push_subscriptions enable row level security;

create policy "kvit_push_subscriptions own" on public.kvit_push_subscriptions
  for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and household_id = kvit_my_household());

-- Naročnine članov mojega gospodinjstva z danimi imeni (prva beseda
-- display_name, kot firstName() v aplikaciji). Brez mene samega.
create or replace function public.kvit_push_targets(p_names text[])
returns table (id uuid, endpoint text, p256dh text, auth text)
language sql
security definer
set search_path = public
as $$
  select s.id, s.endpoint, s.p256dh, s.auth
  from kvit_push_subscriptions s
  join kvit_members m on m.user_id = s.user_id
  where m.household_id = kvit_my_household()
    and s.user_id <> auth.uid()
    and split_part(trim(m.display_name), ' ', 1) = any (p_names);
$$;

revoke all on function public.kvit_push_targets(text[]) from public, anon;
grant execute on function public.kvit_push_targets(text[]) to authenticated;

-- Pošiljatelj pobriše potekle naročnine drugih (410 Gone) prek RPC.
create or replace function public.kvit_push_forget(p_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  delete from kvit_push_subscriptions
  where id = any (p_ids) and household_id = kvit_my_household();
$$;

revoke all on function public.kvit_push_forget(uuid[]) from public, anon;
grant execute on function public.kvit_push_forget(uuid[]) to authenticated;
