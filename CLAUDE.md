# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Kaj je Kvit

Družinska aplikacija za obračun stroškov skupnega življenja z mamo (nadomešča
stara Excela „ŽIGA / NEJC“ in „Avto Stroški in Servisi“). Uporabniki: brata
**Žiga** in **Nejc** (vloga `sin`) ter **Mama** (vloga `mama`).

1. **Lajf** — mesečni obračun. Vsak brat mami dolguje vsak mesec tretjino
   stroškov gospodinjstva (Telekom, Elektrika, Hrana iz Cekarja, Ogrevanje,
   Komunala, RTV — znesek se spreminja iz meseca v mesec). Nakupi za hišo (Lidl, Hofer, deli za avto …) in plačila
   mami se odštejejo, posojila od mame prištejejo. Stanje ob koncu meseca
   (dolg ali dobropis) se **samo prenese** v naslednji mesec.
2. **Dolg** — „Skupni dolg“ do mame (posojilo za avto), ločen od mesečnih
   stroškov, z beleženjem odplačil (datum + znesek + opomba).
3. **Avti** — servisna evidenca Passat, Berlingo, Megane; delitev stroškov
   med lastnike in poravnava s potrditvijo.
4. **Domača stran** — kartice za prijavljenega člana; za mamo nadzorna plošča
   s potrjevanjem plačil.

Vsak član vidi vse v gospodinjstvu, ureja pa samo svoje (mesece, dolgove).

Ogrodje je kopija aplikacije **Cekar** (prijava, SSO iz huba Bitneverse, tema,
PWA/service worker, UI primitivi, gospodinjstvo s kodo za povabilo). Uporablja
isti Supabase projekt kot Pisi/Posel/Vzlet/Cekar, tabele imajo predpono `kvit_`.

Stack: Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 ·
`@supabase/ssr`. Barva rose `#f43f5e` → violet `#8b5cf6`, znak Lucide
handshake. Jezik vmesnika: slovenščina.

## Ukazi

```bash
npm install
npm run dev      # http://localhost:3007
npm test         # scripts/check-balance.mjs — izračun (podatki iz Excela) + delitev stroškov avtov
npm run lint     # 6 opozoril v public/install-promo.js je od prej, napak 0
npm run build
```

## Okolje, deploy, zbirka aplikacij

- `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  (isti na Vercelu — brez njih produkcija vrne 500 „Your project's URL and Key
  are required“), `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (obvestila;
  isti par na Vercelu — nov par razveljavi vse naročnine; brez njiju `notify` ne
  naredi nič).
- GitHub `https://github.com/zig4to/Kvit.git` (veja `main`), Vercel
  **https://kvit-pearl.vercel.app/** (regija dub1, `vercel.json`), deploy ob
  pushu na `main`.
- Registrirano v zbirki: Bitneverse `apps-registry.js` (id `kvit`, podnaslov
  „Obračun mesečnih stroškov“), Iskra `script.js` `APPS`, zaganjalnik
  `apps.json` (port 3007). Ob spremembi kartice v Bitneverse povečaj
  `VERZIJA` v njegovem `sw.js`.

## Baza (Supabase)

Projekt **ProjektiBaze** (`abjnxhfxjolwwxlckkje`). Vse migracije v
`supabase/migrations/` so **izvedene** (prek Supabase MCP `apply_migration`,
2026-11-05/06). `src/lib/types/database.types.ts` je **ročno napisan** — ob
novi migraciji ga posodobi; `num()` v `src/lib/data/kvit.ts` pretvori numeric
stolpce (`amount`, `fixed_amount`, `monthly_amount`, `price`, `settle_amount`)
v številke.

