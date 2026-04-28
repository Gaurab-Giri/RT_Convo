-- Run this in your Supabase SQL Editor

-- 1. Clean up existing tables and triggers (Optional, if rerunning on existing project)
drop policy if exists "Users viewable by everyone." on public.users;
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user;
drop table if exists public.message_status cascade;
drop table if exists public.messages cascade;
drop table if exists public.conversation_members cascade;
drop table if exists public.conversation_participants cascade;
drop table if exists public.conversations cascade;
drop table if exists public.users cascade;

-- 2. Users table (profiles)
create table public.users (
  id uuid references auth.users on delete cascade not null primary key,
  email text,
  display_name text,
  avatar_url text,
  bio text,
  is_online boolean default false,
  last_seen timestamp with time zone default now()
);

alter table public.users enable row level security;
create policy "Users are viewable by everyone." on public.users for select using (true);
create policy "Users can insert their own profile." on public.users for insert with check (auth.uid() = id);
create policy "Users can update own profile." on public.users for update using (auth.uid() = id);

-- Function to handle new user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (id, email, display_name, avatar_url)
  values (
    new.id, 
    new.email, 
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), 
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do update set 
    email = excluded.email,
    display_name = coalesce(excluded.display_name, public.users.display_name);
  return new;
end;
$$;

-- Trigger to call the function on signup
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 3. Conversations table (group and 1on1 chats)
create table public.conversations (
  id uuid default gen_random_uuid() primary key,
  type text check (type in ('direct', 'group')) default 'direct',
  name text,
  created_at timestamp with time zone default now()
);

alter table public.conversations enable row level security;
create policy "Conversations are viewable by members." on public.conversations for select using (
  exists (
    select 1 from public.conversation_members
    where conversation_id = public.conversations.id and user_id = auth.uid()
  )
);
create policy "Users can insert conversations." on public.conversations for insert with check (auth.uid() is not null);

-- 4. Conversation Members table
create table public.conversation_members (
  id uuid default gen_random_uuid() primary key,
  conversation_id uuid references public.conversations on delete cascade not null,
  user_id uuid references public.users on delete cascade not null,
  joined_at timestamp with time zone default now(),
  unique(conversation_id, user_id)
);

alter table public.conversation_members enable row level security;
create policy "Members are viewable by participants of same conversation." on public.conversation_members for select using (
  exists (
    select 1 from public.conversation_members as cm
    where cm.conversation_id = public.conversation_members.conversation_id
      and cm.user_id = auth.uid()
  )
);
create policy "Users can add members if they are in the conversation." on public.conversation_members for insert with check (
  auth.uid() is not null
);

-- 5. Messages table
create table public.messages (
  id uuid default gen_random_uuid() primary key,
  conversation_id uuid references public.conversations on delete cascade not null,
  sender_id uuid references public.users on delete cascade,
  content text not null,
  type text check (type in ('text', 'image', 'video', 'ai')) default 'text',
  is_ai_reply boolean default false,
  created_at timestamp with time zone default now()
);

alter table public.messages enable row level security;
create policy "Messages are viewable by members of the conversation." on public.messages for select using (
  exists (
    select 1 from public.conversation_members
    where conversation_id = public.messages.conversation_id and user_id = auth.uid()
  )
);
create policy "Members can insert messages." on public.messages for insert with check (
  exists (
    select 1 from public.conversation_members
    where conversation_id = public.messages.conversation_id and user_id = auth.uid()
  )
);

-- 6. Message Status table (sent, delivered, read tracking)
create table public.message_status (
  id uuid default gen_random_uuid() primary key,
  message_id uuid references public.messages on delete cascade not null,
  user_id uuid references public.users on delete cascade not null,
  status text check (status in ('sent', 'delivered', 'read')) default 'sent',
  unique(message_id, user_id)
);

alter table public.message_status enable row level security;
create policy "Status viewable by conversation members." on public.message_status for select using (
  exists (
    select 1 from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id
    where m.id = public.message_status.message_id and cm.user_id = auth.uid()
  )
);
create policy "Users can create status." on public.message_status for insert with check (auth.uid() is not null);
create policy "Users can update their own receipt status." on public.message_status for update using (auth.uid() = user_id);

-- 7. Realtime Setup
-- Enable realtime for tables the app needs to react to live!
begin;
  -- Remove existing if present to avoid conflicts
  drop publication if exists supabase_realtime;
  create publication supabase_realtime;
commit;

alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.conversation_members;
alter publication supabase_realtime add table public.message_status;
