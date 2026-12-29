"use client";

import { useEffect, useState } from "react";
import { type Theme, THEME_COOKIE, themeFrom, themes } from "@/lib/theme";

const names: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>();
  useEffect(() => setTheme(themeFrom(document.documentElement.dataset.theme)), []);

  function choose(next: Theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <div role="group" aria-label="Look" className="grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5">
      {themes.map((t) => (
        <button
          key={t}
          onClick={() => choose(t)}
          aria-pressed={t === theme}
          className="h-7 rounded-md text-[0.8125rem] font-medium text-quiet hover:text-ink aria-pressed:bg-sheet aria-pressed:text-ink aria-pressed:shadow-control pointer-coarse:h-9"
        >
          {names[t]}
        </button>
      ))}
    </div>
  );
}
