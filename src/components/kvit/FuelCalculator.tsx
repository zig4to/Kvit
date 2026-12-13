"use client";

import { useState } from "react";
import { saveTripAction } from "@/actions/kvit";
import { useSubmit } from "@/components/kvit/FormParts";
import { todayIso } from "@/lib/kvit/balance";
import { Field, Input } from "@/components/ui/Input";
import { IconChevronDown, IconFuel } from "@/components/ui/icons";
import { tripCost } from "@/lib/kvit/cars";
import { formatEur } from "@/lib/kvit/text";
import type { FuelPrices } from "@/lib/data/fuel";
import type { FuelType } from "@/lib/types/database.types";
import clsx from "@/lib/utils/clsx";

const dec = (n: number | null | undefined, digits: number) =>
  n == null ? "" : n.toFixed(digits).replace(/\.?0+$/, "").replace(".", ",");
const parse = (s: string) => {
  const n = Number(s.trim().replace(/\s/g, "").replace(",", "."));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : null;
};
const liters = (n: number) => n.toLocaleString("sl-SI", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const FUEL_LABEL: Record<FuelType, string> = { bencin: "bencin 95", dizel: "dizel" };

type FuelCar = { id: string; name: string; driver: string | null; fuel: FuelType | null; consumption: number | null };

// Kalkulator goriva na /avti: koliko litrov dotankati v izposojenem avtu —
// km × povprečna poraba / 100, cena z goriva.si (getFuelPrices). Spodaj se
// vpraša, kateri avto (samo tuji: Nejc Passat/Megane, Žiga Megane/Berlingo,
// Mama Passat/Berlingo), gumb „Vnesi v stroške“ pa zapiše potni strošek.
export default function FuelCalculator({
  cars,
  myName,
  fuelPrices,
}: {
  cars: FuelCar[];
  myName: string;
  fuelPrices: FuelPrices;
}) {
  const borrowable = cars.filter((c) => c.driver && c.driver !== myName);
  if (borrowable.length === 0) return null;
  return <Calculator cars={borrowable} fuelPrices={fuelPrices} myName={myName} />;
}

function Calculator({ cars, fuelPrices, myName }: { cars: FuelCar[]; fuelPrices: FuelPrices; myName: string }) {
  const [carId, setCarId] = useState(cars[0].id);
  const car = cars.find((c) => c.id === carId) ?? cars[0];
  const fuel = car.fuel ?? "bencin";
  const live = fuelPrices[fuel];
  const [open, setOpen] = useState(false);
  const [km, setKm] = useState("");
  const [consumption, setConsumption] = useState(dec(car.consumption, 1));
  const [price, setPrice] = useState(dec(live?.price, 3));
  const { error, setError, pending, run } = useSubmit(() => {
    setKm("");
    setOpen(false);
  });

  const chooseCar = (c: FuelCar) => {
    setCarId(c.id);
    setConsumption(dec(c.consumption, 1));
    setPrice(dec(fuelPrices[c.fuel ?? "bencin"]?.price, 3));
  };

  const kmN = parse(km);
  const consN = parse(consumption);
  const priceN = parse(price);
  const litersN = kmN && consN ? (kmN * consN) / 100 : null;
  const cost = kmN && consN && priceN ? tripCost(kmN, consN, priceN) : null;

  return (
    <section className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-500 dark:bg-rose-950/50">
          <IconFuel className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Koliko goriva dotankati?</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">
            Izposojen avto · {FUEL_LABEL[fuel]}
          </span>
        </span>
        <IconChevronDown className={clsx("h-4 w-4 text-gray-400 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-3 border-t border-gray-100 p-4 dark:border-gray-800">
          <div className="grid grid-cols-2 items-end gap-3">
            <Field label="Prevoženi km" htmlFor="fuel-km">
              <Input
                id="fuel-km"
                inputMode="decimal"
                placeholder="120"
                autoFocus
                value={km}
                onChange={(e) => setKm(e.target.value)}
              />
            </Field>
            <Field label="Poraba (l/100 km)" htmlFor="fuel-consumption">
              <Input
                id="fuel-consumption"
                inputMode="decimal"
                placeholder="6,5"
                value={consumption}
                onChange={(e) => setConsumption(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Cena goriva (€/l)" htmlFor="fuel-price">
            <Input
              id="fuel-price"
              inputMode="decimal"
              placeholder="1,500"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </Field>
          <p className="-mt-1 text-xs text-gray-500 dark:text-gray-400">
            {live
              ? `${live.source === "goriva.si" ? "Trenutna cena z goriva.si (okolica Ljubljane)" : "Zadnja uporabljena cena"} · ${FUEL_LABEL[fuel]} ${dec(live.price, 3)} €/l`
              : "Trenutne cene ni bilo mogoče pridobiti — vpiši jo ročno."}
          </p>

          <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800/60">
            <p className="text-sm text-gray-500 dark:text-gray-400">Dotankaj</p>
            <p className="text-2xl font-bold tabular-nums">{litersN !== null ? `${liters(litersN)} l` : "—"}</p>
            {cost !== null && (
              <p className="text-sm tabular-nums text-gray-600 dark:text-gray-300">
                ≈ {formatEur(cost)} <span className="text-gray-400">({dec(priceN, 3)} €/l)</span>
              </p>
            )}
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">Kateri avto?</p>
            <div className="flex gap-2">
              {cars.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => chooseCar(c)}
                  aria-pressed={c.id === car.id}
                  className={clsx(
                    "flex-1 rounded-lg border px-3 py-2 text-sm font-medium",
                    c.id === car.id
                      ? "border-rose-500 bg-rose-50 text-rose-600 dark:bg-rose-950/50"
                      : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"
                  )}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="button"
            disabled={pending || cost === null}
            onClick={() => {
              if (!kmN || !consN || !priceN) return setError("Vpiši km, porabo in ceno.");
              run(() =>
                saveTripAction({
                  carId: car.id,
                  driver: myName,
                  km: kmN,
                  consumption: consN,
                  fuelPrice: priceN,
                  day: todayIso(),
                  note: "",
                  fromDebt: false,
                })
              );
            }}
            className="w-full rounded-lg bg-gradient-to-r from-rose-500 to-violet-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Shranjujem …" : `Vnesi v stroške${cost !== null ? ` · ${formatEur(cost)}` : ""}`}
          </button>
        </div>
      )}
    </section>
  );
}
