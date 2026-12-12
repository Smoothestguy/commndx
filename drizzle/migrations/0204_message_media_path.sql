ALTER TABLE public.worker_messages ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.applicant_messages ADD COLUMN IF NOT EXISTS media_path text;
COMMENT ON COLUMN public.worker_messages.media_path IS 'Private sms-media path of the photo sent with this text (MMS), if any';
COMMENT ON COLUMN public.applicant_messages.media_path IS 'Private sms-media path of the photo sent with this text (MMS), if any';