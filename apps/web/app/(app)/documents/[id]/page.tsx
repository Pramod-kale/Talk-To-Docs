import type { Metadata } from "next";
import Link from "next/link";
import { ChevronIcon } from "@/components/icons";
import { BarTitle, PageBar } from "@/components/shell";
import { api } from "@/lib/api";
import {
  countOf,
  type DocumentDetail,
  type DocumentVersion,
  kindName,
  type PageContents,
  pageWord,
  statusText,
} from "@/lib/documents";
import { DocumentActions } from "./actions";
import { PageBlocks } from "./page-blocks";
import { Versions } from "./versions";

export const metadata: Metadata = { title: "Document" };

export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  const { id } = await params;
  const { document: doc, versions, answerCount } = await api<DocumentDetail>(`/documents/${encodeURIComponent(id)}`);
  const query = await searchParams;
  const shown = versions.find((v) => v.number === Number(query.version)) ?? versions.find((v) => v.isCurrent)!;
  const number = Math.min(Math.max(Math.trunc(Number(query.page) || 1), 1), Math.max(shown.pageCount ?? 1, 1));

  return (
    <>
      <PageBar>
        <Link href="/data-store" className="font-medium text-quiet hover:text-ink max-wide:ml-1">
          Data store
        </Link>
        <span className="text-faint">
          <ChevronIcon />
        </span>
        <BarTitle>{doc.name}</BarTitle>
      </PageBar>
      <div className="scroll-page">
        <div className="mx-auto max-w-290">
          <h1 className="page-title break-words">{doc.name}</h1>
          <p role="status" className={`mt-1 mb-4 ${doc.status === "failed" ? "text-danger-ink" : "text-quiet"}`}>
            {versions.length > 1 && `Version ${doc.version}. `}
            {statusText(doc)}, {kindName[doc.kind]}
            {doc.error && `. ${doc.error}`}
          </p>
          <DocumentActions
            id={doc.id}
            name={doc.name}
            answerCount={answerCount}
            canRetry={doc.status === "failed" || (doc.status === "ready" && doc.warningCount > 0)}
          />
          {versions.length > 1 && <Versions documentId={doc.id} versions={versions} shown={shown.number} />}
          {shown.status === "ready" && <Contents id={doc.id} doc={shown} number={number} />}
        </div>
      </div>
    </>
  );
}

async function Contents({ id, doc, number }: { id: string; doc: DocumentVersion; number: number }) {
  const version = doc.isCurrent ? "" : `version=${doc.number}`;
  const { page, pagesWithWarnings } = await api<PageContents>(`/documents/${id}/pages/${number}?${version}`);
  const word = pageWord(doc);
  const link = (n: number) => `/documents/${id}?${version && `${version}&`}page=${n}`;
  return (
    <section aria-labelledby="contents-heading" className="mt-8">
      <h2 id="contents-heading" className="section-title">
        What the app read{!doc.isCurrent && ` in version ${doc.number}`}
      </h2>
      {doc.isCurrent ? (
        <p className="mt-1 mb-4 text-quiet">
          Answers are built from this text
          {doc.kind === "pdf" && ", so compare it with the original if a number matters"}.
        </p>
      ) : (
        <p className="mt-1 mb-4 text-danger-ink">This version has been replaced, so answers don&apos;t use it.</p>
      )}
      {pagesWithWarnings.length > 0 && (
        <p className="mb-4">
          {countOf(pagesWithWarnings.length, word)} could not be read in full:{" "}
          {pagesWithWarnings.slice(0, 20).map((n, i) => (
            <span key={n}>
              {i > 0 && ", "}
              <Link href={link(n)} className="font-medium text-accent-ink underline">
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
          className="card max-h-[75vh] overflow-auto p-5 text-[0.9375rem] leading-relaxed"
        >
          {page.source === "image" && (
            <p className="mb-3 rounded-lg bg-muted px-3 py-2 text-sm">
              This {word} is a scan. A model read it from the picture, so mistakes are possible.
            </p>
          )}
          {page.warning && <p className="mb-3 text-danger-ink">{page.warning}</p>}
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
            src={`/api/documents/${id}/file?${version}#page=${number}`}
            title={`Original, page ${number}`}
            className="hidden h-[75vh] w-full rounded-xl border border-line bg-subtle lg:block"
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
