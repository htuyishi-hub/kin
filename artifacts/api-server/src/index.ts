import http from "http";
import app from "./app.js";
import { createWsServer } from "./lib/ws-manager.js";
import { logger } from "./lib/logger.js";
import { pool } from "@workspace/db";
import { getStorageAdmin } from "./lib/storage.js";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function ensureDatabaseSchema() {
  try {
    // Keep the live Render/Postgres schema aligned with every profile field
    // selected by Drizzle. These statements are idempotent and safe on existing data.
    await pool.query(`
      ALTER TABLE profiles
        ADD COLUMN IF NOT EXISTS discovery_snoozed_until TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en',
        ADD COLUMN IF NOT EXISTS field_of_study TEXT,
        ADD COLUMN IF NOT EXISTS read_receipts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS message_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS activity_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS push_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS hide_from_people BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS preferred_gender TEXT NOT NULL DEFAULT 'any',
        ADD COLUMN IF NOT EXISTS preferred_min_age SMALLINT NOT NULL DEFAULT 18,
        ADD COLUMN IF NOT EXISTS preferred_max_age SMALLINT NOT NULL DEFAULT 99,
        ADD COLUMN IF NOT EXISTS preferred_distance_km INTEGER NOT NULL DEFAULT 100,
        ADD COLUMN IF NOT EXISTS marriage_room_until TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS bio TEXT,
        ADD COLUMN IF NOT EXISTS tags TEXT[],
        ADD COLUMN IF NOT EXISTS lifestyle_drinking TEXT[],
        ADD COLUMN IF NOT EXISTS lifestyle_smoking TEXT[],
        ADD COLUMN IF NOT EXISTS lifestyle_exercise TEXT[],
        ADD COLUMN IF NOT EXISTS lifestyle_pets TEXT[],
        ADD COLUMN IF NOT EXISTS voice_intro_path TEXT,
        ADD COLUMN IF NOT EXISTS voice_intro_duration_ms INTEGER,
        ADD COLUMN IF NOT EXISTS profile_active BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS profile_paused BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE;
    `);
    // Group dating is bootstrapped here as well as tracked in Drizzle SQL files:
    // this API currently deploys without running drizzle-kit migrate/push.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS dating_groups (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
        group_type TEXT NOT NULL DEFAULT 'pair', activity TEXT, activity_at TIMESTAMPTZ,
        activity_location TEXT, description TEXT NOT NULL DEFAULT '', city TEXT NOT NULL,
        vibe TEXT NOT NULL DEFAULT 'friends-first', status TEXT NOT NULL DEFAULT 'active',
        created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT dating_groups_group_type_check CHECK (group_type IN ('pair', 'hangout')),
        CONSTRAINT dating_groups_hangout_details_check CHECK (group_type <> 'hangout' OR (activity IS NOT NULL AND activity_at IS NOT NULL))
      );
    `);
    await pool.query(`
      ALTER TABLE dating_groups
        ADD COLUMN IF NOT EXISTS group_type TEXT NOT NULL DEFAULT 'pair',
        ADD COLUMN IF NOT EXISTS activity TEXT,
        ADD COLUMN IF NOT EXISTS activity_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS activity_location TEXT;
    `);
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dating_groups_group_type_check') THEN
          ALTER TABLE dating_groups ADD CONSTRAINT dating_groups_group_type_check CHECK (group_type IN ('pair', 'hangout'));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dating_groups_hangout_details_check') THEN
          ALTER TABLE dating_groups ADD CONSTRAINT dating_groups_hangout_details_check CHECK (group_type <> 'hangout' OR (activity IS NOT NULL AND activity_at IS NOT NULL));
        END IF;
      END $$;
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_dating_groups_city_status ON dating_groups(city, status);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS dating_group_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        group_id UUID NOT NULL REFERENCES dating_groups(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member', status TEXT NOT NULL DEFAULT 'active',
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unique_dating_group_member UNIQUE (group_id, user_id)
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_dating_group_members_user ON dating_group_members(user_id, status);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS dating_group_invites (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        group_id UUID NOT NULL REFERENCES dating_groups(id) ON DELETE CASCADE,
        invite_code UUID NOT NULL DEFAULT gen_random_uuid(),
        invited_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL, accepted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unique_dating_group_invite_code UNIQUE (invite_code)
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_dating_group_invites_group ON dating_group_invites(group_id, expires_at);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS dating_group_likes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        from_group_id UUID NOT NULL REFERENCES dating_groups(id) ON DELETE CASCADE,
        to_group_id UUID NOT NULL REFERENCES dating_groups(id) ON DELETE CASCADE,
        created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unique_dating_group_like_pair UNIQUE (from_group_id, to_group_id),
        CONSTRAINT dating_group_like_not_self CHECK (from_group_id <> to_group_id)
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS dating_group_matches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        group_a UUID NOT NULL REFERENCES dating_groups(id) ON DELETE CASCADE,
        group_b UUID NOT NULL REFERENCES dating_groups(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'active', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unique_dating_group_match_pair UNIQUE (group_a, group_b),
        CONSTRAINT dating_group_match_not_self CHECK (group_a <> group_b)
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS dating_group_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        group_match_id UUID NOT NULL REFERENCES dating_group_matches(id) ON DELETE CASCADE,
        sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_dating_group_messages_match ON dating_group_messages(group_match_id, created_at);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS group_direct_chat_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        group_match_id UUID NOT NULL REFERENCES dating_group_matches(id) ON DELETE CASCADE,
        requester_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        recipient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'pending',
        match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
        responded_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unique_group_direct_chat_request UNIQUE (group_match_id, requester_id, recipient_id),
        CONSTRAINT group_direct_chat_request_not_self CHECK (requester_id <> recipient_id),
        CONSTRAINT group_direct_chat_request_status_check CHECK (status IN ('pending', 'accepted', 'declined'))
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_group_direct_chat_requests_recipient ON group_direct_chat_requests(recipient_id, status);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_group_direct_chat_requests_match ON group_direct_chat_requests(group_match_id, created_at);");

    await pool.query("ALTER TABLE profiles ALTER COLUMN phone_number DROP NOT NULL;");
    await pool.query("ALTER TABLE profiles ALTER COLUMN account_status SET DEFAULT 'active';");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bonus_swipes_today INTEGER DEFAULT 0;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bonus_swipes_date TEXT;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS unblurred_likes_until TIMESTAMPTZ DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'none';");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS selfie_path TEXT;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS selfie_status TEXT NOT NULL DEFAULT 'none';");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS selfie_review_by UUID;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS selfie_reviewed_at TIMESTAMPTZ;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS activity_read_at TIMESTAMPTZ;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS anonymous_search_credits INTEGER NOT NULL DEFAULT 0;");
    await pool.query("ALTER TABLE interests ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_incognito BOOLEAN NOT NULL DEFAULT FALSE;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS popularity_score INTEGER NOT NULL DEFAULT 0;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS weekly_rank INTEGER DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS campus_zone TEXT;");
    await pool.query("ALTER TABLE profiles ALTER COLUMN campus_zone DROP DEFAULT;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS spotlight_until TIMESTAMPTZ DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS voice_bio_url TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS height_cm INTEGER DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS languages TEXT[] DEFAULT ARRAY['Kinyarwanda', 'English'];");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS zodiac_sign TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_free_tonight BOOLEAN NOT NULL DEFAULT FALSE;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS free_tonight_note TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS passport_city TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS passport_until TIMESTAMPTZ DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS neighborhood_name TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS faculty_flair TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_voice_verified BOOLEAN NOT NULL DEFAULT FALSE;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS vibe_weekend TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS vibe_first_date TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS vibe_getaway TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE posts ADD COLUMN IF NOT EXISTS location_name TEXT;");
    await pool.query("ALTER TABLE posts ALTER COLUMN location_name DROP DEFAULT;");
    await pool.query("ALTER TABLE posts ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';");
    await pool.query("ALTER TABLE posts ADD COLUMN IF NOT EXISTS music_title TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE posts ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved';");
    await pool.query("CREATE INDEX IF NOT EXISTS posts_moderation_status_idx ON posts (moderation_status, created_at);");
    await pool.query("ALTER TABLE payments ADD COLUMN IF NOT EXISTS metadata JSONB;");
    await pool.query("ALTER TABLE payments ADD COLUMN IF NOT EXISTS reviewed_by UUID;");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS post_comments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        author_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        text VARCHAR(300) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS post_comments_post_created_idx ON post_comments(post_id, created_at);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS account_appeals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        explanation TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by UUID REFERENCES profiles(id),
        review_note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at TIMESTAMPTZ
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS stories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        media_url TEXT NOT NULL,
        caption TEXT DEFAULT NULL,
        location_name TEXT DEFAULT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
      );
    `);
    await pool.query("ALTER TABLE stories ADD COLUMN IF NOT EXISTS highlight_category TEXT DEFAULT NULL;");
    await pool.query("ALTER TABLE stories ADD COLUMN IF NOT EXISTS is_highlight BOOLEAN NOT NULL DEFAULT FALSE;");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_stories_user ON stories(user_id);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at DESC);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS story_views (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        story_id UUID NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
        viewer_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_story_viewer UNIQUE (story_id, viewer_id)
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_story_views_story ON story_views(story_id);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS secret_crushes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        target_phone TEXT NOT NULL,
        target_user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
        is_matched BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_user_crush UNIQUE (user_id, target_phone)
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_crush_target_phone ON secret_crushes(target_phone);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_crush_user ON secret_crushes(user_id);");
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'stories'
        ) THEN
          ALTER PUBLICATION supabase_realtime ADD TABLE public.stories;
        END IF;
      EXCEPTION WHEN undefined_object THEN
        NULL;
      END $$;
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS date_location_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '2 hours'),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'date_location_sessions'
        ) THEN
          ALTER PUBLICATION supabase_realtime ADD TABLE public.date_location_sessions;
        END IF;
      EXCEPTION WHEN undefined_object THEN
        NULL;
      END $$;
    `);
    await pool.query("ALTER TABLE photo_comments ADD COLUMN IF NOT EXISTS gift_type TEXT DEFAULT 'comment';");
    await pool.query("ALTER TABLE photo_comments ALTER COLUMN photo_url DROP NOT NULL;");
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'date_invites'
        ) THEN
          ALTER PUBLICATION supabase_realtime ADD TABLE public.date_invites;
        END IF;
      EXCEPTION WHEN undefined_object THEN
        NULL;
      END $$;
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS popularity_votes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        voter_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        target_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        points INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_votes_target ON popularity_votes(target_id);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_votes_voter_today ON popularity_votes(voter_id, created_at);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS rush_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_a UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        user_b UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'active',
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '3 minutes'),
        user_a_decision TEXT DEFAULT 'pending',
        user_b_decision TEXT DEFAULT 'pending',
        match_id UUID REFERENCES matches(id) ON DELETE SET NULL
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_rush_user_a ON rush_sessions(user_a);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_rush_user_b ON rush_sessions(user_b);");
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'rush_sessions'
        ) THEN
          ALTER PUBLICATION supabase_realtime ADD TABLE public.rush_sessions;
        END IF;
      EXCEPTION WHEN undefined_object THEN
        NULL;
      END $$;
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS name_searches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        searcher_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        searched_query TEXT NOT NULL,
        target_profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
        is_unmasked BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_name_searches_target ON name_searches(target_profile_id);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS photo_comments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        target_profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        photo_url TEXT NOT NULL,
        comment_text TEXT NOT NULL,
        amount_rwf INTEGER NOT NULL DEFAULT 200,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_photo_comments_target ON photo_comments(target_profile_id);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS blocked_contacts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        blocked_phone TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_blocked_contacts_user ON blocked_contacts(user_id);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_blocked_contacts_phone ON blocked_contacts(blocked_phone);");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS date_invites (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        recipient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        spot_name TEXT NOT NULL,
        spot_area TEXT NOT NULL,
        proposed_time TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS streak_count INTEGER NOT NULL DEFAULT 0;");
    await pool.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS last_streak_date TEXT;");
    await pool.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS is_revived BOOLEAN NOT NULL DEFAULT FALSE;");
    await pool.query("ALTER TABLE matches ADD COLUMN IF NOT EXISTS is_extended BOOLEAN NOT NULL DEFAULT FALSE;");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS call_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        initiated_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        room_name TEXT NOT NULL,
        call_type TEXT NOT NULL DEFAULT 'video',
        status TEXT NOT NULL DEFAULT 'active',
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ended_at TIMESTAMPTZ,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        free_seconds_granted INTEGER NOT NULL DEFAULT 0,
        paid_seconds_granted INTEGER NOT NULL DEFAULT 0,
        paid_seconds_owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_call_sessions_match ON call_sessions(match_id, started_at);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_call_sessions_active ON call_sessions(match_id, status);");
    await pool.query("ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS paid_seconds_owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL;");
    await pool.query("ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS call_type TEXT NOT NULL DEFAULT 'video';");
    await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_call_sessions_one_active_match ON call_sessions(match_id) WHERE status = 'active';");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS call_entitlements (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        seconds_remaining INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT unique_call_entitlement_match_user UNIQUE(match_id, user_id)
      );
    `);
    await pool.query(`
      INSERT INTO prompt_definitions ("key", prompt_text, prompt_rw, tier, intent) VALUES
      ('green_flag', 'A green flag I look for...', 'Ikimenyetso cyiza nshaka ku muntu ni...', 1, 'serious'),
      ('weekend_joy', 'My ideal weekend looks like...', 'Icyumweru cyanjye cyiza giteye gite...', 1, 'all'),
      ('family_value', 'One value I want in my future family...', 'Indangagaciro nshaka mu muryango wanjye...', 1, 'marriage'),
      ('conversation', 'We will get along if we can talk about...', 'Tuzumvikana niba dushobora kuganira kuri...', 1, 'all'),
      ('small_joy', 'A small thing that makes me happy...', 'Ikintu gito kintera ibyishimo...', 1, 'all'),
      ('growth', 'Something I am working to become better at...', 'Ikintu ndimo kwitoza kugira ngo ndusheho kuba mwiza...', 1, 'all'),
      ('relationship', 'The relationship I am building towards...', 'Umubano nifuza kubaka ugana...', 1, 'serious'),
      ('tradition', 'A tradition I hope to keep alive...', 'Umuco nifuza gukomeza...', 1, 'marriage'),
      ('first_date', 'A first date I would genuinely enjoy...', 'Itariki ya mbere nakwishimira...', 1, 'all'),
      ('community', 'A cause or community I care about...', 'Ikintu cyangwa umuryango nitaho...', 1, 'all')
      ON CONFLICT ("key") DO NOTHING;
    `);
    await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'text';");
    await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_url TEXT;");
    await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::jsonb;");
    await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS game_data JSONB;");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_gifts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        recipient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        gift_type TEXT NOT NULL,
        amount_rwf INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query("CREATE INDEX IF NOT EXISTS chat_gifts_match_id_idx ON chat_gifts(match_id);");
    await pool.query("ALTER TABLE chat_gifts ENABLE ROW LEVEL SECURITY;");
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_policies
          WHERE schemaname = 'public' AND tablename = 'chat_gifts' AND policyname = 'chat_gifts_participants_read'
        ) THEN
          CREATE POLICY chat_gifts_participants_read ON public.chat_gifts
            FOR SELECT USING (auth.uid() = sender_id OR auth.uid() = recipient_id);
        END IF;
      END $$;
    `);
    await pool.query(`
      DO $$
      BEGIN
        BEGIN
          ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        BEGIN
          ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_gifts;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END $$;
    `);
    // Retire the former vouch / trust-score / waitlist-approval automation.
    // Keep historical vouches and trust_events rows; remove only active triggers and RPC functions.
    await pool.query(`
      DROP TRIGGER IF EXISTS trg_interest_trust_score ON public.interests;
      DROP TRIGGER IF EXISTS trg_penalize_voucher_on_bad_actor ON public.profiles;
      DROP FUNCTION IF EXISTS public.trg_increment_trust_on_interest();
      DROP FUNCTION IF EXISTS public.penalize_voucher_on_bad_actor();
      DROP FUNCTION IF EXISTS public.increment_trust_score(uuid, integer);
      DROP FUNCTION IF EXISTS public.execute_vouch(uuid, uuid);
      DROP FUNCTION IF EXISTS public.approve_waitlisted_user(uuid, uuid);
    `);
    // Remove legacy University of Rwanda auto-verification from Supabase Auth.
    // The only identity badge now comes from optional front-camera selfie review.
    await pool.query(`
      CREATE OR REPLACE FUNCTION public.handle_new_user()
      RETURNS trigger
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $function$
      DECLARE
        v_invite_code text;
      BEGIN
        v_invite_code := 'KIN-' || UPPER(SUBSTRING(MD5(RANDOM()::text || clock_timestamp()::text) FROM 1 FOR 6));
        INSERT INTO public.profiles (
          id, phone_number, email, invite_code, institution,
          institution_verified, is_verified, verification_method,
          account_status, profile_active, created_at, last_active
        )
        VALUES (
          NEW.id, NEW.phone, NEW.email, v_invite_code, NULL,
          false, false, NULL, 'active', true, NOW(), NOW()
        )
        ON CONFLICT (id) DO NOTHING;
        RETURN NEW;
      END;
      $function$;
      REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
      DO $secure_trigger_functions$
      BEGIN
        IF to_regprocedure('public.protect_privileged_profile_columns()') IS NOT NULL THEN
          EXECUTE 'ALTER FUNCTION public.protect_privileged_profile_columns() SET search_path = public, auth, pg_temp';
          EXECUTE 'REVOKE EXECUTE ON FUNCTION public.protect_privileged_profile_columns() FROM PUBLIC, anon, authenticated';
        END IF;
        IF to_regprocedure('public.trg_cascade_report_confirmation()') IS NOT NULL THEN
          EXECUTE 'ALTER FUNCTION public.trg_cascade_report_confirmation() SET search_path = public, pg_temp';
          EXECUTE 'REVOKE EXECUTE ON FUNCTION public.trg_cascade_report_confirmation() FROM PUBLIC, anon, authenticated';
        END IF;
        IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
          EXECUTE 'ALTER FUNCTION public.rls_auto_enable() SET search_path = pg_catalog';
          EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
        END IF;
      END;
      $secure_trigger_functions$;
    `);

    // Profile videos are stored in a private bucket; the API issues short-lived
    // signed URLs after checking profile visibility and ownership.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS profile_videos (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        storage_path TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        caption VARCHAR(140),
        sort_order SMALLINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT profile_videos_file_size_check
          CHECK (file_size_bytes > 0 AND file_size_bytes <= 6291456)
      );
      ALTER TABLE profile_videos DROP CONSTRAINT IF EXISTS profile_videos_file_size_check;
      ALTER TABLE profile_videos ADD CONSTRAINT profile_videos_file_size_check
        CHECK (file_size_bytes > 0 AND file_size_bytes <= 6291456);
      CREATE INDEX IF NOT EXISTS profile_videos_user_sort_idx
        ON profile_videos(user_id, sort_order, created_at);
      ALTER TABLE profile_videos ENABLE ROW LEVEL SECURITY;
    `);

    // Retry-safe message IDs and browser Web Push subscriptions are also
    // bootstrapped here because this service does not run drizzle-kit migrate.
    await pool.query(`
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_id TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_match_client_id_uidx
        ON messages(sender_id, match_id, client_message_id)
        WHERE client_message_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_push_subscriptions_user_endpoint
        ON push_subscriptions(user_id, endpoint);
      ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON TABLE push_subscriptions FROM anon, authenticated;
    `);

    const admin = getStorageAdmin();
    if (admin) {
      const requiredBuckets = [
        { name: "profile-photos", fileSizeLimit: 2 * 1024 * 1024, allowedMimeTypes: ["image/jpeg", "image/jpg"] },
        { name: "profile-videos", fileSizeLimit: 6 * 1024 * 1024, allowedMimeTypes: ["video/mp4", "video/quicktime", "video/webm"] },
        { name: "post-photos", fileSizeLimit: 2 * 1024 * 1024, allowedMimeTypes: ["image/jpeg", "image/jpg"] },
        { name: "chat-media", fileSizeLimit: 20 * 1024 * 1024 },
        { name: "chat-attachments", fileSizeLimit: 11 * 1024 * 1024, allowedMimeTypes: ["application/octet-stream"] },
        { name: "support-attachments", fileSizeLimit: 11 * 1024 * 1024, allowedMimeTypes: ["application/octet-stream"] },
        { name: "selfie-verifications", fileSizeLimit: 512 * 1024, allowedMimeTypes: ["image/jpeg"] },
      ] as const;
      for (const bucket of requiredBuckets) {
        const options = {
          public: false,
          fileSizeLimit: bucket.fileSizeLimit,
          ...("allowedMimeTypes" in bucket ? { allowedMimeTypes: [...bucket.allowedMimeTypes] } : {}),
        };
        const { error: createError } = await admin.storage.createBucket(bucket.name, options);
        if (createError && !createError.message.toLowerCase().includes("already exists")) {
          logger.warn({ bucket: bucket.name, err: createError.message }, "Failed to create private media bucket");
        }
        // createBucket does not change an existing bucket's visibility or limits.
        const { error: updateError } = await admin.storage.updateBucket(bucket.name, options);
        if (updateError) {
          logger.warn({ bucket: bucket.name, err: updateError.message }, "Failed to enforce private media bucket settings");
        }
      }
    }
    logger.info("Database schema verified: profiles, matches, messages, chat_gifts, realtime, storage buckets up to date");
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Database schema migration warning");
  }
}

function startKeepAlive() {
  const baseUrl = (process.env["RENDER_EXTERNAL_URL"] || process.env["KEEP_ALIVE_URL"] || "").replace(/\/+$/, "");
  if (!baseUrl) return;

  const target = `${baseUrl}/api/healthz`;
  const intervalMs = 14 * 60 * 1000;

  const timer = setInterval(async () => {
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        logger.warn({ status: res.status, target }, "Keep-alive ping returned non-2xx");
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, target }, "Keep-alive ping failed");
    }
  }, intervalMs);

  timer.unref();
  logger.info({ target, intervalMs }, "Render keep-alive enabled");
}

const server = http.createServer(app);
createWsServer(server);

// Complete the idempotent schema bootstrap before accepting requests. This avoids
// a startup race where the API is reachable before group-dating tables exist.
void ensureDatabaseSchema().finally(() => {
  server.listen(port, () => {
    logger.info({ port }, "Server listening");
    startKeepAlive();
  });
});
