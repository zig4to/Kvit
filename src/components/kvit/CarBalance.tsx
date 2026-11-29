"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Button from "@/components/ui/Button";
import { IconCar, IconCheck, IconChevronDown, IconPlus } from "@/components/ui/icons";
import ExpenseDialog from "@/components/kvit/ExpenseDialog";
import TripDialog, { type TripCar, type TripRoute } from "@/components/kvit/TripDialog";
import {
  confirmCarSettlementAction,
  confirmTripAction,
  deleteTripAction,
  rejectCarSettlementAction,
  rejectTripAction,
  settleCarsAction,
  type KvitResult,
} from "@/actions/kvit";
import { dative } from "@/lib/kvit/cars";
import { formatEur, kmText } from "@/lib/kvit/text";
import type { CarBalance as Balance, CarReason } from "@/lib/data/kvit";
import type { FuelPrices } from "@/lib/data/fuel";
import type { KvitSharedExpense, KvitTrip } from "@/lib/types/database.types";

// Kdo komu dolguje za skupne avte — iz pogleda prijavljenega člana — s
// poravnavo s potrditvijo: dolžnik klikne „Poravnaj“ → plačilo čaka, upnik ga
// potrdi (vnosi postanejo poravnani) ali zavrne. Na domači strani (Aktualno)
// in na vrhu /avti (oboje z `collapsible`: razlogi in Poravnaj pod črto so zloženi).
export default function CarBalance({
  balance,
  collapsible = false,
  names,
  trip,
}: {
  balance: Balance;
  collapsible?: boolean;
  /** Imena članov — z njimi se pokaže „Dodaj strošek“ in urejanje stroškov. */
  names?: string[];
  /** Podatki za „Potni strošek“ (samo domača stran). */
  trip?: { cars: TripCar[]; fuelPrices: FuelPrices; roles: Record<string, "sin" | "mama">; routes: TripRoute[] };
}) {
  const router = useRouter();
  const { myName, owed, reasons, pending, trips } = balance;
  // Dialog potnega stroška: null = zaprt, "nov" = dodaj, sicer urejanje (čaka).
  const [tripEdit, setTripEdit] = useState<KvitTrip | "nov" | null>(null);
  // Poravnava s kom (ime) čaka na potrditev v vrstici te osebe.
  const [confirm, setConfirm] = useState<string | null>(null);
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
      .channel("kvit-car-balance")
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_car_settlements" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_car_records" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_shared_expenses" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kvit_trips" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [router]);

  const run = (fn: () => Promise<KvitResult>) =>
    startTransition(async () => {
      setError(null);
      const res = await fn();
      if (res.error) setError(res.error);
      setConfirm(null);
    });

  // Samo moji dolgovi: vsaka druga oseba posebej (stroški med drugima dvema se ne kažejo).
  const people = owed
    .filter((o) => o.from === myName || o.to === myName)
    .map((o) => (o.to === myName ? { name: o.from, amount: o.amount, owesMe: true } : { name: o.to, amount: o.amount, owesMe: false }));
  const pairReasons = (other: string) => reasons.filter((r) => r.debts.some((d) => isPair(d, myName, other)));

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
        <Button disabled={busy} onClick={() => run(() => settleCarsAction(other))}>
          {owesMe ? "Poravnaj" : "Da, plačal sem"}
        </Button>
      </div>
    ) : (
      <Button variant="secondary" className="mt-3 w-full" onClick={() => setConfirm(other)}>
        <IconCheck /> Poravnaj
      </Button>
    );

  // Ena vrstica na osebo („Nejc ti dolguje X €“), odpre se njen račun in Poravnaj.
  const personRows = people.map((p) => (
    <details key={p.name} className="group">
      <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <p className="min-w-0 flex-1 text-base">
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
        <IconChevronDown
          aria-label="Račun"
          className="h-5 w-5 flex-shrink-0 text-rose-500 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="mt-2 mb-1 border-t border-black/5 pt-2 dark:border-white/10">
        <ReasonList reasons={pairReasons(p.name)} myName={myName} other={p.name} className="" onEdit={onEdit} />
        {settle(p.name, p.owesMe, p.amount)}
      </div>
    </details>
  ));

  const addButton = names && (
    <>
      <div className={trip ? "grid grid-cols-2 gap-2" : ""}>
        <Button variant="secondary" className="w-full" onClick={() => setExpense("nov")}>
          <IconPlus /> Dodaj strošek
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

  // Potni stroški, ki čakajo: druga stran potrdi / zavrne; kdor je vnesel, uredi ali prekliče.
  const tripRequests = trips.map((t) => {
    const other = t.driver_name === myName ? t.to_name : t.driver_name;
    const what = (
      <>
        {t.car} · vozil{t.driver_name === myName ? " si ti" : ` ${t.driver_name}`} · {kmText(t.km)} km —{" "}
        <span className="font-bold tabular-nums">{formatEur(t.amount)}</span>
        {t.from_debt && " · odbije se od dolga"}
      </>
    );
    const calc = (
      <p className="mt-0.5 text-xs opacity-80">
        {kmText(t.km)} km × {String(t.consumption).replace(".", ",")} l/100 km ×{" "}
        {String(t.fuel_price).replace(".", ",")} €/l{t.note && ` · ${t.note}`}
      </p>
    );
    return t.mine ? (
      <div key={t.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
        <p className="text-sm text-amber-900 dark:text-amber-200">
          Potni strošek: {what} — čaka na potrditev ({other}).
        </p>
        <div className="text-amber-900 dark:text-amber-200">{calc}</div>
        <div className="mt-2 flex justify-end gap-2">
          {trip && names && (
            <Button variant="secondary" disabled={busy} onClick={() => setTripEdit(t)}>
              Uredi
            </Button>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => run(() => deleteTripAction(t.id))}>
            Prekliči
          </Button>
        </div>
      </div>
    ) : (
      <div key={t.id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
        <p className="text-sm text-emerald-900 dark:text-emerald-200">
          <span className="font-semibold">{other}</span> prosi za potrditev potnega stroška: {what}.
        </p>
        <div className="text-emerald-900 dark:text-emerald-200">{calc}</div>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => run(() => rejectTripAction(t.id))}>
            Zavrni
          </Button>
          <Button disabled={busy} onClick={() => run(() => confirmTripAction(t.id))}>
            <IconCheck /> Potrdi
          </Button>
        </div>
      </div>
    );
  });

  const myPending = pending.filter((p) => p.from_name === myName || p.to_name === myName);
  if (people.length === 0 && myPending.length === 0) {
    return (
      <div className="space-y-3">
        {tripRequests}
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <p className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
          <IconCheck className="h-4 w-4" /> Vse poravnano
        </p>
        {addButton}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {tripRequests}
      {myPending.map((p) =>
        p.to_name === myName ? (
          <div key={p.id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
            <p className="text-sm text-emerald-900 dark:text-emerald-200">
              <span className="font-semibold">{p.from_name}</span> pravi, da ti je plačal{" "}
              <span className="font-bold tabular-nums">{formatEur(p.amount)}</span>.
            </p>
            <Reasons reasons={p.reasons} myName={myName} other={p.from_name} collapsible={collapsible} />
            <div className="mt-2 flex justify-end gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => run(() => rejectCarSettlementAction(p.id))}>
                Zavrni
              </Button>
              <Button disabled={busy} onClick={() => run(() => confirmCarSettlementAction(p.id))}>
                <IconCheck /> Potrdi
              </Button>
            </div>
          </div>
        ) : p.from_name === myName ? (
          <div key={p.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
            <p className="text-sm text-amber-900 dark:text-amber-200">
              Plačal si {dative(p.to_name)} <span className="font-bold tabular-nums">{formatEur(p.amount)}</span> —{" "}
              čaka na potrditev ({p.to_name}).
            </p>
            <Reasons reasons={p.reasons} myName={myName} other={p.to_name} collapsible={collapsible} />
            <div className="mt-2 flex justify-end">
              <Button variant="secondary" disabled={busy} onClick={() => run(() => rejectCarSettlementAction(p.id))}>
                Prekliči
              </Button>
            </div>
          </div>
        ) : null
      )}

      {personRows.length > 0 && <div className="space-y-2">{personRows}</div>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {addButton}
    </div>
  );
}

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
                  {x.trip ? (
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
                  {exp && onEdit && (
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
