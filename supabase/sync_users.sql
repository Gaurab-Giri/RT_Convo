-- 1. Check if public users exist (Run this manually in Supabase SQL editor to see)
SELECT * FROM public.users;

-- 2. Sync all existing auth users to the public users table securely
INSERT INTO public.users (id, email, display_name, avatar_url, is_online)
SELECT 
  id, 
  email, 
  coalesce(raw_user_meta_data->>'full_name', split_part(email, '@', 1)), 
  raw_user_meta_data->>'avatar_url',
  false
FROM auth.users
ON CONFLICT (id) DO UPDATE SET 
  email = EXCLUDED.email,
  display_name = coalesce(EXCLUDED.display_name, public.users.display_name);

-- 3. Replace and fortify the automatic trigger function so new signups never fail again!
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, display_name, avatar_url, is_online)
  VALUES (
    NEW.id, 
    NEW.email, 
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)), 
    NEW.raw_user_meta_data->>'avatar_url',
    false
  )
  ON CONFLICT (id) DO UPDATE SET 
    email = EXCLUDED.email,
    display_name = COALESCE(EXCLUDED.display_name, public.users.display_name);
  RETURN NEW;
END;
$$;

-- Make absolutely certain the trigger is attached to auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 4. Verify our RLS policy explicitly allows public reads so search queries return data
DROP POLICY IF EXISTS "Users are viewable by everyone." ON public.users;
CREATE POLICY "Users are viewable by everyone." ON public.users FOR SELECT USING (true);
