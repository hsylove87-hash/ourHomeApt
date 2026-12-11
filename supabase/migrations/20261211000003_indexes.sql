-- 인덱스
-- 목록/최신순 조회
create index notices_published_idx        on public.notices (published_at desc);
create index notices_category_idx         on public.notices (category, published_at desc);
create index notice_attachments_notice_idx on public.notice_attachments (notice_id);
create index community_posts_published_idx on public.community_posts (published_at desc);
create index community_topics_period_idx  on public.community_topics (period_end desc, mention_count desc);
create index ret_lookup_idx on public.real_estate_transactions (transaction_type, area_type, contract_date desc);
create index rel_lookup_idx on public.real_estate_listings (transaction_type, area_type, collected_at desc);
create index document_embeddings_doc_idx  on public.document_embeddings (document_type, document_id);

-- 전문검색 / 부분일치
create index notices_tsv_idx          on public.notices         using gin (search_tsv);
create index community_posts_tsv_idx  on public.community_posts using gin (search_tsv);
create index notices_title_trgm_idx   on public.notices         using gin (title extensions.gin_trgm_ops);
create index community_posts_title_trgm_idx on public.community_posts using gin (title extensions.gin_trgm_ops);

-- 벡터 유사도 (코사인)
create index document_embeddings_hnsw_idx on public.document_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);
