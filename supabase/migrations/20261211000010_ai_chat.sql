-- AI 챗봇(RAG) 지원: 임베딩 재사용 키, 요약/답변 캐시, 호출 로그
-- 모두 service_role(백엔드) 전용이며 일반 사용자는 RLS 로 접근 불가. 여러 번 실행해도 안전(idempotent).

-- 1) 원문이 바뀌지 않았으면 임베딩을 다시 만들지 않기 위한 해시 (notices.content_hash / 첨부 extracted_text 해시)
alter table public.document_embeddings add column if not exists source_hash text;

-- 2) 공지 요약 캐시 (원문 해시가 같으면 재사용)
create table if not exists public.notice_summaries (
  notice_id   uuid primary key references public.notices (id) on delete cascade,
  source_hash text not null,
  summary     text not null,
  model       text,
  created_at  timestamptz not null default now()
);

-- 3) 동일 질문 답변 캐시 (공지 데이터가 바뀌면 corpus_version 이 달라져 자동 무효화)
create table if not exists public.ai_answer_cache (
  question_hash  text not null,
  corpus_version text not null,
  answer         jsonb not null,
  created_at     timestamptz not null default now(),
  primary key (question_hash, corpus_version)
);
create index if not exists ai_answer_cache_created_idx on public.ai_answer_cache (created_at);

-- 4) Gemini 호출 기록 (무료 등급 한도 모니터링)
create table if not exists public.ai_usage_log (
  id         bigint generated always as identity primary key,
  user_id    uuid,
  kind       text not null,                     -- chat / embed / summary
  model      text,
  status     text not null check (status in ('ok', 'quota', 'error', 'cache')),
  tokens_in  integer,
  tokens_out integer,
  latency_ms integer,
  error      text,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_log_created_idx on public.ai_usage_log (created_at desc);
create index if not exists ai_usage_log_user_idx on public.ai_usage_log (user_id, created_at desc);

alter table public.notice_summaries enable row level security;
alter table public.ai_answer_cache  enable row level security;
alter table public.ai_usage_log     enable row level security;

drop policy if exists ai_usage_admin_read on public.ai_usage_log;
create policy ai_usage_admin_read on public.ai_usage_log for select to authenticated using (public.is_admin());

revoke all on public.notice_summaries, public.ai_answer_cache, public.ai_usage_log from anon, authenticated;
grant select on public.ai_usage_log to authenticated;
grant all on public.notice_summaries, public.ai_answer_cache, public.ai_usage_log to service_role;