| Migracija | Vsebina |
|---|---|
| `0001_init` | `kvit_households` (`invite_code`), `kvit_members` (PK `user_id`, `display_name`, `monthly_amount` 350), `kvit_months` (unique `(user_id, month)`, `month` = 1. dan, `fixed_amount`, `settled`, `note`), `kvit_entries` (`kind` `nakup`/`placilo`/`posojilo`, `label`, `amount > 0`, `proof` `racun`/`potrdilo`, `day`), RLS, RPC `kvit_create_household` / `kvit_join_household`, realtime |
| `0002_debts` | `kvit_debts` (`label`, `amount` = prvotni znesek, `started_on`), `kvit_debt_payments` (`amount`, `day`, `note`) |
| `0003_cars` | `kvit_cars` (`name`, `plate`, `position`), `kvit_car_records` (`kind` `servis`/`popravilo`, `day`, `km`, `description`, `next_service_km`, `price`, `paid_by` = ime, `settled`, `note`), `kvit_car_deadlines` (unique `(car_id, name)`, `valid_from`, `valid_until`), `kvit_car_specs`; uvoz podatkov iz Excela |
| `0004_car_owners` | `kvit_cars.owners text[]` — Passat, Berlingo `{Žiga,Nejc}`, Megane `{Mama}` |
| `0005_car_photos` | `kvit_cars.photo_path`, zasebni bucket `kvit-avti` (10 MB, slike) |
| `0006_car_photo_zoom` | `photo_zoom real` 1–2,5 |
| `0007_car_photo_offset` | `photo_offset real` −40…40 (% višine okvirja, negativno = višje) |
| `0008_car_settlements` | `kvit_car_settlements` (`from_name`, `to_name`, `amount`, `record_ids uuid[]`, `status` `pending`/`confirmed`/`rejected`) |
| `0009_mama` | `kvit_members.role` `sin`/`mama`; `kvit_months.settle_requested_at`, `settle_amount`; `kvit_join_household(p_code, p_display_name, p_role default 'sin')`; RPC `kvit_confirm_month`, `kvit_reject_month` (prek `kvit_mama_month`, preverita vlogo mama) |
| `0010_lock_member_role` | sprožilec: vloge po pridružitvi ni mogoče spremeniti (sicer bi si sin dal vlogo mama in sam potrdil poravnavo) |
| `0011_receipts` | `kvit_entries.receipt_path`, zasebni bucket `kvit-racuni` |
| `0012_shared_expenses` | `kvit_shared_expenses` (`label`, `amount` = cel nakup, `paid_by`, `owed_by` = imena, `share` = koliko dolguje, `day`, `settled`); več dolžnikov = ena vrstica na dolžnika; RLS `for all` prek gospodinjstva |
| `0013_remove_redni_servis_deadline` | izbriše prazne roke „Redni servis“ (servisi so v razdelku Redni servisi) |
| `0014_debt_payment_approval` | `kvit_debt_payments.status` `pending`/`confirmed`/`rejected` (obstoječa `confirmed`), `resolved_at`; sprožilec `kvit_debt_payments_status` (z mamo v gospodinjstvu: nov vnos ali sprememba zneska/datuma → `pending`, sin stanja ne more spremeniti; brez mame → `confirmed`); RPC `kvit_confirm_debt_payment` / `kvit_reject_debt_payment` (samo mama) |
| `0015_shared_expense_extra_people` | `kvit_shared_expenses.extra_people` 0–50 — še oseb izven Kvita pri delitvi „Enako“ (samo za prikaz in urejanje; `share` je že izračunan) |
| `0016_household_costs` | `kvit_household_costs` (`category` `telekom`/`elektrika`/`ogrevanje`/`hrana`, `month` = 1. dan, `amount ≥ 0`, unique `(household_id, category, month)`) — mesečni stroški gospodinjstva na `/lajf`; RLS `for all` prek gospodinjstva, realtime |
| `0017_household_costs_komunala` | kategorija `komunala` (vrstica Komunala na `/lajf/stroski`) |
| `0018_heating_periods` | `kvit_heating_periods` (`started_on` = natankano, `ended_on` = zmanjkalo, null = še traja, `amount`, `liters`, `note`) — Ogrevanje (`HeatingPeriods`, `/lajf/stroski?kategorija=ogrevanje`) namesto mesečnih zneskov; datuma sta informativna; v seštevku meseca na zavihku Lajf šteje znesek polnitve ÷ 12 za vsak mesec, ko se kuri (novejša polnitev prednost; `heatingForMonth` v `src/lib/kvit/heating.ts`, brez importov) in gre v vsoto ÷ 3. Kategorija `ogrevanje` v `kvit_household_costs` se ne uporablja več |
| `0019_cekar_food` | RPC `kvit_cekar_food(p_from)` (security definer): Σ `cekar_list_stores.spent` po mesecih (ljubljanski čas) za Cekar gospodinjstva, ki imajo skupnega člana s Kvit gospodinjstvom. `getFood` v `lajf/page.tsx`: tekoči mesec Hrane = živo iz Cekarja (samo branje), pretekel mesec brez zapisa se ob prvem ogledu zapiše v `kvit_household_costs` (`hrana`) kot končni znesek (ročno popravljiv) |
| `0020_trips` | `kvit_cars.driver` (uporabnik avta = plačuje gorivo: Passat Žiga, Berlingo Nejc, Megane Mama), `fuel` `bencin`/`dizel`, `consumption` l/100 km; `kvit_trips` (potni strošek: `driver_name` je vozil avto uporabnika `to_name`, `km`, `consumption`, `fuel_price`, `amount`, `from_debt`, `status` `pending`/`confirmed`/`rejected`, `settled`, `debt_payment_id`), RLS `for all`, realtime; RPC `kvit_confirm_trip` (samo druga stran, ne `created_by`; pri `from_debt` zapiše potrjeno odplačilo v najstarejši sinov dolg z ostankom — sprožilec `kvit_debt_payments_status` spusti skozi ob `kvit.trip = '1'`) |
| `0021_car_record_settled_pairs` | `kvit_car_records.settled_pairs text[]` — delna poravnava: vnos, ki ga plača nelastnik (dva dolžnika), poravna samo par (`pairKey` „Mama\|Žiga“, `openRecordDebts` v `cars.ts`); `settled` šele, ko so poravnani vsi pari (`settleRecordPairs` v akcijah); čakajoča poravnava v `getCarBalance` skrije samo dolg svojega para |
| `0022_debt_log` | `kvit_debt_log` — dnevnik sprememb Skupnega dolga (`action` `dolg_dodan`/`dolg_urejen`/`dolg_izbrisan`/`odplacilo_dodano`/`odplacilo_urejeno`/`odplacilo_izbrisano`/`odplacilo_potrjeno`/`odplacilo_zavrnjeno`, `actor`, `old`/`new` jsonb, `at` = `clock_timestamp()`); pišeta ga samo sprožilca na `kvit_debts` in `kvit_debt_payments` (security definer), RLS samo branje; obstoječi dolgovi in odplačila vpisani kot „dodano“. Prikaz: `/zgodovina?zavihek=dolg` → „Spremembe“ (`ChangeLog`) |
| `0023_aktualno_log` | `kvit_aktualno_log` — dnevnik sprememb Aktualno (`source` `strosek`/`avto`/`pot`/`placilo`, `action` `dodano`/`urejeno`/`izbrisano`/`potrjeno`/`zavrnjeno`/`poravnano`/`odprto`, `people` = vpleteni imena, `old`/`new` = cela vrstica jsonb (+ `car`), `actor`); en sprožilec `kvit_aktualno_log_row` na `kvit_shared_expenses`, `kvit_car_records` (samo s ceno in ≥ 2 vpletenima), `kvit_trips`, `kvit_car_settlements`; RLS samo branje; obstoječi vnosi kot „dodano“. Prikaz: `/aktualno?pogled=spremembe` (`AktualnoLog`, filter `people @> {jaz[, oseba]}`) |
| `0024_routes` | `kvit_routes` (`from_place`, `to_place`, `km > 0`) — znane relacije za potni strošek (`TripDialog` → `Routes`, `saveRouteAction` / `deleteRouteAction`); RLS `for all` prek gospodinjstva; začetne Dom – Ljubljana 60, Dom – Škofja Loka 16, Dom – Selca 40 |
| `0025_other_costs` | `kvit_other_costs` (`label`, `amount > 0`, `month` = 1. dan, `months` 1 = enkratno / 12 = ÷ 12 od `month` naprej, `note`) — nepogosti stroški (npr. dimnikar); „+ Dodaj“ pri Ostalo na `/lajf/stroski` (`OtherCostModal`); v obračunu vrstica **Ostalo** pod RTV, zložljiva, klik na postavko jo uredi/izbriše; `otherForMonth` v `src/lib/kvit/other.ts` (brez importov, zadnji mesec dobi ostanek); šteje v vsoto ÷ 3; RLS `for all`, realtime |
| `0028_push` | `kvit_push_subscriptions` (`user_id`, `endpoint` unique, `p256dh`, `auth`; RLS samo svoje); RPC `kvit_push_targets(p_names)` (naročnine članov z imeni, brez mene) in `kvit_push_forget(p_ids)` (security definer, samo gospodinjstvo). Glej Obvestila |
| `0027_payments` | `kvit_shared_expenses.payment`, `status` `pending`/`confirmed`/`rejected` (obstoječi `confirmed`), `resolved_at`; `kvit_car_settlements.payment_id` — plačila med člani (Zapiši plačilo, glej Poravnava) |
| `0026_cost_receipts` | bucket `kvit-stroski` (slike + PDF); `kvit_cost_receipts` (`category` telekom/elektrika/hrana/komunala, `month`, `path`; več na mesec) — gumb s kamero v vsaki vrstici na `/lajf/stroski` (`CostMonths`, sličice pod mesecem, klik = ogled/brisanje); `receipt_path` na `kvit_other_costs` in `kvit_heating_periods` (polje Račun v obrazcu). Komponente v `src/components/kvit/Receipt.tsx`: `SourceButtons` (Kamera / Galerija / Datoteke — tudi v `EntryDialog`, tam brez PDF), `ReceiptButton`, `ReceiptThumb`, `ReceiptViewer`, `useReceiptUpload` (naloži takoj, ob preklicu pobriše); `uploadCostReceipt` v `car-photo.ts` dobi gospodinjstvo prek RPC `kvit_my_household`; akcije `addCostReceiptAction` / `deleteCostReceiptAction`, shranjevanje/brisanje Ostalo in polnitve pobriše star račun |

