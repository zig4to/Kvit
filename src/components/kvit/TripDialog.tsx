"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/ui/Modal";
import { Field, Input } from "@/components/ui/Input";
import { FormButtons, useSubmit } from "@/components/kvit/FormParts";
import { Segmented } from "@/components/kvit/EntryDialog";
import { deleteRouteAction, deleteTripAction, saveRouteAction, saveTripAction } from "@/actions/kvit";
import { todayIso } from "@/lib/kvit/balance";
import { dative, tripCost } from "@/lib/kvit/cars";
import { formatEur, kmText } from "@/lib/kvit/text";
import type { FuelPrices } from "@/lib/data/fuel";
import type { FuelType, KvitTrip } from "@/lib/types/database.types";

export type TripCar = {
  id: string;
  name: string;
  driver: string | null; // uporabnik avta (plačuje gorivo)
  fuel: FuelType | null;
  consumption: number | null;
};

// Znana relacija (kvit_routes, 0024): klik vpiše kilometre (in opombo).
export type TripRoute = { id: string; label: string; km: number };

const dec = (n: number | null | undefined, digits: number) =>
  n == null ? "" : n.toFixed(digits).replace(/\.?0+$/, "").replace(".", ",");
const parse = (s: string) => {
  const n = Number(s.trim().replace(/\s/g, "").replace(",", "."));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : null;
};

// Potni strošek: kdo je vozil tuj avto, km × poraba × cena goriva → koliko
// dolguje uporabniku avta. Druga stran ga potrdi. Ko mama dolguje sinu, se
// lahko odbije od sinovega Skupnega dolga.
export default function TripDialog({
  open,
  onClose,
  trip,
  myName,
  names,
  roles,
  cars,
  fuelPrices,
  routes,
}: {
  open: boolean;
  onClose: () => void;
  trip?: KvitTrip;
  myName: string;
  names: string[];
  roles: Record<string, "sin" | "mama">;
  cars: TripCar[];
  fuelPrices: FuelPrices;
  routes: TripRoute[];
}) {
  return (
    <Modal open={open} onClose={onClose} title={trip ? "Uredi potni strošek" : "Potni strošek"}>
      {open && (
        <TripForm
          key={trip?.id ?? "nov"}
          onClose={onClose}
          trip={trip}
          myName={myName}
          names={names}
          roles={roles}
          cars={cars.filter((c) => c.driver)}
          fuelPrices={fuelPrices}
          routes={routes}
        />
      )}
    </Modal>
  );
}

