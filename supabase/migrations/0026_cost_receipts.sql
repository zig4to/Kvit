-- Slike računov za stroške gospodinjstva. Stroške ureja celo gospodinjstvo,
-- zato je bucket kvit-stroski skupen: pot <household_id>/<uuid>.jpg, vsi
-- člani berejo, nalagajo in brišejo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kvit-stroski', 'kvit-stroski', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

create policy "kvit-stroski select" on storage.objects
  for select to authenticated
  using (bucket_id = 'kvit-stroski'
         and (storage.foldername(name))[1] = kvit_my_household()::text);
create policy "kvit-stroski insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'kvit-stroski'
              and (storage.foldername(name))[1] = kvit_my_household()::text);
create policy "kvit-stroski delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'kvit-stroski'
         and (storage.foldername(name))[1] = kvit_my_household()::text);

-- Računi mesečnih kategorij (zavihki Telekom, Elektrika, Hrana, Komunala):
-- poljubno mnogo na kategorijo in mesec, neodvisno od zneska.
create table public.kvit_cost_receipts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default kvit_my_household()
    references public.kvit_households (id) on delete cascade,
  category text not null check (category in ('telekom', 'elektrika', 'hrana', 'komunala')),
  month date not null check (extract(day from month) = 1),
  path text not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.kvit_cost_receipts enable row level security;

create policy "kvit_cost_receipts all" on public.kvit_cost_receipts
  for all to authenticated using (household_id = kvit_my_household())
  with check (household_id = kvit_my_household());

alter publication supabase_realtime add table public.kvit_cost_receipts;

-- En račun na nepogost strošek (Ostalo) in na polnitev olja.
alter table public.kvit_other_costs add column receipt_path text;
alter table public.kvit_heating_periods add column receipt_path text;
