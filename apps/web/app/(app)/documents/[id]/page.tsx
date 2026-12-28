import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { api } from "@/lib/api";
import { countOf, type DocumentSummary, isWaiting, type PageContents, pageWord, statusText } from "@/lib/documents";
import { DocumentActions } from "./actions";
import { PageBlocks } from "./page-blocks";

export const metadata: Metadata = { title: "Document" };

export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  const { id } = await params;
  const { document: doc } = await api<{ document: DocumentSummary }>(`/documents/${encodeURIComponent(id)}`);
  const wanted = Number((await searchParams).page) || 1;
  const number = Math.min(Math.max(Math.trunc(wanted), 1), Math.max(doc.pageCount ?? 1, 1));

  return (
    <>
      <AutoRefresh active={isWaiting(doc)} />
      <h1 className="text-2xl font-semibold break-words">{doc.name}</h1>
      <p role="status" className={`mt-1 mb-4 ${doc.status === "failed" ? "text-danger" : "text-quiet"}`}>
        {statusText(doc)}
        {doc.error && `. ${doc.error}`}
      </p>
      <DocumentActions id={doc.id} name={doc.name} canRetry={doc.status === "failed" || (doc.status === "ready" && doc.warningCount > 0)} />
      {doc.status === "ready" && <Contents doc={doc} number={number} />}
    </>
  );
}

async function Contents({ doc, number }: { doc: DocumentSummary; number: number }) {
  const { page, pagesWithWarnings } = await api<PageContents>(`/documents/${doc.id}/pages/${number}`);
  const word = pageWord(doc);
  const link = (n: number) => `/documents/${doc.id}?page=${n}`;
  return (
    <section aria-labelledby="contents-heading" className="mt-8">
      <h2 id="contents-heading" className="text-lg font-medium">
        What the app read
      </h2>
      <p className="mt-1 mb-4 text-quiet">
        Answers are built from this text{doc.kind === "pdf" && ", so compare it with the original if a number matters"}.
      </p>
      {pagesWithWarnings.length > 0 && (
        <p className="mb-4">
          {countOf(pagesWithWarnings.length, word)} could not be read in full:{" "}
          {pagesWithWarnings.slice(0, 20).map((n, i) => (
            <span key={n}>
              {i > 0 && ", "}
              <Link href={link(n)} className="text-accent underline">
                {n}
              </Link>
            </span>
          ))}
          {pagesWithWarnings.length > 20 && " and more"}.
        </p>
      )}
      <nav aria-label={`Choose a ${word}`} className="mb-3 flex items-center gap-3">
        <PageLink href={link(number - 1)} disabled={number <= 1}>
          Previous
        </PageLink>
        <p>
          <span className="capitalize">{word}</span> {number} of {doc.pageCount}
        </p>
        <PageLink href={link(number + 1)} disabled={number >= (doc.pageCount ?? 1)}>
          Next
        </PageLink>
      </nav>
      <div className={doc.kind === "pdf" ? "grid gap-4 lg:grid-cols-2" : ""}>
        <div
          // Wide tables scroll sideways, so the area has to be reachable by keyboard.
          tabIndex={0}
          role="region"
          aria-label={`Text read from ${word} ${number}`}
          className="max-h-[75vh] overflow-auto rounded-lg border border-line bg-card p-4"
        >
          {page.source === "image" && (
            <p className="mb-3 text-sm text-quiet">
              This {word} is a scan. A model read it from the picture, so mistakes are possible.
            </p>
          )}
          {page.warning && <p className="mb-3 text-danger">{page.warning}</p>}
          {page.blocks.length > 0 ? (
            <PageBlocks blocks={page.blocks} />
          ) : (
            !page.warning && <p className="text-quiet">There is no text on this {word}.</p>
          )}
        </div>
        {doc.kind === "pdf" && (
          <iframe
            // A new address after # alone does not make the PDF viewer move.
            key={number}
            src={`/api/documents/${doc.id}/file#page=${number}`}
            title={`Original, page ${number}`}
            className="hidden h-[75vh] w-full rounded-lg border border-line bg-card lg:block"
          />
        )}
      </div>
    </section>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: string }) {
  if (disabled) {
    return (
      <span aria-disabled className="button-plain cursor-not-allowed opacity-50">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} scroll={false} className="button-plain">
      {children}
    </Link>
  );
}
