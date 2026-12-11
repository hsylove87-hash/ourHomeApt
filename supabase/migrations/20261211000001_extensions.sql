-- 확장 및 공통 헬퍼
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- updated_at 자동 갱신
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
