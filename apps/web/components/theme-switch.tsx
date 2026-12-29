"use client";

import { useEffect, useState } from "react";
import { applyTheme, type Theme, themeFrom, themes } from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";

const names: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };

/** One press changes between light and dark. The menu also offers to follow the computer. */
export function ThemeButton() {
  function change() {
    const now = themeFrom(document.documentElement.dataset.theme);
    const dark = now === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : now === "dark";
    applyTheme(dark ? "light" : "dark");
  }

  return (
    <button onClick={change} aria-label="Change between light and dark" title="Light or dark" className="button-icon">
      <span className="night:hidden">
        <MoonIcon />
      </span>
      <span className="hidden night:block">
        <SunIcon />
      </span>
    </button>
  );
}

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>();
  useEffect(() => setTheme(themeFrom(document.documentElement.dataset.theme)), []);

  function choose(next: Theme) {
    setTheme(next);
    applyTheme(next);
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
