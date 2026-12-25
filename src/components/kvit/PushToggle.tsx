"use client";

import { useEffect, useState } from "react";
import { deletePushSubscriptionAction, savePushSubscriptionAction } from "@/actions/push";

// Obvestila na tej napravi (0028): vklop prosi za dovoljenje, naroči napravo
// prek service workerja in shrani naročnino. Na iPhonu delujejo samo v
// aplikaciji, dodani na začetni zaslon (iOS 16.4+). Lokalno (dev) se SW odjavi,
// zato obvestila delujejo samo v produkciji.

type State = "nalagam" | "ni-podprto" | "dev" | "ios" | "blokirano" | "izklopljeno" | "vklopljeno";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function detect(): Promise<State> {
  if (process.env.NODE_ENV !== "production") return "dev";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !PUBLIC_KEY) {
    return ios && !standalone ? "ios" : "ni-podprto";
  }
  if (Notification.permission === "denied") return "blokirano";
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ? "vklopljeno" : "izklopljeno";
}

export default function PushToggle() {
  const [state, setState] = useState<State>("nalagam");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    detect()
      .then((s) => alive && setState(s))
      .catch(() => alive && setState("ni-podprto"));
    return () => {
      alive = false;
    };
  }, []);

  const enable = async () => {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blokirano" : "izklopljeno");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
      const json = sub.toJSON();
      const res = await savePushSubscriptionAction({
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setState("vklopljeno");
    } catch {
      setError("Obvestil ni bilo mogoče vklopiti.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await deletePushSubscriptionAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("izklopljeno");
    } catch {
      setError("Obvestil ni bilo mogoče izklopiti.");
    } finally {
      setBusy(false);
    }
  };

  const on = state === "vklopljeno";
  const canToggle = state === "vklopljeno" || state === "izklopljeno";
  const hint: Record<State, string> = {
    nalagam: "",
    "ni-podprto": "Ta brskalnik obvestil ne podpira.",
    dev: "Obvestila delujejo samo v objavljeni aplikaciji (ne lokalno).",
    ios: "Na iPhonu dodaj Kvit na začetni zaslon (Deli → Na začetni zaslon) in ga odpri od tam.",
    blokirano: "Obvestila so v brskalniku blokirana — dovoli jih v nastavitvah strani.",
    izklopljeno: "Ko te nekdo prosi za potrditev (strošek, plačilo, poravnava), dobiš obvestilo.",
    vklopljeno: "Na tej napravi dobiš obvestilo, ko kaj čaka na tvojo potrditev.",
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Obvestila na tej napravi</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Obvestila na tej napravi"
          disabled={!canToggle || busy}
          onClick={on ? disable : enable}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
            on ? "bg-rose-500" : "bg-gray-300 dark:bg-gray-700"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
              on ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
      {hint[state] && <p className="text-xs text-gray-500 dark:text-gray-400">{hint[state]}</p>}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
