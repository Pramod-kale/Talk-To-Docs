import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { BarTitle, PageBar } from "@/components/shell";
import { api } from "@/lib/api";
import { isWorking, missingFrom, type Question } from "@/lib/conversations";
import { canChat, type DocumentSummary } from "@/lib/documents";
import { Chat } from "./chat";
import { DeleteConversation } from "./delete-conversation";

export const metadata: Metadata = { title: "Chat" };

export default async function ConversationPage({ params }: PageProps<"/chat/[id]">) {
  const { id } = await params;
  const [{ conversation, questions }, { documents }] = await Promise.all([
    api<{ conversation: { title: string }; questions: Question[] }>(`/conversations/${encodeURIComponent(id)}`),
    api<{ documents: DocumentSummary[] }>("/documents"),
  ]);
  const working = questions.some(isWorking);
  return (
    <>
      <AutoRefresh active={working} />
      <PageBar>
        <h1 className="min-w-0 flex-1 truncate font-medium max-wide:ml-1" title={conversation.title}>
          {conversation.title}
        </h1>
        <DeleteConversation id={id} />
      </PageBar>
      <Chat
        key={id}
        conversationId={id}
        questions={questions}
        closed={!canChat(documents)}
        note={canChat(documents) ? missingFrom(documents) : "Upload a document to carry on with this chat."}
      />
    </>
  );
}
