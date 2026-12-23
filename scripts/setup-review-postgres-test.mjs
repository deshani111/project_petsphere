import pg from "pg";
import { readFile } from "node:fs/promises";

const { Client } = pg;
const url = process.env.PETSPHERE_E2E_DATABASE_URL;
if (!url) throw new Error("PETSPHERE_E2E_DATABASE_URL is required.");
const parsed = new URL(url);
if (!new Set(["localhost", "127.0.0.1"]).has(parsed.hostname) || parsed.port !== "51231" || parsed.pathname !== "/template1") {
  throw new Error("Refusing database setup outside isolated local petsphere_review_test.");
}
const db = new Client({ connectionString: url });
await db.connect();
const identity = await db.query("SELECT current_database() AS name, version() AS version");
if (identity.rows[0].name !== "template1") throw new Error("Unexpected database identity.");
const baseline = `
CREATE TABLE users (user_id BIGSERIAL PRIMARY KEY, first_name VARCHAR(100) NOT NULL, last_name VARCHAR(100) NOT NULL, full_name VARCHAR(200), email VARCHAR(255) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL DEFAULT 'test', phone_number VARCHAR(20) UNIQUE, role VARCHAR(20) NOT NULL, is_verified BOOLEAN NOT NULL DEFAULT true, account_status VARCHAR(20) NOT NULL DEFAULT 'active', created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP, "emailVerified" BOOLEAN NOT NULL DEFAULT false, session_version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE pet_owner (owner_id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL UNIQUE REFERENCES users(user_id));
CREATE TABLE pet_sitter (sitter_id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL UNIQUE REFERENCES users(user_id), avg_rating DECIMAL(3,2) NOT NULL DEFAULT 0);
CREATE TABLE service_type (service_type_id BIGSERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL);
CREATE TABLE booking (booking_id BIGSERIAL PRIMARY KEY, owner_id BIGINT NOT NULL REFERENCES pet_owner(owner_id), sitter_id BIGINT REFERENCES pet_sitter(sitter_id), status VARCHAR(20) NOT NULL DEFAULT 'pending', completed_at TIMESTAMP(6), service_type_id BIGINT REFERENCES service_type(service_type_id), start_date DATE, end_date DATE, total_amount DECIMAL(10,2), notes TEXT, booking_date TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP, created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE notification (notification_id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(user_id), type VARCHAR(50), message TEXT, is_read BOOLEAN NOT NULL DEFAULT false, created_date TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP, link VARCHAR(255));
`;
await db.query(baseline);
const migration = await readFile("prisma/migrations/20261212120000_review_system/migration.sql", "utf8");
await db.query("BEGIN");
try { await db.query(migration); await db.query("COMMIT"); }
catch (error) { await db.query("ROLLBACK"); throw error; }
await db.query(await readFile("prisma/migrations/20261213110000_review_booking_event_outbox/migration.sql", "utf8"));
const indexes = await db.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename LIKE 'review_%' ORDER BY indexname");
console.log(JSON.stringify({ identity: identity.rows[0], migrationApplied: true, indexes: indexes.rows.map((row) => row.indexname) }, null, 2));
await db.end();
