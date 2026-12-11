-- 사용자 프로필 (RLS 판단용: 역할 / 입주민 인증 여부)
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  dong         text,
  ho           text,
  role         text not null default 'resident' check (role in ('resident', 'admin')),
  verified     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- 가입 시 프로필 자동 생성 (role/verified는 항상 기본값)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS 헬퍼 (security definer: profiles RLS 재귀 방지)
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

create or replace function public.is_verified()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and (p.verified or p.role = 'admin')
  );
$$;

-- 1. 아파트 소식
create table public.notices (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  content      text not null default '',
  author       text,
  category     text not null default '일반',
  published_at timestamptz not null,
  collected_at timestamptz not null default now(),
  source_url   text,
  content_hash text not null,
  -- 한국어 전문검색(simple 사전) 용
  search_tsv   tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, ''))
  ) stored,
  -- 중복 방지: 동일 내용은 한 번만 저장
  constraint notices_content_hash_key unique (content_hash)
);
-- 같은 원문 URL 중복 방지 (URL이 있는 경우만)
create unique index notices_source_url_key on public.notices (source_url) where source_url is not null;

-- 2. 공지 첨부파일
create table public.notice_attachments (
  id             uuid primary key default gen_random_uuid(),
  notice_id      uuid not null references public.notices (id) on delete cascade,
  file_name      text not null,
  file_type      text,
  storage_path   text not null,
  extracted_text text,
  created_at     timestamptz not null default now(),
  constraint notice_attachments_path_key unique (storage_path)
);

-- 3. 도란도란 게시글 (작성자는 해시만 저장: 개인정보 최소화)
create table public.community_posts (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  content      text not null default '',
  author_hash  text,
  published_at timestamptz not null,
  collected_at timestamptz not null default now(),
  content_hash text not null,
  search_tsv   tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, ''))
  ) stored,
  constraint community_posts_content_hash_key unique (content_hash)
);

-- 4. 커뮤니티 이슈 분석 결과
create table public.community_topics (
  id            uuid primary key default gen_random_uuid(),
  topic_name    text not null,
  description   text,
  mention_count integer not null default 0 check (mention_count >= 0),
  analyzed_at   timestamptz not null default now(),
  period_start  date not null,
  period_end    date not null,
  constraint community_topics_period_chk check (period_end >= period_start),
  -- 같은 기간에 같은 주제 중복 방지 (재분석은 upsert)
  constraint community_topics_unique unique (topic_name, period_start, period_end)
);

-- 5. 부동산 실거래
create table public.real_estate_transactions (
  id               uuid primary key default gen_random_uuid(),
  transaction_type text not null check (transaction_type in ('sale', 'jeonse', 'monthly')),
  area_type        text not null,                     -- 타입 예: 84A
  exclusive_area   numeric(6, 2) not null check (exclusive_area > 0),
  price            bigint check (price >= 0),         -- 매매가(만원)
  deposit          bigint check (deposit >= 0),       -- 보증금(만원)
  monthly_rent     bigint check (monthly_rent >= 0),  -- 월세(만원)
  contract_date    date not null,
  floor            integer,
  source           text not null default 'molit',
  created_at       timestamptz not null default now(),
  constraint ret_price_by_type_chk check (
    (transaction_type = 'sale'    and price is not null) or
    (transaction_type = 'jeonse'  and deposit is not null) or
    (transaction_type = 'monthly' and deposit is not null and monthly_rent is not null)
  )
);
-- 중복 방지: NULL 포함 동일 거래는 1건 (PG15+)
create unique index ret_dedup_key on public.real_estate_transactions
  (transaction_type, area_type, exclusive_area, floor, contract_date, price, deposit, monthly_rent, source)
  nulls not distinct;

-- 6. 부동산 호가
create table public.real_estate_listings (
  id                  uuid primary key default gen_random_uuid(),
  transaction_type    text not null check (transaction_type in ('sale', 'jeonse', 'monthly')),
  area_type           text not null,
  exclusive_area      numeric(6, 2) not null check (exclusive_area > 0),
  asking_price        bigint check (asking_price >= 0),
  deposit             bigint check (deposit >= 0),
  monthly_rent        bigint check (monthly_rent >= 0),
  collected_at        timestamptz not null default now(),
  source              text not null,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'verified', 'suspicious', 'rejected'))
);
-- 같은 출처의 동일 호가는 하루 1건
create unique index rel_dedup_key on public.real_estate_listings
  (source, transaction_type, area_type, exclusive_area, asking_price, deposit, monthly_rent,
   ((collected_at at time zone 'UTC')::date))
  nulls not distinct;

-- 7. AI 문서 검색용 벡터 (document_type + document_id 다형 참조)
create table public.document_embeddings (
  id            uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in ('notice', 'notice_attachment', 'community_post')),
  document_id   uuid not null,
  chunk_index   integer not null default 0 check (chunk_index >= 0),
  chunk_content text not null,
  embedding     extensions.vector(768) not null,
  created_at    timestamptz not null default now(),
  constraint document_embeddings_chunk_key unique (document_type, document_id, chunk_index)
);
