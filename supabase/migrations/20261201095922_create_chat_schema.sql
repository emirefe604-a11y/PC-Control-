/*
# Create chat schema: servers, channels, messages, reactions, profiles

1. Plain-English explanation
   This migration creates the core data model for a Discord-like chat app:
   users can create servers, each server has text channels, users send
   messages inside channels, and users can leave emoji reactions on messages.
   All new tables — nothing existing is modified or dropped.

2. New Tables
   - `profiles`
     - `id` (uuid, primary key, matches the auth user id)
     - `username` (text, not null, unique)
     - `avatar_url` (text, nullable — public URL of the uploaded profile photo)
     - `created_at` (timestamptz, default now)
   - `servers`
     - `id` (uuid, primary key)
     - `name` (text, not null)
     - `owner_id` (uuid, not null, references profiles, defaults to the signed-in user)
     - `created_at` (timestamptz, default now)
   - `server_members`
     - `server_id` (uuid, references servers, cascade delete)
     - `user_id` (uuid, references profiles, cascade delete)
     - `role` (text, default 'member')
     - primary key (server_id, user_id)
   - `channels`
     - `id` (uuid, primary key)
     - `server_id` (uuid, references servers, cascade delete)
     - `name` (text, not null)
     - `created_at` (timestamptz, default now)
     - unique (server_id, name)
   - `messages`
     - `id` (uuid, primary key)
     - `channel_id` (uuid, references channels, cascade delete)
     - `user_id` (uuid, references profiles, defaults to the signed-in user)
     - `content` (text, not null)
     - `created_at` (timestamptz, default now)
   - `reactions`
     - `message_id` (uuid, references messages, cascade delete)
     - `user_id` (uuid, references profiles)
     - `emoji` (text, not null)
     - primary key (message_id, user_id, emoji)
     - `created_at` (timestamptz, default now)

3. Modified Tables
   - None. This migration only creates new tables.

4. Security
   - Row Level Security is ENABLED on every new table.
   - Membership-based access: users can read servers and channels only if
     they are a member of the server; anyone signed in can create a server
     (and becomes its owner and first member automatically).
   - Separate CRUD policies per verb (SELECT / INSERT / UPDATE / DELETE),
     scoped `TO authenticated` because the app has sign-in.
   - Explicit GRANTs so the Data API can reach every table.

5. Important Notes
   - `owner_id` / `user_id` owner columns default to `auth.uid()` so the
     frontend can insert without threading the user id through every call.
   - A database trigger adds the server creator to `server_members`
     automatically, so a freshly created server is immediately usable.
*/

