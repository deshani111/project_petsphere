import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { startReviewPgliteDatabase } from "./helpers/review-pglite-server.mjs";

const isolated = await startReviewPgliteDatabase();
const connectionString = isolated.connectionString;
const identityClient = new pg.Client({ connectionString });
await identityClient.connect();
const identity = await identityClient.query("SELECT current_database() AS name, version() AS version");
assert.match(identity.rows[0].version, /wasm32.*emcc/i);
await identityClient.end();
const { getPriorOwnerReviewsForSitterBooking, publishExpiredReviews, sendReviewReminders } = await import("../modules/reviews/review-system.service.js");
const sqlTimestamp = (date) => date.toISOString().replace("T", " ").replace("Z", "");

test.after(async () => isolated.close());

test("review worker publishes due rows and sends deduped reminders at controlled timestamps", async (t) => {
  const db = new pg.Client({ connectionString });
  await db.connect();
  let bookingSnapshots = [];
  t.after(async () => {
    for (const row of bookingSnapshots) {
      await db.query("UPDATE booking SET status=$2, completed_at=$3 WHERE booking_id=$1", [row.booking_id, row.status, row.completed_at]);
    }
    await db.end();
  });

  const booking = await db.query("SELECT booking_id FROM booking WHERE owner_id=900000002 AND sitter_id=900000001 ORDER BY booking_id LIMIT 1");
  assert.ok(booking.rows[0], "Browser fixture must include its synthetic owner/sitter booking.");
  const bookingId = booking.rows[0].booking_id;
  const now = new Date("2026-12-12T12:00:00.000Z");
  bookingSnapshots = (await db.query("SELECT booking_id, status, completed_at FROM booking WHERE booking_id<>$1 AND status='completed'", [bookingId])).rows;
  await db.query("UPDATE booking SET completed_at=$1 WHERE booking_id<>$2 AND status='completed'", [sqlTimestamp(now), bookingId]);

  await db.query("TRUNCATE review_privilege_restriction, review_moderation_log, review_report, review_response, review_rating, review_entry, notification RESTART IDENTITY CASCADE");
  await db.query("UPDATE booking SET status='completed', completed_at=$2 WHERE booking_id=$1", [bookingId, sqlTimestamp(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))]);
  await db.query(
    "INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,would_recommend,publish_at) VALUES($1,900000002,900000001,900000001,'OWNER_TO_SITTER','PENDING',3,false,$2)",
    [bookingId, sqlTimestamp(new Date(now.getTime() - 1))],
  );
  await db.query("ALTER TABLE notification ADD CONSTRAINT test_fail_review_publication CHECK (dedupe_key IS NULL OR dedupe_key NOT LIKE 'review:published:%')");
  await assert.rejects(publishExpiredReviews(now), "A notification write failure aborts the publication transaction.");
  const afterFailure = await db.query("SELECT status FROM review_entry WHERE booking_id=$1", [bookingId]);
  assert.equal(afterFailure.rows[0].status, "PENDING", "Failed notification delivery rolls the review status back.");
  await db.query("ALTER TABLE notification DROP CONSTRAINT test_fail_review_publication");
  const firstPublication = await publishExpiredReviews(now);
  const duplicatePublication = await publishExpiredReviews(now);
  assert.deepEqual(firstPublication, { processedBookings: 1, publishedReviews: 1 });
  assert.deepEqual(duplicatePublication, { processedBookings: 0, publishedReviews: 0 });
  const published = await db.query("SELECT status FROM review_entry WHERE booking_id=$1", [bookingId]);
  assert.equal(published.rows[0].status, "PUBLISHED");
  const publicationNotices = await db.query("SELECT count(*)::int AS total FROM notification WHERE dedupe_key LIKE 'review:published:%'");
  assert.equal(publicationNotices.rows[0].total, 2);

  await db.query("TRUNCATE review_privilege_restriction, review_moderation_log, review_report, review_response, review_rating, review_entry, notification RESTART IDENTITY CASCADE");
  await db.query("UPDATE booking SET completed_at=$2 WHERE booking_id=$1", [bookingId, sqlTimestamp(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))]);
  await db.query(
    "INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,would_recommend,publish_at) VALUES($1,900000002,900000001,900000001,'OWNER_TO_SITTER','PENDING',3,false,$2)",
    [bookingId, sqlTimestamp(new Date(now.getTime() + 24 * 60 * 60 * 1000))],
  );
  const firstReminder = await sendReviewReminders(now);
  const reminderCountBeforeRetry = await db.query("SELECT count(*)::int AS total FROM notification WHERE dedupe_key LIKE 'review:reminder:%'");
  await sendReviewReminders(now);
  assert.ok(firstReminder.sent >= 2, "The worker emits the two reminders for the eligible booking, plus any other eligible fixture bookings.");
  const reminderCountAfterRetry = await db.query("SELECT count(*)::int AS total FROM notification WHERE dedupe_key LIKE 'review:reminder:%'");
  assert.equal(reminderCountAfterRetry.rows[0].total, reminderCountBeforeRetry.rows[0].total, "The retry adds no reminders.");
  const reminderRows = await db.query("SELECT dedupe_key FROM notification WHERE dedupe_key LIKE $1 ORDER BY dedupe_key", [`review:reminder:%:${bookingId}:%`]);
  assert.equal(reminderRows.rows.length, 2);
  assert.ok(reminderRows.rows.every((row) => row.dedupe_key.includes(":900000001")));
  assert.ok(reminderRows.rows.some((row) => row.dedupe_key.includes(":3d:")));
  assert.ok(reminderRows.rows.some((row) => row.dedupe_key.includes(":24h:")));

  await db.query("TRUNCATE review_privilege_restriction, review_moderation_log, review_report, review_response, review_rating, review_entry RESTART IDENTITY CASCADE");
  await db.query("INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,would_recommend,comment,publish_at,published_at) VALUES($1,900000002,900000001,900000001,'OWNER_TO_SITTER','PUBLISHED',5,true,'Consistently caring sitter.',now(),now())", [bookingId]);
  const pendingBooking = await db.query("INSERT INTO booking(owner_id,sitter_id,pet_id,service_type_id,status,total_amount) VALUES(900000002,900000001,900000002,900000001,'pending',1000) RETURNING booking_id");
  const previousReviews = await getPriorOwnerReviewsForSitterBooking("900000001", String(pendingBooking.rows[0].booking_id));
  assert.equal(previousReviews.length, 1);
  assert.deepEqual(previousReviews[0], {
    id: previousReviews[0].id,
    rating: 5,
    comment: "Consistently caring sitter.",
    publishedAt: previousReviews[0].publishedAt,
    ownerName: "Browser O.",
  });
  assert.deepEqual(await getPriorOwnerReviewsForSitterBooking("900000004", String(pendingBooking.rows[0].booking_id)), []);
});
