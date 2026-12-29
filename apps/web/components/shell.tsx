"use client";

import { usePathname } from "next/navigation";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import type { CurrentUser } from "@/lib/api";
import type { ConversationSummary } from "@/lib/conversations";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { Logo } from "./brand";
import { MenuIcon } from "./icons";
import { Sidebar } from "./sidebar";
import { ThemeButton } from "./theme-switch";
import { UserMenu } from "./user-menu";

interface Props {
  user: CurrentUser;
  chats: ConversationSummary[];
  documentCount: number;
  chatsOpen: boolean;
  startPinned: boolean;
  children: ReactNode;
}

const MenuContext = createContext({ open: false, show: () => {} });

/** The frame around every page: a floating sidebar, the user menu, and a sheet for the page itself. */
export function Shell({ user, startPinned, children, ...sidebar }: Props) {
  const path = usePathname();
  const [pinned, setPinned] = useState(startPinned);
  // Open over the page: always on a phone, and on a computer while the sidebar is collapsed.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  function pin(next: boolean) {
    setPinned(next);
    setOpen(false);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "pinned" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <div className="fixed inset-0 overflow-hidden">
      <Sidebar {...sidebar} pinned={pinned} open={open} onPin={pin} onOpen={setOpen} />
      {open && (
        <div aria-hidden onClick={() => setOpen(false)} className="fixed inset-0 z-20 bg-black/40 wide:hidden" />
      )}
      <main
        className={`absolute inset-0 flex flex-col overflow-hidden bg-sheet wide:inset-3 wide:rounded-xl wide:border wide:border-line wide:shadow-control ${
          pinned ? "wide:left-72" : "wide:left-20"
        }`}
      >
        <MenuContext value={{ open, show: () => setOpen(true) }}>{children}</MenuContext>
      </main>
      <div className="absolute top-3 right-4 z-10 flex h-8 items-center gap-2 wide:top-6.25 wide:right-7.5">
        <ThemeButton />
        <UserMenu user={user} />
      </div>
    </div>
  );
}

/** The bar at the top of a page: where the user is, and what can be done here. It leaves room for the look button and the user menu. */
export function PageBar({ children }: { children: ReactNode }) {
  const menu = use(MenuContext);
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line pr-28 pl-2.5 wide:pr-27 wide:pl-6 xl:pl-8">
      <div className="flex items-center gap-1.5 wide:hidden">
        <button onClick={menu.show} aria-label="Open the menu" aria-expanded={menu.open} className="button-icon">
          <MenuIcon />
        </button>
        <Logo />
      </div>
      {children}
    </header>
  );
}

export const BarTitle = ({ children }: { children: ReactNode }) => (
  <p className="min-w-0 flex-1 truncate font-medium max-wide:ml-1">{children}</p>
);
