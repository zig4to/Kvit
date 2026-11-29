-- Delna poravnava vnosa avta: ko vnos plača nekdo, ki ni lastnik (npr. mama
-- plača servis Passata), mu dolgujeta oba lastnika. Poravnava z enim (par
-- „Mama|Žiga“, imena po abecedi) se zapiše sem; `settled` postane true šele,
-- ko so poravnani vsi pari vnosa (pairKey v src/lib/kvit/cars.ts).
alter table public.kvit_car_records
  add column if not exists settled_pairs text[] not null default '{}';
