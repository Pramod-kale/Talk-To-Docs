"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CurrentUser } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { DataStoreIcon, ModelsIcon, SignOutIcon, UserIcon } from "./icons";
import { ThemeSwitch } from "./theme-switch";

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
  return letters
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();
}

const item =
  "control flex w-full items-center gap-2.5 rounded-[7px] px-2 text-left transition-colors hover:bg-muted [&_svg]:text-quiet";

export function UserMenu({ user }: { user: CurrentUser }) {
  const path = usePathname();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) setFailed(true);
    else window.location.assign("/sign-in");
  }

  return (
    <div
      ref={box}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      className="absolute top-3 right-4 z-10 wide:top-6.25 wide:right-7.5"
    >
      <button
        ref={button}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Your account"
        className="relative grid size-8 place-items-center rounded-full border border-line-strong bg-muted text-xs font-semibold after:absolute after:-inset-1.5 hover:border-quiet"
      >
        {initialsOf(user.name)}
      </button>
      {open && (
        <div className="card absolute top-10 right-0 w-62 p-1.5 shadow-over">
          <div className="px-2 pt-1.5 pb-2.5">
            <p className="font-semibold break-words">{user.name}</p>
            <p className="text-[0.8125rem] break-words text-quiet">{user.email}</p>
          </div>
          <div className="-mx-1.5 border-y border-line p-1.5">
            <Link href="/settings/models" onClick={() => setOpen(false)} className={item}>
              <ModelsIcon />
              <span className="flex-1">Models</span>
              <span className="text-[0.8125rem] text-quiet">Local</span>
            </Link>
            <Link href="/settings/data-store" onClick={() => setOpen(false)} className={item}>
              <DataStoreIcon />
              Data store settings
            </Link>
            <Link href="/settings/profile" onClick={() => setOpen(false)} className={item}>
              <UserIcon />
              Profile
            </Link>
          </div>
          <div className="-mx-1.5 border-b border-line p-1.5">
            <ThemeSwitch />
          </div>
          <div className="pt-1.5">
            <button onClick={signOut} className={item}>
              <SignOutIcon />
              Sign out
            </button>
            {failed && (
              <p role="alert" className="px-2 pb-1.5 text-danger-ink">
                Could not sign out. Try again.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
