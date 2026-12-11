-- 무료 플랜 용량 관리: 사용량 조회 (service_role 전용)
-- physical_db_bytes : 실제 DB 크기(삭제해도 바로 줄지 않음 — 빈 공간은 새 데이터가 재사용)
-- live_bytes        : 현재 살아있는 데이터 추정치(삭제하면 줄어듦) → 정리(prune) 판단 기준
-- storage_bytes     : Storage 버킷 파일 합계
create or replace function public.storage_usage()
returns table (physical_db_bytes bigint, live_bytes bigint, storage_bytes bigint)
language sql
stable
security definer
set search_path = public, storage
as $$
  select
    pg_database_size(current_database())::bigint,
    (
      coalesce((select sum(octet_length(title) + octet_length(content) + 300) from public.notices), 0)
      + coalesce((select sum(octet_length(title) + octet_length(content) + 300) from public.community_posts), 0)
      + coalesce((select sum(coalesce(octet_length(extracted_text), 0) + 300) from public.notice_attachments), 0)
      + coalesce((select sum(octet_length(chunk_content) + 768 * 4 * 2 + 200) from public.document_embeddings), 0)
    )::bigint,
    coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects), 0)::bigint;
$$;

revoke all on function public.storage_usage() from public, anon, authenticated;
grant execute on function public.storage_usage() to service_role;
