// 마이그레이션 + CRUD/RLS 테스트 (PGlite = 인메모리 Postgres + pgvector, 테스트 데이터만 사용)
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const migDir = join(here, "..", "migrations");

const db = new PGlite({ extensions: { vector, pg_trgm } });
let passed = 0;
const failures = [];

async function ok(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✘ ${name}\n      ${e.message}`);
  }
}
async function fails(promise, pattern) {
  try {
    await promise;
  } catch (e) {
    if (pattern && !pattern.test(e.message)) throw new Error(`다른 오류 발생: ${e.message}`);
    return;
  }
  throw new Error("실패해야 하는 쿼리가 성공함");
}
const eq = (a, b, msg = "") => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
};

// 역할/사용자 컨텍스트 전환 (Supabase의 JWT claim 흉내)
async function as(role, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, [role]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}
const q = (sql, p) => db.query(sql, p);
const vec = (i) => `[${Array.from({ length: 768 }, (_, k) => (k === i ? 1 : 0)).join(",")}]`;

// ---------- 마이그레이션 적용 ----------
console.log("# 마이그레이션 적용");
await db.exec(readFileSync(join(here, "00_supabase_stub.sql"), "utf8"));
for (const f of readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(migDir, f), "utf8"));
  console.log(`  ✔ ${f}`);
}

// ---------- 테스트 사용자 ----------
const ADMIN = "00000000-0000-0000-0000-0000000000a1";
const RES = "00000000-0000-0000-0000-0000000000b1";
const NEWBIE = "00000000-0000-0000-0000-0000000000c1";
await q(`insert into auth.users (id, email) values ($1,'admin@test.dev'),($2,'res@test.dev'),($3,'new@test.dev')`, [ADMIN, RES, NEWBIE]);
await q(`update public.profiles set role='admin' where id=$1`, [ADMIN]);
await q(`update public.profiles set verified=true where id=$1`, [RES]);

console.log("# 스키마/인덱스/확장");
await ok("pgvector 활성화", async () => eq((await q(`select count(*)::int c from pg_extension where extname='vector'`)).rows[0].c, 1));
await ok("가입 시 profiles 자동 생성", async () => eq((await q(`select count(*)::int c from public.profiles`)).rows[0].c, 3));
await ok("필수 인덱스 존재", async () => {
  const want = ["notices_content_hash_key", "notices_source_url_key", "notices_tsv_idx", "document_embeddings_hnsw_idx",
    "ret_dedup_key", "rel_dedup_key", "community_posts_content_hash_key", "community_topics_unique"];
  const have = (await q(`select indexname from pg_indexes where schemaname='public'`)).rows.map((r) => r.indexname);
  for (const w of want) if (!have.includes(w)) throw new Error(`누락: ${w}`);
});
await ok("모든 테이블 RLS 활성화", async () => {
  const r = await q(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`);
  eq(r.rows, [], "RLS 미적용 테이블");
});
await ok("Storage 버킷: 비공개 + 20MB 제한", async () => {
  const r = (await q(`select public, file_size_limit from storage.buckets where id='notice-attachments'`)).rows[0];
  eq([r.public, Number(r.file_size_limit)], [false, 20971520]);
});

