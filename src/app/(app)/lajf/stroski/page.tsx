import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addMonths, monthKey, monthLabel } from "@/lib/kvit/balance";
import { getFood, getHeatingPeriods, getHouseholdCosts, OTHER_LABEL, RTV_LABEL, RTV_MONTHLY } from "@/lib/data/household-costs";
import { signCostReceipts } from "@/lib/data/cost-receipts";
import MonthCosts, { type MonthCostsData } from "@/components/kvit/MonthCosts";
import CostMonths, { type MonthReceipt } from "@/components/kvit/CostMonths";
import HeatingPeriods from "@/components/kvit/HeatingPeriods";
import { IconArrowLeft, IconChevronLeft, IconChevronRight } from "@/components/ui/icons";
import type { CostCategory } from "@/lib/types/database.types";

// /lajf/stroski — vnos mesečnih stroškov gospodinjstva (gumb „Vnesi mesečne
// stroške“ na /lajf). Privzeto en mesec (?mesec=YYYY-MM, tekoči): vse vrste na
// eni strani (MonthCosts). ?kategorija=telekom|elektrika|hrana|komunala =
// zadnjih 12 mesecev te vrste (CostMonths); ?kategorija=ogrevanje = polnitve olja.

const CATEGORY_LABEL: Record<CostCategory, string> = {
  telekom: "Telekom",
  elektrika: "Elektrika",
  hrana: "Hrana",
  komunala: "Komunala",
  ogrevanje: "Ogrevanje",
};
const EDITABLE = ["telekom", "elektrika", "komunala", "hrana"] as const;
type Editable = (typeof EDITABLE)[number];

export default async function CostsPage({
  searchParams,
}: {
  searchParams: Promise<{ mesec?: string; kategorija?: string }>;
}) {
  const params = await searchParams;
  const current = monthKey();
  const month =
    params.mesec && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mesec) && params.mesec <= current ? params.mesec : current;
  const category = (Object.keys(CATEGORY_LABEL) as CostCategory[]).find((c) => c === params.kategorija);

  if (category) {
    return (
      <div className="space-y-4">
        <Header back={`/lajf/stroski?mesec=${month}`} title={CATEGORY_LABEL[category]} subtitle="Po mesecih" />
        {category === "ogrevanje" ? <HeatingHistory /> : <CategoryHistory category={category} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Header back={`/lajf?mesec=${month}`} title="Mesečni stroški" subtitle="Vnos za gospodinjstvo" />
      <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-1 dark:border-gray-800 dark:bg-gray-900">
        <Link
          href={`/lajf/stroski?mesec=${addMonths(month, -1)}`}
          replace
          aria-label="Prejšnji mesec"
          className="flex h-11 w-11 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <IconChevronLeft className="h-5 w-5" />
        </Link>
        <p className="text-base font-semibold">{monthLabel(month)}</p>
        {month < current ? (
          <Link
            href={`/lajf/stroski?mesec=${addMonths(month, 1)}`}
            replace
            aria-label="Naslednji mesec"
            className="flex h-11 w-11 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <IconChevronRight className="h-5 w-5" />
          </Link>
        ) : (
          <span className="w-11" />
        )}
      </div>
      <MonthCosts data={await monthData(month, current)} />
    </div>
  );
}

async function monthData(month: string, current: string): Promise<MonthCostsData> {
  const supabase = await createClient();
  const prevKey = addMonths(month, -1);
  const [{ data: rows }, food, household, { data: receiptRows }] = await Promise.all([
    supabase
      .from("kvit_household_costs")
      .select("category, month, amount")
      .gte("month", `${prevKey}-01`)
      .lte("month", `${month}-01`),
    getFood(supabase, prevKey),
    getHouseholdCosts(supabase, month, month),
    supabase.from("kvit_cost_receipts").select("id, category, path").eq("month", `${month}-01`).order("created_at"),
  ]);
  const amountOf = (key: string, c: Editable) => {
    if (c === "hrana") return food[key];
    const r = (rows ?? []).find((x) => x.category === c && String(x.month).startsWith(key));
    return r ? Number(r.amount) : undefined;
  };
  const values: MonthCostsData["values"] = {};
  const prev: MonthCostsData["prev"] = {};
  for (const c of EDITABLE) {
    const v = amountOf(month, c);
    if (v !== undefined) values[c] = v;
    const p = amountOf(prevKey, c);
    if (p !== undefined) prev[c] = p;
  }
  const urls = await signCostReceipts(supabase, receiptRows ?? []);
  const receipts: MonthCostsData["receipts"] = {};
  for (const r of receiptRows ?? []) {
    (receipts[r.category as Editable] ??= []).push({ id: r.id, path: r.path, url: urls[r.id] ?? null });
  }
  const costs = household.get(month);
  const lines = costs?.lines ?? [];
  const heatingLine = lines.find((l) => l.label === CATEGORY_LABEL.ogrevanje);
  const other = lines.find((l) => l.label === OTHER_LABEL)?.items ?? [];
  return {
    month,
    live: month === current,
    values,
    prev,
    receipts,
    heating: { amount: heatingLine?.amount ?? null, note: heatingLine?.note, inTotal: heatingLine?.inTotal ?? true },
    rtv: lines.find((l) => l.label === RTV_LABEL)?.amount ?? RTV_MONTHLY,
    other,
    otherReceiptUrls: await signCostReceipts(supabase, other.map((i) => ({ id: i.id, path: i.receiptPath }))),
    total: costs?.total ?? 0,
    share: costs?.share ?? 0,
  };
}

// Ogrevanje: polnitve olja od natankanja do dneva, ko ga zmanjka (najnovejša prva).
async function HeatingHistory() {
  const supabase = await createClient();
  const periods = await getHeatingPeriods(supabase);
  return <HeatingPeriods periods={periods} receiptUrls={await signCostReceipts(supabase, periods)} />;
}

// Zadnjih 12 mesecev (tekoči prvi) z vnosnim poljem za znesek vrste.
async function CategoryHistory({ category }: { category: Editable }) {
  const supabase = await createClient();
  const current = monthKey();
  const months = Array.from({ length: 12 }, (_, i) => addMonths(current, -i));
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
  const { data } = await supabase.from("kvit_household_costs").select("month, amount").eq("category", category);
  const values: Record<string, number> = {};
  for (const r of data ?? []) values[String(r.month).slice(0, 7)] = Number(r.amount);
  return <CostMonths category={category} months={months} values={values} receipts={receipts} />;
}

function Header({ back, title, subtitle }: { back: string; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href={back}
        aria-label="Nazaj"
        className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <IconArrowLeft className="h-5 w-5" />
      </Link>
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>
      </div>
    </div>
  );
}
