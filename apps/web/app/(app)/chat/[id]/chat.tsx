"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReplyIcon } from "@/components/icons";
import { QuestionEditor } from "@/components/question-editor";
import { isWorking, type Question } from "@/lib/conversations";
import { Exchange } from "./exchange";
import { SourcePanel } from "./source-panel";

interface Props {
  conversationId: string;
  questions: Question[];
  /** Nothing can be asked while there is no document to answer from. */
  closed: boolean;
  note?: string;
}

interface Picked {
  text: string;
  x: number;
  y: number;
}

const BUTTON_WIDTH = 140;

export function Chat({ conversationId, questions, closed, note }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const atEnd = useRef(true);
  const [openId, setOpenId] = useState<string>();
  const [replyTo, setReplyTo] = useState<string>();
  const [picked, setPicked] = useState<Picked>();
  const source = questions.flatMap((q) => q.citations).find((c) => c.id === openId);
  const last = questions.at(-1);

  const showNewest = () => {
    const newest = list.current?.lastElementChild;
    if (!newest || !scroller.current) return;
    scroller.current.scrollTop +=
      newest.getBoundingClientRect().top - scroller.current.getBoundingClientRect().top - 16;
  };
  useLayoutEffect(showNewest, [questions.length]);
  // Follows the answer as it comes in, unless the user has gone back to read.
  useLayoutEffect(() => {
    if (atEnd.current) showNewest();
  }, [last?.status]);

  useEffect(() => {
    /** Offers a reply when the user has marked words inside an answer. */
    const look = () => {
      const selection = document.getSelection();
      const text = selection && !selection.isCollapsed ? wholeWords(selection.getRangeAt(0)) : "";
      const from = answerAround(selection?.anchorNode);
      if (!text || !from || from !== answerAround(selection?.focusNode)) return setPicked(undefined);
      const box = selection!.getRangeAt(0).getBoundingClientRect();
      setPicked({
        text,
        x: Math.max(8, Math.min(box.left, window.innerWidth - BUTTON_WIDTH - 8)),
        y: box.top > 130 ? box.top - 52 : Math.min(box.bottom + 8, window.innerHeight - 60),
      });
    };
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  function reply(text: string) {
    setReplyTo(text);
    setPicked(undefined);
    document.getSelection()?.removeAllRanges();
  }

  return (
    <>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            ref={scroller}
            onScroll={({ currentTarget: el }) => {
              atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              setPicked(undefined);
            }}
            className="scroll-page"
          >
            <ol ref={list} className="mx-auto max-w-215 space-y-9">
              {questions.map((question) => (
                <li key={question.id}>
                  <Exchange
                    conversationId={conversationId}
                    question={question}
                    openId={openId}
                    onOpen={(id) => setOpenId(id === openId ? undefined : id)}
                    replyTo={replyTo}
                    onReply={closed ? undefined : reply}
                  />
                </li>
              ))}
            </ol>
          </div>
          <QuestionEditor
            conversationId={conversationId}
            disabled={closed || questions.some(isWorking)}
            replyTo={replyTo}
            onReplyDone={() => setReplyTo(undefined)}
            note={note}
          />
        </div>
        {source && <SourcePanel key={source.id} citation={source} onClose={() => setOpenId(undefined)} />}
      </div>
      {picked && !closed && (
        <button
          // Pressing it must not clear the selection first.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => reply(picked.text)}
          style={{ left: picked.x, top: picked.y }}
          className="button fixed z-20 bg-ink text-sheet shadow-over"
        >
          <ReplyIcon />
          Reply to this
        </button>
      )}
    </>
  );
}

/** The answer that a piece of the page is in. Outdated answers don't count, because their facts may be old. */
/** What is marked, made wider so that no word at either end is cut in half. */
function wholeWords(marked: Range) {
  const range = marked.cloneRange();
  const { startContainer: first, endContainer: last } = range;
  if (first instanceof Text) {
    const before = /[\p{L}\p{N}]*$/u.exec(first.data.slice(0, range.startOffset))![0];
    if (/^[\p{L}\p{N}]/u.test(first.data.slice(range.startOffset)))
      range.setStart(first, range.startOffset - before.length);
  }
  if (last instanceof Text) {
    const after = /^[\p{L}\p{N}]*/u.exec(last.data.slice(range.endOffset))![0];
    if (/[\p{L}\p{N}]$/u.test(last.data.slice(0, range.endOffset))) range.setEnd(last, range.endOffset + after.length);
  }
  return range.toString().replace(/\s+/g, " ").trim();
}

const answerAround = (node?: Node | null) =>
  (node instanceof Element ? node : node?.parentElement)?.closest("[data-answer]") ?? null;
