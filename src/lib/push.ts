import webpush from "web-push";
import type { createClient } from "@/lib/supabase/server";

// Obvestila (Web Push, 0028): pošlje obvestilo vsem napravam članov z danimi
// imeni (razen meni). Kliče se iz strežniških akcij, ko nastane prošnja za
// potrditev. Napaka pri pošiljanju nikoli ne podre akcije; potekle naročnine
// (404/410) se pobrišejo. Brez ključev VAPID (npr. lokalno brez .env) ne naredi nič.

type Supa = Awaited<ReturnType<typeof createClient>>;
export type PushMessage = { title: string; body: string; url?: string; tag?: string };

let configured: boolean | null = null;
function configure() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!pub && !!priv;
  if (configured) webpush.setVapidDetails("https://kvit-pearl.vercel.app", pub!, priv!);
  return configured;
}

export async function notify(supabase: Supa, names: string[], message: PushMessage) {
  try {
    if (!configure() || names.length === 0) return;
    const { data: targets } = await supabase.rpc("kvit_push_targets", { p_names: [...new Set(names)] });
    if (!targets?.length) return;
    const payload = JSON.stringify({ url: "/", ...message });
    const results = await Promise.allSettled(
      targets.map((t) =>
        webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, {
          TTL: 60 * 60 * 24,
        })
      )
    );
    const gone = targets
      .filter((_, i) => {
        const r = results[i];
        const code = r.status === "rejected" ? (r.reason as { statusCode?: number })?.statusCode : undefined;
        return code === 404 || code === 410;
      })
      .map((t) => t.id);
    if (gone.length) await supabase.rpc("kvit_push_forget", { p_ids: gone });
  } catch {
    /* obvestilo ni bistveno — akcija uspe tudi brez njega */
  }
}
