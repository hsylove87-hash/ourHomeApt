-- 테이블 권한(GRANT) 명시
-- Supabase 프로젝트 생성 시 "Grant API access to new tables automatically"를 끈 경우에도 동작하도록 함.
-- 실제 접근 범위는 RLS 정책이 결정한다 (GRANT는 "시도 가능 여부", RLS는 "어느 행까지").

grant usage on schema public to anon, authenticated, service_role;

-- 서버(수집기/FastAPI): 전체
grant all on all tables in schema public to service_role;

-- 로그인 사용자: DML 허용 → RLS 정책으로 제한
grant select, insert, update, delete on all tables in schema public to authenticated;

-- 비로그인: 공공데이터인 실거래 조회만
revoke all on all tables in schema public from anon;
grant select on public.real_estate_transactions to anon;

-- RLS 정책에서 사용하는 헬퍼 함수
grant execute on function public.is_admin(), public.is_verified() to anon, authenticated, service_role;
