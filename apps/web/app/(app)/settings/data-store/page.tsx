import type { Metadata } from "next";
import { api } from "@/lib/api";
import type { ConversationSummary } from "@/lib/conversations";
import { countOf, type DocumentSummary, MAX_DOCUMENTS, MAX_MB } from "@/lib/documents";
import { DeleteAll } from "./delete-all";

export const metadata: Metadata = { title: "Data store settings" };

export default async function DataStoreSettingsPage() {
  const [{ documents }, { conversations }] = await Promise.all([
    api<{ documents: DocumentSummary[] }>("/documents"),
    api<{ conversations: ConversationSummary[] }>("/conversations"),
  ]);
  return (
    <>
      <section aria-labelledby="count-heading" className="card p-5">
        <div className="flex justify-between gap-4">
          <h2 id="count-heading" className="section-title">
            Documents
          </h2>
          <p className="text-quiet tabular-nums">
            <span className="font-semibold text-ink">{documents.length}</span> of {MAX_DOCUMENTS}
          </p>
        </div>
        <div aria-hidden className="mt-3 mb-2.5 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-accent" style={{ width: `${(100 * documents.length) / MAX_DOCUMENTS}%` }} />
        </div>
        <p className="text-quiet">Each can be up to {MAX_MB} MB.</p>
      </section>
      <div className="card divide-y divide-line">
        <DeleteAll
          title="Delete all chats"
          text="Your documents stay."
          path="/api/conversations"
          button="Delete chats"
          // The list of chats stops at 200, so a larger number is not known here.
          confirm="Delete all chats"
          disabled={conversations.length === 0}
        />
        <DeleteAll
          title="Empty the data store"
          text="Deletes every document, all its versions, and every answer that used it. Chats close until you upload again."
          path="/api/documents"
          button="Empty it"
          confirm={`Delete ${countOf(documents.length, "document")}`}
          disabled={documents.length === 0}
        />
      </div>
    </>
  );
}
