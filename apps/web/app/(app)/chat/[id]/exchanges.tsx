"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type Citation, isOutdated, isWorking, placeOf, progressText, type Question } from "@/lib/conversations";
import { errorFrom } from "@/lib/documents";

export function Exchanges({ conversationId, questions }: { conversationId: string; questions: Question[] }) {
  const [openId, setOpenId] = useState<string>();
  const open = questions.flatMap((q) => q.citations).find((c) => c.id === openId);
  return (
    <div className={open ? "lg:grid lg:grid-cols-[1fr_20rem] lg:gap-6" : ""}>
      <ol className="space-y-8">
        {questions.map((question) => (
          <li key={question.id}>
            <h2 className="font-semibold break-words whitespace-pre-wrap">{question.text}</h2>
            {question.searchedFor && (
              <p className="mt-1 text-sm break-words text-quiet">Searched for: {question.searchedFor}</p>
            )}
            <div className="mt-3" aria-live="polite">
              <Reply conversationId={conversationId} question={question} openId={openId} onOpen={setOpenId} />
            </div>
          </li>
        ))}
      </ol>
      {open && <SourcePanel key={open.id} citation={open} onClose={() => setOpenId(undefined)} />}
    </div>
  );
}

interface ReplyProps {
  conversationId: string;
  question: Question;
  openId?: string;
  onOpen: (id: string) => void;
}

function Reply({ conversationId, question, openId, onOpen }: ReplyProps) {
  if (isWorking(question)) return <p className="text-quiet">{progressText[question.status]}…</p>;

  if (question.status === "answered") {
    return (
      <div className={`space-y-2 ${isOutdated(question) ? "border-l-2 border-danger pl-3" : ""}`}>
        {question.statements!.map((statement, s) => (
          <p key={s} className="break-words">
            {statement}{" "}
            {question.citations.map(
              (c, i) =>
                c.statement === s && (
                  <button
                    key={c.id}
                    onClick={() => onOpen(c.id)}
                    aria-pressed={c.id === openId}
                    aria-label={`Source ${i + 1}: ${placeOf(c)}`}
                    className="mr-1 min-h-7 min-w-7 cursor-pointer rounded border border-line bg-card px-1.5 text-sm text-accent hover:border-accent aria-pressed:bg-accent aria-pressed:text-white"
                  >
                    {i + 1}
                  </button>
                ),
            )}
          </p>
        ))}
        {isOutdated(question) && <AskAgain conversationId={conversationId} question={question} />}
      </div>
    );
  }

  if (question.status === "not_found" || question.status === "disagreed") {
    return (
      <>
        <p>
          {question.status === "not_found"
            ? "I could not find an answer to this in your documents."
            : "I don't have an answer I can stand behind. The two models did not agree on what your documents say."}
        </p>
        {question.citations.length > 0 && (
          <>
            <p className="mt-3 text-sm text-quiet">These sections are the closest. They may help you:</p>
            <ul className="mt-2 space-y-2">
              {question.citations.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => onOpen(c.id)}
                    aria-pressed={c.id === openId}
                    className="w-full cursor-pointer rounded-lg border border-line bg-card px-3 py-2 text-left hover:border-accent aria-pressed:border-accent"
                  >
                    <span className="block break-words text-accent">{placeOf(c)}</span>
                    {c.section && <span className="line-clamp-1 text-sm text-quiet">{c.section}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    );
  }
  return <AskAgain conversationId={conversationId} question={question} />;
}

function AskAgain({ conversationId, question }: { conversationId: string; question: Question }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const outdated = isOutdated(question);

  async function retry() {
    setBusy(true);
    const path = `/api/conversations/${conversationId}/questions`;
    // An answer from a replaced version stays as it was, so the question is asked anew below it.
    const res = await (
      outdated
        ? fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: question.searchedFor ?? question.text }),
          })
        : fetch(`${path}/${question.id}/retry`, { method: "POST" })
    ).catch(() => undefined);
    setBusy(false);
    if (res?.ok) router.refresh();
    else setError(await errorFrom(res, "That did not work. Please try again."));
  }

  return (
    <>
      <p className={question.status === "removed" ? "text-quiet" : "text-danger"}>
        {outdated
          ? "Based on an older version of a document, which has been replaced."
          : question.status === "failed"
            ? question.error
            : "This answer used a document that was deleted, so the answer was deleted too."}
      </p>
      <button onClick={retry} disabled={busy} className="button-plain mt-3">
        {busy ? "Asking…" : "Ask again"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
    </>
  );
}

function SourcePanel({ citation, onClose }: { citation: Citation; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Brings keyboard and screen reader users to the source they opened.
  useEffect(() => heading.current?.focus(), []);
  return (
    <aside
      aria-label="Source"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      className="fixed inset-x-0 bottom-0 z-10 max-h-[70vh] overflow-auto border-t border-line bg-card p-4 shadow-lg lg:sticky lg:top-6 lg:max-h-[80vh] lg:self-start lg:rounded-lg lg:border lg:shadow-none"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 ref={heading} tabIndex={-1} className="min-w-0 font-medium break-words outline-none">
          {placeOf(citation)}
        </h3>
        <button onClick={onClose} className="min-h-7 cursor-pointer text-quiet hover:text-ink">
          Close
        </button>
      </div>
      {citation.section && <p className="mt-1 text-sm break-words text-quiet">{citation.section}</p>}
      <Quote text={citation.quote} />
      {!citation.isCurrent && (
        <p className="mb-2 text-sm text-danger">This is from version {citation.version}, which has been replaced.</p>
      )}
      <Link
        href={`/documents/${citation.documentId}?${citation.isCurrent ? "" : `version=${citation.version}&`}page=${citation.page}`}
        className="text-accent underline"
      >
        Open the {citation.kind === "pdf" ? "page" : "part"}
      </Link>
    </aside>
  );
}

/** Table rows are stored as "Column: value; Column: value", so show those line by line. */
function Quote({ text }: { text: string }) {
  const lines = text.split("\n").map((line) => {
    const cells = line.split("; ");
    return cells.length > 2 && cells.every((cell) => cell.length < 120) ? cells.join("\n") : line;
  });
  return (
    <blockquote className="my-3 border-l-2 border-accent pl-3 break-words whitespace-pre-wrap">
      {lines.join("\n")}
    </blockquote>
  );
}
