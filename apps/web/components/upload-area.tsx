"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useRef, useState } from "react";
import { errorFrom } from "@/lib/documents";

interface Problem {
  fileName: string;
  message: string;
  documentId?: string;
}

const MAX_MB = 25;

export function UploadArea() {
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
      const problem = await send(file);
      if (problem) setProblems((all) => [...all, problem]);
      else router.refresh();
    }
    setUploading(undefined);
    if (input.current) input.current.value = "";
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void upload([...event.dataTransfer.files]);
  }

  return (
    <section aria-label="Upload documents" className="mb-6">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-dashed px-4 py-5 ${
          dragging ? "border-accent bg-card" : "border-line"
        }`}
      >
        <input
          ref={input}
          id="files"
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md,.markdown"
          disabled={Boolean(uploading)}
          onChange={(event) => upload([...(event.target.files ?? [])])}
          className="peer sr-only"
        />
        <label
          htmlFor="files"
          className="button-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
        >
          Upload documents
        </label>
        <p className="text-sm text-quiet">
          Or drop files here. PDF, Word (.docx), text or Markdown, up to {MAX_MB} MB each.
        </p>
      </div>
      <p role="status" className={uploading ? "mt-3 break-words text-quiet" : "sr-only"}>
        {uploading && `Uploading ${uploading}…`}
      </p>
      <div role="alert">
        {problems.map((problem) => (
          <p key={problem.fileName} className="mt-3 break-words text-danger">
            <span className="font-medium">{problem.fileName}:</span> {problem.message}{" "}
            {problem.documentId && (
              <Link href={`/documents/${problem.documentId}`} className="underline">
                Open it
              </Link>
            )}
          </p>
        ))}
      </div>
    </section>
  );
}

async function send(file: File): Promise<Problem | undefined> {
  const fail = (message: string, documentId?: string) => ({ fileName: file.name, message, documentId });
  if (file.size > MAX_MB * 1024 * 1024) return fail(`This file is larger than ${MAX_MB} MB.`);
  const body = new FormData();
  body.append("file", file);
  const res = await fetch("/api/documents", { method: "POST", body }).catch(() => undefined);
  if (res?.ok) return undefined;
  if (res?.status === 401) return fail("Your session has ended. Sign in again.");
  const documentId = res?.status === 409 ? (await res.clone().json()).documentId : undefined;
  return fail(await errorFrom(res, "The upload did not go through. Please try again."), documentId);
}
