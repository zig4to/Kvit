"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Button from "@/components/ui/Button";
import { IconCar, IconCheck, IconChevronDown, IconHandCoins, IconPlus } from "@/components/ui/icons";
import ExpenseDialog from "@/components/kvit/ExpenseDialog";
import PaymentDialog from "@/components/kvit/PaymentDialog";
import TripDialog, { type TripCar, type TripRoute } from "@/components/kvit/TripDialog";
import { toast } from "@/components/ui/Toaster";
import {
  confirmCarSettlementAction,
  confirmPaymentAction,
  confirmTripAction,
  deleteSharedExpenseAction,
  deleteTripAction,
  rejectCarSettlementAction,
  rejectPaymentAction,
  rejectTripAction,
  settleCarsAction,
  type KvitResult,
} from "@/actions/kvit";
import { dative } from "@/lib/kvit/cars";
import { formatEur, kmText } from "@/lib/kvit/text";
import type { CarBalance as Balance, CarReason } from "@/lib/data/kvit";
import type { FuelPrices } from "@/lib/data/fuel";
import type { KvitSharedExpense, KvitTrip } from "@/lib/types/database.types";

// Kdo komu dolguje za skupne avte in stroške — iz pogleda prijavljenega člana.
// part: "requests" = samo pas „Za potrditev“ (prošnje, ki čakajo name: potni
// stroški, poravnave in plačila drugih) — na domači strani nad kartico;
// "main" = vsebina kartice Aktualno (moje čakajoče, ena vrstica na osebo z
// Računom, Poravnaj in Zapiši plačilo, gumba za dodajanje); "all" = oboje (mama).
export default function CarBalance({
  balance,
  names,
  trip,
  part = "all",
}: {
  balance: Balance;
  /** Imena članov — z njimi se pokaže „Dodaj strošek“ in urejanje stroškov. */
  names?: string[];
  /** Podatki za „Potni strošek“ (samo domača stran). */
  trip?: { cars: TripCar[]; fuelPrices: FuelPrices; roles: Record<string, "sin" | "mama">; routes: TripRoute[] };
  part?: "requests" | "main" | "all";
}) {
  const router = useRouter();
  const { myName, owed, reasons, pending, trips, payments } = balance;
  // Dialog potnega stroška: null = zaprt, "nov" = dodaj, sicer urejanje (čaka).
  const [tripEdit, setTripEdit] = useState<KvitTrip | "nov" | null>(null);
  // Poravnava s kom (ime) čaka na potrditev v vrstici te osebe.
  const [confirm, setConfirm] = useState<string | null>(null);
  // Zapiši plačilo: s kom (ime) ali zaprto.
  const [payWith, setPayWith] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  // Dialog skupnega stroška: null = zaprt, "nov" = dodaj, sicer urejanje.
  const [expense, setExpense] = useState<KvitSharedExpense | "nov" | null>(null);
  const onEdit = names ? (e: KvitSharedExpense) => setExpense(e) : undefined;

  // Bratova poravnava/potrditev se pokaže takoj.
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300);
    };
    const channel = supabase
      .channel(`kvit-car-balance-${part}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_car_settlements" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_car_records" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_shared_expenses" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_trips" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [router, part]);

  const run = (fn: () => Promise<KvitResult>, ok?: string) =>
    startTransition(async () => {
      setError(null);
      const res = await fn();
      if (res.error) setError(res.error);
      else if (ok) toast(ok);
      setConfirm(null);
    });

  // Samo moji dolgovi: vsaka druga oseba posebej (stroški med drugima dvema se ne kažejo).
  const people = owed
    .filter((o) => o.from === myName || o.to === myName)
    .map((o) => (o.to === myName ? { name: o.from, amount: o.amount, owesMe: true } : { name: o.to, amount: o.amount, owesMe: false }));
  const pairReasons = (other: string) => reasons.filter((r) => r.debts.some((d) => isPair(d, myName, other)));
  const payPerson = people.find((p) => p.name === payWith);

  const settle = (other: string, owesMe: boolean, amount: number) =>
    confirm === other ? (
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 text-sm">
        <span className="mr-auto">
          {owesMe
            ? `Si dobil ${formatEur(amount)} od ${other === "Mama" ? "mame" : /a$/.test(other) ? other.replace(/a$/, "e") : other + "a"}? Vnosi se označijo kot poravnani.`
            : `Si plačal ${dative(other)} ${formatEur(amount)}? ${other} mora plačilo še potrditi.`}
        </span>
        <Button variant="secondary" onClick={() => setConfirm(null)}>
          Prekliči
        </Button>
        <Button disabled={busy} onClick={() => run(() => settleCarsAction(other), owesMe ? "Poravnano" : `Plačilo poslano ${dative(other)} v potrditev`)}>
          {owesMe ? "Poravnaj" : "Da, plačal sem"}
        </Button>
      </div>
    ) : (
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" className="w-full" onClick={() => setPayWith(other)}>
          <IconHandCoins /> Zapiši plačilo
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => setConfirm(other)}>
          <IconCheck /> Poravnaj vse
        </Button>
      </div>
    );

  // Ena vrstica na osebo („Nejc ti dolguje X €“ · N postavk), odpre se njen račun, Zapiši plačilo in Poravnaj.
  const personRows = people.map((p) => {
    const list = pairReasons(p.name);
    return (
      <details key={p.name} className="group rounded-lg border border-gray-100 px-3 py-2.5 dark:border-gray-800">
        <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="text-base">
              {p.owesMe ? (
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {p.name} ti dolguje <span className="font-bold tabular-nums">{formatEur(p.amount)}</span>
                </span>
              ) : (
                <>
                  {dative(p.name)} dolguješ{" "}
                  <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">{formatEur(p.amount)}</span>
                </>
              )}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {openItems(list.length)}
            </p>
          </div>
          <IconChevronDown
            aria-label="Račun"
            className="h-5 w-5 flex-shrink-0 text-gray-400 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="mt-2 mb-1 border-t border-black/5 pt-2 dark:border-white/10">
          <ReasonList reasons={list} myName={myName} other={p.name} className="" onEdit={onEdit} />
          {settle(p.name, p.owesMe, p.amount)}
        </div>
      </details>
    );
  });

  const addButton = names && (
    <>
      <div className={trip ? "grid grid-cols-2 gap-2" : ""}>
        <Button variant="secondary" className="w-full" onClick={() => setExpense("nov")}>
          <IconPlus /> Strošek
        </Button>
        {trip && (
          <Button variant="secondary" className="w-full" onClick={() => setTripEdit("nov")}>
            <IconCar /> Potni strošek
          </Button>
        )}
      </div>
      {trip && (
        <TripDialog
          open={tripEdit !== null}
          onClose={() => setTripEdit(null)}
          trip={tripEdit === "nov" ? undefined : (tripEdit ?? undefined)}
          myName={myName}
          names={names}
          roles={trip.roles}
          cars={trip.cars}
          fuelPrices={trip.fuelPrices}
          routes={trip.routes}
        />
      )}
      <ExpenseDialog
        open={expense !== null}
        onClose={() => setExpense(null)}
        expense={expense === "nov" ? undefined : (expense ?? undefined)}
        myName={myName}
        names={names}
      />
    </>
  );

  const calc = (t: KvitTrip) => (
    <>
      {kmText(t.km)} km × {String(t.consumption).replace(".", ",")} l/100 km × {String(t.fuel_price).replace(".", ",")} €/l
      {t.from_debt && " · odbije se od dolga"}
      {t.note && ` · ${t.note}`}
    </>
  );

  // ——— Prošnje, ki čakajo name (pas „Za potrditev“) ———
  const requests = [
    ...trips
      .filter((t) => !t.mine)
      .map((t) => {
        const other = t.driver_name === myName ? t.to_name : t.driver_name;
        return (
          <Request
            key={t.id}
            title={
              <>
                <b>{other}</b> · potni strošek {t.car}, vozil{t.driver_name === myName ? " si ti" : ` ${t.driver_name}`}
              </>
            }
            sub={calc(t)}
            amount={t.amount}
            busy={busy}
            onReject={() => run(() => rejectTripAction(t.id), "Potni strošek zavrnjen")}
            onConfirm={() => run(() => confirmTripAction(t.id), "Potni strošek potrjen")}
          />
        );
      }),
    ...pending
      .filter((p) => p.to_name === myName)
      .map((p) => (
        <Request
          key={p.id}
          title={
            <>
              <b>{p.from_name}</b> pravi, da ti je poravnal vse
            </>
          }
          sub={<Reasons reasons={p.reasons} myName={myName} other={p.from_name} collapsible />}
          amount={p.amount}
          busy={busy}
          onReject={() => run(() => rejectCarSettlementAction(p.id), "Poravnava zavrnjena")}
          onConfirm={() => run(() => confirmCarSettlementAction(p.id), "Poravnava potrjena")}
        />
      )),
    ...payments
      .filter((p) => !p.mine && p.owed_by === myName)
      .map((p) => (
        <Request
          key={p.id}
          title={
            <>
              <b>{p.paid_by}</b> pravi, da ti je plačal
            </>
          }
          sub={`${fmtDay(p.day)}${p.label !== "Plačilo" ? ` · ${p.label}` : ""}`}
          amount={p.amount}
          busy={busy}
          onReject={() => run(() => rejectPaymentAction(p.id), "Plačilo zavrnjeno")}
          onConfirm={() => run(() => confirmPaymentAction(p.id), "Plačilo potrjeno")}
        />
      )),
  ];

  const band =
    requests.length > 0 ? (
      <section className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
        <p className="text-xs font-bold tracking-wide text-amber-800 dark:text-amber-300">ZA POTRDITEV · {requests.length}</p>
        <div className="divide-y divide-amber-200 dark:divide-amber-900">{requests}</div>
        {part === "requests" && error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </section>
    ) : null;
  if (part === "requests") return band;

  // ——— Moje, ki čakajo na drugo stran ———
  const waiting = [
    ...trips
      .filter((t) => t.mine)
      .map((t) => {
        const other = t.driver_name === myName ? t.to_name : t.driver_name;
        return (
          <Waiting key={t.id} text={<>Potni strošek {t.car} · {kmText(t.km)} km — <b className="tabular-nums">{formatEur(t.amount)}</b> čaka, da ga {other} potrdi.</>}>
            {trip && names && (
              <Button variant="secondary" disabled={busy} onClick={() => setTripEdit(t)}>
                Uredi
              </Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => run(() => deleteTripAction(t.id), "Potni strošek preklican")}>
              Prekliči
            </Button>
          </Waiting>
        );
      }),
    ...pending
      .filter((p) => p.from_name === myName)
      .map((p) => (
        <Waiting key={p.id} text={<>Plačal si {dative(p.to_name)} <b className="tabular-nums">{formatEur(p.amount)}</b> — čaka, da {p.to_name} potrdi.</>}>
          <Button variant="secondary" disabled={busy} onClick={() => run(() => rejectCarSettlementAction(p.id), "Poravnava preklicana")}>
            Prekliči
          </Button>
        </Waiting>
      )),
    ...payments
      .filter((p) => p.mine)
      .map((p) => (
        <Waiting key={p.id} text={<>Plačilo {dative(p.owed_by)} <b className="tabular-nums">{formatEur(p.amount)}</b> ({fmtDay(p.day)}) čaka, da {p.owed_by} potrdi.</>}>
          <Button variant="secondary" disabled={busy} onClick={() => run(() => deleteSharedExpenseAction(p.id), "Plačilo preklicano")}>
            Prekliči
          </Button>
        </Waiting>
      )),
  ];

  const payDialog = payPerson && (
    <PaymentDialog
      open
      onClose={() => setPayWith(null)}
      myName={myName}
      other={payPerson.name}
      debt={{ amount: payPerson.amount, owesMe: payPerson.owesMe }}
      count={pairReasons(payPerson.name).length}
    />
  );

  return (
    <div className="space-y-3">
      {part === "all" && band}
      {waiting}
      {people.length === 0 && waiting.length === 0 ? (
        <p className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
          <IconCheck className="h-4 w-4" /> Vse poravnano
        </p>
      ) : (
        personRows.length > 0 && <div className="space-y-2">{personRows}</div>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {addButton}
      {payDialog}
    </div>
  );
}

// Prošnja v pasu „Za potrditev“: kdo in kaj, znesek, Zavrni / Potrdi.
function Request({
  title,
  sub,
  amount,
  busy,
  onReject,
  onConfirm,
}: {
  title: React.ReactNode;
  sub: React.ReactNode;
  amount: number;
  busy: boolean;
  onReject: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="space-y-2 py-2 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 text-sm text-gray-800 dark:text-gray-200">
          <p>{title}</p>
          <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{sub}</div>
        </div>
        <b className="shrink-0 text-base tabular-nums">{formatEur(amount)}</b>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={busy} onClick={onReject}>
          Zavrni
        </Button>
        <Button disabled={busy} onClick={onConfirm}>
          <IconCheck /> Potrdi
        </Button>
      </div>
    </div>
  );
}

// Moje, ki čaka na drugo stran (rumeno), z gumbi Uredi / Prekliči.
function Waiting({ text, children }: { text: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
      <p className="text-sm text-amber-900 dark:text-amber-200">{text}</p>
      <div className="mt-2 flex justify-end gap-2">{children}</div>
    </div>
  );
}

// 1 odprta postavka, 2 odprti postavki, 3 odprte postavke, 5 odprtih postavk.
const openItems = (n: number) => {
  const m = n % 100;
  return m === 1 ? `${n} odprta postavka` : m === 2 ? `${n} odprti postavki` : m === 3 || m === 4 ? `${n} odprte postavke` : `${n} odprtih postavk`;
};

const fmtDay = (d: string) => {
  const [, m, day] = d.split("-");
  return `${Number(day)}. ${Number(m)}.`;
};

function Reasons({
  reasons,
  myName,
  other,
  collapsible,
  onEdit,
}: {
  reasons: CarReason[];
  myName: string;
  other: string;
  collapsible: boolean;
  onEdit?: (e: KvitSharedExpense) => void;
}) {
  if (reasons.length === 0) return null;
  if (collapsible) {
    return (
      <Details count={reasons.length}>
        <ReasonList reasons={reasons} myName={myName} other={other} className="" />
      </Details>
    );
  }
  return (
    <ReasonList
      reasons={reasons}
      myName={myName}
      other={other}
      onEdit={onEdit}
      className="mt-2 border-t border-black/5 pt-2 dark:border-white/10"
    />
  );
}

// Vse pod črto (razlogi, gumb Poravnaj) zloženo; odpre se s klikom.
function Details({ count, children }: { count: number; children: React.ReactNode }) {
  return (
    <details className="group mt-2 border-t border-black/5 pt-2 dark:border-white/10">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 [&::-webkit-details-marker]:hidden">
        <IconChevronDown className="h-4 w-4 -rotate-90 transition-transform group-open:rotate-0" />
        Podrobnosti{count > 0 && ` (${count})`}
      </summary>
      <div className="mt-1.5">{children}</div>
    </details>
  );
}

// Klik na skupni strošek (z onEdit) ga odpre za urejanje; vnosi avtov se urejajo na /avti.
// Desno stolpec „Račun“: koliko vnos prispeva k mojemu stanju (+ meni dolgujejo,
// − dolgujem), spodaj dvojna črta in vsota (zeleno = na boljšem, rdeče = dolgujem).
function ReasonList({
  reasons,
  myName,
  other,
  className,
  onEdit,
}: {
  reasons: CarReason[];
  myName: string;
  /** Samo dolgovi med mano in to osebo. */
  other: string;
  className: string;
  onEdit?: (e: KvitSharedExpense) => void;
}) {
  const me = (n: string) => (n === myName ? "ti" : n);
  const mine = (x: CarReason) =>
    round2(
      x.debts
        .filter((d) => isPair(d, myName, other))
        .reduce((a, d) => a + (d.to === myName ? d.amount : -d.amount), 0)
    );
  const sum = round2(reasons.reduce((a, x) => a + mine(x), 0));
  const col = "w-20 flex-shrink-0 text-right tabular-nums";
  return (
    <div className={`text-sm text-gray-600 dark:text-gray-400 ${className}`}>
      <div className="flex justify-end text-xs font-medium text-gray-400 dark:text-gray-500">
        <span className={col}>Račun</span>
      </div>
      <ul className="space-y-0.5">
        {reasons.map((x) => {
          const exp = x.expense;
          return (
            <li key={x.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden">
                  <IconChevronDown className="h-4 w-4 flex-shrink-0 -rotate-90 transition-transform group-open:rotate-0" />
                  <span className="min-w-0 flex-1 truncate" title={x.text}>{x.text}</span>
                  <span className={`${col} font-medium text-gray-800 dark:text-gray-200`}>{signed(mine(x))}</span>
                </summary>
                <div className="mb-1 ml-5 text-xs text-gray-500 dark:text-gray-400">
                  {x.payment ? (
                    <p>
                      Plačilo · plačal {me(x.paidBy)} → {me(x.owedBy ?? "")} {formatEur(x.price)}
                    </p>
                  ) : x.trip ? (
                    <p>
                      {x.car} · vozil {me(x.trip.driver_name)} · {kmText(x.trip.km)} km ×{" "}
                      {String(x.trip.consumption).replace(".", ",")} l/100 km ×{" "}
                      {String(x.trip.fuel_price).replace(".", ",")} €/l = {formatEur(x.price)}
                      {x.trip.note && ` · ${x.trip.note}`}
                    </p>
                  ) : (
                    <>
                      <p>
                        {x.car && `${x.car} · `}
                        Cela cena {formatEur(x.price)} · plačal {me(x.paidBy)}
                        {!!exp?.extra_people && ` · +${exp.extra_people} izven Kvita`}
                      </p>
                      <p>
                        Delež: {x.owedBy ? `${me(x.owedBy)} ${formatEur(x.share)}` : `pol ${formatEur(x.share)}`}
                      </p>
                    </>
                  )}
                  {exp && !x.payment && onEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(exp)}
                      className="mt-0.5 font-medium text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Uredi
                    </button>
                  )}
                  {x.carId && onEdit && (
                    <Link
                      href={`/avti?avto=${x.carId}&zapis=${x.id}`}
                      className="mt-0.5 inline-block font-medium text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Uredi na Avtih
                    </Link>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex justify-end gap-2">
        <span className="text-gray-400 dark:text-gray-500">Skupaj</span>
        <span
          className={`${col} border-t-[3px] border-double border-gray-400 pt-0.5 font-bold dark:border-gray-500 ${
            sum > 0 ? "text-emerald-600 dark:text-emerald-400" : sum < 0 ? "text-rose-600 dark:text-rose-400" : ""
          }`}
        >
          {signed(sum)}
        </span>
      </div>
    </div>
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;
// Dolg med a in b (v katerikoli smeri).
const isPair = (d: { from: string; to: string }, a: string, b: string) =>
  (d.from === a && d.to === b) || (d.from === b && d.to === a);
const NUM = new Intl.NumberFormat("sl-SI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// 182,50 / −15,00 (brez €, da je stolpec ozek)
const signed = (n: number) => (n < 0 ? `−${NUM.format(-n)}` : n > 0 ? `+${NUM.format(n)}` : NUM.format(n));
