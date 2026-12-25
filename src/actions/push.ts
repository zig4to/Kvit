"use server";

import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";

// Naročnina te naprave na obvestila (0028). Endpoint je enoličen: ob ponovni
// naročnini se ključi posodobijo.
export async function savePushSubscriptionAction(sub: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<{ error?: string }> {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return { error: "Nisi prijavljen." };
  if (!/^https:\/\//.test(sub.endpoint) || !sub.p256dh || !sub.auth) return { error: "Neveljavna naročnina." };
  const { error } = await supabase
    .from("kvit_push_subscriptions")
    .upsert({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, user_id: user.id }, { onConflict: "endpoint" });
  return error ? { error: "Obvestil ni bilo mogoče vklopiti." } : {};
}

export async function deletePushSubscriptionAction(endpoint: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return { error: "Nisi prijavljen." };
  const { error } = await supabase.from("kvit_push_subscriptions").delete().eq("endpoint", endpoint);
  return error ? { error: "Obvestil ni bilo mogoče izklopiti." } : {};
}
