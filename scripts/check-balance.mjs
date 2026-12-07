// Preizkus izračuna na podatkih iz starega Excela.  node scripts/check-balance.mjs
import assert from "node:assert/strict";
import { addMonths, computeLedger } from "../src/lib/kvit/balance.ts";

const n = (...a) => a.map((amount) => ({ kind: "nakup", amount }));

// Žiga: januar–marec 2026
const ziga = computeLedger(
  [
    { key: "2026-01", fixed: 192, settled: true, entries: n(58, 88.5, 133, 65, 10, 16, 121, 58.48, 0) },
    { key: "2026-02", fixed: 350, settled: true, entries: n(22, 18.52, 11.8) },
    { key: "2026-03", fixed: 60, settled: true, entries: [] },
  ],
  350,
  "2026-03"
);
assert.deepEqual(ziga.map((r) => r.balance), [-357.98, -60.3, -0.3]);
assert.equal(ziga[1].carryIn, -357.98);

// Nejc: april zaključi s 1.428 €, maj: + 350 + posojilo 800 − 150 − 117 − 114
const nejc = computeLedger(
  [
    { key: "2026-04", fixed: 0, settled: true, entries: [{ kind: "posojilo", amount: 1428 }] },
    {
      key: "2026-05",
      fixed: 350,
      settled: true,
      entries: [{ kind: "posojilo", amount: 800 }, ...n(150, 117, 114)],
    },
  ],
  350,
  "2026-05"
);
assert.equal(nejc[1].balance, 2197);

// Manjkajoči meseci dobijo privzeti znesek, prenos teče naprej.
const gap = computeLedger([{ key: "2026-01", fixed: 350, settled: false, entries: [] }], 350, "2026-03");
assert.deepEqual(gap.map((r) => [r.key, r.virtual, r.balance]), [
  ["2026-01", false, 350],
  ["2026-02", true, 700],
  ["2026-03", true, 1050],
]);

// Brez mesecev: začne pri tekočem.
assert.deepEqual(computeLedger([], 350, "2026-11").map((r) => r.balance), [350]);

// Brez lastnih mesecev, a gospodinjstvo začne prej: začne pri startKey.
assert.deepEqual(
  computeLedger([], 350, "2026-12", { "2026-11": 331.7, "2026-12": 100 }, "2026-11").map((r) => [r.key, r.virtual, r.balance]),
  [["2026-11", true, 331.7], ["2026-12", true, 431.7]]
);

assert.equal(addMonths("2026-12", 1), "2027-01");
assert.equal(addMonths("2026-01", -1), "2025-12");

console.log("check-balance: vse OK");

// ===== Delitev stroškov avta =====
const { splitNet, addNets, settlements, dative } = await import("../src/lib/kvit/cars.ts");
const owners = ["Žiga", "Nejc"];
// Passat: Žiga plačal vinjeto 117,50 (neporavnano) → Nejc dolguje 58,75
const passat = splitNet([{ price: 117.5, paid_by: "Žiga", settled: false }], owners);
assert.equal(passat.get("Žiga"), 58.75);
assert.equal(passat.get("Nejc"), -58.75);
// Berlingo: Nejc plačal 58 + 117 → Žiga dolguje 87,50; poravnani se ne štejejo
const berlingo = splitNet(
  [
    { price: 58, paid_by: "Nejc", settled: false },
    { price: 117, paid_by: "Nejc", settled: false },
    { price: 999, paid_by: "Nejc", settled: true },
  ],
  owners
);
assert.equal(berlingo.get("Žiga"), -87.5);
const total = addNets([passat, berlingo]);
assert.deepEqual(settlements(total), [{ from: "Žiga", to: "Nejc", amount: 28.75 }]);
// En lastnik (Megane, mama) — nič se ne deli
assert.deepEqual(settlements(splitNet([{ price: 50, paid_by: "Mama", settled: false }], ["Mama"])), []);
// Plačal nekdo zunaj lastnikov (mama za Passat) → oba dolgujeta njej
assert.deepEqual(settlements(splitNet([{ price: 100, paid_by: "Mama", settled: false }], owners)), [
  { from: "Žiga", to: "Mama", amount: 50 },
  { from: "Nejc", to: "Mama", amount: 50 },
]);
// Po parih: Žiga dolguje Nejcu 182,50 (gume), Nejc Žigi 13,33, Mama Žigi 13,33 → brez „Mama dolguje Nejcu“
const { recordDebts, pairDebts } = await import("../src/lib/kvit/cars.ts");
assert.deepEqual(
  pairDebts([
    ...recordDebts({ price: 365, paid_by: "Nejc", settled: false }, owners),
    { from: "Nejc", to: "Žiga", amount: 13.33 },
    { from: "Mama", to: "Žiga", amount: 13.33 },
  ]),
  [
    { from: "Žiga", to: "Nejc", amount: 169.17 },
    { from: "Mama", to: "Žiga", amount: 13.33 },
  ]
);
assert.deepEqual(recordDebts({ price: 100, paid_by: "Mama", settled: false }, owners), [
  { from: "Žiga", to: "Mama", amount: 50 },
  { from: "Nejc", to: "Mama", amount: 50 },
]);
assert.deepEqual(recordDebts({ price: 50, paid_by: "Mama", settled: false }, ["Mama"]), []);
assert.deepEqual(pairDebts([{ from: "Žiga", to: "Nejc", amount: 10 }, { from: "Nejc", to: "Žiga", amount: 10 }]), []);
assert.equal(dative("Žiga"), "Žigi");
assert.equal(dative("Nejc"), "Nejcu");
assert.equal(dative("Mama"), "Mami");
const { tripCost, pairKey, openRecordDebts } = await import("../src/lib/kvit/cars.ts");
assert.equal(pairKey("Žiga", "Mama"), pairKey("Mama", "Žiga"));
// Mama plača servis Passata: dolgujeta oba; Žiga poravna → ostane Nejc.
assert.deepEqual(
  openRecordDebts({ price: 100, paid_by: "Mama", settled: false, settled_pairs: [pairKey("Žiga", "Mama")] }, ["Žiga", "Nejc"]),
  [{ from: "Nejc", to: "Mama", amount: 50 }]
);
assert.equal(tripCost(120, 6, 1.738), 12.51);
assert.equal(tripCost(50, 7, 1.413), 4.95);
assert.equal(tripCost(0, 6, 1.7), 0);
console.log("check-cars: vse OK");

// Ostalo (0025): enkratno v svoj mesec, ÷ 12 od začetnega meseca, zadnji mesec dobi ostanek.
const { otherForMonth } = await import("../src/lib/kvit/other.ts");
const other = [
  { id: "a", label: "Dimnikar", amount: 100, month: "2026-12-01", months: 12 },
  { id: "b", label: "Servis peči", amount: 80, month: "2027-01-01", months: 1 },
];
assert.deepEqual(otherForMonth(other, "2026-11"), []);
assert.deepEqual(otherForMonth(other, "2026-12").map((o) => [o.label, o.amount, o.index]), [["Dimnikar", 8.33, 1]]);
assert.deepEqual(otherForMonth(other, "2027-01").map((o) => [o.label, o.amount]), [["Dimnikar", 8.33], ["Servis peči", 80]]);
assert.deepEqual(otherForMonth(other, "2027-11").map((o) => o.amount), [8.37]);
assert.deepEqual(otherForMonth(other, "2027-12"), []);
console.log("check-other: vse OK");