**RLS:** `kvit_my_household()` (security definer). Vsi člani berejo vse v
gospodinjstvu. Meseci, vnosi in dolgovi: **piše samo lastnik**
(`user_id = auth.uid()`, vnosi prek `month_id`). Avti, zapisi, roki, podatki
in poravnave avtov: vsi člani berejo in pišejo (`for all` prek gospodinjstva).
Vstop v gospodinjstvo samo prek RPC. Mama tujih mesecev ne more pisati
neposredno — potrjuje prek security definer RPC.

**Storage** (pot vedno začne z `<household_id>/`):
- `kvit-avti`: `<household_id>/<car_id>/<uuid>.jpg` — celo gospodinjstvo bere,
  nalaga, briše.
- `kvit-racuni`: `<household_id>/<user_id>/<uuid>.jpg` — gospodinjstvo bere,
  nalaga/briše samo lastnik mape (`foldername[2] = auth.uid()`).
- `kvit-stroski` (`0026`): `<household_id>/<uuid>.jpg|pdf` — računi stroškov
  gospodinjstva, celo gospodinjstvo bere, nalaga, briše; sprejme tudi PDF.

**Realtime:** `kvit_entries`, `kvit_months`, `kvit_debts`,
`kvit_debt_payments`, `kvit_cars`, `kvit_car_records`, `kvit_car_deadlines`,
`kvit_car_specs`, `kvit_car_settlements`, `kvit_shared_expenses`, `kvit_trips`. Komponente ob spremembi pokličejo
`router.refresh()` (z zamikom 300 ms).

