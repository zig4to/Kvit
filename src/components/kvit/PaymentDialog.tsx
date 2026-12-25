"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { useSubmit } from "@/components/kvit/FormParts";
import { Segmented } from "@/components/kvit/EntryDialog";
import { deleteSharedExpenseAction, recordPaymentAction } from "@/actions/kvit";
import { todayIso } from "@/lib/kvit/balance";
import { dative } from "@/lib/kvit/cars";
import { amountInput, formatEur, parseAmount } from "@/lib/kvit/text";
import { toast } from "@/components/ui/Toaster";

const round2 = (n: number) => Math.round(n * 100) / 100;
// Slovenska množina: 1 postavka, 2 postavki, 3 postavke, 5 postavk.
export const items = (n: number) =>
  `${n} ${n % 100 === 1 ? "postavka" : n % 100 === 2 ? "postavki" : n % 100 === 3 || n % 100 === 4 ? "postavke" : "postavk"}`;

// „Zapiši plačilo“ v vrstici osebe pod Aktualno (0027): delno ali celo plačilo
// med mano in osebo other. Celo plačilo zapre vse odprte postavke v skupek,
// delno zmanjša dolg. Zapiše plačnik → prejemnik potrdi; zapiše prejemnik → velja.
export default function PaymentDialog({
  open,
  onClose,
  myName,
  other,
  debt,
  count,
}: {
  open: boolean;
  onClose: () => void;
  myName: string;
  other: string;
  /** Odprt dolg para: koliko in v katero smer (owesMe = other dolguje meni). */
  debt: { amount: number; owesMe: boolean };
  count: number; // odprtih postavk para
}) {
  return (
    <Modal open={open} onClose={onClose} title="Zapiši plačilo">
      {open && <PaymentForm onClose={onClose} myName={myName} other={other} debt={debt} count={count} />}
    </Modal>
  );
}

function PaymentForm({
  onClose,
  myName,
  other,
  debt,
  count,
}: {
  onClose: () => void;
  myName: string;
  other: string;
  debt: { amount: number; owesMe: boolean };
  count: number;
}) {
  // Privzeto plača dolžnik ves dolg.
  const [iPaid, setIPaid] = useState(!debt.owesMe);
  const [amount, setAmount] = useState(debt.amount > 0 ? amountInput(debt.amount) : "");
  const [day, setDay] = useState(todayIso());
  const [note, setNote] = useState("");
  const { error, setError, pending, run } = useSubmit(onClose);

  const parsed = parseAmount(amount);
  const value = parsed !== null && !Number.isNaN(parsed) && parsed > 0 ? parsed : null;
  const payer = iPaid ? myName : other;
  // Plačnik je dolžnik? Potem plačilo dolg zmanjša ali zapre.
  const payerOwes = debt.amount > 0 && iPaid === !debt.owesMe;
  const rest = value === null ? null : round2(debt.amount - value);
  // Stanje po plačilu iz mojega pogleda (+ = other mi dolguje).
  const after = value === null ? 0 : round2((debt.owesMe ? debt.amount : -debt.amount) + (iPaid ? value : -value));

  const info =
    value === null
      ? null
      : !payerOwes
        ? after > 0
          ? `Plačilo se prišteje k dolgu: ${other} ti bo dolgoval ${formatEur(after)}.`
          : `Plačilo se prišteje k dolgu: ${dative(other)} boš dolgoval ${formatEur(-after)}.`
        : rest! > 0.005
          ? `Delno plačilo: odprtih ostane ${formatEur(rest!)}.`
          : `Pokrije ${count === 1 ? "odprto postavko" : `vseh ${items(count)}`} (${formatEur(debt.amount)}) in jih shrani kot skupek v zgodovino.${
              rest! < -0.005 ? ` Preplačilo ${formatEur(-rest!)} ostane v dobro ${payer === myName ? "tebi" : dative(payer)}.` : ""
            }`;

  const submit = () => {
    if (value === null) return setError("Vpiši znesek.");
    run(
      () => recordPaymentAction({ other, iPaid, amount: value, day, note }),
      (res) =>
        toast(iPaid ? `Plačilo zapisano, ${other} ga še potrdi` : "Plačilo zapisano", () =>
          Promise.all((res.ids ?? []).map((id) => deleteSharedExpenseAction(id)))
        )
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-4"
    >
      <div>
        <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Smer</p>
        <Segmented
          value={iPaid ? "jaz" : "on"}
          options={[
            { id: "jaz", label: `Plačal sem ${dative(other)}` },
            { id: "on", label: `${other} je plačal meni` },
          ]}
          onChange={(v) => setIPaid(v === "jaz")}
        />
      </div>

      <Field label="Znesek (€)" htmlFor="payment-amount">
        <Input
          id="payment-amount"
          autoFocus
          inputMode="decimal"
          placeholder="0,00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="text-lg font-semibold"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Datum" htmlFor="payment-day">
          <Input id="payment-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label="Opomba" htmlFor="payment-note">
          <Input id="payment-note" placeholder="npr. nakazilo" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      {info && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {info}
        </p>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <div className="space-y-1.5">
        <Button type="submit" disabled={pending} className="min-h-12 w-full text-base">
          {pending ? "Shranjujem …" : iPaid ? `Zapiši · ${other} potrdi` : "Zapiši prejeto plačilo"}
        </Button>
        <p className="text-center text-xs text-gray-500 dark:text-gray-400">
          {iPaid ? `${other} mora plačilo še potrditi.` : "Velja takoj, ker si denar dobil ti."}
        </p>
      </div>
    </form>
  );
}
