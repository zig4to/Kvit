import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { getLedgers, labelSuggestions } from "@/lib/data/kvit";
import { addMonths, monthKey } from "@/lib/kvit/balance";
import MonthView from "@/components/kvit/MonthView";
import { getHouseholdCosts, RTV_LABEL } from "@/lib/data/household-costs";
import { signCostReceipts } from "@/lib/data/cost-receipts";
import { IconChevronRight, IconReceipt } from "@/components/ui/icons";

// /lajf — mesec osebe (?oseba=<user_id>&mesec=2026-11), privzeto jaz in tekoči
// mesec. Na vrhu gumb „Vnesi mesečne stroške“ → /lajf/stroski (vnos stroškov
// gospodinjstva po mesecih; prej zavihki ?zavihek=telekom … — preusmeritev).
export default async function LajfPage({
  searchParams,
}: {
  searchParams: Promise<{ zavihek?: string; oseba?: string; mesec?: string }>;
}) {
  const params = await searchParams;
  if (params.zavihek && params.zavihek !== "lajf") redirect(`/lajf/stroski?kategorija=${params.zavihek}`);
  const month = params.mesec && /^\d{4}-\d{2}$/.test(params.mesec) ? params.mesec : monthKey();
  return (
    <div className="space-y-4">
      <Link
        href={`/lajf/stroski?mesec=${month}`}
        className="flex min-h-12 items-center gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-sm font-semibold text-violet-800 hover:bg-violet-500/15 dark:text-violet-200"
      >
        <IconReceipt className="h-5 w-5 shrink-0" />
        <span className="flex-1">Vnesi mesečne stroške</span>
        <IconChevronRight className="h-5 w-5 shrink-0 opacity-70" />
      </Link>
      <LajfTab params={params} />
    </div>
  );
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
