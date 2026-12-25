import type { createClient } from "@/lib/supabase/server";

// Začasne povezave (1 h) do računov v bucketu kvit-stroski: id → povezava.
// Vrstice imajo pot v `path` (kvit_cost_receipts) ali `receipt_path`
// (kvit_other_costs, kvit_heating_periods).
export async function signCostReceipts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: { id: string; path?: string | null; receipt_path?: string | null }[]
) {
  const list = rows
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
