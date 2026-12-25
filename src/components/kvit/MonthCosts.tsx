"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "@/lib/utils/clsx";
import { CostRow, Row, type MonthReceipt } from "@/components/kvit/CostMonths";
import { OtherCostModal, type OtherCostEdit } from "@/components/kvit/OtherCostDialog";
import { IconChevronRight, IconPlus, IconReceipt } from "@/components/ui/icons";
import { formatEur } from "@/lib/kvit/text";
import type { OtherShare } from "@/lib/kvit/other";
import type { CostCategory } from "@/lib/types/database.types";

type Editable = Exclude<CostCategory, "ogrevanje">;

export type MonthCostsData = {
  month: string; // YYYY-MM
  live: boolean; // tekoči mesec: Hrana je živa vsota iz Cekarja (samo branje)
  values: Partial<Record<Editable, number>>; // vpisani zneski meseca
  prev: Partial<Record<Editable, number>>; // prejšnji mesec (namig)
  receipts: Partial<Record<Editable, MonthReceipt[]>>;
  heating: { amount: number | null; note?: string; inTotal: boolean };
  rtv: number;
  other: OtherShare[];
  otherReceiptUrls: Record<string, string>;
  total: number;
  share: number;
};

const ROWS: { id: Editable; label: string }[] = [
  { id: "telekom", label: "Telekom" },
  { id: "elektrika", label: "Elektrika" },
  { id: "komunala", label: "Komunala" },
  { id: "hrana", label: "Hrana" },
];

// Vnos vseh stroškov gospodinjstva za en mesec na eni strani (/lajf/stroski):
// vsaka vrsta ima polje za znesek (shrani ob zapustitvi) in gumb za račun;
// klik na ime odpre zgodovino te vrste. Ogrevanje (polnitve) in RTV sta samo
// prikazana, Ostalo ima svoj „+ Dodaj“.
export default function MonthCosts({ data }: { data: MonthCostsData }) {
  const [otherEdit, setOtherEdit] = useState<OtherCostEdit | null | "nov">(null);
  const { month, live, values, prev, receipts } = data;
  const missing = ROWS.filter((r) => values[r.id] === undefined && !(r.id === "hrana" && live)).map((r) => r.label);

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
          <p className="text-xs text-gray-500 dark:text-gray-400">Skupaj</p>
          <p className="text-xl font-bold tabular-nums">{formatEur(data.total)}</p>
        </div>
        <div className="rounded-xl bg-violet-500/10 px-4 py-3 ring-1 ring-inset ring-violet-500/20">
          <p className="text-xs text-gray-500 dark:text-gray-400">Na osebo (÷ 3)</p>
          <p className="text-xl font-bold tabular-nums text-violet-700 dark:text-violet-300">{formatEur(data.share)}</p>
        </div>
      </section>
      {missing.length > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Manjka še: {missing.join(", ")}
        </p>
      )}

      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
        {ROWS.map(({ id, label }) => {
          const title = (
            <Title
              href={`/lajf/stroski?kategorija=${id}`}
              label={label}
              hint={
                id === "hrana" && live
                  ? "iz Cekarja, sproti"
                  : prev[id] !== undefined
                    ? `prejšnji mesec ${formatEur(prev[id]!)}`
                    : undefined
              }
              empty={values[id] === undefined && !(id === "hrana" && live)}
            />
          );
          return id === "hrana" && live ? (
            <CostRow key={id} category={id} month={month} receipts={receipts[id] ?? []} title={title} what={label}>
              <span className="pr-1 text-sm font-semibold tabular-nums">{formatEur(values.hrana ?? 0)}</span>
            </CostRow>
          ) : (
            <Row
              key={`${id}-${month}-${values[id] ?? ""}`}
              category={id}
              month={month}
              value={values[id]}
              receipts={receipts[id] ?? []}
              title={title}
              what={label}
            />
          );
        })}

        <li className="flex items-center gap-2 px-4 py-2.5">
          <Title
            href="/lajf/stroski?kategorija=ogrevanje"
            label="Ogrevanje"
            hint={data.heating.note ?? "polnitev olja ÷ 12"}
          />
          <span className={clsx("pr-1 text-sm font-semibold tabular-nums", !data.heating.inTotal && "line-through opacity-60")}>
            {data.heating.amount === null ? "—" : formatEur(data.heating.amount)}
          </span>
        </li>
        <li className="flex items-center gap-2 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">RTV prispevek</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">fiksno vsak mesec</p>
          </div>
          <span className="pr-1 text-sm font-semibold tabular-nums">{formatEur(data.rtv)}</span>
        </li>

        <li className="px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Ostalo</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">nepogosti stroški, npr. dimnikar</p>
            </div>
            <button
              type="button"
              onClick={() => setOtherEdit("nov")}
              className="flex min-h-9 items-center gap-1 rounded-md px-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <IconPlus className="size-4" /> Dodaj
            </button>
          </div>
          {data.other.length > 0 && (
            <ul className="mt-2 space-y-1 border-l-2 border-violet-500/30 pl-3">
              {data.other.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setOtherEdit({
                        id: i.id,
                        label: i.label,
                        total: i.total,
                        startKey: i.startKey,
                        months: i.months,
                        note: i.note,
                        receiptPath: i.receiptPath,
                        receiptUrl: data.otherReceiptUrls[i.id] ?? null,
                      })
                    }
                    className="flex w-full items-center justify-between gap-2 py-1 text-left text-sm hover:text-gray-900 dark:hover:text-gray-100"
                  >
                    <span className="flex min-w-0 items-center gap-1 text-gray-600 dark:text-gray-400">
                      {i.receiptPath && <IconReceipt className="size-3.5 shrink-0" aria-label="Ima račun" />}
                      <span className="truncate">{i.label}</span>
                      {i.months > 1 && (
                        <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">
                          · {i.index}/{i.months}
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">{formatEur(i.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </li>
      </ul>

      <OtherCostModal
        open={otherEdit !== null}
        onClose={() => setOtherEdit(null)}
        cost={otherEdit === "nov" ? null : otherEdit}
        defaultMonth={month}
      />
    </div>
  );
}

// Ime vrste (povezava na njeno zgodovino) in namig pod njim; pika = še ni vpisano.
function Title({ href, label, hint, empty = false }: { href: string; label: string; hint?: string; empty?: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      <Link href={href} className="inline-flex items-center gap-1 text-sm font-medium hover:text-rose-600 dark:hover:text-rose-400">
        {empty && <span aria-label="Še ni vpisano" className="h-2 w-2 rounded-full bg-amber-500" />}
        {label}
        <IconChevronRight className="size-3.5 text-gray-400" />
      </Link>
      {hint && <p className="text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  );
}
