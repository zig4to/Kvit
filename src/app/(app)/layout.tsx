import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { countMyPending, firstName, getMembership } from "@/lib/data/kvit";
import SsoHashCleanup from "@/components/auth/SsoHashCleanup";
import Onboarding from "@/components/kvit/Onboarding";
import RememberHousehold from "@/components/kvit/RememberHousehold";
import BottomNav from "@/components/kvit/BottomNav";
import Toaster from "@/components/ui/Toaster";
import { IconHandshake, IconHistory, IconSettings } from "@/components/ui/icons";

const ICON_BTN =
  "flex h-11 w-11 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200";

// Ogrodje aplikacije Kvit: zgornja vrstica (logo → domov, zgodovina,
// nastavitve), drseča vsebina in spodnja vrstica z glavnimi zavihki
// (BottomNav; pika na Domov, ko te nekaj čaka — countMyPending). Uporabnik
// brez gospodinjstva namesto vsebine vidi Onboarding.
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  const membership = user ? await getMembership(supabase, user.id) : null;
  const pending =
    membership && user
      ? await countMyPending(
          supabase,
          firstName(membership.member.display_name),
          user.id,
          membership.member.role === "mama"
        )
      : 0;

  return (
    <div className="flex h-dvh w-full flex-col">
      <SsoHashCleanup />
      {membership && (
        <RememberHousehold
          name={membership.household.name}
          code={membership.household.invite_code}
          displayName={membership.member.display_name}
          role={membership.member.role === "mama" ? "mama" : "sin"}
        />
      )}
      <header className="shrink-0 border-b border-gray-200 bg-white pt-[env(safe-area-inset-top)] dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex h-13 max-w-xl items-center justify-between px-3">
          <Link href="/" className="flex items-center gap-2 p-1 font-semibold text-rose-600 dark:text-rose-400">
            <IconHandshake className="h-5 w-5" />
            <span>Kvit</span>
          </Link>
          {membership && (
            <nav className="flex items-center">
              <Link href="/zgodovina" aria-label="Zgodovina" title="Zgodovina" className={ICON_BTN}>
                <IconHistory className="h-5 w-5" />
              </Link>
              <Link href="/nastavitve" aria-label="Nastavitve" title="Nastavitve" className={ICON_BTN}>
                <IconSettings className="h-5 w-5" />
              </Link>
            </nav>
          )}
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <main
          className={
            membership
              ? "mx-auto w-full max-w-xl px-4 pt-5 pb-[calc(5rem+env(safe-area-inset-bottom))]"
              : "mx-auto w-full max-w-xl px-4 py-5"
          }
        >
          {membership ? children : <Onboarding email={user?.email ?? null} />}
        </main>
      </div>
      {membership && <BottomNav alert={pending > 0} />}
      <Toaster />
    </div>
  );
}
