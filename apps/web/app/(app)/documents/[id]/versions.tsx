"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FormError } from "@/components/field";
import { ACCEPTED_FILES, type DocumentVersion, errorFrom, uploadFile } from "@/lib/documents";

export function NewVersion({ id }: { id: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    const problem = await uploadFile(`/api/documents/${id}/versions`, file);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (problem) setError(problem.message);
    else {
      router.replace(`/documents/${id}`);
      router.refresh();
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          ref={input}
          id="new-version"
          type="file"
          accept={ACCEPTED_FILES}
          disabled={busy}
          onChange={(event) => upload(event.target.files?.[0])}
          className="peer sr-only"
        />
        <label
          htmlFor="new-version"
          className="button-plain peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
        >
          {busy ? "Uploading…" : "Upload new version"}
        </label>
        <p className="text-sm text-quiet">Answers stop using the old version at once.</p>
      </div>
      <FormError message={error} />
    </div>
  );
}

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

interface VersionsProps {
  documentId: string;
  versions: DocumentVersion[];
  /** The number of the version whose text is on the page. */
  shown: number;
}

export function Versions({ documentId, versions, shown }: VersionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function restore(version: DocumentVersion) {
    setBusy(true);
    setError("");
    const path = `/api/documents/${documentId}/versions/${version.id}/restore`;
    const res = await fetch(path, { method: "POST" }).catch(() => undefined);
    setBusy(false);
    if (!res?.ok) return setError(await errorFrom(res, "That did not work. Please try again."));
    router.replace(`/documents/${documentId}`);
    router.refresh();
  }

  return (
    <section aria-labelledby="versions-heading" className="mt-8">
      <h2 id="versions-heading" className="mb-3 text-lg font-medium">
        Versions
      </h2>
      <ul className="divide-y divide-line rounded-lg border border-line bg-card">
        {versions.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="font-medium">
                Version {v.number}
                {v.isCurrent && " (used for answers)"}
              </p>
              <p className="text-sm break-words text-quiet">
                {v.fileName} · Added {day.format(new Date(v.createdAt))}
              </p>
            </div>
            <div className="flex gap-3">
              {v.status === "ready" && v.number !== shown && (
                <Link
                  href={`/documents/${documentId}${v.isCurrent ? "" : `?version=${v.number}`}`}
                  className="button-plain"
                >
                  Look at it
                </Link>
              )}
              {!v.isCurrent && (
                <button onClick={() => restore(v)} disabled={busy} className="button-plain">
                  Use this version
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <FormError message={error} />
    </section>
  );
}
