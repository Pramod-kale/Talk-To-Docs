"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { UploadIcon, WarningIcon } from "./icons";
import { ACCEPTED_FILES, MAX_MB, uploadFile, type UploadProblem } from "@/lib/documents";

interface Problem extends UploadProblem {
  file: File;
}

/** Uploads by button, or by dropping files anywhere on the page. It fills the page while there are no documents. */
export function UploadArea({ empty }: { empty: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string>();
  const [problems, setProblems] = useState<Problem[]>([]);
  const [dragging, setDragging] = useState(false);

  async function upload(files: File[]) {
    if (uploading || files.length === 0) return;
    setProblems([]);
    for (const [i, file] of files.entries()) {
      setUploading(files.length > 1 ? `${file.name} (${i + 1} of ${files.length})` : file.name);
      await send("/api/documents", file);
    }
    setUploading(undefined);
    if (input.current) input.current.value = "";
  }

  async function send(path: string, file: File) {
    const problem = await uploadFile(path, file);
    if (problem) setProblems((all) => [...all, { ...problem, file }]);
    else router.refresh();
  }

  async function answer(problem: Problem, path: string) {
    setProblems((all) => all.filter((p) => p !== problem));
    setUploading(problem.file.name);
    await send(path, problem.file);
    setUploading(undefined);
  }

  const drop = useEffectEvent((event: DragEvent) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "dragover") return setDragging(true);
    // Moving over a part of the page also counts as leaving the one before it.
    if (event.type === "dragleave" && event.relatedTarget) return;
    setDragging(false);
    if (event.type === "drop") void upload([...event.dataTransfer.files]);
  });
  useEffect(() => {
    const listener = (event: DragEvent) => drop(event);
    const events = ["dragover", "dragleave", "drop"] as const;
    for (const name of events) document.addEventListener(name, listener);
    return () => {
      for (const name of events) document.removeEventListener(name, listener);
    };
  }, []);

  const button = (
    <>
      <input
        ref={input}
        id="files"
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        disabled={Boolean(uploading)}
        onChange={(event) => upload([...(event.target.files ?? [])])}
        className="peer sr-only"
      />
      <label
        htmlFor="files"
        className="button-primary cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
      >
        <UploadIcon />
        Upload documents
      </label>
    </>
  );
  const frame = `border-[1.5px] border-dashed transition-colors ${dragging ? "border-accent bg-pick" : "border-line-strong bg-subtle"}`;
  const limits = `PDF, Word (.docx), text or Markdown, up to ${MAX_MB} MB each.`;

  return (
    <section aria-label="Upload documents" className={empty ? "flex flex-1 flex-col" : ""}>
      {empty ? (
        <div
          className={`${frame} flex min-h-100 flex-1 flex-col items-center justify-center rounded-xl px-5 py-8 text-center`}
        >
          <span className="grid size-13 place-items-center rounded-xl border border-line bg-sheet text-accent-ink shadow-control">
            <UploadIcon size={24} />
          </span>
          <h1 className="page-title mt-5">Drop your documents here</h1>
          <p className="mt-2 max-w-105 text-[0.9375rem] text-balance text-quiet">{limits} Only you can see them.</p>
          <div className="relative mt-5.5">{button}</div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5">
            <div>
              <h1 className="page-title">Data store</h1>
              <p className="mt-1 text-quiet">Answers come only from these documents. Only you can see them.</p>
            </div>
            <div className="relative">{button}</div>
          </div>
          <p className={`${frame} mt-5 rounded-lg p-4 text-center text-quiet`}>
            Drop files anywhere on this page. {limits}
          </p>
        </>
      )}
      <p role="status" className={uploading ? "mt-3 break-words text-quiet" : "sr-only"}>
        {uploading && `Uploading ${uploading}…`}
      </p>
      <div role="alert">
        {problems.map((problem, i) =>
          problem.newVersionOf ? (
            <div
              key={i}
              className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-accent bg-pick px-4 py-3.5"
            >
              <p className="flex-[1_1_340px] break-words">
                <span className="font-semibold">{problem.file.name}:</span> {problem.message} If it is, answers stop
                using the old version now.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => answer(problem, `/api/documents/${problem.newVersionOf}/versions`)}
                  disabled={Boolean(uploading)}
                  className="button-primary"
                >
                  Yes, replace it
                </button>
                <button
                  onClick={() => answer(problem, "/api/documents?separate=true")}
                  disabled={Boolean(uploading)}
                  className="button-plain"
                >
                  No, keep both
                </button>
              </div>
            </div>
          ) : (
            <div
              key={i}
              className="mt-3 flex items-start gap-2.5 rounded-lg border border-danger-line bg-danger-soft px-3.5 py-2.5 text-danger-ink"
            >
              <span className="mt-0.5">
                <WarningIcon />
              </span>
              <p className="min-w-0 break-words">
                <span className="font-semibold">{problem.file.name}:</span> {problem.message}{" "}
                {problem.documentId && (
                  <Link href={`/documents/${problem.documentId}`} className="font-medium underline">
                    Open it
                  </Link>
                )}
              </p>
            </div>
          ),
        )}
      </div>
    </section>
  );
}
