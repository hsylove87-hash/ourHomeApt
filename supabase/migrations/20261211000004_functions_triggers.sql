-- RAG 검색 함수 + 다형 참조(document_embeddings) 정리 트리거

-- 코사인 유사도 top-k (service_role 전용: 백엔드에서만 호출)
create or replace function public.match_documents(
  query_embedding extensions.vector(768),
  match_count     int default 8,
  filter_type     text default null
)
returns table (
  id uuid, document_type text, document_id uuid, chunk_index int, chunk_content text, similarity float
)
language sql stable
set search_path = ''
as $$
  select e.id, e.document_type, e.document_id, e.chunk_index, e.chunk_content,
         1 - (e.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.document_embeddings e
  where filter_type is null or e.document_type = filter_type
  order by e.embedding operator(extensions.<=>) query_embedding
  limit least(match_count, 50);
$$;
revoke all on function public.match_documents(extensions.vector, int, text) from public, anon, authenticated;
grant execute on function public.match_documents(extensions.vector, int, text) to service_role;

-- 부모 삭제 시 임베딩 정리 (FK를 걸 수 없는 다형 참조 보완)
create or replace function public.delete_document_embeddings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.document_embeddings
  where document_type = tg_argv[0] and document_id = old.id;
  return old;
end;
$$;

create trigger trg_notices_del_emb after delete on public.notices
  for each row execute function public.delete_document_embeddings('notice');
create trigger trg_attachments_del_emb after delete on public.notice_attachments
  for each row execute function public.delete_document_embeddings('notice_attachment');
create trigger trg_posts_del_emb after delete on public.community_posts
  for each row execute function public.delete_document_embeddings('community_post');

-- 임베딩 삽입 시 부모 존재 검증
create or replace function public.check_embedding_parent()
returns trigger
language plpgsql
set search_path = ''
as $$
declare ok boolean;
begin
  ok := case new.document_type
    when 'notice'            then exists (select 1 from public.notices where id = new.document_id)
    when 'notice_attachment' then exists (select 1 from public.notice_attachments where id = new.document_id)
    when 'community_post'    then exists (select 1 from public.community_posts where id = new.document_id)
  end;
  if not ok then
    raise exception 'document_embeddings: parent % % not found', new.document_type, new.document_id;
  end if;
  return new;
end;
$$;
create trigger trg_embeddings_parent before insert or update of document_type, document_id
  on public.document_embeddings
  for each row execute function public.check_embedding_parent();
