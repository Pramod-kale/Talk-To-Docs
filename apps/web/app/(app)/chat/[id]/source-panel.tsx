import Link from "next/link";
import { useEffect, useRef } from "react";
import { CloseIcon, OpenIcon } from "@/components/icons";
import { type Citation, placeOf } from "@/lib/conversations";

export function SourcePanel({ citation, onClose }: { citation: Citation; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Brings keyboard and screen reader users to the source they opened.
  useEffect(() => heading.current?.focus(), []);
  return (
    <aside
      aria-label="Source"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      className="fixed inset-x-0 bottom-0 z-20 max-h-[72vh] overflow-y-auto rounded-t-2xl border-t border-line bg-sheet shadow-over lg:static lg:max-h-none lg:w-90 lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-l lg:bg-subtle lg:shadow-none"
    >
      <div className="flex min-h-13 items-center justify-between border-b border-line pr-2.5 pl-4.5">
        <h2 className="font-semibold">Source</h2>
        <button onClick={onClose} aria-label="Close" title="Close" className="button-icon">
          <CloseIcon />
        </button>
      </div>
      <div className="p-4.5">
        <h3 ref={heading} tabIndex={-1} className="font-medium break-words outline-none">
          {placeOf(citation)}
        </h3>
        {citation.section && <p className="mt-0.5 text-[0.8125rem] break-words text-quiet">{citation.section}</p>}
        {/* Marked only if an answer rests on it, not if it is merely close. */}
        <Quote text={citation.quote} marked={citation.statement !== null} />
        {!citation.isCurrent && (
          <p className="mb-3 text-danger-ink">This is from version {citation.version}, which has been replaced.</p>
        )}
        <Link
          href={`/documents/${citation.documentId}?${citation.isCurrent ? "" : `version=${citation.version}&`}page=${citation.page}`}
          className="button-plain"
        >
          <OpenIcon />
          Open the {citation.kind === "pdf" ? "page" : "part"}
        </Link>
      </div>
    </aside>
  );
}

/** Table rows are stored as "Column: value; Column: value", so show those line by line. */
function Quote({ text, marked }: { text: string; marked: boolean }) {
  const lines = text.split("\n").flatMap((line) => {
    const cells = line.split("; ");
    return cells.length > 2 && cells.every((cell) => cell.length < 120) ? cells : [line];
  });
  return (
    <blockquote className="card my-3.5 px-4 py-3.5 leading-7 break-words">
      {lines.map((line, i) => (
        <p key={i}>
          <span className={marked ? "-ml-0.75 rounded-[3px] bg-pick box-decoration-clone px-0.75 py-0.5" : ""}>
            {line}
          </span>
        </p>
      ))}
    </blockquote>
  );
}