console.log("# CRUD (service_role) – 공지/첨부");
let noticeId, attId;
await as("service_role", null, async () => {
  await ok("notices INSERT", async () => {
    const r = await q(`insert into public.notices (title, content, author, category, published_at, source_url, content_hash)
      values ('[TEST] 승강기 점검 안내','12/16 점검','관리사무소','시설','2026-12-10','https://example.test/n/1','hash-n1') returning id`);
    noticeId = r.rows[0].id;
  });
  await ok("notices SELECT + 전문검색", async () => {
    const r = await q(`select id from public.notices where search_tsv @@ plainto_tsquery('simple','점검')`);
    eq(r.rows.length, 1);
  });
  await ok("notices 중복 content_hash 차단", () =>
    fails(q(`insert into public.notices (title,published_at,content_hash) values ('dup','2026-12-10','hash-n1')`), /duplicate key/));
  await ok("notices 중복 source_url 차단", () =>
    fails(q(`insert into public.notices (title,published_at,source_url,content_hash) values ('dup','2026-12-10','https://example.test/n/1','hash-other')`), /duplicate key/));
  await ok("notices UPSERT(ON CONFLICT content_hash)", async () => {
    await q(`insert into public.notices (title,content,published_at,content_hash) values ('[TEST] 승강기 점검 안내(수정)','x','2026-12-10','hash-n1')
      on conflict (content_hash) do update set title=excluded.title`);
    eq((await q(`select count(*)::int c, max(title) t from public.notices`)).rows[0], { c: 1, t: "[TEST] 승강기 점검 안내(수정)" });
  });
  await ok("notices UPDATE", async () => {
    await q(`update public.notices set category='긴급' where id=$1`, [noticeId]);
    eq((await q(`select category from public.notices where id=$1`, [noticeId])).rows[0].category, "긴급");
  });
  await ok("notice_attachments INSERT + 중복 경로 차단", async () => {
    const r = await q(`insert into public.notice_attachments (notice_id,file_name,file_type,storage_path,extracted_text)
      values ($1,'공지.pdf','application/pdf','notices/x/공지.pdf','점검 일정 본문') returning id`, [noticeId]);
    attId = r.rows[0].id;
    await fails(q(`insert into public.notice_attachments (notice_id,file_name,storage_path) values ($1,'a','notices/x/공지.pdf')`, [noticeId]), /duplicate key/);
  });
  await ok("notice_attachments FK (없는 공지 차단)", () =>
    fails(q(`insert into public.notice_attachments (notice_id,file_name,storage_path) values (gen_random_uuid(),'a','p2')`), /foreign key/));
});

console.log("# CRUD – 커뮤니티");
let postId;
await as("service_role", null, async () => {
  await ok("community_posts INSERT + 중복 차단", async () => {
    postId = (await q(`insert into public.community_posts (title,content,author_hash,published_at,content_hash)
      values ('[TEST] 이중주차 문제','B2 구역','a1b2c3','2026-12-08','hash-p1') returning id`)).rows[0].id;
    await fails(q(`insert into public.community_posts (title,published_at,content_hash) values ('d','2026-12-08','hash-p1')`), /duplicate key/);
  });
  await ok("community_topics INSERT/UPSERT/기간 검증", async () => {
    await q(`insert into public.community_topics (topic_name,description,mention_count,period_start,period_end)
      values ('주차','이중주차',10,'2026-12-01','2026-12-07')`);
    await q(`insert into public.community_topics (topic_name,mention_count,period_start,period_end)
      values ('주차',24,'2026-12-01','2026-12-07') on conflict (topic_name,period_start,period_end) do update set mention_count=excluded.mention_count`);
    eq((await q(`select count(*)::int c, max(mention_count)::int m from public.community_topics`)).rows[0], { c: 1, m: 24 });
    await fails(q(`insert into public.community_topics (topic_name,period_start,period_end) values ('x','2026-12-08','2026-12-01')`), /check/);
  });
});

