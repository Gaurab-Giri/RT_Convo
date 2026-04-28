-- Database Migration: Serverless AI Webhooks
-- This script attaches a trigger to your `messages` table. When a new message arrives, 
-- Supabase automatically fires a network webhook to our Next.js /api/ai/webhook endpoint 
-- allowing the system to run AI logic completely in the background!

-- 1. Ensure the PostgreSQL Networking capability is explicitly enabled.
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Define the remote execution function structurally
CREATE OR REPLACE FUNCTION public.trigger_ai_webhook()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  -- IMPORTANT: CHANGE THIS URL to your actual hosted Vercel/Production deployment!
  -- Webhooks running in Supabase cloud cannot reach your "localhost:3000".
  webhook_url text := 'https://your-domain.com/api/ai/webhook'; 
BEGIN
  -- Check if the incoming message was NOT sent by the AI logic itself (to prevent infinite loops)
  IF NEW.is_ai_reply = false THEN
    PERFORM net.http_post(
      url := webhook_url,
      body := jsonb_build_object(
        'type', 'INSERT',
        'table', 'messages',
        'record', row_to_json(NEW)
      ),
      headers := jsonb_build_object('Content-Type', 'application/json')
    );
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Safely link the Hook listener natively to your messaging infrastructure
DROP TRIGGER IF EXISTS ai_webhook_trigger on public.messages;
CREATE TRIGGER ai_webhook_trigger
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trigger_ai_webhook();

-- Done! AI operates cleanly in the background across devices!
