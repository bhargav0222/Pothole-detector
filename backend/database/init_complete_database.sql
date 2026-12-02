-- ===========================================================================
+-- POTHOLE REPORTER - COMPLETE CONSOLIDATED DATABASE INITIALIZATION SCRIPT
-- Compatible with: PostgreSQL 14+ + PostGIS Extension
-- ===========================================================================

-- 1. Enable Required PostgreSQL / PostGIS Extensions
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- 2. Enumeration Types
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


-- 3. Users Table
CREATE TABLE IF NOT EXISTS "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role" "Role" NOT NULL DEFAULT 'public',
    "name" VARCHAR(255) NOT NULL,
    "email" VARCHAR(255),
    "phone" VARCHAR(20),
    "state" VARCHAR(120),
    "district" VARCHAR(120),
    "locality" VARCHAR(160),
    "password_hash" VARCHAR(255) NOT NULL,
    "theme_preference" "ThemePreference" NOT NULL DEFAULT 'dark',
    "refresh_token" TEXT,
    "session_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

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


-- 5. Road Issues Table (Canonical Map Markers)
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


-- 6. Potholes Table (Citizen Photos / Captures / Evidence)
CREATE TABLE IF NOT EXISTS "potholes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reporter_id" UUID NOT NULL,
    "image_s3_key" VARCHAR(255) NOT NULL,
    "report_type" VARCHAR(20) NOT NULL DEFAULT 'single',
    "evidence_metadata" JSONB,
    "canonical_issue_id" UUID,
    "deduplication_state" "DeduplicationState" NOT NULL DEFAULT 'new',
    "ai_result" JSONB,
    "location" geometry(Point, 4326) NOT NULL,
    "address_notes" TEXT,
    "block_id" VARCHAR(100),
    "status" "ReportStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "potholes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "potholes_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "potholes_canonical_issue_id_fkey" FOREIGN KEY ("canonical_issue_id") REFERENCES "road_issues"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "potholes_location_gist_idx" ON "potholes" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "potholes_canonical_issue_id_idx" ON "potholes" ("canonical_issue_id");
CREATE INDEX IF NOT EXISTS "potholes_reporter_id_idx" ON "potholes" ("reporter_id");
CREATE INDEX IF NOT EXISTS "potholes_status_created_idx" ON "potholes" ("status", "created_at" DESC);


-- 7. Tenders Table
CREATE TABLE IF NOT EXISTS "tenders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "block_id" VARCHAR(100) NOT NULL,
    "pothole_count" INTEGER NOT NULL,
    "estimated_cost" DECIMAL(10,2) NOT NULL,
    "status" "TenderStatus" NOT NULL DEFAULT 'open',
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenders_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "tenders_block_id_idx" ON "tenders" ("block_id");
CREATE INDEX IF NOT EXISTS "tenders_status_idx" ON "tenders" ("status");


-- 8. Administrative Areas Table (Indian Administrative Boundaries)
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

-- 9. Admin Default Seed (Optional - Password: Admin@1234)
-- Bcrypt hash for 'Admin@1234' is '$2b$12$jvpOLFnDA4ZHUjGowXJOrei9lth6mjroqBu4fLDjDtPiXuhPZ64Oa'
INSERT INTO "users" ("id", "role", "name", "email", "password_hash", "created_at")
VALUES (gen_random_uuid(), 'admin', 'System Administrator', 'admin@pothole.in', '$2b$12$jvpOLFnDA4ZHUjGowXJOrei9lth6mjroqBu4fLDjDtPiXuhPZ64Oa', NOW())
ON CONFLICT ("email") DO NOTHING;
