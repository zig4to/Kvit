"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Input } from "@/components/ui/Input";
import { addCostReceiptAction, deleteCostReceiptAction, saveHouseholdCostAction } from "@/actions/kvit";
import { ReceiptThumb, ReceiptViewer, SourceButtons } from "@/components/kvit/Receipt";
import { IconCamera } from "@/components/ui/icons";
import clsx from "@/lib/utils/clsx";
import { removeCostReceipt, uploadCostReceipt } from "@/lib/kvit/car-photo";
import { amountInput, formatEur } from "@/lib/kvit/text";
import type { CostCategory } from "@/lib/types/database.types";

const MONTH_NAME = new Intl.DateTimeFormat("sl-SI", { month: "long", year: "numeric" });
const label = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const s = MONTH_NAME.format(new Date(y, m - 1, 1));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export type MonthReceipt = { id: string; path: string; url: string | null };

// Znesek kategorije po mesecih; shrani se ob zapustitvi polja (prazno = izbriši).
// Vsak mesec ima gumb za račun (Kamera / Galerija / Datoteke), računov je lahko več.
export default function CostMonths({
  category,
  months,
  values,
  liveKey,
  receipts,
}: {
  category: CostCategory;
  receipts: Record<string, MonthReceipt[]>; // YYYY-MM → računi meseca
  months: string[]; // YYYY-MM, najnovejši prvi
  values: Record<string, number>; // YYYY-MM → znesek
  liveKey?: string; // Hrana: ta mesec je živa vsota iz Cekarja (samo branje)
}) {
  const total = months.reduce((a, k) => a + (values[k] ?? 0), 0);
  return (
    <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      {liveKey && (
        <p className="border-b border-gray-100 px-4 py-2.5 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
          Tekoči mesec se sproti posodablja iz Cekarja. Ob koncu meseca se zapiše končni znesek,
          ki ga lahko še popraviš.
        </p>
      )}
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {months.map((k) =>
          k === liveKey ? (
            <CostRow
              key={k}
              category={category}
              month={k}
              receipts={receipts[k] ?? []}
              title={
                <>
                  {label(k)}
                  <span className="ml-1.5 text-xs text-gray-500 dark:text-gray-400">· iz Cekarja</span>
                </>
              }
            >
              <span className="pr-1 text-sm font-semibold tabular-nums">{formatEur(values[k] ?? 0)}</span>
            </CostRow>
          ) : (
            <Row
              key={`${category}-${k}-${values[k] ?? ""}`}
              category={category}
              month={k}
              value={values[k]}
              receipts={receipts[k] ?? []}
            />
          )
        )}
      </ul>
      <div className="flex justify-between border-t border-gray-100 px-4 py-2.5 text-sm font-semibold dark:border-gray-800">
        <span>Skupaj ({months.length} mes.)</span>
        <span className="tabular-nums">{formatEur(total)}</span>
      </div>
    </div>
  );
}

// Vrstica: ime (pod njim sličice računov), znesek, gumb za račun. Uporablja jo
// tudi stran /lajf/stroski (MonthCosts), kjer je vrstica vrsta stroška.
export function CostRow({
  category,
  month,
  receipts,
  title,
  children,
  error: amountError,
  what,
}: {
  category: CostCategory;
  month: string;
  receipts: MonthReceipt[];
  title: ReactNode;
  children: ReactNode;
  error?: string | null;
  what?: string; // za aria-label (privzeto ime meseca)
}) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<MonthReceipt | null>(null);
  const [, startTransition] = useTransition();

  const pick = async (file: File) => {
    setOpen(false);
    setError(null);
    setUploading(true);
    try {
      const path = await uploadCostReceipt(file);
      const res = await addCostReceiptAction({ category, month, path });
      if (res.error) {
        setError(res.error);
        void removeCostReceipt(path);
      }
    } catch {
      setError("Računa ni bilo mogoče naložiti.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <li className="px-4 py-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm">{title}</div>
          {(receipts.length > 0 || uploading) && (
            <div className="mt-1 flex flex-wrap gap-1">
              {receipts.map((r) => (
                <ReceiptThumb key={r.id} path={r.path} url={r.url} onClick={() => setView(r)} className="size-8" />
              ))}
              {uploading && (
                <span className="flex size-8 items-center justify-center rounded-md border border-dashed border-gray-300 text-[9px] text-gray-400 dark:border-gray-700">
                  …
                </span>
              )}
            </div>
          )}
        </div>
        {children}
        <button
          type="button"
          disabled={uploading}
          onClick={() => setOpen((v) => !v)}
          aria-label={`${what ?? label(month)} — dodaj račun`}
          aria-expanded={open}
          title="Dodaj račun"
          className={clsx(
            "flex size-9 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800",
            open && "bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100",
            uploading && "opacity-60"
          )}
        >
          <IconCamera className="size-[18px]" />
        </button>
      </div>
      {open && <SourceButtons className="mt-2" disabled={uploading} onPick={pick} />}
      {(error || amountError) && (
        <p className="mt-1 text-right text-xs text-red-600 dark:text-red-400">{error ?? amountError}</p>
      )}
      <ReceiptViewer
        key={view?.id ?? "none"}
        receipt={view}
        onClose={() => setView(null)}
        onDelete={
          view
            ? () =>
                startTransition(async () => {
                  const res = await deleteCostReceiptAction(view.id);
                  if (res.error) setError(res.error);
                  setView(null);
                })
            : undefined
        }
      />
    </li>
  );
}

// Vrstica z vnosnim poljem: shrani ob zapustitvi polja (prazno = izbriši).
export function Row({
  category,
  month,
  value,
  receipts,
  title,
  what,
}: {
  category: CostCategory;
  month: string;
  value?: number;
  receipts: MonthReceipt[];
  title?: ReactNode; // privzeto ime meseca
  what?: string; // za aria-label (privzeto ime meseca)
}) {
  const [text, setText] = useState(value === undefined ? "" : amountInput(value));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const save = () => {
    if (text === (value === undefined ? "" : amountInput(value))) return;
    setError(null);
    startTransition(async () => {
      const res = await saveHouseholdCostAction({ category, month, amount: text });
      if (res.error) setError(res.error);
    });
  };
  return (
    <CostRow category={category} month={month} receipts={receipts} title={title ?? label(month)} error={error} what={what}>
        <div className="flex w-32 items-center gap-1">
          <Input
            inputMode="decimal"
            placeholder="0,00"
            aria-label={`${what ?? label(month)} — znesek`}
            value={text}
            disabled={pending}
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="text-right tabular-nums"
          />
          <span className="text-sm text-gray-500">€</span>
        </div>
    </CostRow>
  );
}
