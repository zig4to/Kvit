-- Plačilo med člani (Zapiši plačilo pod Aktualno). Shranjeno kot skupni
-- strošek z payment = true: plačnik P je plačal prejemniku R znesek A →
-- paid_by = P, owed_by = R, share = amount = A (izravna P-jev dolg do R).
-- Tako ga izračun Aktualno, Poravnaj, zgodovina in dnevnik štejejo brez
-- posebne kode. Zapiše ga plačnik → pending, dokler prejemnik ne potrdi;
-- zapiše ga prejemnik → confirmed. Samo confirmed šteje v stanje.
alter table public.kvit_shared_expenses
  add column payment boolean not null default false,
  add column status text not null default 'confirmed'
    check (status in ('pending', 'confirmed', 'rejected')),
  add column resolved_at timestamptz;

-- Poravnava, ki jo je zaprlo plačilo (pokrilo ves dolg para): v zgodovini je
-- to plačilo glava skupka, ne še ena postavka.
alter table public.kvit_car_settlements
  add column payment_id uuid references public.kvit_shared_expenses (id) on delete set null;
