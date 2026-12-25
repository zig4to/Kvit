"use client";

import { useSyncExternalStore } from "react";

// Kratko obvestilo po dejanju („Strošek dodan“), po želji z gumbom Razveljavi.
// toast() kliče kdorkoli na odjemalcu; <Toaster /> je enkrat v layoutu, nad
// spodnjo vrstico zavihkov. Hkrati je prikazano samo zadnje obvestilo.

type Toast = { id: number; text: string; undo?: () => unknown };

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string, undo?: () => unknown) {
  clearTimeout(timer);
  current = { id: ++seq, text, undo };
  emit();
  timer = setTimeout(dismiss, undo ? 6000 : 3500);
}

function dismiss() {
  clearTimeout(timer);
  current = null;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export default function Toaster() {
  const t = useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  );
  if (!t) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4"
    >
      <div
        key={t.id}
        className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-xl bg-gray-900 px-4 py-2.5 text-sm text-white shadow-lg dark:bg-gray-100 dark:text-gray-900"
      >
        <span className="min-w-0">{t.text}</span>
        {t.undo ? (
          <button
            type="button"
            onClick={() => {
              const undo = t.undo!;
              dismiss();
              undo();
            }}
            className="shrink-0 font-semibold text-rose-300 hover:underline dark:text-rose-600"
          >
            Razveljavi
          </button>
        ) : (
          <button type="button" onClick={dismiss} aria-label="Zapri" className="shrink-0 text-gray-400 hover:text-white dark:hover:text-gray-900">
            ×
          </button>
        )}
      </div>
    </div>
  );
}
