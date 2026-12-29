import { cookies } from "next/headers";
import { AutoRefresh } from "@/components/auto-refresh";
import { Shell } from "@/components/shell";
import { api, getCurrentUser } from "@/lib/api";
import type { ConversationSummary } from "@/lib/conversations";
import { canChat, type DocumentSummary, isWaiting } from "@/lib/documents";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [user, { conversations }, { documents }, stored] = await Promise.all([
    getCurrentUser(),
    api<{ conversations: ConversationSummary[] }>("/conversations"),
    api<{ documents: DocumentSummary[] }>("/documents"),
    cookies(),
  ]);
  return (
    <Shell
      user={user}
      chats={conversations}
      documentCount={documents.length}
      chatsOpen={canChat(documents)}
      startPinned={stored.get(SIDEBAR_COOKIE)?.value !== "collapsed"}
    >
      <AutoRefresh active={documents.some(isWaiting)} />
      {children}
    </Shell>
  );
}
