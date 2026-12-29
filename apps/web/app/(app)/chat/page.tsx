import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FileTile } from "@/components/file-tile";
import { QuestionEditor } from "@/components/question-editor";
import { BarTitle, PageBar } from "@/components/shell";
import { api } from "@/lib/api";
import { missingFrom } from "@/lib/conversations";
import { canChat, countOf, type DocumentSummary, kindName, pageWord, statusText } from "@/lib/documents";

export const metadata: Metadata = { title: "New chat" };

/** More cards than this would push the heading out of view. */
const MAX_CARDS = 12;

export default async function NewChatPage() {
  const { documents } = await api<{ documents: DocumentSummary[] }>("/documents");
  if (!canChat(documents)) redirect("/data-store");
  const shown = documents.length > MAX_CARDS ? documents.slice(0, MAX_CARDS - 1) : documents;
  return (
    <>
      <PageBar>
        <BarTitle>New chat</BarTitle>
      </PageBar>
      <div className="scroll-page flex flex-col pb-6">
        <div className="m-auto w-full max-w-215">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.032em] wide:text-[2.125rem]">
            Ask your documents
          </h1>
          <p className="mt-2 text-[0.9375rem] text-quiet">
            Answers come only from these, and show where each sentence comes from.
          </p>
          <ul className="mt-6.5 grid gap-2.5 wide:grid-cols-[repeat(auto-fill,minmax(15.5rem,1fr))]">
            {shown.map((doc) => (
              <li key={doc.id}>
                <Link
                  href={`/documents/${doc.id}`}
                  className="card flex min-h-16 items-center gap-3 p-3 transition-colors hover:border-line-strong hover:bg-subtle"
                >
                  <FileTile kind={doc.kind} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium" title={doc.name}>
                      {doc.name}
                    </span>
                    <span className="block text-[0.8125rem] text-quiet">
                      {doc.status === "ready" && doc.pageCount
                        ? `${kindName[doc.kind]}, ${countOf(doc.pageCount, pageWord(doc))}`
                        : statusText(doc)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
            {shown.length < documents.length && (
              <li>
                <Link
                  href="/data-store"
                  className="grid h-full min-h-16 place-items-center rounded-xl border border-dashed border-line-strong px-3 font-medium text-quiet hover:bg-subtle hover:text-ink"
                >
                  {documents.length - shown.length} more
                </Link>
              </li>
            )}
          </ul>
        </div>
      </div>
      <QuestionEditor note={missingFrom(documents)} />
    </>
  );
}
