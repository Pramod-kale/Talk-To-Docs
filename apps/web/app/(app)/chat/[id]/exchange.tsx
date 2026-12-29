"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { FileIcon, ReplyIcon } from "@/components/icons";
import { type Citation, isOutdated, isWorking, placeOf, progressText, type Question } from "@/lib/conversations";
import { errorFrom } from "@/lib/documents";
import { linesOf } from "@/lib/rich-text";

interface Props {
  conversationId: string;
  question: Question;
  /** The source that is open beside the chat. */
  openId?: string;
  onOpen: (id: string) => void;
  /** The part that the user is replying to now. */
  replyTo?: string;
  onReply?: (text: string) => void;
}

export function Exchange(props: Props) {
  const { question } = props;
  return (
    <article>
      <div className="flex justify-end">
        <div className="max-w-160 min-w-0 rounded-xl bg-muted px-4 py-3">
          {question.replyTo && (
            <p className="mb-2 border-l-2 border-accent pl-2.5 text-[0.8125rem] break-words text-quiet">
              <span className="font-medium">Reply to </span>
              <span data-part>{question.replyTo}</span>
            </p>
          )}
          <QuestionText question={question} />
        </div>
      </div>
      <div className="mt-5" aria-live="polite">
        {question.searchedFor && (
          <p className="mb-3 text-[0.8125rem] break-words text-quiet">Searched for: {question.searchedFor}</p>
        )}
        <Reply {...props} />
      </div>
    </article>
  );
}

function QuestionText({ question }: { question: Question }) {
  return (
    <h2 className="text-[0.9375rem] leading-relaxed font-medium break-words">
      {linesOf(question).map((line, i) => (
        <span
          key={i}
          className={`block min-h-[1lh] whitespace-pre-wrap ${line.bullet ? "pl-[1.4em] -indent-[1.4em]" : ""}`}
        >
          {line.bullet && <span className="inline-block min-w-[1.4em] indent-0">{line.bullet}</span>}
          {line.pieces.map((piece, p) => (
            <span key={p} className={`${piece.bold ? "font-bold" : ""} ${piece.italic ? "italic" : ""}`}>
              {piece.text}
            </span>
          ))}
        </span>
      ))}
    </h2>
  );
}

const steps = ["searching", "writing", "reviewing", "rechecking"] as const;

function Reply({ conversationId, question, openId, onOpen, replyTo, onReply }: Props) {
  if (isWorking(question)) {
    const at = steps.findIndex((step) => step === question.status);
    return (
      <>
        <p className="text-[0.9375rem] text-quiet">{progressText[question.status]}…</p>
        <div aria-hidden className="mt-2.5 flex max-w-55 gap-1">
          {/* The last step is only needed if the second model finds a problem. */}
          {steps.slice(0, at === 3 ? 4 : 3).map((step, i) => (
            <span key={step} className={`h-1 flex-1 rounded-full ${i <= at ? "bg-accent" : "bg-line-strong"}`} />
          ))}
        </div>
      </>
    );
  }

  if (question.status === "answered") {
    const outdated = isOutdated(question);
    return (
      <>
        <div data-answer={outdated ? undefined : ""} className="space-y-4">
          {question.statements!.map((statement, s) => (
            <div key={s}>
              <p className="text-base leading-7 break-words">
                <Statement text={statement} replyTo={outdated ? undefined : replyTo} />
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 select-none">
                {question.citations
                  .filter((c) => c.statement === s)
                  .map((c) => (
                    <SourceButton key={c.id} citation={c} openId={openId} onOpen={onOpen} />
                  ))}
                {onReply && !outdated && (
                  <button
                    onClick={() => onReply(statement)}
                    aria-label="Reply to this sentence"
                    title="Reply to this sentence"
                    className="button-icon size-7"
                  >
                    <ReplyIcon />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {outdated && (
          <div className="card-danger mt-4">
            <AskAgain conversationId={conversationId} question={question} />
          </div>
        )}
      </>
    );
  }

  if (question.status === "not_found" || question.status === "disagreed") {
    return (
      <>
        <p className="text-base leading-7">
          {question.status === "not_found"
            ? "I could not find an answer to this in your documents."
            : "I don't have an answer I can stand behind. The two models did not agree on what your documents say."}
        </p>
        {question.citations.length > 0 && (
          <>
            <p className="mt-2 mb-2.5 text-quiet">These sections are the closest. They may help you:</p>
            <ul className="flex flex-col items-start gap-2">
              {question.citations.map((c) => (
                <li key={c.id} className="max-w-full">
                  <SourceButton citation={c} openId={openId} onOpen={onOpen} withSection />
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

/** A sentence of an answer, with the part that the user is replying to marked. */
function Statement({ text, replyTo }: { text: string; replyTo?: string }) {
  const at = replyTo ? text.indexOf(replyTo) : -1;
  if (at < 0) return text;
  return (
    <Fragment>
      {text.slice(0, at)}
      <mark className="rounded-[3px] bg-pick text-inherit">{replyTo}</mark>
      {text.slice(at + replyTo!.length)}
    </Fragment>
  );
}

interface SourceButtonProps {
  citation: Citation;
  openId?: string;
  onOpen: (id: string) => void;
  withSection?: boolean;
}

function SourceButton({ citation, openId, onOpen, withSection }: SourceButtonProps) {
  return (
    <button
      onClick={() => onOpen(citation.id)}
      aria-pressed={citation.id === openId}
      className="inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-md border border-line bg-subtle px-2 py-0.5 text-left text-[0.8125rem] font-medium text-quiet transition-colors hover:border-accent hover:text-accent-ink aria-pressed:border-accent aria-pressed:bg-pick aria-pressed:text-accent-ink pointer-coarse:min-h-8"
    >
      <FileIcon size={13} />
      <span className="min-w-0 break-words">
        <span className="sr-only">Source: </span>
        {placeOf(citation)}
        {withSection && citation.section && (
          <span className="line-clamp-1 text-xs font-normal">{citation.section}</span>
        )}
      </span>
    </button>
  );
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
            body: JSON.stringify(
              question.searchedFor
                ? { question: question.searchedFor }
                : { question: question.text, marks: question.marks ?? undefined },
            ),
          })
        : fetch(`${path}/${question.id}/retry`, { method: "POST" })
    ).catch(() => undefined);
    setBusy(false);
    if (res?.ok) router.refresh();
    else setError(await errorFrom(res, "That did not work. Please try again."));
  }

  return (
    <>
      <p className={question.status === "removed" ? "text-quiet" : "text-danger-ink"}>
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
        <p role="alert" className="mt-2 text-danger-ink">
          {error}
        </p>
      )}
    </>
  );
}