## Izračun

`src/lib/kvit/balance.ts` (čiste funkcije **brez importov**, ker jih uvaža tudi
`scripts/check-balance.mjs` prek Node type stripping):

```
za doplačilo = prenos + delež stroškov gospodinjstva (÷ 3) + Σ posojila − Σ nakupi − Σ plačila
```

**Mesečni znesek = delež stroškov gospodinjstva** (od 2026-11-19, namesto
fiksnih 350 €): `getHouseholdCosts` (`src/lib/data/household-costs.ts`) za vsak
mesec sešteje Telekom, Elektrika, Komunala (`kvit_household_costs`), Hrana
(Cekar, `getFood`), Ogrevanje (polnitev ÷ 12), RTV 14,02 € in Ostalo
(`kvit_other_costs`, `otherForMonth`) ter deli s 3;
`getLedgers` ga poda v `computeLedger(…, fixedFor)`, kjer ima prednost pred
`fixed_amount` / `monthly_amount` (stolpca ostaneta v bazi, a na obračun ne
vplivata; nastavitev privzetega zneska in svinčnik pri mesecu sta odstranjena).
Tekoči mesec se spreminja sproti (hrana iz Cekarja).

`computeLedger` gre od prvega zapisanega meseca **celega gospodinjstva**
(`startKey`, ki ga poda `getLedgers`; prej od prvega lastnega meseca — Nejc,
ki ni nič vnesel, je tako izgubil november) do tekočega (ljubljanski čas,
`monthKey`). Manjkajoči meseci so **virtualni** (tudi zanje velja delež
stroškov gospodinjstva), zato prenos nikoli ne preskoči meseca. Ob vsakem
pisanju akcija `ensureMonth` (`src/actions/kvit.ts`) mesec zapiše in zapolni
vrzel. Prazen mesec pred prvim zapisanim (puščica ‹) bi prenesel svoj delež
stroškov naprej — zato zahteva potrditev.

`src/lib/kvit/cars.ts` (prav tako brez importov): `splitNet(records, owners)`
— neporavnan vnos s ceno: plačnik +cena, vsak lastnik −cena/n (en lastnik =
nič deljenja); `addNets`; `settlements(net)` (dolžniki → upniki, požrešno);
`recordDebts(record, owners)` (vsak lastnik razen plačnika dolguje plačniku
cena/n); `pairDebts(debts)` — neto **po parih**, brez preusmerjanja prek
tretjega (to uporablja `getCarBalance`; sicer bi „Mama dolguje Žigi, Žiga
Nejcu“ postalo „Mama dolguje Nejcu“); `dative` (Žiga → Žigi, Nejc → Nejcu,
Mama → Mami).

**Imena:** `paid_by`, `owners`, `from_name`/`to_name` so imena, ne id-ji. Ime
člana = prva beseda `display_name` (`firstName()` v `src/lib/data/kvit.ts`,
„Žiga Tomše“ → „Žiga“). Nejc se mora pridružiti z imenom, ki se začne z
„Nejc“, mama z „Mama“, sicer se zapisi ne povežejo.

## Arhitektura

Server `src/app/(app)/*/page.tsx` → branje `src/lib/data/kvit.ts`
(`getMembership`, `getLedgers`, `getDebts`, `getCars`, `getCarBalance`,
`labelSuggestions`) → `"use client"` komponente v `src/components/kvit/`.
Mutacije: `"use server"` v `src/actions/kvit.ts` (`ctx()` vrne supabase,
userId, householdId; vsaka konča z `done()` = `revalidatePath("/", "layout")`).
Obrazci Avti/Dolg uporabljajo `FormParts.tsx` (`useSubmit`, `FormButtons`).
Ikone so Lucide-slog v `src/components/ui/icons.tsx` (brez emojijev).