-- profiles (one row per auth user)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- servers
CREATE TABLE IF NOT EXISTS public.servers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- server membership
CREATE TABLE IF NOT EXISTS public.server_members (
  server_id uuid NOT NULL REFERENCES public.servers (id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (server_id, user_id)
);

-- channels
CREATE TABLE IF NOT EXISTS public.channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id uuid NOT NULL REFERENCES public.servers (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (server_id, name)
);

-- messages
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels (id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles (id) ON DELETE CASCADE,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- emoji reactions
CREATE TABLE IF NOT EXISTS public.reactions (
  message_id uuid NOT NULL REFERENCES public.messages (id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles (id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_channels_server ON public.channels (server_id);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON public.messages (channel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reactions_message ON public.reactions (message_id);

-- auto-create a profile row for every new auth user
CREATE OR REPLACE FUNCTION public.handle_new_user ()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'username', split_part(NEW.email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user ();

-- auto-add the creator as owner-member of a new server
CREATE OR REPLACE FUNCTION public.handle_new_server ()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.server_members (server_id, user_id, role)
  VALUES (NEW.id, NEW.owner_id, 'owner')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_server_created ON public.servers;
CREATE TRIGGER on_server_created
AFTER INSERT ON public.servers
FOR EACH ROW EXECUTE FUNCTION public.handle_new_server ();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;

-- profiles: everyone signed in can see profiles; users manage their own
DROP POLICY IF EXISTS "Profiles are viewable by authenticated" ON public.profiles;
CREATE POLICY "Profiles are viewable by authenticated"
ON public.profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid () = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid () = id)
WITH CHECK (auth.uid () = id);

-- servers: visible to members, created by any signed-in user
DROP POLICY IF EXISTS "Members can view their servers" ON public.servers;
CREATE POLICY "Members can view their servers"
ON public.servers FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.server_members m
    WHERE m.server_id = servers.id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Users can create servers" ON public.servers;
CREATE POLICY "Users can create servers"
ON public.servers FOR INSERT
TO authenticated
WITH CHECK (auth.uid () = owner_id);

DROP POLICY IF EXISTS "Owners can update their servers" ON public.servers;
CREATE POLICY "Owners can update their servers"
ON public.servers FOR UPDATE
TO authenticated
USING (auth.uid () = owner_id)
WITH CHECK (auth.uid () = owner_id);

DROP POLICY IF EXISTS "Owners can delete their servers" ON public.servers;
CREATE POLICY "Owners can delete their servers"
ON public.servers FOR DELETE
TO authenticated
USING (auth.uid () = owner_id);

-- server_members: members can see the roster; users manage their own membership rows
DROP POLICY IF EXISTS "Members can view member roster" ON public.server_members;
CREATE POLICY "Members can view member roster"
ON public.server_members FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.server_members m
    WHERE m.server_id = server_members.server_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Users can join servers" ON public.server_members;
CREATE POLICY "Users can join servers"
ON public.server_members FOR INSERT
TO authenticated
WITH CHECK (auth.uid () = user_id);

DROP POLICY IF EXISTS "Users can leave servers" ON public.server_members;
CREATE POLICY "Users can leave servers"
ON public.server_members FOR DELETE
TO authenticated
USING (auth.uid () = user_id);

-- channels: visible to server members, created by server members
DROP POLICY IF EXISTS "Members can view channels" ON public.channels;
CREATE POLICY "Members can view channels"
ON public.channels FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.server_members m
    WHERE m.server_id = channels.server_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Members can create channels" ON public.channels;
CREATE POLICY "Members can create channels"
ON public.channels FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.server_members m
    WHERE m.server_id = channels.server_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Members can delete channels" ON public.channels;
CREATE POLICY "Members can delete channels"
ON public.channels FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.server_members m
    WHERE m.server_id = channels.server_id AND m.user_id = auth.uid ()
  )
);

-- messages: readable by channel-server members; authors manage their own
DROP POLICY IF EXISTS "Members can view messages" ON public.messages;
CREATE POLICY "Members can view messages"
ON public.messages FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.server_members m
    WHERE m.server_id = messages.channel_id::text::uuid
  )
  OR EXISTS (
    SELECT 1
    FROM public.channels c
    JOIN public.server_members m ON m.server_id = c.server_id
    WHERE c.id = messages.channel_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Members can send messages" ON public.messages;
CREATE POLICY "Members can send messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid () = user_id
  AND EXISTS (
    SELECT 1
    FROM public.channels c
    JOIN public.server_members m ON m.server_id = c.server_id
    WHERE c.id = messages.channel_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Authors can edit own messages" ON public.messages;
CREATE POLICY "Authors can edit own messages"
ON public.messages FOR UPDATE
TO authenticated
USING (auth.uid () = user_id)
WITH CHECK (auth.uid () = user_id);

DROP POLICY IF EXISTS "Authors can delete own messages" ON public.messages;
CREATE POLICY "Authors can delete own messages"
ON public.messages FOR DELETE
TO authenticated
USING (auth.uid () = user_id);

-- reactions: readable by channel-server members; each user toggles their own
DROP POLICY IF EXISTS "Members can view reactions" ON public.reactions;
CREATE POLICY "Members can view reactions"
ON public.reactions FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.messages msg
    JOIN public.channels c ON c.id = msg.channel_id
    JOIN public.server_members m ON m.server_id = c.server_id
    WHERE msg.id = reactions.message_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Members can react" ON public.reactions;
CREATE POLICY "Members can react"
ON public.reactions FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid () = user_id
  AND EXISTS (
    SELECT 1
    FROM public.messages msg
    JOIN public.channels c ON c.id = msg.channel_id
    JOIN public.server_members m ON m.server_id = c.server_id
    WHERE msg.id = reactions.message_id AND m.user_id = auth.uid ()
  )
);

DROP POLICY IF EXISTS "Users can remove own reactions" ON public.reactions;
CREATE POLICY "Users can remove own reactions"
ON public.reactions FOR DELETE
TO authenticated
USING (auth.uid () = user_id);

-- Grants for the Data API
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.servers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.server_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.channels TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reactions TO authenticated;