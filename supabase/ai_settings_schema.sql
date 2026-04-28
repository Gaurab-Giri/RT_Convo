-- Database Migration: Advanced AI Configuration Models
-- Please run this SQL directly in your Supabase SQL Editor to support the new features!

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS ai_mode BOOLEAN DEFAULT FALSE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS ai_prompt TEXT DEFAULT 'You are a helpful AI assistant replying naturally on behalf of the user.';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS ai_video_mode BOOLEAN DEFAULT FALSE;

-- Notify user that Schema deployed correctly
SELECT 'AI Database Schema Update Successful' as migration_status;
