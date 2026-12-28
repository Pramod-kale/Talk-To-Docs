"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type KeyboardEvent, useId, useState } from "react";
import { FormError } from "@/components/field";
import { errorFrom } from "@/lib/documents";

/** Starts a conversation, or continues one if it gets an id. */
export function QuestionForm({ conversationId, disabled }: { conversationId?: string; disabled?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(event?: FormEvent) {
    event?.preventDefault();
    if (busy || disabled || !text.trim()) return;
    setBusy(true);
    setError("");
    const path = conversationId ? `/api/conversations/${conversationId}/questions` : "/api/conversations";
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: text }),
    }).catch(() => undefined);
    if (!res?.ok) {
      setError(await errorFrom(res, "The question did not go through. Please try again."));
      setBusy(false);
      return;
    }
    if (conversationId) {
      setText("");
      setBusy(false);
      router.refresh();
    } else router.push(`/chat/${(await res.json()).conversation.id}`);
  }

  function sendOnEnter(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask();
  }

  return (
    <form onSubmit={ask} className="space-y-3">
      <label htmlFor={id} className="block font-medium">
        {conversationId ? "Ask a follow-up" : "Ask about your documents"}
      </label>
      <div className="flex items-end gap-3">
        <textarea
          id={id}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={sendOnEnter}
          rows={2}
          maxLength={1000}
          className="min-w-0 flex-1 resize-y rounded-lg border border-line bg-card px-3 py-2"
        />
        <button className="button-primary" disabled={busy || disabled || !text.trim()}>
          {busy ? "Asking…" : "Ask"}
        </button>
      </div>
      <FormError message={error} />
    </form>
  );
}
