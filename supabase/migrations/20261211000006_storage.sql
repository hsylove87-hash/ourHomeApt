-- Supabase Storage: 공지 첨부파일 (비공개 버킷)
-- 경로 규칙: notices/{notice_id}/{파일명}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'notice-attachments', 'notice-attachments', false, 20 * 1024 * 1024,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/x-hwp', 'application/haansofthwp', 'application/vnd.hancom.hwp', 'application/vnd.hancom.hwpx',
    'text/plain', 'image/png', 'image/jpeg', 'image/webp'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 입주민: 다운로드(signed URL 포함) 가능 / 관리자: 업로드·수정·삭제
create policy "notice_attachments_read" on storage.objects for select to authenticated
  using (bucket_id = 'notice-attachments' and public.is_verified());
create policy "notice_attachments_admin_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'notice-attachments' and public.is_admin());
create policy "notice_attachments_admin_update" on storage.objects for update to authenticated
  using (bucket_id = 'notice-attachments' and public.is_admin())
  with check (bucket_id = 'notice-attachments' and public.is_admin());
create policy "notice_attachments_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'notice-attachments' and public.is_admin());
