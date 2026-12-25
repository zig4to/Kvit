import Link from "next/link";
import clsx from "@/lib/utils/clsx";
import { createClient } from "@/lib/supabase/server";
import { firstName } from "@/lib/data/kvit";
import { dative, pairKey, recordDebts, type Debt } from "@/lib/kvit/cars";
import { monthLabel } from "@/lib/kvit/balance";
import { formatEur, kmText } from "@/lib/kvit/text";
import AktualnoLog from "@/components/kvit/AktualnoLog";
import {
  IconCar,
  IconCheck,
  IconChevronDown,
  IconHandCoins,
  IconPlus,
  IconWrench,
} from "@/components/ui/icons";

// Zgodovina Aktualno (/aktualno = klik na glavo kartice, in zavihek Aktualno na
// /zgodovina; base = pot s parametri strani, na katero vodijo povezave): vse transakcije med prijavljenim
// in vsako od drugih oseb — skupni stroški, vnosi skupnih avtov, potni stroški
// in plačila (poravnave). ?oseba=<ime> omeji na eno osebo, ?n= koliko vrstic,
// ?pogled=spremembe → dnevnik sprememb (AktualnoLog, 0023). Potrjena poravnava
// je zložljiv skupek: plačilo + vnosi, ki jih je pokrilo (record_ids).

type Kind = "strosek" | "avto" | "pot" | "placilo";
type Item = {
  id: string;
  base: string; // id vrstice v bazi (za record_ids poravnave)
  day: string;
  kind: Kind;
  text: string;
  detail: string;
  other: string; // druga oseba
  mine: number; // + meni dolguje / dobil sem, − dolgujem / plačal sem
  status: "odprto" | "poravnano" | "caka" | "zavrnjeno" | "od-dolga";
};
type Group = { id: string; day: string; other: string; pay: Item; items: Item[] };
type Row = { group: Group; day: string; other: string } | { item: Item; day: string; other: string };

