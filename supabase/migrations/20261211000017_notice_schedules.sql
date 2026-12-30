-- 공지사항에서 추출된 확정 일정(타임라인 표시용) 저장 컬럼 추가
alter table public.notices
  add column if not exists schedules jsonb;

comment on column public.notices.schedules is '공지 원문에서 추출한 확정 일정 배열 [{date, end_date, title, time, location, target, category}]';