function TripForm({
  onClose,
  trip,
  myName,
  names,
  roles,
  cars,
  fuelPrices,
  routes,
}: {
  onClose: () => void;
  trip?: KvitTrip;
  myName: string;
  names: string[];
  roles: Record<string, "sin" | "mama">;
  cars: TripCar[];
  fuelPrices: FuelPrices;
  routes: TripRoute[];
}) {
  // Privzeto: prvi avto, ki ni moj, vozil sem jaz.
  const [carId, setCarId] = useState(trip?.car_id ?? (cars.find((c) => c.driver !== myName) ?? cars[0])?.id ?? "");
  const car = cars.find((c) => c.id === carId);
  const owner = car?.driver ?? "";
  const priceFor = (c?: TripCar) => (c?.fuel ? fuelPrices[c.fuel] : null);
  const [driver, setDriver] = useState(trip?.driver_name ?? (myName !== owner ? myName : (names.find((n) => n !== owner) ?? "")));
  const [km, setKm] = useState(trip ? dec(trip.km, 1) : "");
  const [consumption, setConsumption] = useState(dec(trip?.consumption ?? car?.consumption, 1));
  const [price, setPrice] = useState(dec(trip?.fuel_price ?? priceFor(car)?.price, 3));
  const [day, setDay] = useState(trip?.day ?? todayIso());
  const [note, setNote] = useState(trip?.note ?? "");
  const [routeId, setRouteId] = useState<string | null>(null);
  const [fromDebt, setFromDebt] = useState(trip?.from_debt ?? false);
  const { error, setError, pending, run } = useSubmit(onClose);

  const chooseCar = (id: string) => {
    const c = cars.find((x) => x.id === id);
    setCarId(id);
    setConsumption(dec(c?.consumption, 1));
    setPrice(dec(priceFor(c)?.price, 3));
    if (c?.driver === driver) setDriver(c.driver === myName ? (names.find((n) => n !== myName) ?? "") : myName);
  };

  const kmN = parse(km);
  const consN = parse(consumption);
  const priceN = parse(price);
  const cost = kmN && consN && priceN ? tripCost(kmN, consN, priceN) : null;
  // Odbij od dolga: samo ko mama dolguje sinu.
  const canDebt = roles[driver] === "mama" && roles[owner] === "sin";
  const source = car?.fuel ? priceFor(car) : null;
  const drivers = names.filter((n) => n !== owner);

  const submit = () => {
    if (!car) return setError("Izberi avto.");
    if (!drivers.includes(driver)) return setError("Izberi, kdo je vozil.");
    if (!kmN) return setError("Vpiši prevožene kilometre.");
    if (!consN) return setError("Vpiši povprečno porabo.");
    if (!priceN) return setError("Vpiši ceno goriva.");
    run(() =>
      saveTripAction({
        id: trip?.id,
        carId: car.id,
        driver,
        km: kmN,
        consumption: consN,
        fuelPrice: priceN,
        day,
        note,
        fromDebt: canDebt && fromDebt,
      })
    );
  };

  if (cars.length === 0) {
    return (
      <p className="text-sm text-gray-600 dark:text-gray-400">
        Noben avto nima nastavljenega uporabnika. Nastavi ga na Avtih (Uredi avto → Uporablja).
      </p>
    );
  }

  const who = (x: string) => (x === myName ? "Ti" : x);
  const line =
    cost === null
      ? null
      : driver === myName
        ? `${dative(owner)} dolguješ ${formatEur(cost)}`
        : owner === myName
          ? `${driver} ti dolguje ${formatEur(cost)}`
          : `${driver} dolguje ${dative(owner)} ${formatEur(cost)}`;
  // Porabljeno gorivo = km × poraba / 100.
  const liters = kmN && consN ? Math.round(kmN * consN) / 100 : null;
  const fuelLine =
    liters === null
      ? null
      : `${driver === myName ? "Porabil si" : `${driver} je porabil${roles[driver] === "mama" ? "a" : ""}`} ${litersText(liters)} goriva`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-4"
    >
      <div>
        <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Kateri avto se je vozil?</p>
        <Segmented value={carId} options={cars.map((c) => ({ id: c.id, label: c.name }))} onChange={chooseCar} />
        {owner && (
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Uporablja {owner === myName ? "ti" : owner}
            {car?.fuel && ` · ${car.fuel}`}
          </p>
        )}
      </div>

      <div>
        <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Kdo je vozil</p>
        <Segmented value={driver} options={drivers.map((x) => ({ id: x, label: who(x) }))} onChange={setDriver} />
      </div>

      <Field label="Prevoženi kilometri" htmlFor="trip-km">
        <Input
          id="trip-km"
          inputMode="decimal"
          placeholder="npr. 120"
          value={km}
          onChange={(e) => setKm(e.target.value)}
          className="text-lg font-semibold"
        />
        <Routes
          routes={routes}
          activeId={routeId !== null && parse(km) === routes.find((r) => r.id === routeId)?.km ? routeId : null}
          onPick={(r) => {
            // Ponoven klik na izbrano relacijo jo odznači.
            if (r.id === routeId && parse(km) === r.km) {
              setRouteId(null);
              setKm("");
              if (note === r.label) setNote("");
              return;
            }
            setRouteId(r.id);
            setKm(dec(r.km, 1));
            if (!note.trim() || routes.some((x) => x.label === note)) setNote(r.label);
          }}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Poraba (l/100 km)" htmlFor="trip-consumption">
          <Input
            id="trip-consumption"
            inputMode="decimal"
            placeholder="6,0"
            value={consumption}
            onChange={(e) => setConsumption(e.target.value)}
          />
        </Field>
        <Field label="Cena goriva (€/l)" htmlFor="trip-price">
          <Input id="trip-price" inputMode="decimal" placeholder="1,500" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      {source && (
        <p className="-mt-2 text-xs text-gray-500 dark:text-gray-400">
          {source.source === "goriva.si" ? "Trenutna cena z goriva.si" : "Zadnja uporabljena cena"}
          {" · "}
          {car?.fuel} {dec(source.price, 3)} €/l
        </p>
      )}

      <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800/60">
        <p className="text-sm text-gray-500 dark:text-gray-400">Strošek poti</p>
        <p className="text-2xl font-bold tabular-nums">{cost !== null ? formatEur(cost) : "—"}</p>
        {cost !== null && kmN && consN && priceN && (
          <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
            {dec(kmN, 1)} km × {dec(consN, 1)} l/100 km × {dec(priceN, 3)} €/l
          </p>
        )}
        {fuelLine && cost !== null && (
          <p className="mt-1 text-sm tabular-nums text-gray-700 dark:text-gray-300">{fuelLine}</p>
        )}
        {line && (
          <p
            className={`mt-1 text-sm font-semibold ${
              driver === myName ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {line}
          </p>
        )}
      </div>

      {canDebt && (
        <div>
          <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Kam gre strošek</p>
          <Segmented
            value={fromDebt ? "dolg" : "aktualno"}
            options={[
              { id: "aktualno", label: "Samo pod Aktualno" },
              { id: "dolg", label: "Odbij od dolga" },
            ]}
            onChange={(v) => setFromDebt(v === "dolg")}
          />
          {fromDebt && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Ko je potrjeno, se znesek odšteje od{" "}
              {owner === myName ? "tvojega Skupnega dolga" : `Skupnega dolga (${owner})`} in ne pride pod Aktualno.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Dan" htmlFor="trip-day">
          <Input id="trip-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label="Opomba" htmlFor="trip-note">
          <Input id="trip-note" placeholder="npr. Maribor" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {driver === myName ? owner : owner === myName ? driver : "Druga stran"} mora potni strošek še potrditi.
      </p>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <FormButtons
        onClose={onClose}
        pending={pending}
        deleteLabel="Res izbriši"
        onDelete={trip ? () => run(() => deleteTripAction(trip.id)) : undefined}
      />
    </form>
  );
}

// „20 litrov“, „1 liter“, „2 litra“, „3 litre“, „7,2 litra“ (decimalno → rodilnik ednine).
function litersText(l: number) {
  const r = Math.round(l * 10) / 10;
  const text = dec(r, 1);
  if (!Number.isInteger(r)) return `${text} litra`;
  const n = r % 100;
  const word = n === 1 ? "liter" : n === 2 ? "litra" : n === 3 || n === 4 ? "litre" : "litrov";
  return `${text} ${word}`;
}

// Seznam znanih relacij + „Dodaj relacijo“ (od kod, kam, km). Ni gnezden
// obrazec (je znotraj obrazca potnega stroška): Enter doda relacijo.
function Routes({
  routes,
  activeId,
  onPick,
}: {
  routes: TripRoute[];
  activeId: string | null;
  onPick: (r: TripRoute) => void;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState("Dom");
  const [to, setTo] = useState("");
  const [km, setKm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const add = () => {
    const kmN = parse(km);
    if (!from.trim() || !to.trim()) return setError("Vpiši oba kraja.");
    if (!kmN) return setError("Vpiši kilometre.");
    setError(null);
    start(async () => {
      const r = await saveRouteAction({ from, to, km: kmN });
      if (r.error) return setError(r.error);
      setTo("");
      setKm("");
      setAdding(false);
      router.refresh();
    });
  };
  const remove = (id: string) =>
    start(async () => {
      const r = await deleteRouteAction(id);
      if (r.error) return setError(r.error);
      router.refresh();
    });
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  };
  const chip = "rounded-full border px-3 py-1 text-xs font-medium transition-colors";
  const idle =
    "border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800";

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {routes.map((r) =>
          adding ? (
            <span key={r.id} className={`${chip} ${idle} inline-flex items-center gap-1 pr-1.5`}>
              {r.label} · {kmText(r.km)} km
              <button
                type="button"
                aria-label={`Izbriši ${r.label}`}
                disabled={pending}
                onClick={() => remove(r.id)}
                className="rounded-full px-1 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15"
              >
                ×
              </button>
            </span>
          ) : (
            <button
              key={r.id}
              type="button"
              onClick={() => onPick(r)}
              className={`${chip} ${
                activeId === r.id
                  ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                  : idle
              }`}
            >
              {r.label} · {kmText(r.km)} km
            </button>
          )
        )}
        <button
          type="button"
          onClick={() => {
            setAdding((a) => !a);
            setError(null);
          }}
          className={`${chip} border-dashed ${idle}`}
        >
          {adding ? "Končano" : "+ Dodaj relacijo"}
        </button>
      </div>
      {adding && (
        <div className="rounded-lg border border-gray-200 p-2 dark:border-gray-700">
          <div className="grid grid-cols-[1fr_1fr_5rem] gap-2">
            <Input aria-label="Od" placeholder="Od" value={from} onChange={(e) => setFrom(e.target.value)} onKeyDown={enter} />
            <Input aria-label="Do" placeholder="Do" value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={enter} />
            <Input
              aria-label="Kilometri"
              inputMode="decimal"
              placeholder="km"
              value={km}
              onChange={(e) => setKm(e.target.value)}
              onKeyDown={enter}
            />
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={add}
            className="mt-2 w-full rounded-lg bg-rose-500 py-1.5 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
          >
            {pending ? "Shranjujem …" : "Shrani relacijo"}
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
