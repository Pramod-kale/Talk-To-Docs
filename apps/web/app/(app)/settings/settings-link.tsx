"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SettingsLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      aria-current={usePathname() === href ? "page" : undefined}
      className="control flex items-center rounded-lg px-3 font-medium text-quiet transition-colors hover:bg-muted hover:text-ink aria-[current=page]:bg-muted aria-[current=page]:text-ink"
    >
      {children}
    </Link>
  );
}
