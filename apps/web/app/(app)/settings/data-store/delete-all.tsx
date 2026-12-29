"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/field";
import { errorFrom } from "@/lib/documents";

interface Props {
  title: string;
  text: string;
  path: string;
  button: string;
  confirm: string;
  disabled: boolean;
}

export function DeleteAll({ title, text, path, button, confirm, disabled }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "confirming" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  async function remove() {
    setState("busy");
    setError("");
    const res = await fetch(path, { method: "DELETE" }).catch(() => undefined);
    if (res?.ok) {
      setState("done");
      router.refresh();
    } else {
      setState("idle");
      setError(await errorFrom(res, "That did not work. Please try again."));
    }
  }

  const asking = state === "confirming" || state === "busy";
  return (
    <section aria-label={title} className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex-[1_1_300px]">
          <h2 className="section-title">{title}</h2>
          <p className="mt-0.5 text-quiet">{text}</p>
        </div>
        {!asking && (
          <button onClick={() => setState("confirming")} disabled={disabled} className="button-warn">
            {button}
          </button>
        )}
      </div>
      {asking && (
        <div className="card-danger mt-4 flex flex-wrap items-center gap-2">
          <p className="flex-[1_1_200px]">This can&apos;t be undone.</p>
          <button onClick={remove} disabled={state === "busy"} className="button-danger">
            {state === "busy" ? "Deleting…" : confirm}
          </button>
          <button onClick={() => setState("idle")} disabled={state === "busy"} className="button-plain" autoFocus>
            Cancel
          </button>
        </div>
      )}
      <p role="status" className={state === "done" ? "mt-2" : "sr-only"}>
        {state === "done" && "Deleted."}
      </p>
      <FormError message={error} />
    </section>
  );
}
