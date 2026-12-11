-- RLS 정책
-- 원칙: 인증된 입주민(verified)만 읽기 / 쓰기는 관리자 또는 service_role(백엔드·수집기, RLS 우회)
-- 호가·임베딩 등 민감/내부 데이터는 별도 제한

alter table public.profiles                 enable row level security;
alter table public.notices                  enable row level security;
alter table public.notice_attachments       enable row level security;
alter table public.community_posts          enable row level security;
alter table public.community_topics         enable row level security;
alter table public.real_estate_transactions enable row level security;
alter table public.real_estate_listings     enable row level security;
alter table public.document_embeddings      enable row level security;

-- profiles: 본인 조회/수정(일부 컬럼만), 관리자는 전체
create policy profiles_select_own   on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own   on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_all    on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- 권한 상승 방지: role/verified 수정은 admin(또는 service_role)만 (트리거로 보장)
create or replace function public.guard_profile_privileged_cols()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.role is distinct from old.role or new.verified is distinct from old.verified)
     and not (public.is_admin() or auth.role() = 'service_role' or current_user in ('postgres', 'supabase_admin')) then
    raise exception 'role/verified can only be changed by an admin';
  end if;
  return new;
end;
$$;
create trigger trg_profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_privileged_cols();

-- 읽기: 인증된 입주민
create policy notices_read on public.notices for select to authenticated using (public.is_verified());
create policy notice_attachments_read on public.notice_attachments for select to authenticated using (public.is_verified());
create policy community_posts_read on public.community_posts for select to authenticated using (public.is_verified());
create policy community_topics_read on public.community_topics for select to authenticated using (public.is_verified());

-- 실거래는 공공데이터 → 비로그인 포함 공개
create policy ret_read_public on public.real_estate_transactions for select to anon, authenticated using (true);
-- 호가: 입주민 + 폐기(rejected) 제외
create policy rel_read on public.real_estate_listings for select to authenticated
  using (public.is_verified() and verification_status <> 'rejected');

-- 쓰기: 관리자만 (수집기/백엔드는 service_role 사용)
create policy notices_admin_write on public.notices for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy notice_attachments_admin_write on public.notice_attachments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy community_posts_admin_write on public.community_posts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy community_topics_admin_write on public.community_topics for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy ret_admin_write on public.real_estate_transactions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy rel_admin_write on public.real_estate_listings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 임베딩: 클라이언트 직접 접근 금지 (RAG는 FastAPI + service_role). 관리자 조회만 허용
create policy embeddings_admin_read on public.document_embeddings for select to authenticated
  using (public.is_admin());

-- anon 기본 권한 정리: 실거래 조회만
revoke all on all tables in schema public from anon;
grant select on public.real_estate_transactions to anon;
