"use client";

import { useState } from "react";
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

// Kalkulator goriva na /avti: koliko litrov dotankati v izposojenem avtu
// (izbran zavihek) — km × povprečna poraba / 100, cena z goriva.si (getFuelPrices).
// Samo izračun, nič se ne shrani. Starš ga upodobi s key={car.id}.
export default function FuelCalculator({
  car,
  fuelPrices,
}: {
  car: { name: string; fuel: FuelType | null; consumption: number | null };
  fuelPrices: FuelPrices;
}) {
  const fuel = car.fuel ?? "bencin";
  const live = fuelPrices[fuel];
  const [open, setOpen] = useState(false);
  const [km, setKm] = useState("");
  const [consumption, setConsumption] = useState(dec(car.consumption, 1));
  const [price, setPrice] = useState(dec(live?.price, 3));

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
            Izposojen avto · {car.name} · {FUEL_LABEL[fuel]}
          </span>
        </span>
        <IconChevronDown className={clsx("h-4 w-4 text-gray-400 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-3 border-t border-gray-100 p-4 dark:border-gray-800">
          <div className="grid grid-cols-2 gap-3">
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
            <Field label="Povp. poraba (l/100 km)" htmlFor="fuel-consumption">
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
        </div>
      )}
    </section>
  );
}
