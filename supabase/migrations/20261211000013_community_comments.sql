-- 도란도란 댓글/대댓글 (작성자는 해시로만 저장)
create table if not exists public.community_comments (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.community_posts(id) on delete cascade,
  position     integer not null,
  author_hash  text,
  is_author    boolean not null default false,
  is_reply     boolean not null default false,
  content      text not null,
  written_at   timestamptz,
  collected_at timestamptz not null default now(),
  constraint community_comments_post_pos_key unique (post_id, position)
);
create index if not exists community_comments_post_idx on public.community_comments (post_id);

alter table public.community_comments enable row level security;
create policy community_comments_read on public.community_comments for select to authenticated using (public.is_verified());
create policy community_comments_admin_write on public.community_comments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.community_comments to authenticated;
grant all on public.community_comments to service_role;
