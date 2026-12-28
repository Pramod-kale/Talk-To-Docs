"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useRef, useState } from "react";
import { ACCEPTED_FILES, MAX_MB, uploadFile, type UploadProblem } from "@/lib/documents";

interface Problem extends UploadProblem {
  file: File;
}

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
          accept={ACCEPTED_FILES}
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
        {problems.map((problem) =>
          problem.newVersionOf ? (
            <div key={problem.file.name} className="mt-3 rounded-lg border border-line bg-card p-4">
              <p className="break-words">
                <span className="font-medium">{problem.file.name}:</span> {problem.message} If it is, answers stop using
                the old version now.
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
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
            <p key={problem.file.name} className="mt-3 break-words text-danger">
              <span className="font-medium">{problem.file.name}:</span> {problem.message}{" "}
              {problem.documentId && (
                <Link href={`/documents/${problem.documentId}`} className="underline">
                  Open it
                </Link>
              )}
            </p>
          ),
        )}
      </div>
    </section>
  );
}
