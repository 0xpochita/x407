"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

const items = [
  { href: "/", label: "Pasar", icon: "home" },
  { href: "/ledger", label: "Ledger", icon: "ledger" },
  { href: "/operator", label: "Operator", icon: "operator" },
  { href: "/join", label: "Gabung", icon: "join" },
] as const;

export function Rail() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/agent") : path.startsWith(href));

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 flex h-16 items-center justify-around border-t border-line bg-bg sm:inset-y-0 sm:left-0 sm:right-auto sm:h-auto sm:w-[72px] sm:flex-col sm:justify-start sm:gap-2 sm:border-t-0 sm:border-r sm:py-4">
      <Link href="/" className="mb-4 hidden size-11 place-items-center rounded-full bg-accent font-mono text-sm font-bold text-white sm:grid" aria-label="x407">
        x4
      </Link>
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          title={it.label}
          aria-current={active(it.href) ? "page" : undefined}
          className={`grid size-12 place-items-center rounded-xl transition-colors ${active(it.href) ? "bg-fg text-bg" : "text-fg hover:bg-surface"}`}
        >
          <Icon name={it.icon} className="size-6" />
          <span className="sr-only">{it.label}</span>
        </Link>
      ))}
    </nav>
  );
}
