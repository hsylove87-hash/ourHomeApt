"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bot, Clock, ExternalLink, FileText, SendHorizonal } from "lucide-react";
import { PageTitle } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { useGeoPass } from "@/components/LocationGate";

type Source = { id: string; title: string; published_at: string; source_url: string | null; stale: boolean; snippet: string };
type Msg = {
  id: string; role: "user" | "assistant"; content: string;
  sources?: Source[]; unverified?: string[]; error?: boolean;
};

const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
const quickQuestions = [
  "최근 공지사항 요약해줘",
  "이번 달 일정 알려줘",
  "관리비 관련 공지 있어?",
  "주차 관련 안내 정리해줘",
];
const greeting: Msg = {
  id: "m0", role: "assistant",
  content: "안녕하세요! 광명자이더샵포레나 공지사항을 바탕으로 답해 드리는 AI 도우미입니다. 궁금한 점을 물어보세요.",
};

export default function ChatPage() {
  const geoPass = useGeoPass();
  const [messages, setMessages] = useState<Msg[]>([greeting]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const add = (m: Omit<Msg, "id">) => setMessages((p) => [...p, { ...m, id: crypto.randomUUID() }]);

  async function send(q: string) {
    const text = q.trim();
    if (!text || pending || cooldown > 0) return;
    const history = messages
      .filter((m) => m.id !== "m0" && !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));
    add({ role: "user", content: text });
    setInput("");
    setPending(true);
    try {
      const { data } = await createClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token && !geoPass) {
        add({ role: "assistant", content: "위치 확인이 필요합니다. 새로고침 후 다시 시도해 주세요.", error: true });
        return;
      }
      const res = await fetch(`${API}/api/v1/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : { "X-Geo-Pass": geoPass! }) },
        body: JSON.stringify({ question: text, history }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 429) {
          const wait = Number(res.headers.get("Retry-After") ?? 0);
          if (wait > 0) setCooldown(Math.min(wait, 60));
        }
        add({ role: "assistant", content: body.detail ?? "답변을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.", error: true });
        return;
      }
      add({ role: "assistant", content: body.answer, sources: body.sources, unverified: body.unverified });
    } catch {
      add({ role: "assistant", content: "AI 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.", error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex h-[calc(100dvh-13rem)] min-h-[420px] lg:h-[calc(100dvh-8.5rem)] flex-col">
      <PageTitle eyebrow="NEWS · AI 챗봇" title="아파트 소식 AI" desc="공지사항과 문서를 바탕으로 궁금한 점에 답해 드려요." />

      <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {messages.map((m) => (
            <div key={m.id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" && (
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                  <Bot className="h-4 w-4" />
                </span>
              )}
              <div className={`max-w-[88%] sm:max-w-[75%] ${m.role === "user" ? "" : "space-y-2"}`}>
                <div
                  className={`whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "rounded-tr-sm bg-brand-600 text-white"
                      : m.error
                        ? "rounded-tl-sm bg-amber-50 text-amber-800"
                        : "rounded-tl-sm bg-slate-100 text-slate-800"
                  }`}
                >
                  {m.content}
                </div>
                {!!m.unverified?.length && (
                  <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>원문에서 확인되지 않은 수치가 있습니다: {m.unverified.join(", ")}. 원문을 꼭 확인해 주세요.</span>
                  </p>
                )}
                {!!m.sources?.length && (
                  <div className="space-y-2">
                    {m.sources.map((s) => (
                      <div key={s.id} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="flex items-start gap-1.5 text-xs font-medium text-slate-700">
                            <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            {s.title}
                          </p>
                          {s.stale && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
                              <Clock className="h-3 w-3" /> 오래된 공지
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">작성일 {s.published_at}</p>
                        {s.snippet && <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">{s.snippet}</p>}
                        <div className="mt-2 flex gap-3 text-xs">
                          <Link href={`/notices/${s.id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                            원문 확인
                          </Link>
                          {s.source_url && (
                            <a href={s.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:underline">
                              원본 링크 <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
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
              <div className="rounded-2xl rounded-tl-sm bg-slate-100 px-4 py-3 text-sm text-slate-400">공지사항을 찾는 중…</div>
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
                disabled={pending || cooldown > 0}
                className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-brand-500 hover:text-brand-700 disabled:opacity-50"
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
              maxLength={500}
              placeholder={cooldown > 0 ? `${cooldown}초 후 다시 질문할 수 있어요` : "공지사항, 관리비, 시설 이용 등을 물어보세요"}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={!input.trim() || pending || cooldown > 0}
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
