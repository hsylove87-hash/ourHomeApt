"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, FileText, SendHorizonal } from "lucide-react";
import { PageTitle } from "@/components/ui";
import { ChatMsg, initialChat, mockAnswer, quickQuestions } from "@/lib/mock";

function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((part, i) => (i % 2 ? <b key={i}>{part}</b> : <span key={i}>{part}</span>))}
    </>
  );
}

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMsg[]>(initialChat);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), [messages, pending]);

  function send(q: string) {
    const text = q.trim();
    if (!text || pending) return;
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", content: text }]);
    setInput("");
    setPending(true);
    setTimeout(() => {
      setMessages((m) => [...m, mockAnswer(text)]);
      setPending(false);
    }, 700);
  }

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] min-h-[480px] flex-col">
      <PageTitle title="아파트 소식 AI" desc="공지사항과 문서를 바탕으로 궁금한 점에 답해 드려요." />

      <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {messages.map((m) => (
            <div key={m.id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" && (
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                  <Bot className="h-4 w-4" />
                </span>
              )}
              <div className={`max-w-[85%] sm:max-w-[75%] ${m.role === "user" ? "" : "space-y-2"}`}>
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === "user" ? "rounded-tr-sm bg-brand-600 text-white" : "rounded-tl-sm bg-slate-100 text-slate-800"
                  }`}
                >
                  <RichText text={m.content} />
                </div>
                {m.sources && (
                  <div className="flex flex-wrap gap-2">
                    {m.sources.map((s) => (
                      <span key={s.title} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-500">
                        <FileText className="h-3.5 w-3.5" /> {s.title} · {s.date}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {pending && (
            <div className="flex gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-white">
                <Bot className="h-4 w-4" />
              </span>
              <div className="rounded-2xl rounded-tl-sm bg-slate-100 px-4 py-3 text-sm text-slate-400">답변을 찾는 중…</div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-slate-100 p-3 sm:p-4">
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {quickQuestions.map((q) => (
              <button
                key={q}
                onClick={() => send(q)}
                className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-brand-500 hover:text-brand-700"
              >
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="공지사항, 관리비, 시설 이용 등을 물어보세요"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={!input.trim() || pending}
              aria-label="전송"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white hover:bg-brand-700 disabled:bg-slate-300"
            >
              <SendHorizonal className="h-5 w-5" />
            </button>
          </form>
          <p className="mt-2 text-center text-[11px] text-slate-400">AI 답변은 참고용이며 정확한 내용은 공지 원문을 확인해 주세요.</p>
        </div>
      </div>
    </div>
  );
}
