-- 도란도란 이슈 분석 (신규/변경 글만 AI 분류) 결과 저장
alter table public.community_posts
  add column if not exists issue_name text,
  add column if not exists post_summary text,
  add column if not exists sentiment text check (sentiment in ('긍정', '중립', '부정')),
  add column if not exists analyzed_hash text,
  add column if not exists analyzed_at timestamptz;

create index if not exists community_posts_issue_idx on public.community_posts (issue_name);

alter table public.community_topics
  add column if not exists post_count integer not null default 0,
  add column if not exists comment_count integer not null default 0,
  add column if not exists positive integer not null default 0,
  add column if not exists neutral integer not null default 0,
  add column if not exists negative integer not null default 0;

comment on column public.community_posts.issue_name is 'AI 가 묶은 이슈명 (작성자 정보는 분석에 사용하지 않음)';
comment on column public.community_posts.analyzed_hash is '분석 시점의 content_hash — 달라지면 재분석';
