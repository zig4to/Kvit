// Ostalo (nepogosti stroški, 0025) — čiste funkcije brez importov (uvaža jih
// tudi scripts/check-balance.mjs).

export type OtherCostInput = { id: string; label: string; amount: number; month: string; months: number; note?: string | null; receipt_path?: string | null };
export type OtherShare = {
  id: string;
  label: string;
  amount: number; // del, ki pade na ta mesec
  total: number; // cel znesek stroška
  months: number; // 1 = enkratno, 12 = razdeljeno
  index: number; // kateri mesec od `months` (1 …)
  startKey: string; // YYYY-MM
  note: string | null;
  receiptPath: string | null; // račun (bucket kvit-stroski)
};

const index = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return y * 12 + m - 1;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// Del vsakega stroška, ki pade na mesec `key` (YYYY-MM). Pri delitvi na 12 dobi
// zadnji mesec ostanek, da je vsota natanko cel znesek.
export function otherForMonth(costs: OtherCostInput[], key: string): OtherShare[] {
  const at = index(key);
  const out: OtherShare[] = [];
  for (const c of costs) {
    const startKey = c.month.slice(0, 7);
    const i = at - index(startKey);
    if (i < 0 || i >= c.months) continue;
    const part = round2(c.amount / c.months);
    const amount = i === c.months - 1 ? round2(c.amount - part * (c.months - 1)) : part;
    out.push({ id: c.id, label: c.label, amount, total: c.amount, months: c.months, index: i + 1, startKey, note: c.note ?? null, receiptPath: c.receipt_path ?? null });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, "sl"));
}