const PAGE = 40;
const CARD = "rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900";
const NUM = new Intl.NumberFormat("sl-SI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number) => (n < 0 ? `−${NUM.format(-n)}` : n > 0 ? `+${NUM.format(n)}` : NUM.format(n));
const round2 = (n: number) => Math.round(n * 100) / 100;
const fmtDay = (d: string) => {
  const [, m, day] = d.split("-");
  return `${Number(day)}. ${Number(m)}.`;
};

export default async function AktualnoHistory({
  userId,
  params,
  base,
}: {
  userId: string;
  params: { oseba?: string; n?: string; pogled?: string };
  base: string;
}) {
  const supabase = await createClient();

  const [{ data: members }, { data: cars }, { data: records }, { data: expenses }, { data: trips }, { data: settlements }] =
    await Promise.all([
      supabase.from("kvit_members").select("user_id, display_name, role").order("joined_at"),
      supabase.from("kvit_cars").select("id, name, owners"),
      supabase
        .from("kvit_car_records")
        .select("id, car_id, day, created_at, description, price, paid_by, settled, settled_pairs")
        .not("price", "is", null),
      supabase.from("kvit_shared_expenses").select("*"),
      supabase.from("kvit_trips").select("*"),
      supabase.from("kvit_car_settlements").select("*").neq("status", "rejected"),
    ]);
  const meRow = (members ?? []).find((m) => m.user_id === userId);
  if (!meRow) return null; // layout pokaže Onboarding
  const me = firstName(meRow.display_name);
  // Drugi dve osebi (sinova najprej, mama na koncu).
  const others = [...(members ?? [])]
    .sort((a, b) => Number(a.role === "mama") - Number(b.role === "mama"))
    .map((m) => firstName(m.display_name))
    .filter((n) => n && n !== me);
  const person = others.includes(params.oseba ?? "") ? params.oseba! : null;
  const limit = Math.max(PAGE, Math.min(1000, Number(params.n) || PAGE));

  const items: Item[] = [];
  // Moj delež dolgov z eno osebo (iz dolgov vnosa).
  const withOther = (debts: Debt[], other: string) =>
    round2(
      debts
        .filter((d) => (d.from === me && d.to === other) || (d.from === other && d.to === me))
        .reduce((a, d) => a + (d.to === me ? d.amount : -d.amount), 0)
    );

  // Vnosi skupnih avtov (servis, popravilo …) s ceno.
  const carById = new Map((cars ?? []).map((c) => [c.id, c]));
  for (const r of records ?? []) {
    const car = carById.get(r.car_id);
    if (!car || car.owners.length < 2 || !r.paid_by.trim() || !(Number(r.price) > 0)) continue;
    const debts = recordDebts({ price: Number(r.price), paid_by: r.paid_by, settled: false }, car.owners);
    for (const other of others) {
      const mine = withOther(debts, other);
      if (mine === 0) continue;
      items.push({
        id: `${r.id}-${other}`,
        base: r.id,
        day: r.day ?? r.created_at.slice(0, 10),
        kind: "avto",
        text: r.description.trim() || "Strošek avta",
        detail: `${car.name} · ${formatEur(Number(r.price))} · plačal ${r.paid_by === me ? "ti" : r.paid_by}`,
        other,
        mine,
        status: r.settled || r.settled_pairs.includes(pairKey(me, other)) ? "poravnano" : "odprto",
      });
    }
  }

  // Skupni stroški (Dodaj strošek) in plačila med člani (0027, payment).
  for (const e of expenses ?? []) {
    const other = e.paid_by === me ? e.owed_by : e.owed_by === me ? e.paid_by : null;
    if (!other) continue;
    const share = Number(e.share);
    const note = e.label.trim();
    items.push({
      id: e.id,
      base: e.id,
      day: e.day,
      kind: e.payment ? "placilo" : "strosek",
      text: e.payment
        ? e.paid_by === me
          ? `Plačal si ${dative(other)}`
          : `${other} ti je plačal`
        : note || "Strošek",
      detail: e.payment
        ? note && note !== "Plačilo"
          ? note
          : "plačilo"
        : `${formatEur(Number(e.amount))} · plačal ${e.paid_by === me ? "ti" : e.paid_by}`,
      other,
      mine: e.paid_by === me ? share : -share,
      status:
        e.status === "pending" ? "caka" : e.status === "rejected" ? "zavrnjeno" : e.settled ? "poravnano" : "odprto",
    });
  }

  // Potni stroški.
  for (const t of trips ?? []) {
    const other = t.driver_name === me ? t.to_name : t.to_name === me ? t.driver_name : null;
    if (!other) continue;
    const amount = Number(t.amount);
    items.push({
      id: t.id,
      base: t.id,
      day: t.day,
      kind: "pot",
      text: `Potni strošek · ${kmText(Number(t.km))} km`,
      detail: `${carById.get(t.car_id)?.name ?? "Avto"} · vozil ${t.driver_name === me ? "ti" : t.driver_name}${t.note ? ` · ${t.note}` : ""}`,
      other,
      mine: t.to_name === me ? amount : -amount,
      status:
        t.status === "pending"
          ? "caka"
          : t.status === "rejected"
            ? "zavrnjeno"
            : t.from_debt
              ? "od-dolga"
              : t.settled
                ? "poravnano"
                : "odprto",
    });
  }

  // Plačila (poravnave): dolžnik je plačal upniku. Potrjena poravnava pobere
  // svoje vnose (istega para) v skupek.
  const groups: Group[] = [];
  const grouped = new Set<string>();
  for (const s of settlements ?? []) {
    const other = s.from_name === me ? s.to_name : s.to_name === me ? s.from_name : null;
    if (!other) continue;
    const amount = Number(s.amount);
    const pay: Item = {
      id: s.id,
      base: s.id,
      day: (s.resolved_at ?? s.created_at).slice(0, 10),
      kind: "placilo",
      text: s.from_name === me ? `Plačal si ${dative(other)}` : `${other} ti je plačal`,
      detail: s.status === "pending" ? "čaka na potrditev" : "poravnava",
      other,
      // Plačilo izravna dolg: kdor je plačal, je na boljšem.
      mine: s.from_name === me ? amount : -amount,
      status: s.status === "pending" ? "caka" : "poravnano",
    };
    const ids = new Set(s.record_ids);
    const covered =
      s.status === "confirmed" ? items.filter((i) => i.other === other && ids.has(i.base) && !grouped.has(i.id)) : [];
    if (covered.length === 0) {
      items.push(pay);
      continue;
    }
    covered.forEach((i) => grouped.add(i.id));
    // Plačilo, ki je zaprlo dolg (payment_id), je glava skupka, ne postavka.
    const listed = covered.filter((i) => i.base !== s.payment_id);
    const payItem = covered.find((i) => i.base === s.payment_id);
    groups.push({
      id: s.id,
      day: payItem?.day ?? pay.day,
      other,
      pay: payItem ? { ...pay, day: payItem.day } : pay,
      items: listed.sort(byDayDesc),
    });
  }

  const rows: Row[] = [
    ...items.filter((i) => !grouped.has(i.id)).map((item) => ({ item, day: item.day, other: item.other })),
    ...groups.map((group) => ({ group, day: group.day, other: group.other })),
  ];
  const shown = rows.filter((r) => !person || r.other === person).sort(byDayDesc);
  const page = shown.slice(0, limit);
  const months = new Map<string, Row[]>();
  for (const r of page) {
    const k = r.day.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), r]);
  }

  const log = params.pogled === "spremembe";
  const href = (oseba: string | null, n?: number, spremembe = log) => {
    const q = new URLSearchParams();
    if (oseba) q.set("oseba", oseba);
    if (spremembe) q.set("pogled", "spremembe");
    if (n) q.set("n", String(n));
    const s = q.toString();
    return s ? `${base}${base.includes("?") ? "&" : "?"}${s}` : base;
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-4 border-b border-gray-200 text-sm font-medium dark:border-gray-800">
        {[
          { id: false, label: "Transakcije" },
          { id: true, label: "Spremembe" },
        ].map((v) => (
          <Link
            key={v.label}
            href={href(person, undefined, v.id)}
            replace
            className={clsx(
              "-mb-px border-b-2 px-1 pb-2",
              log === v.id
                ? "border-rose-500 text-gray-900 dark:text-gray-100"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            )}
          >
            {v.label}
          </Link>
        ))}
      </div>

      <div
        className="grid gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-800"
        style={{ gridTemplateColumns: `repeat(${others.length + 1}, minmax(0, 1fr))` }}
      >
        {[null, ...others].map((o) => (
          <Link
            key={o ?? "vsi"}
            href={href(o)}
            replace
            className={clsx(
              "rounded-md px-1 py-1.5 text-center text-sm font-medium",
              person === o
                ? "bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-gray-100"
                : "text-gray-500 dark:text-gray-400"
            )}
          >
            {o ?? "Vsi"}
          </Link>
        ))}
      </div>

      {log ? (
        <AktualnoLog
          me={me}
          person={person}
          limit={limit}
          userId={userId}
          nameOf={new Map((members ?? []).map((m) => [m.user_id, firstName(m.display_name)]))}
          moreHref={href(person, limit + PAGE)}
        />
      ) : page.length === 0 ? (
        <div className={clsx(CARD, "p-5 text-center text-sm text-gray-500 dark:text-gray-400")}>Ni transakcij.</div>
      ) : (
        // Meseci zložljivi, odprt najnovejši (group/mesec, da se ne tepe z
        // group-open skupka poravnave v GroupRow).
        [...months].map(([k, list], idx) => (
          <details key={k} open={idx === 0} className={clsx(CARD, "group/mesec overflow-hidden")}>
            <summary className="flex cursor-pointer list-none items-center gap-2 border-gray-100 px-4 py-2.5 font-semibold hover:bg-gray-50 group-open/mesec:border-b dark:border-gray-800 dark:hover:bg-gray-800/60 [&::-webkit-details-marker]:hidden">
              <IconChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-gray-400 transition-transform group-open/mesec:rotate-0" />
              <span className="flex-1">{monthLabel(k)}</span>
              <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{list.length}</span>
            </summary>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {list.map((r) =>
                "group" in r ? (
                  <GroupRow key={r.group.id} group={r.group} showOther={!person} />
                ) : (
                  <ItemRow key={r.item.id} item={r.item} showOther={!person} />
                )
              )}
            </ul>
          </details>
        ))
      )}

      {!log && shown.length > page.length && (
        <Link
          href={href(person, limit + PAGE)}
          replace
          scroll={false}
          className="block rounded-lg border border-gray-200 py-2 text-center text-sm font-medium hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800/60"
        >
          Naloži več
        </Link>
      )}
    </div>
  );
}