**Ogrodje** (`src/app/(app)/layout.tsx`, `h-dvh`): zgoraj logo Kvit → `/`,
desno Zgodovina (ura) in Nastavitve (zobnik); spodaj `BottomNav` (fixed, vsebina ima spodnji odmik) z zavihki
**Domov**, **Lajf**, **Dolg**, **Avti** (aktivni obarvan, `usePathname`;
rdeča pika na Domov, ko `countMyPending` v `kvit.ts` > 0 — prošnje, ki
čakajo name). `Toaster` (`src/components/ui/Toaster.tsx`, `toast(text, undo?)`)
pokaže obvestilo nad spodnjo vrstico, po želji z **Razveljavi**
(`useSubmit`.run(action, onOk); akcije ob vstavljanju vrnejo `ids`).
`Modal` na telefonu zdrsne od spodaj. Uporabnik brez gospodinjstva vidi `Onboarding`.

### Obvestila (Web Push, `0028`)

Stikalo **Obvestila na tej napravi** v Nastavitvah (`PushToggle`): dovoljenje,
`pushManager.subscribe` (VAPID), `savePushSubscriptionAction` (`src/actions/push.ts`).
`notify(supabase, imena, {title, body, url?, tag?})` (`src/lib/push.ts`, `web-push`)
kličejo akcije: `saveSharedExpenseAction` (nov skupni strošek → dolžniki, plačnik, če ga vpiše kdo drug), `saveTripAction` (nov → druga
stran), `recordPaymentAction` (`pending` → prejemnik), `settleCarsAction`
(upniku), `settleMonthAction` in `saveDebtPaymentAction` (nov → mama). Napaka
nikoli ne podre akcije; 404/410 pobriše naročnino. `public/sw.js` (`push`,
`notificationclick`). Deluje **samo v produkciji** (v dev se SW odjavi); na
iPhonu samo z aplikacijo na začetnem zaslonu.

### `/` — domača stran (`src/app/(app)/page.tsx`)

Nad karticami pas **Za potrditev · N** (`CarBalance part="requests"`):
potni stroški, poravnave in plačila drugih, ki čakajo name (Zavrni / Potrdi);
kartica Aktualno je `part="main"`, mama ima `part="all"`.
Sin vidi svoje kartice (`Card`; cela kartica je povezava, razen
`whole={false}`, kjer je povezava samo glava, ker so v vsebini gumbi):
1. **Aktualno** → `CarBalance` — samo dolgovi med mano in vsako drugo osebo
   (stroški med drugima dvema se ne kažejo); **ena zložljiva vrstica na
   osebo** („Nejc ti dolguje X €“ · N odprtih postavk), ki odpre svoj Račun
   (samo dolgovi tega para), **Zapiši plačilo** (`PaymentDialog`, `0027`) in
   **Poravnaj vse** (`settleCarsAction(withName)`). Prej
   (skupni stroški avtov iz mojega pogleda:
   rdeče „Nejcu dolguješ X €“ / zeleno „Žiga ti dolguje X €“ z rožnato
   puščico desno; pod črto, privzeto zloženo (`<details>`, `collapsible`),
   seznam razlogov „Zimske Gume · Berlingo · plačal Nejc 365 € (pol
   182,50 €)“ in gumb Poravnaj). Čisto desno stolpec **Račun**: prispevek
   vnosa k mojemu stanju (+ meni dolgujejo, − dolgujem; vsota zelena/rdeča), spodaj dvojna črta
   in vsota „Skupaj“. Na `/avti` se ne kaže (samo domača stran). Samo na domači
   strani (`names` prop, imena članov, mama na koncu) gumb **Dodaj
   strošek** → `ExpenseDialog`: kaj, znesek, Kdo je plačal, Kdo dolguje
   (lahko več), Koliko dolguje: Pol/Enako (znesek / (dolžniki + 1 + še oseb
   izven Kvita), števec − N + pod gumbi, v razlogih „+N izven Kvita“), Cel
   znesek (/ dolžniki), Znesek (vsak). Klik na strošek v razlogih ga uredi
   ali izbriše (urejanje: en dolžnik). Desno od njega (50/50, samo z
   `trip` prop) **Potni strošek** → `TripDialog`: avto (uporabnik =
   `kvit_cars.driver`), kdo je vozil, km (pod poljem znane relacije
   `kvit_routes`, npr. „Dom – Ljubljana · 60 km“ — klik vpiše km in
   opombo, ponoven klik odznači; „+ Dodaj relacijo“ = od, do, km, v tem
   načinu × izbriše relacijo), poraba (iz avta), cena goriva
   (`getFuelPrices`, `src/lib/data/fuel.ts`: mediana NMB-95/dizel z
   goriva.si okoli Ljubljane, 1 h predpomnjeno, sicer zadnja uporabljena cena),
   `tripCost` (`cars.ts`). Vnese voznik ali uporabnik, druga stran potrdi
   (zelena prošnja Potrdi/Zavrni, rumena „čaka na potrditev“ Uredi/Prekliči —
   `balance.trips`, `mine` = `created_by`). Potrjen gre med razloge
   (`CarReason.trip`) in se poravna s Poravnaj. Ko mama dolguje sinu, je
   izbira **Odbij od dolga** — ob potrditvi postane potrjeno odplačilo
   sinovega Skupnega dolga in ne pride pod Aktualno.
