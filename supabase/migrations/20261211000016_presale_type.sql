-- 아파트 분양권전매 실거래가(presale) 거래유형 추가. 가격은 price 컬럼 사용(매매와 동일 규칙).
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.real_estate_transactions'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%transaction_type%')
  loop
    execute format('alter table public.real_estate_transactions drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.real_estate_transactions
  add constraint real_estate_transactions_transaction_type_check
  check (transaction_type in ('sale','jeonse','monthly','presale'));

alter table public.real_estate_transactions
  add constraint ret_price_by_type_chk check (
    (transaction_type in ('sale','presale') and price is not null)
    or (transaction_type = 'jeonse' and deposit is not null)
    or (transaction_type = 'monthly' and deposit is not null and monthly_rent is not null)
  );
