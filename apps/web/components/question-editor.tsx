"use client";

import { useRouter } from "next/navigation";
import { type ClipboardEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { FormError } from "@/components/field";
import { MAX_QUESTION } from "@/lib/conversations";
import { errorFrom } from "@/lib/documents";
import { readEditor } from "@/lib/rich-text";
import { BulletsIcon, NumbersIcon, ReplyIcon, SendIcon } from "./icons";

/** So that the sidebar can bring the user back to an empty chat. */
export const EDITOR_ID = "question";

interface Props {
  /** Continues this conversation. Without it, the question starts one. */
  conversationId?: string;
  /** While an answer is being written, or if there is nothing to ask about. */
  disabled?: boolean;
  /** The part of an answer that the user replies to. */
  replyTo?: string;
  onReplyDone?: () => void;
  /** Something the user should know before asking. */
  note?: ReactNode;
}

export function QuestionEditor({ conversationId, disabled, replyTo, onReplyDone, note }: Props) {
  const router = useRouter();
  const editor = useRef<HTMLDivElement>(null);
  const [length, setLength] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hint = !conversationId ? "Ask a question" : replyTo ? "Ask about this part" : "Ask a follow-up";
  const tooLong = length > MAX_QUESTION;
  const canSend = length > 0 && !tooLong && !busy && !disabled;

  useEffect(() => {
    if (replyTo) editor.current?.focus();
  }, [replyTo]);

  const measure = () => setLength(readEditor(editor.current!).text.length);

  function format(command: string) {
    editor.current!.focus();
    // Marked as outdated, but every browser has it, and it keeps undo working.
    document.execCommand(command);
    measure();
  }

  async function ask() {
    const { text, marks } = readEditor(editor.current!);
    if (!canSend || !text) return;
    setBusy(true);
    setError("");
    const path = conversationId ? `/api/conversations/${conversationId}/questions` : "/api/conversations";
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: text, marks, replyTo }),
    }).catch(() => undefined);
    if (!res?.ok) {
      setError(await errorFrom(res, "The question did not go through. Please try again."));
      setBusy(false);
      return;
    }
    if (conversationId) {
      editor.current!.replaceChildren();
      setLength(0);
      setBusy(false);
      onReplyDone?.();
    } else router.push(`/chat/${(await res.json()).conversation.id}`);
    // Also brings the new chat into the sidebar.
    router.refresh();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    const inList = document.getSelection()?.anchorNode?.parentElement?.closest("li") ?? null;
    const anchor = document.getSelection()?.anchorNode;
    // In a list, Enter makes the next item. An empty item ends the list.
    if ((inList || anchor?.nodeName === "LI") && !event.metaKey && !event.ctrlKey) return;
    event.preventDefault();
    void ask();
  }

  function paste(event: ClipboardEvent) {
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
  }

  const tool = (command: string, label: string, content: ReactNode) => (
    <button
      type="button"
      // Keeps the selection in the text.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => format(command)}
      aria-label={label}
      title={label}
      className="button-icon"
    >
      {content}
    </button>
  );

  return (
    <div className="shrink-0 px-4 pb-4 wide:px-6 wide:pb-5 xl:px-8">
      <form
        aria-label={hint}
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
        className="mx-auto max-w-215"
      >
        {note && <p className="mb-2 text-[0.8125rem] break-words text-quiet">{note}</p>}
        <FormError message={error} />
        <div className="mt-1 overflow-hidden rounded-xl border border-line-strong bg-field shadow-field transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
          {replyTo && (
            <div className="mx-2 mt-2 flex items-center gap-2.5 rounded-lg bg-pick py-1 pr-1 pl-3">
              <span className="text-accent-ink">
                <ReplyIcon />
              </span>
              <span className="shrink-0 font-medium">Reply to</span>
              <span data-part className="min-w-0 flex-1 truncate">
                {replyTo}
              </span>
              <button type="button" onClick={onReplyDone} className="button h-8 px-2.5 text-quiet hover:text-ink">
                Remove
              </button>
            </div>
          )}
          <div className="relative">
            {length === 0 && (
              <span aria-hidden className="pointer-events-none absolute top-3.5 left-4 text-base text-faint">
                {hint}
              </span>
            )}
            <div
              ref={editor}
              id={EDITOR_ID}
              contentEditable
              role="textbox"
              aria-multiline
              aria-label={hint}
              onInput={measure}
              onKeyDown={onKeyDown}
              onPaste={paste}
              onDrop={(event) => event.preventDefault()}
              className="max-h-[34vh] min-h-19 overflow-y-auto px-4 pt-3.5 pb-1.5 text-base break-words whitespace-pre-wrap outline-none [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
            />
          </div>
          <div className="flex items-center gap-0.5 px-2 pt-1.5 pb-2">
            {tool("bold", "Bold", <span className="text-[0.9375rem] font-bold">B</span>)}
            {tool("italic", "Italic", <span className="text-[0.9375rem] italic">I</span>)}
            {tool("insertUnorderedList", "Bulleted list", <BulletsIcon />)}
            {tool("insertOrderedList", "Numbered list", <NumbersIcon />)}
            <p
              role="status"
              className={`flex-1 px-2.5 text-right text-[0.8125rem] ${tooLong ? "text-danger-ink" : "text-quiet"}`}
            >
              {length > MAX_QUESTION * 0.8 ? (
                `${length.toLocaleString("en")} of 1,000 characters`
              ) : (
                <span className="max-wide:hidden">Shift + Enter for a new line</span>
              )}
            </p>
            <button
              disabled={!canSend}
              className="button-primary disabled:bg-muted disabled:text-faint disabled:opacity-100 disabled:shadow-none"
            >
              {busy ? "Asking…" : "Ask"}
              <SendIcon />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