2. **Lajf** — stanje tekočega meseca (Za doplačilo / Dobropis / Kvit,
   razčlenitev) → `/lajf`.
3. **Skupni dolg** — samo glava („Dolg do mame“, puščica) kot povezava na
   `/dolg`; zneskov na domači strani ni. Na `/dolg` so zamegljeni, dokler ne
   klikneš nanje (`DebtView`: cela kartica dolga je `Reveal`, gumba svinčnik in
   Odplačilo kličeta `stopPropagation`; „Skupaj še“).

Mama vidi `MamaDashboard`: **Aktualno** (`CarBalance` iz maminega pogleda,
z obema gumboma), **Za potrditev** (prošnje „Nejc pravi, da ti je plačal
270 € za stroške novembra“ in „Žiga pravi, da ti je odplačal 200 € od dolga
…“ (`debtRequests`, `0014`) → Potrdi / Zavrni), **Ta mesec** (stanje obeh
sinov: Plačano / Čaka na tvojo potrditev / Še ni plačal · X €), **Skupni dolg**
obeh sinov s skupno vsoto.

### Poravnava skupnih stroškov avtov (`CarBalance`, `0008`)

`getCarBalance(supabase, myName)` vrne `owed` (po parih, brez vnosov v
čakajočih poravnavah), `reasons` (vnosi avtov in skupni stroški `0012`, vsak
z `debts`), `pending`. `record_ids` vsebuje id-je iz obeh tabel;
`markSettled` označi obe. Dolžnik klikne „Poravnaj“ →
`settleCarsAction` zapiše `pending` vrstico na upnika, samo z vnosi tega para
(dolgov drugih do dolžnika se ne dotakne); dolžnik vidi
rumeno „Plačal si Nejcu … — čaka na potrditev“ (Prekliči), upnik zeleno
„Žiga pravi, da ti je plačal …“ (Potrdi / Zavrni). `confirmCarSettlementAction`
(samo `to_name`) označi te vnose `settled`. Če „Poravnaj“ klikne upnik, se
poravna takoj. Prikazano samo na domači strani (na `/avti` ne).

**Zapiši plačilo** (`0027`, `recordPaymentAction`): delno ali celo plačilo
med parom, shranjeno kot `kvit_shared_expenses` s `payment = true`
(`paid_by` je plačal `owed_by` `share`). Zapiše plačnik → `pending`, prejemnik
potrdi/zavrne (`confirmPaymentAction` / `rejectPaymentAction`, plačnik
prekliče = izbris); zapiše prejemnik → `confirmed`. Samo `confirmed` šteje v
`getCarBalance` (`payments` = čakajoča). `closeIfCovered`: potrjeno
plačilo, ki pokrije ves plačnikov dolg do prejemnika, zapre vse odprte
postavke para — poravnava `confirmed` z `payment_id` (v zgodovini glava
skupka), preplačilo ostane odprto kot plačilo „Preplačilo“. Delno plačilo
ostane odprta postavka.

### `/lajf` — mesečni obračun (`MonthView`)

`?oseba=<user_id>&mesec=YYYY-MM`, privzeto jaz in tekoči mesec (mama privzeto
prvega sina, samo branje). Zamenjava osebe (zavihki sinov, „(jaz)“ prvi; tudi
sin vidi bratov mesec, samo branje), ‹ › med meseci. Vrstni red: pod gumbom
„Vnesi mesečne stroške“ zložen gumb **Stroški gospodinjstva** (razčlenitev
meseca in graf, v glavi delež na osebo), mesec, pod njim zavihka sinov, kartica „Za
doplačilo“ / „Dobropis“ / „Kvit“ z razčlenitvijo („Stroški gospodinjstva (÷ 3)“,
ni ročno nastavljivo) in v njej poravnava (z mamo glavni gumb „Plačal sem mami
X €“), hitra gumba **+ Nakup** / **+ Plačilo mami**, opomba meseca, vnosi.
Plavajoči **+** in
hitra gumba → `EntryDialog` (`defaultKind`; znesek, vrsta, opis s predlogi,
dokazilo, dan, **slika računa**). Klik na vnos ga uredi ali izbriše.

