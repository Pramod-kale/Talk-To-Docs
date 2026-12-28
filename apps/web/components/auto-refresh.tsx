"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Loads the page's data again every two seconds while something is in progress. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