console.log("# CRUD – 부동산");
await as("service_role", null, async () => {
  await ok("실거래 INSERT (매매/전세/월세)", async () => {
    await q(`insert into public.real_estate_transactions (transaction_type,area_type,exclusive_area,price,contract_date,floor)
      values ('sale','84A',84.97,129000,'2026-11-28',15)`);
    await q(`insert into public.real_estate_transactions (transaction_type,area_type,exclusive_area,deposit,contract_date,floor)
      values ('jeonse','84A',84.97,68000,'2026-11-24',9)`);
    await q(`insert into public.real_estate_transactions (transaction_type,area_type,exclusive_area,deposit,monthly_rent,contract_date,floor)
      values ('monthly','59A',59.99,10000,130,'2026-11-15',6)`);
  });
  await ok("실거래 중복 차단(NULL 포함)", () =>
    fails(q(`insert into public.real_estate_transactions (transaction_type,area_type,exclusive_area,price,contract_date,floor)
      values ('sale','84A',84.97,129000,'2026-11-28',15)`), /duplicate key/));
  await ok("실거래 유형별 필수값 CHECK", () =>
    fails(q(`insert into public.real_estate_transactions (transaction_type,area_type,exclusive_area,contract_date) values ('sale','84A',84.97,'2026-11-01')`), /check/));
  await ok("실거래 ON CONFLICT DO NOTHING 멱등", async () => {
    const r = await q(`insert into public.real_estate_transactions (transaction_type,area_type,exclusive_area,price,contract_date,floor)
      values ('sale','84A',84.97,129000,'2026-11-28',15) on conflict do nothing`);
    eq(r.affectedRows, 0);
  });
  await ok("호가 INSERT/기본 검증상태/하루 중복 차단", async () => {
    await q(`insert into public.real_estate_listings (transaction_type,area_type,exclusive_area,asking_price,source)
      values ('sale','84A',84.97,135000,'test-src')`);
    eq((await q(`select verification_status s from public.real_estate_listings`)).rows[0].s, "unverified");
    await fails(q(`insert into public.real_estate_listings (transaction_type,area_type,exclusive_area,asking_price,source)
      values ('sale','84A',84.97,135000,'test-src')`), /duplicate key/);
    await fails(q(`insert into public.real_estate_listings (transaction_type,area_type,exclusive_area,asking_price,source,verification_status)
      values ('sale','84A',84.97,1,'s','bogus')`), /check/);
  });
  await ok("호가 UPDATE(검증상태 변경)", async () => {
    await q(`update public.real_estate_listings set verification_status='verified'`);
    eq((await q(`select verification_status s from public.real_estate_listings`)).rows[0].s, "verified");
  });
});

console.log("# CRUD – 벡터 검색");
await as("service_role", null, async () => {
  await ok("embeddings INSERT (768차원)", async () => {
    await q(`insert into public.document_embeddings (document_type,document_id,chunk_index,chunk_content,embedding) values ('notice',$1,0,'점검 일정',$2)`, [noticeId, vec(0)]);
    await q(`insert into public.document_embeddings (document_type,document_id,chunk_index,chunk_content,embedding) values ('notice_attachment',$1,0,'첨부 본문',$2)`, [attId, vec(1)]);
    await q(`insert into public.document_embeddings (document_type,document_id,chunk_index,chunk_content,embedding) values ('community_post',$1,0,'이중주차',$2)`, [postId, vec(2)]);
  });
  await ok("embeddings 중복 청크 차단", () =>
    fails(q(`insert into public.document_embeddings (document_type,document_id,chunk_index,chunk_content,embedding) values ('notice',$1,0,'dup',$2)`, [noticeId, vec(0)]), /duplicate key/));
  await ok("embeddings 부모 없음 차단", () =>
    fails(q(`insert into public.document_embeddings (document_type,document_id,chunk_index,chunk_content,embedding) values ('notice',gen_random_uuid(),0,'x',$1)`, [vec(3)]), /parent/));
  await ok("match_documents 유사도 순 정렬", async () => {
    const r = await q(`select document_type, similarity from public.match_documents($1::extensions.vector, 3)`, [vec(1)]);
    eq(r.rows[0].document_type, "notice_attachment");
    eq(Math.round(r.rows[0].similarity), 1);
  });
  await ok("match_documents 타입 필터", async () => {
    const r = await q(`select document_type from public.match_documents($1::extensions.vector, 5, 'community_post')`, [vec(1)]);
    eq(r.rows.map((x) => x.document_type), ["community_post"]);
  });
});

console.log("# RLS");
await ok("미인증 입주민: 공지/게시글 0건", () =>
  as("authenticated", NEWBIE, async () => {
    eq((await q(`select count(*)::int c from public.notices`)).rows[0].c, 0);
    eq((await q(`select count(*)::int c from public.community_posts`)).rows[0].c, 0);
  }));
