import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { QuestionForm } from "@/components/question-form";
import { api } from "@/lib/api";
import { isWorking, type Question } from "@/lib/conversations";
import { DeleteConversation } from "./delete-conversation";
import { Exchanges } from "./exchanges";

export const metadata: Metadata = { title: "Chat" };

export default async function ConversationPage({ params }: PageProps<"/chat/[id]">) {
  const { id } = await params;
  const { questions } = await api<{ questions: Question[] }>(`/conversations/${encodeURIComponent(id)}`);
  const working = questions.some(isWorking);
  return (
    <>
      <AutoRefresh active={working} />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Chat</h1>
        <div className="flex gap-3">
          <Link href="/chat" className="button-plain">
            New question
          </Link>
          <DeleteConversation id={id} />
        </div>
      </div>
      <Exchanges conversationId={id} questions={questions} />
      <div className="mt-8 border-t border-line pt-6">
        <QuestionForm conversationId={id} disabled={working} />
      </div>
    </>
  );
}
