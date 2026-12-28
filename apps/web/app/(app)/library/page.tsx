import type { Metadata } from "next";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Library" };

interface DocumentSummary {
  id: string;
  name: string;
  createdAt: string;
  version: number;
  status: "queued" | "reading" | "ready" | "failed";
  pageCount: number | null;
}

const statusText = { queued: "Waiting", reading: "Reading pages", ready: "Ready", failed: "Could not be read" };
const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function LibraryPage() {
  const { documents } = await api<{ documents: DocumentSummary[] }>("/documents");
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Library</h1>
      {documents.length === 0 ? (
        <section className="rounded-lg border border-dashed border-line bg-card px-6 py-16 text-center">
          <h2 className="text-lg font-medium">No documents yet</h2>
          <p className="mt-2 text-quiet">Documents you upload will be listed here. Only you can see them.</p>
        </section>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-card">
          {documents.map((doc) => (
            <li key={doc.id} className="px-4 py-3">
              <p className="font-medium break-words">{doc.name}</p>
              <p className="text-sm text-quiet">
                {statusText[doc.status]} · Version {doc.version}
                {doc.pageCount !== null && ` · ${doc.pageCount} pages`} · Added {day.format(new Date(doc.createdAt))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
