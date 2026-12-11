-- 수집기(collector) 지원: 원본 식별자, 첨부 처리 상태, 수집 이력
-- 수집기는 service_role 로만 접근한다 (RLS 로 일반 사용자 접근 차단).

-- 1) 원본 식별자: 앱 내 게시글 ID. 내용이 수정돼도 같은 글로 인식(upsert)하기 위함
alter table public.notices         add column if not exists external_id text;
alter table public.community_posts add column if not exists external_id text;

create unique index if not exists notices_external_id_key         on public.notices (external_id)         where external_id is not null;
create unique index if not exists community_posts_external_id_key on public.community_posts (external_id) where external_id is not null;

-- 2) 첨부파일 처리 상태: 지원하지 않거나 실패한 파일도 원본은 보존하고 상태를 남긴다
alter table public.notice_attachments
  add column if not exists size_bytes        bigint check (size_bytes >= 0),
  add column if not exists sha256            text,
  add column if not exists extraction_status text not null default 'pending'
    check (extraction_status in ('pending', 'done', 'empty', 'unsupported', 'failed')),
  add column if not exists extraction_error  text,
  add column if not exists extractor         text,
  add column if not exists extracted_at      timestamptz;

create index if not exists notice_attachments_status_idx on public.notice_attachments (extraction_status)
  where extraction_status in ('pending', 'failed');

-- 3) 수집 이력
create table if not exists public.collection_runs (
  id            uuid primary key default gen_random_uuid(),
  source        text not null,                 -- fixture / http_api / appium
  board         text not null check (board in ('notice', 'community')),
  trigger       text not null default 'manual' check (trigger in ('manual', 'schedule')),
  status        text not null default 'running' check (status in ('running', 'success', 'partial', 'failed')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  listed_count  integer not null default 0,
  new_count     integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count  integer not null default 0,
  attachment_count integer not null default 0,
  error         text
);
create index if not exists collection_runs_started_idx on public.collection_runs (board, started_at desc);

alter table public.collection_runs enable row level security;
drop policy if exists collection_runs_admin_read on public.collection_runs;
create policy collection_runs_admin_read on public.collection_runs
  for select to authenticated using (public.is_admin());

grant all on public.collection_runs to service_role;
grant select on public.collection_runs to authenticated;
