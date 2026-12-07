import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { getLedgers, labelSuggestions } from "@/lib/data/kvit";
import { addMonths, monthKey } from "@/lib/kvit/balance";
import MonthView from "@/components/kvit/MonthView";
import CostMonths, { type MonthReceipt } from "@/components/kvit/CostMonths";
import HeatingPeriods from "@/components/kvit/HeatingPeriods";
import { OtherCostButton } from "@/components/kvit/OtherCostDialog";
import { getFood, getHeatingPeriods, getHouseholdCosts, RTV_LABEL } from "@/lib/data/household-costs";
import type { CostCategory } from "@/lib/types/database.types";
import Link from "next/link";
import clsx from "@/lib/utils/clsx";

// Zavihki na vrhu /lajf (?zavihek=...). „lajf“ je mesečni obračun, ostali so zaenkrat prazni.
const TABS = [
  { id: "lajf", label: "Lajf" },
  { id: "telekom", label: "Telekom" },
  { id: "elektrika", label: "Elektrika" },
  { id: "hrana", label: "Hrana" },
  { id: "komunala", label: "Komunala" },
  { id: "ogrevanje", label: "Ogrevanje" },
] as const;
type Tab = (typeof TABS)[number]["id"];

// /lajf — zavihki (?zavihek=, privzeto lajf); zavihek „lajf“ kaže mesec osebe
// (?oseba=<user_id>&mesec=2026-11), privzeto jaz in tekoči mesec.
export default async function LajfPage({
  searchParams,
}: {
  searchParams: Promise<{ zavihek?: string; oseba?: string; mesec?: string }>;
}) {
  const params = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === params.zavihek) ? (params.zavihek as Tab) : "lajf";
  return (
    <div className="space-y-4">
      <nav className="flex gap-1 overflow-x-auto rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
        {TABS.map(({ id, label }) => (
          <Link
            key={id}
            href={id === "lajf" ? "/lajf" : `/lajf?zavihek=${id}`}
            replace
            className={clsx(
              "flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-center text-sm font-medium sm:px-3",
              id === tab
                ? "bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-gray-100"
                : "text-gray-500 dark:text-gray-400"
            )}
          >
            {label}
          </Link>
        ))}
        {/* Nepogost strošek (npr. dimnikar) — v obračunu pod „Ostalo“. */}
        <OtherCostButton
          defaultMonth={params.mesec && /^\d{4}-\d{2}$/.test(params.mesec) ? params.mesec : monthKey()}
        />
      </nav>
      {tab === "lajf" ? (
        <LajfTab params={params} />
      ) : tab === "ogrevanje" ? (
        <HeatingTab />
      ) : (
        <CostTab category={tab} />
      )}
    </div>
  );
}

// Ogrevanje: polnitve olja od natankanja do dneva, ko ga zmanjka (najnovejša prva).
async function HeatingTab() {
  const supabase = await createClient();
  const periods = await getHeatingPeriods(supabase);
  return <HeatingPeriods periods={periods} receiptUrls={await signCostReceipts(supabase, periods)} />;
}

// Zadnjih 12 mesecev (tekoči prvi) z vnosnim poljem za znesek kategorije.
async function CostTab({ category }: { category: Exclude<CostCategory, "ogrevanje"> }) {
  const supabase = await createClient();
  const current = monthKey();
  const months = Array.from({ length: 12 }, (_, i) => addMonths(current, -i));
  // Računi meseca (0026), več na mesec.
  const { data: receiptRows } = await supabase
    .from("kvit_cost_receipts")
    .select("id, month, path")
    .eq("category", category)
    .gte("month", `${months[months.length - 1]}-01`)
    .order("created_at");
  const urls = await signCostReceipts(supabase, receiptRows ?? []);
  const receipts: Record<string, MonthReceipt[]> = {};
  for (const r of receiptRows ?? []) {
    const key = String(r.month).slice(0, 7);
    (receipts[key] ??= []).push({ id: r.id, path: r.path, url: urls[r.id] ?? null });
  }
  if (category === "hrana") {
    const values = await getFood(supabase, months[months.length - 1]);
    return <CostMonths category={category} months={months} values={values} liveKey={current} receipts={receipts} />;
  }
  const { data } = await supabase
    .from("kvit_household_costs")
    .select("month, amount")
    .eq("category", category);
  const values: Record<string, number> = {};
  for (const r of data ?? []) values[String(r.month).slice(0, 7)] = Number(r.amount);
  return <CostMonths category={category} months={months} values={values} receipts={receipts} />;
}

// Začasne povezave (1 h) do računov v bucketu kvit-stroski: id → povezava.
async function signCostReceipts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: { id: string; path: string | null }[] | { id: string; receipt_path: string | null }[]
) {
  const list = (rows as { id: string; path?: string | null; receipt_path?: string | null }[])
    .map((r) => ({ id: r.id, path: r.path ?? r.receipt_path ?? null }))
    .filter((r): r is { id: string; path: string } => !!r.path);
  const urls: Record<string, string> = {};
  if (list.length === 0) return urls;
  const { data } = await supabase.storage.from("kvit-stroski").createSignedUrls(list.map((r) => r.path), 3600);
  list.forEach((r, i) => {
    const url = data?.[i]?.signedUrl;
    if (url) urls[r.id] = url;
  });
  return urls;
}

