// Ročno napisani tipi za tabele Kvita v Supabase (predpona `kvit_`).
// Ustrezajo supabase/migrations/0001_init.sql. Ob vsaki novi migraciji, ki
// doda stolpec/tabelo, jih je treba ročno posodobiti.

type Table<Row, Required extends keyof Row> = {
  Relationships: [];
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
};

export type KvitHousehold = {
  id: string;
  name: string;
  invite_code: string;
  created_at: string;
};

export type KvitMember = {
  user_id: string;
  household_id: string;
  display_name: string;
  monthly_amount: number;
  role: MemberRole; // sin = ima mesečni obračun, mama = nadzorna plošča + potrjevanje
  joined_at: string;
};

export type MemberRole = "sin" | "mama";

export type KvitMonth = {
  id: string;
  household_id: string;
  user_id: string;
  month: string; // "YYYY-MM-01"
  fixed_amount: number;
  settled: boolean;
  note: string | null;
  settle_requested_at: string | null; // sin je kliknil „Poravnaj“, čaka na mamo
  settle_amount: number | null; // koliko pravi, da je plačal
  created_at: string;
};

export type EntryKind = "nakup" | "placilo" | "posojilo";
export type EntryProof = "racun" | "potrdilo";

export type KvitEntry = {
  id: string;
  month_id: string;
  kind: EntryKind;
  label: string;
  amount: number;
  proof: EntryProof | null;
  day: string | null; // "YYYY-MM-DD"
  receipt_path: string | null; // slika računa v bucketu kvit-racuni
  created_by: string | null;
  created_at: string;
};

// Dolg do mame (npr. za avto), ločen od mesečnih stroškov.
export type KvitDebt = {
  id: string;
  household_id: string;
  user_id: string;
  label: string;
  amount: number; // prvotni znesek dolga
  started_on: string | null;
  created_at: string;
};

export type KvitDebtPayment = {
  id: string;
  debt_id: string;
  amount: number;
  day: string; // "YYYY-MM-DD"
  note: string;
  // 0014: z mamo v gospodinjstvu čaka na njeno potrditev; šteje samo confirmed.
  // Stanje določa sprožilec v bazi (odjemalec ga ne more nastaviti).
  status: "pending" | "confirmed" | "rejected";
  resolved_at: string | null;
  created_by: string | null;
  created_at: string;
};

// Avti: servisna evidenca skupnih avtov gospodinjstva.
export type KvitCar = {
  id: string;
  household_id: string;
  name: string;
  plate: string;
  photo_path: string | null; // slika v bucketu kvit-avti (namesto logotipa)
  photo_zoom: number; // povečava slike v glavi (1 = cela slika)
  photo_offset: number; // navpični zamik slike v % (negativno = višje)
  owners: string[]; // lastniki — stroški se delijo na enake dele (en lastnik = plača sam)
  driver: string | null; // 0020: kdo avto uporablja in plačuje gorivo (ime)
  fuel: FuelType | null;
  consumption: number | null; // povprečna poraba l/100 km
  position: number;
  created_at: string;
};

export type CarRecordKind = "servis" | "popravilo";

export type KvitCarRecord = {
  id: string;
  car_id: string;
  kind: CarRecordKind;
  day: string | null;
  km: number | null;
  description: string;
  next_service_km: number | null;
  price: number | null;
  paid_by: string;
  settled: boolean;
  settled_pairs: string[]; // 0021: že poravnani pari („Mama|Žiga“), settled = vsi
  note: string;
  created_by: string | null;
  created_at: string;
};

export type KvitCarDeadline = {
  id: string;
  car_id: string;
  name: string;
  valid_from: string | null;
  valid_until: string | null;
  note: string;
  position: number;
};

export type KvitCarSpec = {
  id: string;
  car_id: string;
  name: string;
  value: string;
  note: string;
  position: number;
};

// Poravnava skupnih stroškov avtov: dolžnik prijavi plačilo, upnik potrdi.
export type KvitCarSettlement = {
  id: string;
  household_id: string;
  from_name: string; // dolžnik
  to_name: string; // upnik (potrdi)
  amount: number;
  record_ids: string[]; // vnosi, ki jih plačilo pokrije
  status: "pending" | "confirmed" | "rejected";
  created_by: string | null;
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
  payment_id: string | null; // 0027: plačilo, ki je zaprlo ves dolg para (glava skupka)
};

