import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { UploadArea } from "@/components/upload-area";
import { api } from "@/lib/api";
import { countOf, type DocumentSummary, isWaiting, pageWord, statusText } from "@/lib/documents";

export const metadata: Metadata = { title: "Library" };

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function LibraryPage() {
  const { documents } = await api<{ documents: DocumentSummary[] }>("/documents");
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Library</h1>
      <UploadArea />
      <AutoRefresh active={documents.some(isWaiting)} />
      {documents.length === 0 ? (
        <section className="px-6 py-12 text-center">
          <h2 className="text-lg font-medium">No documents yet</h2>
          <p className="mt-2 text-quiet">Documents you upload will be listed here. Only you can see them.</p>
        </section>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-card">
          {documents.map((doc) => (
            <li key={doc.id}>
              <Link href={`/documents/${doc.id}`} className="block px-4 py-3 hover:bg-page">
                <span className="block font-medium break-words">{doc.name}</span>
                <span className="block text-sm text-quiet">
                  <span className={doc.status === "failed" ? "text-danger" : ""}>{statusText(doc)}</span>
                  {doc.status === "ready" && doc.pageCount && ` · ${countOf(doc.pageCount, pageWord(doc))}`}
                  {` · Added ${day.format(new Date(doc.createdAt))}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
