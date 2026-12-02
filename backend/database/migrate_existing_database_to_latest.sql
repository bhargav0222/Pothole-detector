-- ===========================================================================
+-- POTHOLE REPORTER - SAFE IDEMPOTENT UPGRADE / MIGRATION SCRIPT
-- Use this to upgrade an existing database to the latest features without data loss
-- ===========================================================================

BEGIN;

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- 2. Enums (Create if missing, or add missing values)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'Role') THEN
    CREATE TYPE "Role" AS ENUM ('public', 'admin');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ThemePreference') THEN
    CREATE TYPE "ThemePreference" AS ENUM ('light', 'dark');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReportStatus') THEN
    CREATE TYPE "ReportStatus" AS ENUM ('pending', 'verified', 'rejected', 'fixed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TenderStatus') THEN
    CREATE TYPE "TenderStatus" AS ENUM ('open', 'assigned', 'completed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RoadIssueStatus') THEN
    CREATE TYPE "RoadIssueStatus" AS ENUM ('active', 'fixed', 'dismissed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeduplicationState') THEN
    CREATE TYPE "DeduplicationState" AS ENUM ('new', 'reused', 'not_an_issue');
  END IF;
END $$;


-- 3. Upgrade "Users" Table
CREATE TABLE IF NOT EXISTS "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role" "Role" NOT NULL DEFAULT 'public',
    "name" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone" VARCHAR(20);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "state" VARCHAR(120);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "district" VARCHAR(120);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "locality" VARCHAR(160);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "theme_preference" "ThemePreference" NOT NULL DEFAULT 'dark';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "refresh_token" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "session_version" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email") WHERE "email" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "users_phone_key" ON "users"("phone") WHERE "phone" IS NOT NULL;


-- 4. Password Reset Tokens
CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_expires_at_idx" ON "password_reset_tokens"("expires_at");


-- 5. Road Issues (Canonical Map Issues Registry)
CREATE TABLE IF NOT EXISTS "road_issues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "condition" VARCHAR(64) NOT NULL,
    "location" geometry(Point, 4326) NOT NULL,
    "severity_score" DECIMAL(5,2),
    "pothole_count" INTEGER NOT NULL DEFAULT 1,
    "confidence" DECIMAL(5,4),
    "status" "RoadIssueStatus" NOT NULL DEFAULT 'active',
    "model_version" VARCHAR(128),
    "analysis" JSONB,
    "evidence_count" INTEGER NOT NULL DEFAULT 1,
    "first_detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "road_issues_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "road_issues_location_gist_idx" ON "road_issues" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "road_issues_active_recent_idx" ON "road_issues" ("status", "last_detected_at" DESC);


-- 6. Upgrade "Potholes" Table
ALTER TABLE "potholes" ADD COLUMN IF NOT EXISTS "report_type" VARCHAR(20) NOT NULL DEFAULT 'single';
ALTER TABLE "potholes" ADD COLUMN IF NOT EXISTS "evidence_metadata" JSONB;
ALTER TABLE "potholes" ADD COLUMN IF NOT EXISTS "canonical_issue_id" UUID;
ALTER TABLE "potholes" ADD COLUMN IF NOT EXISTS "deduplication_state" "DeduplicationState" NOT NULL DEFAULT 'new';
ALTER TABLE "potholes" ADD COLUMN IF NOT EXISTS "ai_result" JSONB;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'potholes_canonical_issue_id_fkey'
  ) THEN
    ALTER TABLE "potholes"
      ADD CONSTRAINT "potholes_canonical_issue_id_fkey"
      FOREIGN KEY ("canonical_issue_id") REFERENCES "road_issues"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "potholes_location_gist_idx" ON "potholes" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "potholes_canonical_issue_id_idx" ON "potholes" ("canonical_issue_id");
CREATE INDEX IF NOT EXISTS "potholes_reporter_id_idx" ON "potholes" ("reporter_id");
CREATE INDEX IF NOT EXISTS "potholes_status_created_idx" ON "potholes" ("status", "created_at" DESC);


-- 7. Administrative Areas Table
CREATE TABLE IF NOT EXISTS "administrative_areas" (
    "id" VARCHAR(64) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "normalized_name" VARCHAR(255) NOT NULL,
    "level" VARCHAR(24) NOT NULL,
    "state_code" VARCHAR(32),
    "state_name" VARCHAR(255),
    "district_code" VARCHAR(32),
    "district_name" VARCHAR(255),
    "subdistrict_code" VARCHAR(32),
    "subdistrict_name" VARCHAR(255),
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "boundary" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "administrative_areas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "administrative_areas_level_state_name_normalized_name_idx"
  ON "administrative_areas"("level", "state_name", "normalized_name");
CREATE INDEX IF NOT EXISTS "administrative_areas_level_state_name_district_name_normalized_name_idx"
  ON "administrative_areas"("level", "state_name", "district_name", "normalized_name");
CREATE INDEX IF NOT EXISTS "administrative_areas_level_state_name_district_name_subdistrict_name_idx"
  ON "administrative_areas"("level", "state_name", "district_name", "subdistrict_name", "normalized_name");

COMMIT;