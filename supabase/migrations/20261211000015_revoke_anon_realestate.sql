-- 부동산 실거래 조회를 anon(비로그인) 키로 직접 호출하지 못하게 한다.
-- 비로그인 단지 내부 사용자는 서버(위치 출입증 검증 후 service_role)를 통해서만 조회한다.
revoke select on public.real_estate_transactions from anon;
drop policy if exists ret_read_public on public.real_estate_transactions;
create policy ret_read_public on public.real_estate_transactions for select to authenticated using (true);
