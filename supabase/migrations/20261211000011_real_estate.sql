-- 부동산: 실거래가(공공데이터)와 호가(관리자 입력)를 분리 보관하면서 단지 식별/기준일 정보를 보강한다. 재실행 가능.

-- 실거래: 어느 단지의 어떤 신고인지 추적
alter table public.real_estate_transactions
  add column if not exists apt_name   text,
  add column if not exists legal_dong text,
  add column if not exists jibun      text,
  add column if not exists build_year integer;

create index if not exists ret_type_date_idx
  on public.real_estate_transactions (transaction_type, contract_date desc);

-- 호가: 기준일(매물을 확인한 날), 층, 메모, 입력자
alter table public.real_estate_listings
  add column if not exists reference_date date not null default current_date,
  add column if not exists floor          integer,
  add column if not exists dong           text,
  add column if not exists memo           text,
  add column if not exists created_by     uuid references auth.users (id) on delete set null;

-- 유형별 가격 필수값 (실거래 테이블과 동일 규칙). 이미 있으면 건너뜀
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rel_price_by_type_chk') then
    alter table public.real_estate_listings add constraint rel_price_by_type_chk check (
      (transaction_type = 'sale'    and asking_price is not null) or
      (transaction_type = 'jeonse'  and deposit is not null) or
      (transaction_type = 'monthly' and deposit is not null and monthly_rent is not null)
    ) not valid;
  end if;
end $$;

create index if not exists rel_type_ref_idx
  on public.real_estate_listings (transaction_type, reference_date desc);
