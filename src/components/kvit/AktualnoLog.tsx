import Link from "next/link";
import clsx from "@/lib/utils/clsx";
import { createClient } from "@/lib/supabase/server";
import { dative } from "@/lib/kvit/cars";
import { formatEur, kmText } from "@/lib/kvit/text";
import type { KvitAktualnoLog } from "@/lib/types/database.types";

// Spremembe Aktualno (0023, strežniška komponenta): vsak vpis, urejanje,
// brisanje, potrditev, zavrnitev in poravnava vnosov, ki zadevajo mene
// (in izbrano osebo). Najnovejše na vrhu.

type Row = Record<string, unknown>;

const CARD = "rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900";
const ACTION: Record<KvitAktualnoLog["action"], { text: string; tone: string }> = {
  dodano: { text: "Dodano", tone: "text-gray-700 dark:text-gray-200" },
  urejeno: { text: "Urejeno", tone: "text-sky-600 dark:text-sky-400" },
  izbrisano: { text: "Izbrisano", tone: "text-red-600 dark:text-red-400" },
  potrjeno: { text: "Potrjeno", tone: "text-emerald-600 dark:text-emerald-400" },
  zavrnjeno: { text: "Zavrnjeno", tone: "text-red-600 dark:text-red-400" },
  poravnano: { text: "Poravnano", tone: "text-emerald-600 dark:text-emerald-400" },
  odprto: { text: "Spet odprto", tone: "text-amber-600 dark:text-amber-400" },
};
const SOURCE: Record<KvitAktualnoLog["source"], string> = {
  strosek: "Strošek",
  avto: "Avto",
  pot: "Potni strošek",
  placilo: "Plačilo",
};

const eur = (v: unknown) => formatEur(Number(v));
const day = (v: unknown) => {
  if (typeof v !== "string") return "—";
  const [y, m, d] = v.split("-");
  return `${Number(d)}. ${Number(m)}. ${y}`;
};
const str = (v: unknown) => (v == null ? "" : String(v));

export default async function AktualnoLog({
  me,
  person,
  limit,
  nameOf,
  userId,
  moreHref,
}: {
  me: string;
  person: string | null;
  limit: number;
  nameOf: Map<string, string>;
  userId: string;
  moreHref: string; // „Naloži več“
}) {
  const supabase = await createClient();
  let q = supabase.from("kvit_aktualno_log").select("*").contains("people", [me]);
  if (person) q = q.contains("people", [person]);
  const { data } = await q.order("at", { ascending: false }).limit(limit + 1);
  const rows = (data ?? []) as KvitAktualnoLog[];
  const more = rows.length > limit;
  const list = rows.slice(0, limit);

  const who = (actor: string | null) => (actor === userId ? "ti" : actor ? (nameOf.get(actor) ?? "Neznan") : "sistem");
  const n = (x: unknown) => (x === me ? "ti" : str(x));

  // Opis vnosa (iz nove ali stare vrednosti).
  const describe = (l: KvitAktualnoLog) => {
    const r = (l.new ?? l.old ?? {}) as Row;
    switch (l.source) {
      case "strosek":
        return {
          title: str(r.label) || "Strošek",
          sub: `${eur(r.amount)} · plačal ${n(r.paid_by)} · dolguje ${n(r.owed_by)} ${eur(r.share)}`,
        };
      case "avto":
        return {
          title: str(r.description) || "Strošek avta",
          sub: `${str(r.car)} · ${eur(r.price)} · plačal ${n(r.paid_by)}`,
        };
      case "pot":
        return {
          title: `${str(r.car)} · ${kmText(Number(r.km))} km`,
          sub: `${eur(r.amount)} · vozil ${n(r.driver_name)} · uporabnik ${n(r.to_name)}${r.from_debt ? " · od dolga" : ""}`,
        };
      case "placilo":
        return {
          title: r.from_name === me ? `Plačilo ${dative(str(r.to_name))}` : `Plačilo od ${str(r.from_name)}`,
          sub: `${eur(r.amount)} · ${str(r.from_name)} → ${str(r.to_name)}`,
        };
    }
  };

  // Pri urejanju: kaj se je spremenilo.
  const FIELDS: Record<KvitAktualnoLog["source"], [string, string, (v: unknown) => string][]> = {
    strosek: [
      ["label", "opis", str],
      ["amount", "znesek", eur],
      ["share", "delež", eur],
      ["paid_by", "plačal", str],
      ["owed_by", "dolguje", str],
      ["day", "dan", day],
    ],
    avto: [
      ["description", "opis", str],
      ["price", "cena", eur],
      ["paid_by", "plačal", str],
      ["day", "dan", day],
    ],
    pot: [
      ["km", "km", (v) => kmText(Number(v))],
      ["consumption", "poraba", (v) => `${str(v).replace(".", ",")} l`],
      ["fuel_price", "cena goriva", (v) => `${str(v).replace(".", ",")} €/l`],
      ["amount", "znesek", eur],
      ["driver_name", "vozil", str],
      ["from_debt", "od dolga", (v) => (v ? "da" : "ne")],
      ["day", "dan", day],
      ["note", "opomba", (v) => str(v) || "—"],
    ],
    placilo: [["amount", "znesek", eur]],
  };
  const diff = (l: KvitAktualnoLog) => {
    if (l.action !== "urejeno" || !l.old || !l.new) return "";
    const o = l.old as Row;
    const w = l.new as Row;
    return FIELDS[l.source]
      .filter(([k, , f]) => f(o[k]) !== f(w[k]))
      .map(([k, label, f]) => `${label} ${f(o[k])} → ${f(w[k])}`)
      .join(" · ");
  };

  const when = (at: string) =>
    new Date(at).toLocaleString("sl-SI", {
      timeZone: "Europe/Ljubljana",
      day: "numeric",
      month: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  if (list.length === 0) {
    return <div className={clsx(CARD, "p-5 text-center text-sm text-gray-500 dark:text-gray-400")}>Ni sprememb.</div>;
  }

  return (
    <>
      <section className={CARD}>
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {list.map((l) => {
            const d = describe(l);
            const a = ACTION[l.action];
            const change = diff(l);
            return (
              <li key={l.id} className="px-4 py-2.5">
                <p className="text-sm">
                  <span className={clsx("font-semibold", a.tone)}>{a.text}</span>
                  <span className="text-gray-400 dark:text-gray-500"> · {SOURCE[l.source]} · </span>
                  <span className="font-medium">{d.title}</span>
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-300">{change || d.sub}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {when(l.at)} · {who(l.actor)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
      {more && (
        <Link
          href={moreHref}
          replace
          scroll={false}
          className="block rounded-lg border border-gray-200 py-2 text-center text-sm font-medium hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800/60"
        >
          Naloži več
        </Link>
      )}
    </>
  );
}