**Slika računa** (`0011`): „Slikaj račun“ → `uploadReceipt`
(`src/lib/kvit/car-photo.ts`, pomanjša na 2000 px) naloži takoj ob izbiri iz
brskalnika, vnos shrani samo pot (`saveEntryAction` preveri predpono
`<household>/<user>/`, ob zamenjavi/brisanju izbriše staro datoteko; zaprt
obrazec brez shranjevanja pobriše naložene). Dokazilo se samo nastavi na
„Račun“. Stran naredi začasne povezave (1 h) za vnose meseca → sličica desno
v vrstici, klik odpre račun v `Modal`.

**Poravnaj mesec:** brez mame v gospodinjstvu zapiše plačilo ostanka
(„Poravnava“) in `settled = true`. **Z mamo** samo zapiše
`settle_requested_at` + `settle_amount` → rumeno „Plačilo mami … čaka na
mamino potrditev“ (Prekliči = `unsettleMonthAction`); mama potrdi
(`confirmMonthAction` → RPC `kvit_confirm_month`: zapiše plačilo, `settled`)
ali zavrne (`kvit_reject_month`).

### `/lajf/stroski` — vnos mesečnih stroškov

Gumb **Vnesi mesečne stroške** na vrhu `/lajf` (namesto prejšnjih zavihkov;
stari `/lajf?zavihek=…` preusmeri sem). Privzeto en mesec (`?mesec=`, ‹ ›,
ne v prihodnost): Skupaj / Na osebo, „Manjka še: …“, nato vse vrste v enem
seznamu (`MonthCosts`): Telekom, Elektrika, Komunala, Hrana (tekoči mesec živo
iz Cekarja, samo branje) s poljem za znesek (shrani ob zapustitvi, namig
„prejšnji mesec X €“, pika = še ni vpisano) in računom (`CostRow`/`Row` iz
`CostMonths.tsx`); Ogrevanje in RTV samo prikazana, Ostalo s „+ Dodaj“.
Klik na ime vrste → `?kategorija=<vrsta>`: zadnjih 12 mesecev (`CostMonths`),
`ogrevanje` = polnitve (`HeatingPeriods`). `signCostReceipts` je v
`src/lib/data/cost-receipts.ts`.

### `/dolg` — Skupni dolg (`DebtView`)

Sin vidi samo svoj dolg (brez zavihkov oseb, `?oseba=` tujega sina se
prezre). Mama vidi oba sinova (`?oseba=`, privzeto prvi sin, samo branje),
sama je izključena iz seznama. Kartica na
dolg (preostanek = `amount − Σ potrjenih odplačil`, napredek, odplačila z oznako
„čaka na potrditev“ / „zavrnjeno“, `pending` = vsota čakajočih), „+ Odplačilo“
(znesek, datum, opomba), svinčnik za urejanje/brisanje, „Vpiši dolg“
(privzeto ime „Skupni dolg“). Z mesečnim obračunom ni povezan.

### `/avti` — avti (`CarsView`)

Pod zavihki avtov **kalkulator goriva** (`FuelCalculator`, zložljiv, nič ne shrani): koliko litrov dotankati v izposojenem avtu (izbran zavihek) = km × povprečna poraba / 100, poraba iz avta, cena `getFuelPrices` (goriva.si), vse ročno popravljivo; prikaže litre in ≈ €.

`?avto=<id>&zapis=<id>` (`zapis` takoj odpre obrazec vnosa — povezava „Uredi
na Avtih“ v razlogih na domači strani; ob zaprtju se odstrani). Zavihki avtov se menjajo **na odjemalcu** (`selectCar` +
`history.replaceState`), ne z navigacijo — sicer strežnik naredi nove
podpisane povezave do slik in slika ob menjavi poskoči; slike ostalih avtov
se naložijo vnaprej (skrit `<img>`), `CarPhoto` ima `key={car.id}`.

Na avto (razdelki zložljivi, `Section`, **privzeto zaprti**; odprti so v piškotku
`kvit-avti-odprto`, bere ga strežnik — brez utripa): **Pregledi in roki**
(poteklo / še N dni ≤ 30 / velja), **Redni servisi** (naslednji servis v km),
**Vzdrževanje in popravila** („+ Dodaj“), **Podatki o vozilu**, **Stroški po letih** (vsota cen po letu, ločeno
servisi/popravila). Servis in
popravilo imata Plačal (Žiga / Nejc / Mama) in Poravnano. Nov avto
(`saveCarAction`) dobi 4 privzete roke (tehnični, registracija, zavarovanje, vinjeta) in „Velikost gum“.

Glava avta: slika (`0005`, kamera → `uploadCarPhoto` 1400 px →
`setCarPhotoAction`) ali logotip znamke (`CarLogo`, SVG, po imenu: Passat →
VW, Berlingo → Citroën, Megane → Renault). `CarPhoto` 128×80,
`object-contain object-bottom`, `transform: translateY(offset%) scale(zoom)`
z izhodiščem `50% 35%`; v „Uredi avto“ še Uporablja / Gorivo / Poraba
(`0020`, za potni strošek); drsnika „Povečava slike“ in „Položaj slike“ v „Uredi
avto“. Trenutno: Passat zoom 1,35; Megane zoom 1,15, offset −10.

