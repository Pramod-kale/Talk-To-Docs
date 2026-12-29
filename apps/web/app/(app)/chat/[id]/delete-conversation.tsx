"use client";

import { TrashIcon } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteConversation({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "confirming" | "busy" | "failed">("idle");

  async function remove() {
    setState("busy");
    const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" }).catch(() => undefined);
    if (!res?.ok) return setState("failed");
    router.replace("/chat");
    router.refresh();
  }

  if (state === "idle" || state === "failed") {
    return (
      <>
        {state === "failed" && (
          <p role="alert" className="self-center text-[0.8125rem] text-danger-ink">
            Could not delete it. Try again.
          </p>
        )}
        <button
          onClick={() => setState("confirming")}
          aria-label="Delete this chat"
          title="Delete this chat"
          className="button-icon"
        >
          <TrashIcon />
        </button>
      </>
    );
  }
  return (
    <>
      <button onClick={remove} className="button-danger" disabled={state === "busy"}>
        {state === "busy" ? "Deleting…" : "Delete chat"}
      </button>
      <button onClick={() => setState("idle")} className="button-plain" disabled={state === "busy"} autoFocus>
        Cancel
      </button>
    </>
  );
}
