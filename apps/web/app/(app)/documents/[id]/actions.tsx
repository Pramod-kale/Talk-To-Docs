"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { OpenIcon } from "@/components/icons";
import { FormError } from "@/components/field";
import { countOf, errorFrom } from "@/lib/documents";
import { NewVersion } from "./versions";

interface Props {
  id: string;
  name: string;
  answerCount: number;
  canRetry: boolean;
}

export function DocumentActions({ id, name, answerCount, canRetry }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function request(method: string, path: string, done: () => void) {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/documents/${id}${path}`, { method }).catch(() => undefined);
    setBusy(false);
    if (res?.ok) done();
    else setError(await errorFrom(res, "That did not work. Please try again."));
  }

  const remove = () =>
    request("DELETE", "", () => {
      router.replace("/data-store");
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {confirming ? (
        <section aria-label="Confirm deleting" className="card-danger">
          <p className="mb-3 break-words">
            Delete “{name}”? Every version of the file and everything taken from it are removed
            {answerCount > 0 && `, with ${countOf(answerCount, "answer")} that used it`}. It can&apos;t be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={remove} className="button-danger" disabled={busy}>
              {busy ? "Deleting…" : "Delete document"}
            </button>
            <button onClick={() => setConfirming(false)} className="button-plain" disabled={busy} autoFocus>
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap items-start gap-2">
          <a href={`/api/documents/${id}/file`} target="_blank" rel="noreferrer" className="button-plain">
            <OpenIcon />
            Open original
          </a>
          {canRetry && (
            <button
              onClick={() => request("POST", "/retry", () => router.refresh())}
              className="button-plain"
              disabled={busy}
            >
              {busy ? "Starting…" : "Try again"}
            </button>
          )}
          <NewVersion id={id} />
          <button onClick={() => setConfirming(true)} className="button-warn">
            Delete
          </button>
          <p className="w-full text-[0.8125rem] text-quiet">
            If you upload a new version, answers stop using the old one at once.
          </p>
        </div>
      )}
      <FormError message={error} />
    </div>
  );
}
