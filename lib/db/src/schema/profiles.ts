import { pgTable, text, boolean, smallint, date, uuid, timestamp, integer, doublePrecision } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { sql } from "drizzle-orm";

export const profilesTable = pgTable("profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  phoneNumber: text("phone_number").unique(),
  fullName: text("full_name"),
  gender: text("gender"),
  dateOfBirth: date("date_of_birth"),

  // Invisible segmentation — never expose to client
  hiddenTier: smallint("hidden_tier").default(1),
  primaryIntent: text("primary_intent"),
  intentClass: text("intent_class"),
  trustScore: integer("trust_score").default(1),
  approvalScore: integer("approval_score").default(0),
  goldenBidsRemaining: integer("golden_bids_remaining").default(3),

  // Campus / location
  campusName: text("campus_name"),
  faculty: text("faculty"),
  fieldOfStudy: text("field_of_study"),
  yearOfStudy: smallint("year_of_study"),
  hostelName: text("hostel_name"),
  city: text("city"),
  district: text("district"),

  // Verification flags
  googleId: text("google_id").unique(),
  email: text("email"),

  phoneVerified: boolean("phone_verified").default(false),
  idVerified: boolean("id_verified").default(false),
  vouchCount: smallint("vouch_count").default(0),
  verifiedAdult: boolean("verified_adult").default(false),

  // Invite system
  inviteCode: text("invite_code").unique(),
  invitedByProfile: uuid("invited_by_profile"),
  inviteCount: smallint("invite_count").default(0),
  isVerified: boolean("is_verified").default(false),

  // UR verification
  institution: text("institution").$type<"university_of_rwanda" | null>(),
  campus: text("campus"),
  registrationNumber: text("registration_number"),
  institutionVerified: boolean("institution_verified").default(false),
  verificationMethod: text("verification_method").$type<"ur_registry" | "community" | "invite" | null>(),
  accountStatus: text("account_status").$type<"waitlisted" | "active" | "banned" | "suspended">().default("waitlisted"),

  // Feature flags
  proximityConsent: boolean("proximity_consent").default(false),
  crossingFeePaid: boolean("crossing_fee_paid").default(false),
  tokensRemaining: smallint("tokens_remaining").default(0),
  anonymousSearchCredits: integer("anonymous_search_credits").default(0).notNull(),
  bonusSwipesToday: integer("bonus_swipes_today").default(0),
  bonusSwipesDate: text("bonus_swipes_date"),
  unblurredLikesUntil: timestamp("unblurred_likes_until", { withTimezone: true }),
  verificationStatus: text("verification_status").default("none").notNull(),
  selfiePath: text("selfie_path"),
  selfieStatus: text("selfie_status").default("none").notNull(),
  selfieReviewBy: uuid("selfie_review_by"),
  selfieReviewedAt: timestamp("selfie_reviewed_at", { withTimezone: true }),
  isIncognito: boolean("is_incognito").default(false).notNull(),
  popularityScore: integer("popularity_score").default(0).notNull(),
  weeklyRank: integer("weekly_rank"),
  campusZone: text("campus_zone").default("Kigali"),
  spotlightUntil: timestamp("spotlight_until", { withTimezone: true }),
  voiceBioUrl: text("voice_bio_url"),
  heightCm: integer("height_cm"),
  languages: text("languages").array(),
  zodiacSign: text("zodiac_sign"),
  isFreeTonight: boolean("is_free_tonight").default(false).notNull(),
  freeTonightNote: text("free_tonight_note"),
  passportCity: text("passport_city"),
  passportUntil: timestamp("passport_until", { withTimezone: true }),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  neighborhoodName: text("neighborhood_name"),
  locationUpdatedAt: timestamp("location_updated_at", { withTimezone: true }),
  facultyFlair: text("faculty_flair"),
  isVoiceVerified: boolean("is_voice_verified").default(false).notNull(),
  vibeWeekend: text("vibe_weekend"),
  vibeFirstDate: text("vibe_first_date"),
  vibeGetaway: text("vibe_getaway"),
  profileActive: boolean("profile_active").default(true),
  profilePaused: boolean("profile_paused").default(false),
  discoverySnoozedUntil: timestamp("discovery_snoozed_until", { withTimezone: true }),

  onboardingComplete: boolean("onboarding_complete").default(false),
  language: text("language").$type<"en" | "rw">().default("en"),
  readReceiptsEnabled: boolean("read_receipts_enabled").default(false),
  hideFromPeople: boolean("hide_from_people").default(false),
  preferredGender: text("preferred_gender").default("any").notNull(),
  preferredMinAge: smallint("preferred_min_age").default(18).notNull(),
  preferredMaxAge: smallint("preferred_max_age").default(99).notNull(),
  preferredDistanceKm: integer("preferred_distance_km").default(100).notNull(),
  marriageRoomUntil: timestamp("marriage_room_until", { withTimezone: true }),

  // Profile extras (optional)
  bio: text("bio"),
  tags: text("tags").array(),
  lifestyleDrinking: text("lifestyle_drinking").array(),
  lifestyleSmoking: text("lifestyle_smoking").array(),
  lifestyleExercise: text("lifestyle_exercise").array(),
  lifestylePets: text("lifestyle_pets").array(),
  voiceIntroPath: text("voice_intro_path"),
  voiceIntroDurationMs: integer("voice_intro_duration_ms"),

  pushNotificationToken: text("push_notification_token"),
  activityReadAt: timestamp("activity_read_at", { withTimezone: true }),
  messageNotificationsEnabled: boolean("message_notifications_enabled").default(true).notNull(),
  activityNotificationsEnabled: boolean("activity_notifications_enabled").default(true).notNull(),
  pushNotificationsEnabled: boolean("push_notifications_enabled").default(true).notNull(),

  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  lastActive: timestamp("last_active", { withTimezone: true }).defaultNow(),
});

export const insertProfileSchema = createInsertSchema(profilesTable);
export const selectProfileSchema = createSelectSchema(profilesTable);
export type Profile = typeof profilesTable.$inferSelect;
export type InsertProfile = typeof profilesTable.$inferInsert;
