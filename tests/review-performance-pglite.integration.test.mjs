import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { startReviewPgliteDatabase } from "./helpers/review-pglite-server.mjs";

const isolated = await startReviewPgliteDatabase();
const connectionString = isolated.connectionString;
const url = new URL(connectionString);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
process.env.NODE_ENV = "production";
process.env.PETSPHERE_E2E_DATABASE_URL = connectionString;
const { getPublicSitterReviewData } = await import("../modules/reviews/review-system.service.js");
test.after(() => isolated.close());

test("public review queries aggregate in PostgreSQL and cap cursor pages", async (t) => {
  const db = new pg.Client({ connectionString });
  await db.connect();
  t.after(async () => {
    await db.query("TRUNCATE review_privilege_restriction, review_moderation_log, review_report, review_response, review_rating, review_entry RESTART IDENTITY CASCADE");
    await db.end();
  });
  await db.query("TRUNCATE review_privilege_restriction, review_moderation_log, review_report, review_response, review_rating, review_entry RESTART IDENTITY CASCADE");
  await db.query("TRUNCATE booking RESTART IDENTITY CASCADE");
  await db.query("INSERT INTO booking(owner_id,sitter_id,pet_id,status,completed_at,service_type_id) SELECT 900000002,900000001,900000002,'completed',now(),900000001 FROM generate_series(1,60)");
  const sitterUser = await db.query("INSERT INTO users(first_name,last_name,email,password_hash,role) VALUES ('Review','Perf','review-perf-' || gen_random_uuid() || '@example.invalid','test-only','pet_sitter') RETURNING user_id");
  const sitterProfile = await db.query("INSERT INTO pet_sitter(user_id) VALUES ($1) RETURNING sitter_id", [sitterUser.rows[0].user_id]);
  const sitterUserId = sitterUser.rows[0].user_id;
  const sitterId = sitterProfile.rows[0].sitter_id;
  const rows = await db.query(`
    INSERT INTO booking(owner_id,sitter_id,pet_id,status,completed_at,service_type_id)
    SELECT 900000002,900000001,pet.pet_id,'completed',now()-make_interval(days => series.day),service.service_type_id
    FROM generate_series(1,60) AS series(day)
    CROSS JOIN LATERAL (SELECT pet_id FROM pet WHERE owner_id=900000002 ORDER BY pet_id LIMIT 1) pet
    CROSS JOIN LATERAL (SELECT service_type_id FROM service_type ORDER BY service_type_id LIMIT 1) service
    RETURNING booking_id
  `);
  await db.query(`
    INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,would_recommend,comment,publish_at,published_at)
    SELECT booking_id,900000002,$2,$3,'OWNER_TO_SITTER','PUBLISHED',(booking_id % 5 + 1)::int,(booking_id % 2 = 0),'Public fixture',now(),now()
    FROM booking WHERE booking_id = ANY($1::bigint[])
  `, [rows.rows.map((row) => row.booking_id), sitterUserId, sitterId]);
  await db.query(`
    INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,publish_at,published_at,comment)
    SELECT booking_id,$2,900000002,$3,'SITTER_TO_OWNER','PUBLISHED',5,now(),now(),'PRIVATE_SENTINEL'
    FROM booking WHERE booking_id = ANY($1::bigint[])
  `, [rows.rows.slice(0, 8).map((row) => row.booking_id), sitterUserId, sitterId]);

  const first = await getPublicSitterReviewData(String(sitterId), { limit: 500 });
  assert.equal(first.totalReviews, 60);
  assert.equal(first.reviews.length, 50, "Public page size is capped at 50 even when a larger limit is requested.");
  assert.ok(first.nextCursor);
  assert.equal(first.averageRating, 3);
  assert.equal(JSON.stringify(first).includes("PRIVATE_SENTINEL"), false);
  const second = await getPublicSitterReviewData(String(sitterId), { cursor: String(first.nextCursor), limit: 50 });
  assert.equal(second.reviews.length, 10);
  assert.equal(second.nextCursor, null);
  assert.equal(second.totalReviews, 60);

  await db.query("BEGIN READ ONLY");
  await db.query("SET LOCAL enable_seqscan=off");
  const plan = await db.query("EXPLAIN (FORMAT TEXT) SELECT review_id FROM review_entry WHERE sitter_id=$1 AND direction='OWNER_TO_SITTER' AND status='PUBLISHED' ORDER BY published_at DESC, review_id DESC LIMIT 51", [sitterId]);
  await db.query("ROLLBACK");
  assert.match(plan.rows.map((row) => row[Object.keys(row)[0]]).join("\n"), /idx_review_entry_sitter_public/);
});
