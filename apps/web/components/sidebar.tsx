"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FocusEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import type { ConversationSummary } from "@/lib/conversations";
import { Brand, Logo } from "./brand";
import { CloseIcon, DataStoreIcon, PlusIcon, SidebarIcon } from "./icons";
import { EDITOR_ID } from "./question-editor";

interface Props {
  chats: ConversationSummary[];
  documentCount: number;
  chatsOpen: boolean;
  /** Stays open and moves the page aside. Otherwise it is a narrow strip. */
  pinned: boolean;
  /** Shown over the page for now. */
  open: boolean;
  onPin: (pinned: boolean) => void;
  onOpen: (open: boolean) => void;
}

const REFUSED_MS = 4000;
const iconButton =
  "grid size-8 shrink-0 place-items-center rounded-lg text-side-quiet transition-colors hover:bg-side-on hover:text-side-ink aria-[current=page]:bg-side-on aria-[current=page]:text-side-ink disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:size-11";
const row = "control flex w-full items-center gap-2.5 rounded-lg px-2.5 font-medium transition-colors";
const newChatLook =
  "border border-side-line bg-side-on enabled:hover:border-side-quiet disabled:cursor-not-allowed disabled:opacity-45";

export function Sidebar({ chats, documentCount, chatsOpen, pinned, open, onPin, onOpen }: Props) {
  const router = useRouter();
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  const [refused, setRefused] = useState(0);
  const inStore = path.startsWith("/data-store") || path.startsWith("/documents");

  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(0), REFUSED_MS);
    return () => clearTimeout(timer);
  }, [refused]);
  useEffect(() => setRefused(0), [path]);

  function newChat() {
    if (path !== "/chat") return router.push("/chat");
    // This chat is still empty, so there is no reason for another one.
    setRefused(Date.now());
    if (!pinned) onOpen(true);
    document.getElementById(EDITOR_ID)?.focus();
  }

  /** The strip opens under a mouse. A finger presses its buttons directly. */
  const hover = (event: PointerEvent, inside: boolean) => {
    if (event.pointerType === "mouse" && !pinned) onOpen(inside);
  };
  function leave(event: FocusEvent) {
    if (open && event.relatedTarget && !nav.current?.contains(event.relatedTarget)) onOpen(false);
  }

  const full = pinned || open;
  return (
    <nav
      ref={nav}
      aria-label="Main"
      onPointerEnter={(event) => hover(event, true)}
      onPointerLeave={(event) => hover(event, false)}
      onBlur={leave}
      onKeyDown={(event) => event.key === "Escape" && onOpen(false)}
      className={`absolute inset-y-3 left-3 z-30 flex-col overflow-hidden rounded-xl border border-side-line bg-side text-side-ink [&_:focus-visible]:-outline-offset-2 [&_:focus-visible]:outline-side-ink ${
        open ? "flex shadow-over" : "hidden wide:flex"
      } ${full ? "w-66" : "w-14"}`}
    >
      {full ? (
        <>
          <div className="flex h-14 shrink-0 items-center justify-between pr-2.5 pl-3.5">
            <Brand />
            <button
              onClick={() => onPin(!pinned)}
              aria-label={pinned ? "Collapse the sidebar" : "Keep the sidebar open"}
              title={pinned ? "Collapse the sidebar" : "Keep the sidebar open"}
              className={`${iconButton} max-wide:hidden`}
            >
              <SidebarIcon />
            </button>
            <button onClick={() => onOpen(false)} aria-label="Close the menu" className={`${iconButton} wide:hidden`}>
              <CloseIcon />
            </button>
          </div>
          <div className="space-y-1.5 px-2.5 pt-1">
            <button onClick={newChat} disabled={!chatsOpen} className={`${row} ${newChatLook}`}>
              <PlusIcon />
              New chat
            </button>
            <Link
              href="/data-store"
              aria-current={inStore ? "page" : undefined}
              className={`${row} text-side-quiet hover:bg-side-on hover:text-side-ink aria-[current=page]:bg-side-on aria-[current=page]:text-side-ink`}
            >
              <DataStoreIcon />
              <span className="flex-1">Data store</span>
              <span className="text-[0.8125rem] tabular-nums">
                {documentCount}
                <span className="sr-only"> {documentCount === 1 ? "document" : "documents"}</span>
              </span>
            </Link>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-5 pb-3">
            <p role="status">
              {refused > 0 && (
                <span className="mb-3.5 block rounded-lg border border-side-line bg-side-on px-3 py-2 text-[0.8125rem]">
                  You are already in an empty chat. Ask something there first.
                </span>
              )}
            </p>
            <h2 className="px-2.5 pb-1.5 text-[0.8125rem] font-medium text-side-faint">Chats</h2>
            {!chatsOpen && (
              <p className="px-2.5 pb-1.5 text-[0.8125rem] text-side-quiet">
                {documentCount === 0
                  ? "Upload a document to start chatting."
                  : "Chats open as soon as the first document is read."}
              </p>
            )}
            <ul>
              {chats.map((chat) => (
                <li key={chat.id}>
                  <Link
                    href={`/chat/${chat.id}`}
                    title={chat.title}
                    aria-current={path === `/chat/${chat.id}` ? "page" : undefined}
                    className="block truncate rounded-lg px-2.5 py-2 text-side-quiet transition-colors hover:bg-side-on hover:text-side-ink aria-[current=page]:bg-side-on aria-[current=page]:text-side-ink pointer-coarse:py-3"
                  >
                    {chat.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 py-3">
          <button onClick={() => onOpen(true)} aria-label="Open the menu" className={`${iconButton} mb-2`}>
            <Logo />
          </button>
          <button
            onClick={newChat}
            disabled={!chatsOpen}
            aria-label="New chat"
            className={`${iconButton} border border-side-line bg-side-on`}
          >
            <PlusIcon />
          </button>
          <Link
            href="/data-store"
            aria-label="Data store"
            aria-current={inStore ? "page" : undefined}
            className={iconButton}
          >
            <DataStoreIcon size={18} />
          </Link>
        </div>
      )}
    </nav>
  );
}
