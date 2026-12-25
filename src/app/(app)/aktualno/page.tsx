import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import AktualnoHistory from "@/components/kvit/AktualnoHistory";
import { IconArrowLeft } from "@/components/ui/icons";

// Zgodovina Aktualno (klik na glavo kartice). Isti pogled je zavihek Aktualno
// na /zgodovina — vsebina je v AktualnoHistory.

export default async function AktualnoPage({
  searchParams,
}: {
  searchParams: Promise<{ oseba?: string; n?: string; pogled?: string }>;
}) {
  const supabase = await createClient();
  const [user, params] = await Promise.all([getAuthUser(supabase), searchParams]);
  if (!user) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Link
          href="/"
          aria-label="Nazaj"
          className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <IconArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-lg font-semibold">Aktualno — zgodovina</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">Transakcije med tabo in ostalima</p>
        </div>
      </div>
      <AktualnoHistory userId={user.id} params={params} base="/aktualno" />
    </div>
  );
}
