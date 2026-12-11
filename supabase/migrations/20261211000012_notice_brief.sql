-- 공지 목록용 AI 한 줄 요약 (원문 title/content 는 그대로 두고 별도 컬럼에 저장)
alter table public.notices
  add column if not exists headline text,
  add column if not exists brief text,
  add column if not exists brief_model text,
  add column if not exists brief_at timestamptz;

comment on column public.notices.headline is 'AI 가 정리한 목록용 제목 (원문 title 은 유지)';
comment on column public.notices.brief is 'AI 가 공고 내용을 한 줄로 요약한 문장';