const byDayDesc = (a: { day: string }, b: { day: string }) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);

function ItemBody({ item: i, showOther }: { item: Item; showOther: boolean }) {
  return (
    <>
      <span className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
        <KindIcon kind={i.kind} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={i.text}>
          {i.text}
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {fmtDay(i.day)} · {showOther ? `${i.other} · ` : ""}
          {i.detail}
        </p>
      </div>
      <div className="flex-shrink-0 text-right">
        <Amount n={i.mine} struck={i.status === "zavrnjeno"} />
        <Status status={i.status} />
      </div>
    </>
  );
}

function ItemRow({ item, showOther }: { item: Item; showOther: boolean }) {
  return (
    <li className="flex items-start gap-3 px-4 py-2.5">
      <ItemBody item={item} showOther={showOther} />
    </li>
  );
}

// Poravnava kot skupek: glava = plačilo, odprto = vnosi, ki jih je pokrila.
function GroupRow({ group: g, showOther }: { group: Group; showOther: boolean }) {
  const sum = round2(g.items.reduce((a, i) => a + i.mine, 0));
  const rest = round2(sum + g.pay.mine);
  const n = g.items.length;
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/60 [&::-webkit-details-marker]:hidden">
          <ItemBody
            item={{ ...g.pay, detail: `poravnava · ${n} ${n === 1 ? "postavka" : n === 2 ? "postavki" : n < 5 ? "postavke" : "postavk"}` }}
            showOther={showOther}
          />
          <IconChevronDown className="mt-1.5 h-4 w-4 shrink-0 -rotate-90 text-gray-400 transition-transform group-open:rotate-0" />
        </summary>
        <ul className="divide-y divide-gray-100 border-t border-gray-100 bg-gray-50/60 pl-6 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-800/30">
          {g.items.map((i) => (
            <ItemRow key={i.id} item={i} showOther={false} />
          ))}
          <li className="flex items-center justify-between px-4 py-2 text-xs text-gray-500 dark:text-gray-400">
            <span>Postavke skupaj</span>
            <Amount n={sum} />
          </li>
          {rest !== 0 && (
            <li className="flex items-center justify-between px-4 py-2 text-xs text-gray-500 dark:text-gray-400">
              <span>Razlika po plačilu</span>
              <Amount n={rest} />
            </li>
          )}
        </ul>
      </details>
    </li>
  );
}

