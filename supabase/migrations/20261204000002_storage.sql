-- Public-read bucket for exercise images. Public buckets serve objects via
-- /storage/v1/object/public/... without auth. No policies are created on
-- storage.objects for anon/authenticated, so nobody but the service role
-- (the app's server routes and the import script) can upload or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'exercise-media',
  'exercise-media',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