await ok("인증 입주민: 공지/첨부/게시글/주제/호가 조회", () =>
  as("authenticated", RES, async () => {
    for (const t of ["notices", "notice_attachments", "community_posts", "community_topics", "real_estate_listings"])
      eq((await q(`select count(*)::int c from public.${t}`)).rows[0].c >= 1, true, t);
  }));
await ok("입주민: rejected 호가는 숨김", async () => {
  await q(`update public.real_estate_listings set verification_status='rejected'`);
  await as("authenticated", RES, async () => eq((await q(`select count(*)::int c from public.real_estate_listings`)).rows[0].c, 0));
  await q(`update public.real_estate_listings set verification_status='verified'`);
});
await ok("입주민: 공지 쓰기 차단(INSERT/UPDATE/DELETE)", () =>
  as("authenticated", RES, async () => {
    await fails(q(`insert into public.notices (title,published_at,content_hash) values ('x','2026-12-10','h-x')`), /row-level security/);
    eq((await q(`update public.notices set title='hack'`)).affectedRows, 0);
    eq((await q(`delete from public.notices`)).affectedRows, 0);
  }));
await ok("관리자: 공지 INSERT/UPDATE/DELETE", () =>
  as("authenticated", ADMIN, async () => {
    const id = (await q(`insert into public.notices (title,published_at,content_hash) values ('[TEST] admin','2026-12-10','h-admin') returning id`)).rows[0].id;
    eq((await q(`update public.notices set title='[TEST] admin2' where id=$1`, [id])).affectedRows, 1);
    eq((await q(`delete from public.notices where id=$1`, [id])).affectedRows, 1);
  }));
await ok("비로그인(anon): 실거래만 조회, 공지는 권한 없음", () =>
  as("anon", null, async () => {
    eq((await q(`select count(*)::int c from public.real_estate_transactions`)).rows[0].c, 3);
    await fails(q(`select * from public.notices`), /permission denied/);
    await fails(q(`select * from public.real_estate_listings`), /permission denied/);
  }));
await ok("입주민: role/verified 자가 승격 차단, 동/호 수정은 허용", () =>
  as("authenticated", NEWBIE, async () => {
    await fails(q(`update public.profiles set verified=true where id=$1`, [NEWBIE]), /admin/);
    await fails(q(`update public.profiles set role='admin' where id=$1`, [NEWBIE]), /admin/);
    eq((await q(`update public.profiles set dong='103', ho='1204' where id=$1`, [NEWBIE])).affectedRows, 1);
    eq((await q(`select count(*)::int c from public.profiles`)).rows[0].c, 1, "본인 프로필만 조회");
  }));
await ok("관리자: 입주민 승인(verified=true)", () =>
  as("authenticated", ADMIN, async () => {
    eq((await q(`update public.profiles set verified=true where id=$1`, [NEWBIE])).affectedRows, 1);
  }));
await ok("승인 후 해당 사용자 공지 조회 가능", () =>
  as("authenticated", NEWBIE, async () => eq((await q(`select count(*)::int c from public.notices`)).rows[0].c, 1)));
await ok("embeddings: 입주민 조회 불가, 관리자만 조회", async () => {
  await as("authenticated", RES, async () => eq((await q(`select count(*)::int c from public.document_embeddings`)).rows[0].c, 0));
  await as("authenticated", ADMIN, async () => eq((await q(`select count(*)::int c from public.document_embeddings`)).rows[0].c, 3));
});
await ok("match_documents: 일반 사용자 호출 차단", () =>
  as("authenticated", RES, () => fails(q(`select * from public.match_documents($1::extensions.vector)`, [vec(0)]), /permission denied/)));

