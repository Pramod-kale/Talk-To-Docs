"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const inside: Record<string, string[]> = { "/library": ["/library", "/documents"] };

export function NavLink({ href, children }: { href: string; children: string }) {
  const path = usePathname();
  const current = (inside[href] ?? [href]).some((start) => path.startsWith(start));
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className="text-quiet hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
    >
      {children}
    </Link>
  );
}
