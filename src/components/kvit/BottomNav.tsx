"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "@/lib/utils/clsx";
import { IconBasket, IconCar, IconHandCoins, IconHome } from "@/components/ui/icons";

const TABS = [
  { href: "/", label: "Domov", Icon: IconHome },
  { href: "/lajf", label: "Lajf", Icon: IconBasket },
  { href: "/dolg", label: "Dolg", Icon: IconHandCoins },
  { href: "/avti", label: "Avti", Icon: IconCar },
];

// Spodnja vrstica z glavnimi zavihki (na dosegu palca), aktivni je obarvan.
// Pritrjena na dno zaslona (fixed), da je na telefonu vedno vidna, tudi ko
// brskalnik skrije/pokaže naslovno vrstico; layout vsebini doda spodnji odmik.
// `alert` = pika na Domov, ko te nekaj čaka na potrditev (šteje layout).
export default function BottomNav({ alert }: { alert: boolean }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" || path === "/aktualno" : path.startsWith(href));
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-gray-800 dark:bg-gray-900">
      <div className="mx-auto grid max-w-xl grid-cols-4">
        {TABS.map(({ href, label, Icon }) => {
          const on = active(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={clsx(
                "relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                on
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
              )}
            >
              <span className="relative">
                <Icon className="h-[22px] w-[22px]" />
                {href === "/" && alert && (
                  <span
                    aria-label="Nekaj čaka na potrditev"
                    className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-rose-600 ring-2 ring-white dark:bg-rose-400 dark:ring-gray-900"
                  />
                )}
              </span>
              {label}
              <span className={clsx("h-[3px] w-5 rounded-full", on ? "bg-rose-600 dark:bg-rose-400" : "bg-transparent")} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
