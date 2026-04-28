-- Run this directly in Supabase SQL editor to seamlessly add the missing column:
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS ai_mode BOOLEAN DEFAULT FALSE;
