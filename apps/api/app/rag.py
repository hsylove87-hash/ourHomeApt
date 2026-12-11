"""RAG 질의응답: 검색(pgvector) → 문맥 구성 → Gemini 답변 → 출처/수치 검증.

호출량 절약: 질문 임베딩 LRU 캐시, 같은 질문 답변 캐시(공지가 바뀌면 무효화), 관련 조각만 전달.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
from collections import OrderedDict
from datetime import date, datetime, timedelta, timezone

from .config import Settings
from .gemini import GeminiClient
from .store import Store
from .verify import find_unverified

log = logging.getLogger("rag")
KST = timezone(timedelta(hours=9))

SYSTEM = """당신은 '광명자이더샵포레나' 아파트 주민을 돕는 '우리 아파트 AI'입니다.
반드시 아래 [공지 자료]에 있는 내용만 근거로 한국어로 답하세요.

규칙:
1. 자료에 없는 내용은 절대 지어내지 마세요. 근거가 없거나 불충분하면 found=false 로 하고 "공지사항에서 확인할 수 없습니다"라고 안내하세요.
2. 날짜, 금액, 신청 기간, 대상, 장소 등 중요한 정보는 자료의 표기를 그대로 옮기세요. 계산하거나 추측하지 마세요.
3. 답변에 근거로 쓴 공지의 제목과 작성일을 함께 언급하세요.
4. 같은 주제의 공지가 여럿이면 최신 공지를 우선하고, 오래된 공지([오래된 공지] 표시)는 과거 내용임을 밝히세요.
5. '오늘' 날짜 기준으로 일정이 이미 지났는지 판단하세요.
6. 이미지 OCR 글자에는 오탈자가 있을 수 있으니, 불확실한 수치는 원문 확인을 권하세요.
7. 간결하게 핵심 위주로 답하고, 목록이 필요하면 '-' 를 사용하세요. 마크다운 굵게(**) 는 쓰지 마세요.
8. cited 에는 답변에 실제로 쓴 자료 번호([n]의 n)만 넣으세요."""

SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "answer": {"type": "STRING"},
        "found": {"type": "BOOLEAN"},
        "cited": {"type": "ARRAY", "items": {"type": "INTEGER"}},
    },
    "required": ["answer", "found", "cited"],
}

NOT_FOUND = "공지사항에서 해당 내용을 확인할 수 없습니다. 질문을 조금 더 구체적으로 바꾸거나, 관리사무소에 문의해 주세요."
_RECENT_HINT = re.compile(r"최근|최신|요즘|이번|지난|새로|새 공지|오늘|어제|이번주|이번 주|이번달|이번 달")


def now_kst() -> datetime:
    return datetime.now(KST)


def normalize_question(q: str) -> str:
    return re.sub(r"\s+", " ", q.strip().lower())


def qhash(q: str, extra: str = "") -> str:
    return hashlib.sha1((normalize_question(q) + "|" + extra).encode("utf-8")).hexdigest()


def _date_of(v) -> date | None:
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).astimezone(KST).date()
    except ValueError:
        return None


class RagEngine:
    def __init__(self, s: Settings, store: Store, gemini: GeminiClient, *, clock=now_kst):
        self.s, self.store, self.gemini, self.clock = s, store, gemini, clock
        self._qcache: OrderedDict[str, list[float]] = OrderedDict()

    # ---- 검색 ----
    def _embed_query(self, text: str, user_id: str | None) -> list[float]:
        key = normalize_question(text)
        if key in self._qcache:
            self._qcache.move_to_end(key)
            return self._qcache[key]
        vec = self.gemini.embed([text], task="RETRIEVAL_QUERY", user_id=user_id)[0]
        self._qcache[key] = vec
        if len(self._qcache) > 256:
            self._qcache.popitem(last=False)
        return vec

    def retrieve(self, question: str, history: list[dict], user_id: str | None) -> list[dict]:
        """공지 단위로 묶은 관련 문서 [{notice, chunks:[...], score}] (점수 순)."""
        query = question
        if len(question) < 15:
            prev = next((h["content"] for h in reversed(history) if h.get("role") == "user"), "")
            query = f"{prev} {question}".strip()
        rows = self.store.match(self._embed_query(query, user_id), self.s.rag_candidates)
        rows = [r for r in rows if r["similarity"] >= self.s.rag_min_similarity]
        att_ids = [r["document_id"] for r in rows if r["document_type"] == "notice_attachment"]
        atts = self.store.attachments_by_ids(att_ids)
        groups: dict[str, dict] = {}
        for r in rows:
            nid = r["document_id"]
            label = None
            if r["document_type"] == "notice_attachment":
                a = atts.get(nid)
                if not a:
                    continue
                nid, label = a["notice_id"], f"첨부 {a['file_name']}"
            g = groups.setdefault(nid, {"id": nid, "chunks": [], "score": 0.0})
            g["chunks"].append((r["similarity"], r["chunk_index"], label, r["chunk_content"]))
            g["score"] = max(g["score"], r["similarity"])
        top = sorted(groups.values(), key=lambda g: g["score"], reverse=True)[: self.s.rag_top_k]
        notices = self.store.get_notices([g["id"] for g in top])
        out = []
        for g in top:
            n = notices.get(g["id"])
            if n:
                g["notice"] = n
                g["chunks"].sort(key=lambda c: c[1])
                out.append(g)
        return out

    # ---- 문맥 ----
    def build_context(self, docs: list[dict], recent: list[dict]) -> tuple[str, list[dict]]:
        today = self.clock().date()
        stale_cut = today - timedelta(days=self.s.stale_days)
        parts, used, budget = [], [], self.s.max_context_chars
        for i, d in enumerate(docs, 1):
            n = d["notice"]
            pd = _date_of(n["published_at"])
            stale = bool(pd and pd < stale_cut)
            head = f"[{i}] 제목: {n['title']} | 작성일: {pd.isoformat() if pd else '미상'}" + (" [오래된 공지]" if stale else "")
            body = "\n".join((f"({c[2]}) " if c[2] else "") + c[3] for c in d["chunks"])
            block = f"{head}\n{body}"
            if len(block) > budget and parts:
                break
            block = block[:budget]
            budget -= len(block)
            parts.append(block)
            used.append({"doc": d, "stale": stale, "date": pd})
        ctx = "\n\n".join(parts)
        if recent:
            lines = "\n".join(f"- {r['title']} ({str(r['published_at'])[:10]})" for r in recent)
            ctx += f"\n\n[최근 공지 목록 - 제목만 참고용]\n{lines}"
        return ctx, used

    def _sources(self, used: list[dict], cited: list[int]) -> list[dict]:
        idx = [c for c in cited if 1 <= c <= len(used)] or list(range(1, min(len(used), 3) + 1))
        out, seen = [], set()
        for c in idx:
            if c in seen:
                continue
            seen.add(c)
            u = used[c - 1]
            n = u["doc"]["notice"]
            snippet = u["doc"]["chunks"][0][3]
            snippet = re.sub(r"^\[[^\]]*\]\s*", "", snippet)
            out.append({"id": n["id"], "title": n["title"], "published_at": str(n["published_at"])[:10],
                        "source_url": n.get("source_url"), "stale": u["stale"],
                        "snippet": snippet[:160]})
        return out

    # ---- 질의응답 ----
    def answer(self, question: str, history: list[dict] | None = None, user_id: str | None = None) -> dict:
        history = history or []
        corpus = self.store.corpus_version()
        key = qhash(question, str(self.clock().date()) if _RECENT_HINT.search(question) else "")
        if not history:
            cached = self.store.get_answer(key, corpus)
            if cached:
                self.store.log_usage({"kind": "chat", "model": "cache", "status": "cache", "user_id": user_id})
                return {**cached, "cached": True}

        docs = self.retrieve(question, history, user_id)
        recent = self.store.recent_notices(5) if _RECENT_HINT.search(question) else []
        have = {d["id"] for d in docs}
        for r in recent:  # "최근/최신" 질문은 의미 검색만으로는 부족하므로 최신 공지 본문을 함께 전달
            if r["id"] not in have and len(docs) < self.s.rag_top_k + 3:
                docs.append({"id": r["id"], "notice": r, "score": 0.0,
                             "chunks": [(0.0, 0, None, (r.get("content") or "")[:700])]})
        if not docs:
            return {"answer": NOT_FOUND, "found": False, "sources": [], "unverified": [], "cached": False}

        ctx, used = self.build_context(docs, [])
        today = self.clock()
        hist = "\n".join(f"{'주민' if h['role'] == 'user' else 'AI'}: {h['content'][:300]}" for h in history[-4:])
        user = (f"오늘 날짜: {today.strftime('%Y-%m-%d')} (KST)\n\n[공지 자료]\n{ctx}\n\n"
                + (f"[이전 대화]\n{hist}\n\n" if hist else "") + f"[질문]\n{question}")
        raw = self.gemini.generate(SYSTEM, user, schema=SCHEMA, user_id=user_id, kind="chat")
        try:
            data = json.loads(raw)
            ans, found, cited = str(data["answer"]).strip(), bool(data.get("found", True)), list(data.get("cited") or [])
        except (ValueError, KeyError, TypeError):
            ans, found, cited = raw.strip(), True, []
        if not ans:
            ans, found = NOT_FOUND, False
        result = {
            "answer": ans, "found": found,
            "sources": self._sources(used, cited) if found else [],
            "unverified": find_unverified(ans, ctx) if found else [],
            "cached": False,
        }
        if not history and found:
            try:
                self.store.save_answer(key, corpus, result)
            except Exception:  # 캐시 실패는 답변에 영향 없음
                log.exception("answer cache save failed")
        return result

    # ---- 요약 ----
    def summarize(self, notice_id: str, user_id: str | None = None) -> dict | None:
        n = self.store.get_notices([notice_id]).get(notice_id)
        if not n:
            return None
        h = hashlib.sha1(f"{n['title']}|{n['content'] or ''}".encode("utf-8")).hexdigest()
        cached = self.store.get_summary(notice_id)
        if cached and cached["source_hash"] == h:
            return {"summary": cached["summary"], "cached": True}
        body = (n["content"] or "")[: self.s.max_context_chars]
        out = self.gemini.generate(
            "공지사항을 주민이 빠르게 읽도록 한국어로 3~5개 항목('-')으로 요약하세요. 본문에 없는 내용은 쓰지 말고, 날짜·금액·대상은 원문 표기 그대로 쓰세요.",
            f"제목: {n['title']}\n작성일: {str(n['published_at'])[:10]}\n\n{body}",
            user_id=user_id, kind="summary")
        self.store.save_summary(notice_id, h, out.strip(), self.s.chat_model)
        return {"summary": out.strip(), "cached": False}