// Skupni strošek izven avtov (0012): paid_by plačal amount, owed_by dolguje share.
export type KvitSharedExpense = {
  id: string;
  household_id: string;
  label: string;
  amount: number; // cel nakup
  paid_by: string; // ime plačnika
  owed_by: string; // ime dolžnika
  share: number; // koliko dolguje owed_by
  extra_people: number; // 0015: še oseb izven Kvita pri delitvi „Enako“
  day: string;
  settled: boolean;
  // 0027: plačilo med člani (paid_by je plačal owed_by share); pending, dokler
  // prejemnik ne potrdi, samo confirmed šteje v stanje.
  payment: boolean;
  status: "pending" | "confirmed" | "rejected";
  resolved_at: string | null;
  created_by: string | null;
  created_at: string;
};

// Naročnina naprave na obvestila (0028, Web Push).
export type KvitPushSubscription = {
  id: string;
  household_id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
};

export type FuelType = "bencin" | "dizel";

// Dnevnik sprememb Aktualno (0023): skupni stroški, vnosi skupnih avtov,
// potni stroški in plačila; people = vpleteni (imena). Piše ga samo baza.
export type KvitAktualnoLog = {
  id: string;
  household_id: string;
  source: "strosek" | "avto" | "pot" | "placilo";
  row_id: string;
  action: "dodano" | "urejeno" | "izbrisano" | "potrjeno" | "zavrnjeno" | "poravnano" | "odprto";
  people: string[];
  actor: string | null;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
  at: string;
};

// Dnevnik sprememb Skupnega dolga (0022) — piše ga samo baza (sprožilci).
export type DebtLogAction =
  | "dolg_dodan"
  | "dolg_urejen"
  | "dolg_izbrisan"
  | "odplacilo_dodano"
  | "odplacilo_urejeno"
  | "odplacilo_izbrisano"
  | "odplacilo_potrjeno"
  | "odplacilo_zavrnjeno";
export type KvitDebtLog = {
  id: string;
  household_id: string;
  debt_user_id: string;
  debt_id: string;
  payment_id: string | null;
  action: DebtLogAction;
  actor: string | null;
  old: Record<string, string | number | null> | null;
  new: Record<string, string | number | null> | null;
  at: string;
};

// Potni strošek (0020): driver_name je vozil avto uporabnika to_name in mu
// dolguje amount. Druga stran (ne created_by) potrdi; from_debt → ob potrditvi
// potrjeno odplačilo sinovega Skupnega dolga (settled takoj).
export type KvitTrip = {
  id: string;
  household_id: string;
  car_id: string;
  driver_name: string;
  to_name: string;
  km: number;
  consumption: number;
  fuel_price: number;
  amount: number;
  day: string;
  note: string;
  from_debt: boolean;
  status: "pending" | "confirmed" | "rejected";
  settled: boolean;
  debt_payment_id: string | null;
  created_by: string | null;
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
};

// Znana relacija za potni strošek (0024).
export type KvitRoute = {
  id: string;
  household_id: string;
  from_place: string;
  to_place: string;
  km: number;
  created_by: string | null;
  created_at: string;
};

// Mesečni strošek gospodinjstva po kategoriji (0016).
export type CostCategory = "telekom" | "elektrika" | "ogrevanje" | "hrana" | "komunala";
export type KvitHouseholdCost = {
  id: string;
  household_id: string;
  category: CostCategory;
  month: string; // 1. dan meseca
  amount: number;
  created_by: string | null;
  created_at: string;
};

// Ogrevanje (0018): obdobje od natankanja do dneva, ko olja zmanjka.
export type KvitHeatingPeriod = {
  id: string;
  household_id: string;
  started_on: string;
  ended_on: string | null; // null = še traja
  amount: number;
  liters: number | null;
  note: string | null;
  receipt_path: string | null; // 0026, bucket kvit-stroski
  created_by: string | null;
  created_at: string;
};

