import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, FuelType } from "@/lib/types/database.types";

export type FuelPrices = Record<FuelType, { price: number; source: "goriva.si" | "zadnja" } | null>;

// Trenutna cena goriva (€/l) za potni strošek: mediana cen bencinskih servisov
// v okolici Ljubljane z goriva.si (NMB-95, dizel; predpomnjeno 1 h). Ob napaki
// zadnja uporabljena cena iz kvit_trips, sicer null (vpiše se ročno).
export async function getFuelPrices(supabase: SupabaseClient<Database>): Promise<FuelPrices> {
  const live = await fetchLive();
  const out: FuelPrices = { bencin: null, dizel: null };
  for (const fuel of ["bencin", "dizel"] as const) {
    if (live?.[fuel]) out[fuel] = { price: live[fuel], source: "goriva.si" };
  }
  if (out.bencin && out.dizel) return out;
  const { data } = await supabase
    .from("kvit_trips")
    .select("fuel_price, kvit_cars(fuel)")
    .order("created_at", { ascending: false })
    .limit(20);
  for (const row of (data ?? []) as unknown as { fuel_price: number; kvit_cars: { fuel: FuelType | null } | null }[]) {
    const fuel = row.kvit_cars?.fuel;
    if (fuel && !out[fuel]) out[fuel] = { price: Number(row.fuel_price), source: "zadnja" };
  }
  return out;
}

async function fetchLive(): Promise<Partial<Record<FuelType, number>> | null> {
  try {
    const res = await fetch("https://goriva.si/api/v1/search/?position=Ljubljana&radius=&franchise=&name=&o=", {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: { prices?: Record<string, number | null> }[] };
    const pick = (key: string) =>
      median((json.results ?? []).map((r) => r.prices?.[key]).filter((p): p is number => typeof p === "number" && p > 0));
    return { bencin: pick("95"), dizel: pick("dizel") };
  } catch {
    return null;
  }
}

function median(xs: number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 1000) / 1000;
}