console.log("# Storage RLS");
await ok("입주민: 업로드 차단 / 관리자: 업로드 허용 / 입주민: 조회 허용", async () => {
  await as("authenticated", RES, () =>
    fails(q(`insert into storage.objects (bucket_id,name) values ('notice-attachments','notices/x/a.pdf')`), /row-level security/));
  await as("authenticated", ADMIN, () => q(`insert into storage.objects (bucket_id,name) values ('notice-attachments','notices/x/a.pdf')`));
  await as("authenticated", RES, async () => eq((await q(`select count(*)::int c from storage.objects`)).rows[0].c, 1));
  await as("authenticated", NEWBIE, async () => eq((await q(`select count(*)::int c from storage.objects`)).rows[0].c, 1)); // 승인됨
  await as("authenticated", "00000000-0000-0000-0000-0000000000d9", async () => eq((await q(`select count(*)::int c from storage.objects`)).rows[0].c, 0)); // 프로필 없음
});

console.log("# CRUD – 삭제/정리 (service_role)");
await as("service_role", null, async () => {
  await ok("공지 삭제 → 첨부(CASCADE) + 임베딩(트리거) 정리", async () => {
    await q(`delete from public.notices where id=$1`, [noticeId]);
    eq((await q(`select count(*)::int c from public.notice_attachments`)).rows[0].c, 0);
    eq((await q(`select count(*)::int c from public.document_embeddings where document_type in ('notice','notice_attachment')`)).rows[0].c, 0);
  });
  await ok("게시글 삭제 → 임베딩 정리", async () => {
    await q(`delete from public.community_posts where id=$1`, [postId]);
    eq((await q(`select count(*)::int c from public.document_embeddings`)).rows[0].c, 0);
  });
});

console.log("# 수집기 스키마 (migration 08)");
await as("service_role", null, async () => {
  await ok("external_id 중복 차단 / 첨부 기본 상태 pending", async () => {
    const id = (await q(`insert into public.notices (title,published_at,content_hash,external_id) values ('[TEST] ext','2026-12-10','h-ext1','n-1') returning id`)).rows[0].id;
    await fails(q(`insert into public.notices (title,published_at,content_hash,external_id) values ('x','2026-12-10','h-ext2','n-1')`), /duplicate key/);
    const a = (await q(`insert into public.notice_attachments (notice_id,file_name,storage_path) values ($1,'a.hwp','notices/ext/a.hwp') returning extraction_status`, [id])).rows[0];
    eq(a.extraction_status, "pending");
    await fails(q(`update public.notice_attachments set extraction_status='weird'`), /check constraint/);
    await q(`delete from public.notices where id=$1`, [id]);
  });
  await ok("collection_runs: service_role 기록 가능", async () => {
    await q(`insert into public.collection_runs (source,board) values ('fixture','notice')`);
    eq((await q(`select count(*)::int c from public.collection_runs`)).rows[0].c, 1);
  });
});
await ok("collection_runs: 입주민 조회 불가 / 관리자 조회 가능", async () => {
  await as("authenticated", RES, async () => eq((await q(`select count(*)::int c from public.collection_runs`)).rows[0].c, 0));
  await as("authenticated", ADMIN, async () => eq((await q(`select count(*)::int c from public.collection_runs`)).rows[0].c, 1));
});

console.log("# 사용량 조회 (migration 09)");
await ok("storage_usage: service_role 만 실행 가능", async () => {
  await as("service_role", null, async () => {
    await q(`insert into public.notices (title,content,published_at,content_hash) values ('[TEST] u','본문','2026-12-10','h-usage')`);
    const r = (await q(`select * from public.storage_usage()`)).rows[0];
    eq(Number(r.live_bytes) > 0, true);
    eq(Number(r.storage_bytes), 0);
    await q(`delete from public.notices where content_hash='h-usage'`);
  });
  await as("authenticated", ADMIN, () => fails(q(`select * from public.storage_usage()`), /permission denied/));
});

console.log(`\n결과: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) {
  console.log(failures.map((f) => ` - ${f}`).join("\n"));
  process.exit(1);
}