async function LajfTab({ params }: { params: { oseba?: string; mesec?: string } }) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return null;

  const current = monthKey();
  const [ledgers, { data: mamas }] = await Promise.all([
    getLedgers(supabase, current),
    supabase.from("kvit_members").select("user_id").eq("role", "mama"),
  ]);
  const isMama = (mamas ?? []).some((m) => m.user_id === user.id);
  const mine = ledgers.find((l) => l.member.user_id === user.id);
  if (!mine && !isMama) return null; // layout pokaže Onboarding

  // Mama nima svojega obračuna — privzeto vidi prvega sina (samo branje).
  const ledger = ledgers.find((l) => l.member.user_id === params.oseba) ?? mine ?? ledgers[0];
  if (!ledger) {
    return <p className="text-center text-sm text-gray-500 dark:text-gray-400">Noben sin še nima obračuna.</p>;
  }
  const wanted = params.mesec && /^\d{4}-\d{2}$/.test(params.mesec) ? params.mesec : current;
  const index = Math.max(
    0,
    ledger.rows.findIndex((r) => r.key === wanted) === -1
      ? ledger.rows.findIndex((r) => r.key === current)
      : ledger.rows.findIndex((r) => r.key === wanted)
  );
  const row = ledger.rows[index];

  // Slike računov tega meseca: začasne povezave (1 h) iz zasebnega bucketa.
  const withReceipt = (ledger.entries.get(row.key) ?? []).filter((e) => e.receipt_path);
  const receiptUrls: Record<string, string> = {};
  if (withReceipt.length > 0) {
    const { data: signed } = await supabase.storage
      .from("kvit-racuni")
      .createSignedUrls(withReceipt.map((e) => e.receipt_path!), 3600);
    withReceipt.forEach((e, i) => {
      const url = signed?.[i]?.signedUrl;
      if (url) receiptUrls[e.id] = url;
    });
  }

  // Stroški gospodinjstva (Telekom, Elektrika, Hrana, Ogrevanje, Komunala, RTV);
  // delež ÷ 3 je mesečni znesek v obračunu (getLedgers).
  // Graf: do 6 mesecev do izbranega, ne pred prvim mesecem obračuna.
  const firstKey = ledger.rows[0]?.key ?? row.key;
  const allChartKeys = Array.from({ length: 6 }, (_, i) => addMonths(row.key, i - 5));
  const chartFrom = allChartKeys.find((k) => k >= firstKey) ?? row.key;
  const household = await getHouseholdCosts(supabase, chartFrom, row.key);
  const costs = household.get(row.key)?.lines ?? [];
  // Računi stroškov Ostalo tega meseca (bucket kvit-stroski).
  const otherReceiptUrls = await signCostReceipts(
    supabase,
    costs.flatMap((c) => c.items ?? []).map((i) => ({ id: i.id, path: i.receiptPath }))
  );
  // Graf: vsota in posamezne kategorije (brez RTV, ki je fiksen) po mesecih.
  // Meseci pred prvim mesecem obračuna so prazna mesta (empty), da ima graf vedno 6 stolpcev.
  const costHistory = allChartKeys.map((key) => {
    const month = household.get(key);
    if (key < firstKey || !month) return { key, total: 0, parts: {}, empty: true };
    return {
      empty: false,
      key,
      total: month.total,
      parts: Object.fromEntries(
        month.lines.filter((c) => c.label !== RTV_LABEL).map((c) => [c.label, c.amount ?? 0])
      ),
    };
  });

  // Jaz najprej, nato ostali.
  const people = [...(mine ? [mine] : []), ...ledgers.filter((l) => l !== mine)].map((l) => ({
    userId: l.member.user_id,
    name: l.member.display_name || "Brez imena",
    isMe: l === mine,
  }));

  return (
    <MonthView
      key={`${ledger.member.user_id}-${row.key}`}
      people={people}
      personId={ledger.member.user_id}
      row={row}
      prevKey={ledger.rows[index - 1]?.key ?? null}
      nextKey={ledger.rows[index + 1]?.key ?? null}
      entries={ledger.entries.get(row.key) ?? []}
      note={ledger.months.get(row.key)?.note ?? null}
      editable={ledger === mine}
      suggestions={labelSuggestions(ledgers)}
      settleRequest={(() => {
        const m = ledger.months.get(row.key);
        return m?.settle_requested_at ? { amount: m.settle_amount ?? 0 } : null;
      })()}
      hasMama={(mamas ?? []).length > 0}
      householdId={ledger.member.household_id}
      receiptUrls={receiptUrls}
      costs={costs}
      costHistory={costHistory}
      otherReceiptUrls={otherReceiptUrls}
    />
  );
}