function Amount({ n, struck }: { n: number; struck?: boolean }) {
  return (
    <p
      className={clsx(
        "text-sm font-semibold tabular-nums",
        struck
          ? "text-gray-400 line-through"
          : n > 0
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-rose-600 dark:text-rose-400"
      )}
    >
      {signed(n)}
    </p>
  );
}

function KindIcon({ kind }: { kind: Kind }) {
  const c = "h-4 w-4";
  if (kind === "avto") return <IconWrench className={c} />;
  if (kind === "pot") return <IconCar className={c} />;
  if (kind === "placilo") return <IconHandCoins className={c} />;
  return <IconPlus className={c} />;
}

function Status({ status }: { status: Item["status"] }) {
  const map = {
    odprto: { text: "odprto", tone: "text-gray-500 dark:text-gray-400" },
    poravnano: { text: "poravnano", tone: "text-emerald-600 dark:text-emerald-400" },
    caka: { text: "čaka", tone: "text-amber-600 dark:text-amber-400" },
    zavrnjeno: { text: "zavrnjeno", tone: "text-gray-400" },
    "od-dolga": { text: "od dolga", tone: "text-emerald-600 dark:text-emerald-400" },
  } as const;
  const s = map[status];
  return (
    <p className={clsx("flex items-center justify-end gap-0.5 text-xs", s.tone)}>
      {(status === "poravnano" || status === "od-dolga") && <IconCheck className="h-3 w-3" />}
      {s.text}
    </p>
  );
}
