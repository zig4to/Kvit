"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import { Field, Input } from "@/components/ui/Input";
import { IconPlus } from "@/components/ui/icons";
import { FormButtons, useSubmit } from "@/components/kvit/FormParts";
import { ReceiptField, useReceiptUpload } from "@/components/kvit/Receipt";
import { deleteOtherCostAction, saveOtherCostAction } from "@/actions/kvit";
import { addMonths, monthLabel } from "@/lib/kvit/balance";
import { amountInput, formatEur, parseAmount } from "@/lib/kvit/text";
import clsx from "@/lib/utils/clsx";

// Nepogost strošek za urejanje (iz vrstice Ostalo v obračunu).
export type OtherCostEdit = {
  id: string;
  label: string;
  total: number;
  startKey: string;
  months: number;
  note: string | null;
  receiptPath: string | null;
  receiptUrl: string | null; // začasna povezava do računa
};

// Majhen „+“ desno od zavihka Ogrevanje na /lajf: doda nepogost strošek (npr. dimnikar).
export function OtherCostButton({ defaultMonth }: { defaultMonth: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Dodaj nepogost strošek"
        title="Dodaj nepogost strošek (npr. dimnikar)"
        className="flex shrink-0 items-center justify-center rounded-md px-2 text-gray-500 hover:bg-white hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-900 dark:hover:text-gray-100"
      >
        <IconPlus className="size-4" />
      </button>
      <OtherCostModal open={open} onClose={() => setOpen(false)} cost={null} defaultMonth={defaultMonth} />
    </>
  );
}

export function OtherCostModal({
  open,
  onClose,
  cost,
  defaultMonth,
}: {
  open: boolean;
  onClose: () => void;
  cost: OtherCostEdit | null;
  defaultMonth: string;
}) {
  return (
    <Modal open={open} onClose={onClose} title={cost ? "Uredi strošek" : "Nepogost strošek"}>
      {open && <OtherCostForm key={cost?.id ?? "new"} cost={cost} defaultMonth={defaultMonth} onClose={onClose} />}
    </Modal>
  );
}

function OtherCostForm({
  cost,
  defaultMonth,
  onClose,
}: {
  cost: OtherCostEdit | null;
  defaultMonth: string;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(cost?.label ?? "");
  const [amount, setAmount] = useState(cost ? amountInput(cost.total) : "");
  const [monthKey, setMonthKey] = useState(cost?.startKey ?? defaultMonth);
  const [months, setMonths] = useState(cost?.months ?? 1);
  const [note, setNote] = useState(cost?.note ?? "");
  const receipt = useReceiptUpload(cost?.receiptPath ?? null, cost?.receiptUrl ?? null);
  const { error, pending, run } = useSubmit(onClose);

  const value = parseAmount(amount);
  const valid = value !== null && !Number.isNaN(value) && value > 0 && /^\d{4}-\d{2}$/.test(monthKey);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const res = await saveOtherCostAction({
            id: cost?.id,
            label,
            amount,
            monthKey,
            months,
            note,
            receiptPath: receipt.path,
          });
          if (!res.error) receipt.commit();
          return res;
        });
      }}
      className="space-y-4"
    >
      <Field label="Ime stroška" htmlFor="other-label">
        <Input
          id="other-label"
          autoFocus={!cost}
          placeholder="npr. Dimnikar"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Znesek (€)" htmlFor="other-amount">
          <Input
            id="other-amount"
            inputMode="decimal"
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="text-lg font-semibold"
          />
        </Field>
        <Field label="Mesec" htmlFor="other-month">
          <Input id="other-month" type="month" value={monthKey} onChange={(e) => setMonthKey(e.target.value)} />
        </Field>
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">Je to enkraten znesek za celo leto?</p>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
          {[
            { n: 1, label: "Samo ta mesec" },
            { n: 12, label: "Razdeli na 12 mes." },
          ].map((o) => (
            <button
              key={o.n}
              type="button"
              onClick={() => setMonths(o.n)}
              className={clsx(
                "rounded-md py-1.5 text-sm font-medium",
                months === o.n
                  ? "bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-gray-100"
                  : "text-gray-500 dark:text-gray-400"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {valid && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {months === 12
              ? `${formatEur(value! / 12)} na mesec, ${monthLabel(monthKey)} – ${monthLabel(addMonths(monthKey, 11))}.`
              : `Cel znesek gre v ${monthLabel(monthKey)}.`}{" "}
            Deli se na tri kot ostali stroški gospodinjstva.
          </p>
        )}
      </div>

      <Field label="Opomba (neobvezno)" htmlFor="other-note">
        <Input id="other-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ReceiptField receipt={receipt} />
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <FormButtons
        onClose={onClose}
        pending={pending}
        deleteLabel="Res izbriši"
        onDelete={cost ? () => run(() => deleteOtherCostAction(cost.id)) : undefined}
      />
    </form>
  );
}
