/*
# Create avatars storage bucket with access policies

1. Plain-English explanation
   Creates a public storage bucket named `avatars` where users upload their
   profile photos. Each user can only upload into their own folder
   (`avatars/<user-id>/...`) and can only overwrite/delete their own files.
   Everyone (even not signed in) can view the images, which is what lets the
   app show avatars next to chat messages.

2. New Objects
   - Storage bucket `avatars` (public read, 2 MB limit, image mime types only)

3. Modified Objects
   - None. No tables are changed.

4. Security
   - INSERT / UPDATE / DELETE on objects scoped to the owner's folder via
    `auth.uid()`; public SELECT for reading.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/png','image/jpeg','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public can view avatars" ON storage.objects;
CREATE POLICY "Public can view avatars"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload own avatar" ON storage.objects;
CREATE POLICY "Users can upload own avatar"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'avatars'
  AND auth.uid ()::text = (storage.foldername (name))[1]
);

DROP POLICY IF EXISTS "Users can update own avatar" ON storage.objects;
CREATE POLICY "Users can update own avatar"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND auth.uid ()::text = (storage.foldername (name))[1]
)
WITH CHECK (
  bucket_id = 'avatars'
  AND auth.uid ()::text = (storage.foldername (name))[1]
);

DROP POLICY IF EXISTS "Users can delete own avatar" ON storage.objects;
CREATE POLICY "Users can delete own avatar"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND auth.uid ()::text = (storage.foldername (name))[1]
);

GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;