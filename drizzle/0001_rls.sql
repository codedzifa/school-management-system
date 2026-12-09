-- Row-level security: tenant isolation enforced by PostgreSQL itself.
--
-- The application connects for all school work as the NON-owner role `sms_app`.
-- Each request runs inside a transaction that first calls
--   select set_config('app.school_id', '<uuid>', true)
-- Every tenant table only exposes rows whose school_id matches that setting,
-- and rejects inserts/updates for any other school (WITH CHECK).
-- If the setting is missing, NULLIF(..)::uuid is NULL and no rows match.
--
-- The owner role (used for migrations, login and Super Admin work) owns the
-- tables and therefore is not subject to these policies (RLS is ENABLEd, not FORCEd).

CREATE OR REPLACE FUNCTION app_current_school() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.school_id', true), '')::uuid $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sms_app') THEN
    CREATE ROLE sms_app NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO sms_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_current_school() TO sms_app;
--> statement-breakpoint
ALTER TABLE "school_feature_overrides" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "school_feature_overrides" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT ON "school_feature_overrides" TO sms_app;
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subscriptions" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT ON "subscriptions" TO sms_app;
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "users" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "users" TO sms_app;
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "audit_logs" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "audit_logs" TO sms_app;
--> statement-breakpoint
ALTER TABLE "id_sequences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "id_sequences" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "id_sequences" TO sms_app;
--> statement-breakpoint
ALTER TABLE "academic_years" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "academic_years" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "academic_years" TO sms_app;
--> statement-breakpoint
ALTER TABLE "terms" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "terms" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "terms" TO sms_app;
--> statement-breakpoint
ALTER TABLE "grading_scales" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "grading_scales" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "grading_scales" TO sms_app;
--> statement-breakpoint
ALTER TABLE "grade_bands" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "grade_bands" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "grade_bands" TO sms_app;
--> statement-breakpoint
ALTER TABLE "assessment_schemes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "assessment_schemes" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "assessment_schemes" TO sms_app;
--> statement-breakpoint
ALTER TABLE "assessment_components" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "assessment_components" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "assessment_components" TO sms_app;
--> statement-breakpoint
ALTER TABLE "report_templates" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "report_templates" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "report_templates" TO sms_app;
--> statement-breakpoint
ALTER TABLE "levels" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "levels" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "levels" TO sms_app;
--> statement-breakpoint
ALTER TABLE "staff" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "staff" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "staff" TO sms_app;
--> statement-breakpoint
ALTER TABLE "classes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "classes" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "classes" TO sms_app;
--> statement-breakpoint
ALTER TABLE "subjects" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subjects" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "subjects" TO sms_app;
--> statement-breakpoint
ALTER TABLE "class_subjects" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "class_subjects" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "class_subjects" TO sms_app;
--> statement-breakpoint
ALTER TABLE "students" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "students" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "students" TO sms_app;
--> statement-breakpoint
ALTER TABLE "guardians" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "guardians" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "guardians" TO sms_app;
--> statement-breakpoint
ALTER TABLE "student_guardians" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "student_guardians" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "student_guardians" TO sms_app;
--> statement-breakpoint
ALTER TABLE "enrollments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "enrollments" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "enrollments" TO sms_app;
--> statement-breakpoint
ALTER TABLE "student_status_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "student_status_history" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "student_status_history" TO sms_app;
--> statement-breakpoint
ALTER TABLE "attendance_records" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "attendance_records" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "attendance_records" TO sms_app;
--> statement-breakpoint
ALTER TABLE "staff_attendance" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "staff_attendance" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "staff_attendance" TO sms_app;
--> statement-breakpoint
ALTER TABLE "marks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marks" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "marks" TO sms_app;
--> statement-breakpoint
ALTER TABLE "student_term_records" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "student_term_records" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "student_term_records" TO sms_app;
--> statement-breakpoint
ALTER TABLE "remark_bank" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "remark_bank" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "remark_bank" TO sms_app;
--> statement-breakpoint
ALTER TABLE "report_cards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "report_cards" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "report_cards" TO sms_app;
--> statement-breakpoint
ALTER TABLE "activities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "activities" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "activities" TO sms_app;
--> statement-breakpoint
ALTER TABLE "activity_memberships" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "activity_memberships" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "activity_memberships" TO sms_app;
--> statement-breakpoint
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "announcements" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "announcements" TO sms_app;
--> statement-breakpoint
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "calendar_events" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "calendar_events" TO sms_app;
--> statement-breakpoint
ALTER TABLE "sync_mutations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sync_mutations" USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sync_mutations" TO sms_app;
