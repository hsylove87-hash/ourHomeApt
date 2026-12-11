"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "error" | "info"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ type: "error", text: "이메일 또는 비밀번호를 확인해 주세요." });
      else {
        router.replace("/");
        router.refresh();
      }
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name } } });
      if (error) setMsg({ type: "error", text: error.message });
      else if (data.session) {
        router.replace("/");
        router.refresh();
      } else setMsg({ type: "info", text: "가입 확인 메일을 보냈어요. 메일의 링크로 인증한 뒤 로그인해 주세요." });
    }
    setBusy(false);
  }

  const input = "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:bg-white";
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="card w-full max-w-sm p-7">
        <div className="mb-6 flex flex-col items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-white">
            <Building2 className="h-6 w-6" />
          </span>
          <div className="text-center">
            <h1 className="text-xl font-bold text-slate-900">우리 아파트 AI</h1>
            <p className="mt-1 text-sm text-slate-500">광명자이더샵포레나 입주민 전용</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === "signup" && (
            <input className={input} placeholder="이름 또는 닉네임" value={name} onChange={(e) => setName(e.target.value)} required />
          )}
          <input className={input} type="email" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <input
            className={input} type="password" placeholder="비밀번호 (6자 이상)" minLength={6} value={password}
            onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
          {msg && <p className={`text-sm ${msg.type === "error" ? "text-red-600" : "text-brand-700"}`}>{msg.text}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:bg-slate-300">
            {busy ? "처리 중…" : mode === "login" ? "로그인" : "회원가입"}
          </button>
        </form>
        <button
          onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMsg(null); }}
          className="mt-4 w-full text-center text-sm text-slate-500 hover:text-brand-700"
        >
          {mode === "login" ? "계정이 없으신가요? 회원가입" : "이미 계정이 있어요 · 로그인"}
        </button>
        <p className="mt-4 text-center text-xs text-slate-400">가입 후 관리자의 입주민 인증을 거치면 모든 정보를 볼 수 있어요.</p>
      </div>
    </div>
  );
}
