"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import { Field, Input } from "@/components/ui/Input";
import { FormButtons, useSubmit } from "@/components/kvit/FormParts";
import { Segmented } from "@/components/kvit/EntryDialog";
import { deleteTripAction, saveTripAction } from "@/actions/kvit";
import { todayIso } from "@/lib/kvit/balance";
import { dative, tripCost } from "@/lib/kvit/cars";
import { formatEur } from "@/lib/kvit/text";
import type { FuelPrices } from "@/lib/data/fuel";
import type { FuelType, KvitTrip } from "@/lib/types/database.types";

export type TripCar = {
  id: string;
  name: string;
  driver: string | null; // uporabnik avta (plačuje gorivo)
  fuel: FuelType | null;
  consumption: number | null;
};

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
}: {
  open: boolean;
  onClose: () => void;
  trip?: KvitTrip;
  myName: string;
  names: string[];
  roles: Record<string, "sin" | "mama">;
  cars: TripCar[];
  fuelPrices: FuelPrices;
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
}: {
  onClose: () => void;
  trip?: KvitTrip;
  myName: string;
  names: string[];
  roles: Record<string, "sin" | "mama">;
  cars: TripCar[];
  fuelPrices: FuelPrices;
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

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-4"
    >
      <div>
        <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Avto</p>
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
          autoFocus
          inputMode="decimal"
          placeholder="npr. 120"
          value={km}
          onChange={(e) => setKm(e.target.value)}
          className="text-lg font-semibold"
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
