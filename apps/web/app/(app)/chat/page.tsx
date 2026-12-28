import type { Metadata } from "next";
import Link from "next/link";
import { QuestionForm } from "@/components/question-form";
import { api } from "@/lib/api";
import { type ConversationSummary, missingFrom } from "@/lib/conversations";
import type { DocumentSummary } from "@/lib/documents";

export const metadata: Metadata = { title: "Chat" };

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function ChatPage() {
  const [{ conversations }, { documents }] = await Promise.all([
    api<{ conversations: ConversationSummary[] }>("/conversations"),
    api<{ documents: DocumentSummary[] }>("/documents"),
  ]);
  const ready = documents.filter((d) => d.status === "ready").length;
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Chat</h1>
      {ready > 0 ? (
        <>
          <QuestionForm />
          <p className="mt-3 text-sm text-quiet">
            Answers come only from your {ready === 1 ? "document" : `${ready} documents`}, and show where each sentence
            comes from.
          </p>
          <p className="mt-1 text-sm break-words text-danger">{missingFrom(documents)}</p>
        </>
      ) : (
        <section className="rounded-lg border border-line bg-card p-4">
          <p className="mb-3">
            {documents.length === 0
              ? "You need a document before you can ask anything."
              : "None of your documents is ready yet."}
          </p>
          <Link href="/library" className="button-primary">
            Go to the library
          </Link>
        </section>
      )}
      {conversations.length > 0 && (
        <section aria-labelledby="earlier-heading" className="mt-10">
          <h2 id="earlier-heading" className="mb-3 text-lg font-medium">
            Earlier conversations
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {conversations.map((c) => (
              <li key={c.id}>
                <Link href={`/chat/${c.id}`} className="block px-4 py-3 hover:bg-page">
                  <span className="line-clamp-2 break-words">{c.title}</span>
                  <span className="block text-sm text-quiet">{day.format(new Date(c.updatedAt))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