### Ostalo

- `/aktualno` — glava kartice Aktualno (domača stran in mamina plošča):
  zgodovina transakcij med mano in vsako drugo osebo (skupni stroški, vnosi
  skupnih avtov po deležu, potni stroški, plačila/poravnave), po mesecih,
  znesek iz mojega pogleda (+/−) in stanje (odprto / poravnano / čaka /
  zavrnjeno / od dolga). Zavihki `?oseba=` (Vsi / ime), `?n=` „Naloži več“ (+40).
  Potrjena poravnava je **zložljiv skupek** (`GroupRow`): glava = plačilo,
  odprto = vnosi istega para iz njenih `record_ids`, vsota in razlika po plačilu.
- `/zgodovina` — strežniška stran z zavihki `?zavihek=lajf|dolg|avti|aktualno`
  (**Aktualno** = isti pogled kot `/aktualno`, skupna komponenta
  `AktualnoHistory`, prop `base` določa pot povezav):
  **Lajf** (`?oseba=`, vsi meseci osebe z vsemi vnosi in stanjem ob koncu
  meseca), **Dolg** (vsa odplačila: sin samo svoja, mama obeh), **Avti**
  (vsi servisi/popravila vseh avtov po mesecih; meseci zložljivi z
  `<details>`, odprt najnovejši; prikazani zadnji 3, „Naloži več“ doda 3 prek
  `?mesecev=`). Oznake vrst vnosov so tam
  podvojene, ker je `KINDS` v `"use client"` modulu.
- `/nastavitve` `Settings` — gospodinjstvo, koda za
  povabilo, člani, tema, odjava.
- `Onboarding` — ustvari gospodinjstvo ali se pridruži s kodo; pri
  pridružitvi izbira „Kdo si?“ **Sin** / **Mama**. Layout ob vsakem
  uspešnem obisku (`RememberHousehold`) shrani v `localStorage`
  (`kvit-gospodinjstvo`) ime gospodinjstva, kodo, ime in vlogo → Onboarding
  pokaže gumb **„Nadaljuj v <gospodinjstvo>“** (`rejoinHouseholdAction`; RPC
  join je za obstoječega člana brez učinka, brez seje → `/login`). Članstvo se
  ne izgubi — Onboarding se pokaže pomotoma, ko `getClaims`/poizvedba za
  trenutek odpove (middleware ob začasni napaki spusti zahtevo naprej).

## Stanje podatkov (2026-11-06)

- Gospodinjstvo „Tomšetki“ (prej „Bitne“, preimenovano 2026-11-20): **Žiga** („Žiga Tomše“, sin), **Nejc** („Nejc
  Tomše“, sin) in **Mama** („Mama“, vloga `mama`). Nejc in mama sta bila
  vpisana prek SQL 2026-11-06.
- Meseci do vključno oktobra 2026 so poravnani izven aplikacije; **november
  2026 je prvi mesec** (brez prenosa); prvotno s fiksnimi 350 €, od 2026-11-19
s tretjino stroškov gospodinjstva. Prazne vrstice za
  september/oktober so bile izbrisane.
- Skupni dolg: Žiga 6.941 €, Nejc 8.172 € (oba „Skupni dolg“, brez odplačil).
- Avti uvoženi iz Excela. Servisna vrstica Megane v Excelu je enaka kot pri
  Passatu (isti datum in km) — uvožena kot je.
- Odprt skupni strošek: Zimske Gume, Berlingo, 365 €, plačal Nejc → Žiga
  dolguje Nejcu 182,50 €.

## Pasti

- **PWA / middleware:** `src/proxy.ts` matcher **mora** izključevati statične
  `.js` (`sw.js`, `install-promo.js`). `public/sw.js` je network-first; ob
  spremembi te datoteke povečaj `VERZIJA`.
- **Push na GitHub:** velik commit (~30 datotek, 3000 vrstic) je GitHub večkrat
  zavrnil z `! [remote rejected] … (fatal error in commit_refs_rules)` (tudi na
  novo vejo, brez izpada na githubstatus). Isti spremembe v manjših commitih so
  šle skozi — commitaj in pushaj sproti v manjših kosih.
- **Popravki prek `node -e` v bashu:** poševnice se izgubijo (`/\s+/` je
  postal `/s+/` → ime „Žiga Tom“). Za popravke z regexi ali vzvratnimi
  poševnicami uporabi Edit ali skripto, zapisano z Write. Datoteke so CRLF —
  skripte naj normalizirajo `\r\n`.
- **Podpisane povezave** (`createSignedUrls`) so ob vsakem upodabljanju nove,
  zato jih brskalnik ne predpomni; izogibaj se nepotrebnim navigacijam.
- Ne kliči `setState` v `useEffect` (lint `react-hooks/set-state-in-effect`) —
  za sinhronizacijo s propom uporabi vzorec „prejšnja vrednost v stanju“.
