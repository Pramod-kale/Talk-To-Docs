import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { canChat, type DocumentSummary } from "@/lib/documents";

/** Where everyone lands: on a new chat, or on the data store while there is nothing to ask about. */
export default async function Home() {
  const { documents } = await api<{ documents: DocumentSummary[] }>("/documents");
  redirect(canChat(documents) ? "/chat" : "/data-store");
}
