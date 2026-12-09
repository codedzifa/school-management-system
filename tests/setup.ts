// Tests use a separate database (sms_test) so they never touch dev data.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://sms_owner:sms_owner_pw@localhost:5432/sms_test";
process.env.DATABASE_URL_APP = process.env.TEST_DATABASE_URL_APP ?? "postgres://sms_app:sms_app_pw@localhost:5432/sms_test";
process.env.STORAGE_DIR = process.env.STORAGE_DIR ?? "/tmp/sms-test-storage";