// 0025: nepogost strošek (Ostalo) — v mesec `month` (months 1) ali ÷ 12 od `month` naprej.
export type KvitOtherCost = {
  id: string;
  household_id: string;
  label: string;
  amount: number;
  month: string; // 1. dan meseca
  months: 1 | 12;
  note: string | null;
  receipt_path: string | null; // 0026, bucket kvit-stroski
  created_by: string | null;
  created_at: string;
};

// 0026: račun mesečne kategorije (več na mesec), bucket kvit-stroski.
export type KvitCostReceipt = {
  id: string;
  household_id: string;
  category: "telekom" | "elektrika" | "hrana" | "komunala";
  month: string;
  path: string;
  created_by: string | null;
  created_at: string;
};

export type KvitMembership = {
  member: KvitMember;
  household: KvitHousehold;
};

export type Database = {
  public: {
    Tables: {
      kvit_households: Table<KvitHousehold, "name">;
      kvit_members: Table<KvitMember, "user_id" | "household_id">;
      kvit_months: Table<KvitMonth, "household_id" | "user_id" | "month">;
      kvit_entries: Table<KvitEntry, "month_id" | "amount">;
      kvit_debts: Table<KvitDebt, "household_id" | "user_id" | "amount">;
      kvit_debt_payments: Table<KvitDebtPayment, "debt_id" | "amount">;
      kvit_cars: Table<KvitCar, "household_id" | "name">;
      kvit_car_records: Table<KvitCarRecord, "car_id" | "kind">;
      kvit_car_deadlines: Table<KvitCarDeadline, "car_id" | "name">;
      kvit_car_specs: Table<KvitCarSpec, "car_id" | "name">;
      kvit_car_settlements: Table<KvitCarSettlement, "from_name" | "to_name" | "amount">;
      kvit_household_costs: Table<KvitHouseholdCost, "category" | "month" | "amount">;
      kvit_heating_periods: Table<KvitHeatingPeriod, "started_on" | "amount">;
      kvit_shared_expenses: Table<KvitSharedExpense, "label" | "amount" | "paid_by" | "owed_by" | "share">;
      kvit_aktualno_log: Table<KvitAktualnoLog, "household_id" | "source" | "row_id" | "action" | "people">;
      kvit_debt_log: Table<KvitDebtLog, "household_id" | "debt_user_id" | "debt_id" | "action">;
      kvit_routes: Table<KvitRoute, "household_id" | "from_place" | "to_place" | "km">;
      kvit_push_subscriptions: Table<KvitPushSubscription, "endpoint" | "p256dh" | "auth">;
      kvit_other_costs: Table<KvitOtherCost, "label" | "amount" | "month">;
      kvit_cost_receipts: Table<KvitCostReceipt, "category" | "month" | "path">;
      kvit_trips: Table<
        KvitTrip,
        "car_id" | "driver_name" | "to_name" | "km" | "consumption" | "fuel_price" | "amount"
      >;
    };
    Views: Record<string, never>;
    Functions: {
      kvit_my_household: { Args: Record<string, never>; Returns: string };
      kvit_create_household: {
        Args: { p_name: string; p_display_name: string };
        Returns: string;
      };
      kvit_join_household: {
        Args: { p_code: string; p_display_name: string; p_role?: MemberRole };
        Returns: string;
      };
      kvit_confirm_month: { Args: { p_month_id: string }; Returns: undefined };
      kvit_reject_month: { Args: { p_month_id: string }; Returns: undefined };
      kvit_confirm_debt_payment: { Args: { p_id: string }; Returns: undefined };
      kvit_reject_debt_payment: { Args: { p_id: string }; Returns: undefined };
      kvit_confirm_trip: { Args: { p_id: string }; Returns: undefined };
      // 0019: vsota zapravljenega v Cekarju po mesecih (month = 1. dan)
      kvit_cekar_food: { Args: { p_from: string }; Returns: { month: string; amount: number }[] };
      kvit_push_targets: {
        Args: { p_names: string[] };
        Returns: { id: string; endpoint: string; p256dh: string; auth: string }[];
      };
      kvit_push_forget: { Args: { p_ids: string[] }; Returns: undefined };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
