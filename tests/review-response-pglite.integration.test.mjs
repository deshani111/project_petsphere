import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { startReviewPgliteDatabase } from "./helpers/review-pglite-server.mjs";

const isolated = await startReviewPgliteDatabase();
const db = new pg.Client({ connectionString: isolated.connectionString });
await db.connect();
const { saveReviewResponse } = await import("../modules/reviews/review-system.service.js");
test.after(async () => { await db.end(); await isolated.close(); });

test("published review recipient can respond and unrelated users cannot", async () => {
  const booking = await db.query("INSERT INTO booking(owner_id,sitter_id,pet_id,service_type_id,status,completed_at,total_amount) VALUES(900000002,900000001,900000002,900000001,'completed',now(),1000) RETURNING booking_id");
  const review = await db.query("INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,would_recommend,publish_at,published_at) VALUES($1,900000001,900000002,900000001,'SITTER_TO_OWNER','PUBLISHED',5,NULL,now(),now()) RETURNING review_id", [booking.rows[0].booking_id]);

  const response = await saveReviewResponse("900000002", "pet_owner", String(review.rows[0].review_id), "Thank you for the helpful review.");
  assert.equal(response.content, "Thank you for the helpful review.");
  assert.ok(response.response_id);

  const saved = await db.query("SELECT author_user_id,content,status FROM review_response WHERE response_id=$1", [response.response_id]);
  assert.equal(saved.rows[0].author_user_id, "900000002");
  assert.equal(saved.rows[0].content, "Thank you for the helpful review.");
  assert.equal(saved.rows[0].status, "PUBLISHED");
  const notice = await db.query("SELECT count(*)::int AS total FROM notification WHERE dedupe_key=$1", [`review:response:${response.response_id}:900000001`]);
  assert.equal(notice.rows[0].total, 1);

  await assert.rejects(saveReviewResponse("900000004", "pet_owner", String(review.rows[0].review_id), "Unauthorized response."), { status: 404 });
  await assert.rejects(saveReviewResponse("900000001", "pet_sitter", String(review.rows[0].review_id), "Reviewer cannot respond to own review."), { status: 404 });
});
