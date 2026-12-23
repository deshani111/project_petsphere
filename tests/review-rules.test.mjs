import test from "node:test";
import assert from "node:assert/strict";
import { canModerateReviewStatus, canSubmitReview, contributesToPublicSitterRating, eligibleReviewWindow, publicationDecision, reviewDeadline, REVIEW_PERIOD_MS, userCanViewReviewStatus } from "../modules/reviews/review-rules.mjs";
import { OWNER_REVIEW_CATEGORIES, SITTER_REVIEW_CATEGORIES, validateReviewSubmission } from "../modules/reviews/review-validation.mjs";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../modules/reviews/review-feature.mjs";
import { isAuthorizedReviewCron } from "../modules/reviews/scheduler-auth.mjs";

const completed = new Date("2026-12-01T10:00:00.000Z");
const deadline = reviewDeadline(completed);

test("review window ends exactly seven days after official completion", () => {
  assert.equal(deadline.toISOString(), "2026-12-08T10:00:00.000Z");
  assert.equal(deadline.getTime() - completed.getTime(), REVIEW_PERIOD_MS);
});

test("submission is accepted before the deadline and denied at and after expiry", () => {
  assert.equal(canSubmitReview(new Date(deadline.getTime() - 1), deadline), true);
  assert.equal(canSubmitReview(deadline, deadline), false);
  assert.equal(canSubmitReview(new Date(deadline.getTime() + 1), deadline), false);
});

test("both submissions publish immediately without an edit grace", () => {
  assert.equal(publicationDecision({ now: completed, deadline, submittedCount: 2 }), "PUBLISH_ALL_NOW");
});

test("one submission waits until the seven-day deadline", () => {
  assert.equal(publicationDecision({ now: completed, deadline, submittedCount: 1 }), "WAIT");
  assert.equal(publicationDecision({ now: deadline, deadline, submittedCount: 1 }), "PUBLISH_REMAINING");
});

test("an empty review period closes without creating reviews", () => {
  assert.equal(publicationDecision({ now: deadline, deadline, submittedCount: 0 }), "CLOSE_EMPTY");
  assert.equal(publicationDecision({ now: completed, deadline, submittedCount: 0 }), "WAIT");
});

test("hidden and removed reviews are absent from participant views and public ratings", () => {
  for (const status of ["HIDDEN", "REMOVED"]) {
    assert.equal(userCanViewReviewStatus(status, true), false);
    assert.equal(userCanViewReviewStatus(status, false), false);
    assert.equal(contributesToPublicSitterRating(status, "OWNER_TO_SITTER"), false);
  }
  assert.equal(userCanViewReviewStatus("PENDING", true), true);
  assert.equal(userCanViewReviewStatus("PENDING", false), false);
  assert.equal(contributesToPublicSitterRating("PUBLISHED", "OWNER_TO_SITTER"), true);
  assert.equal(contributesToPublicSitterRating("PUBLISHED", "SITTER_TO_OWNER"), false);
});

test("admin moderation is post-publication and status transitions stay constrained", () => {
  assert.equal(canModerateReviewStatus("PENDING", "HIDE"), false);
  assert.equal(canModerateReviewStatus("PENDING", "WARN_USER"), false);
  assert.equal(canModerateReviewStatus("PUBLISHED", "HIDE"), true);
  assert.equal(canModerateReviewStatus("HIDDEN", "RESTORE"), true);
  assert.equal(canModerateReviewStatus("REMOVED", "RESTORE"), false);
});

test("scheduled worker requires a matching bearer secret", () => {
  assert.equal(isAuthorizedReviewCron("Bearer safe-test-secret", "safe-test-secret"), true);
  assert.equal(isAuthorizedReviewCron("safe-test-secret", "safe-test-secret"), true);
  assert.equal(isAuthorizedReviewCron("Bearer wrong-secret", "safe-test-secret"), false);
  assert.equal(isAuthorizedReviewCron("Bearer safe-test-secret", ""), false);
  assert.equal(isAuthorizedReviewCron("Bearer short", "safe-test-secret"), false);
});

test("only assigned completed bookings with a completion timestamp open a review window", () => {
  const valid = { status: "completed", completed_at: completed, sitter_id: 42 };
  assert.equal(eligibleReviewWindow(valid, completed).open, true);
  for (const status of ["pending", "confirmed", "in_progress", "cancelled", "rejected"]) {
    assert.equal(eligibleReviewWindow({ ...valid, status }, completed), null);
  }
  assert.equal(eligibleReviewWindow({ ...valid, completed_at: null }, completed), null);
  assert.equal(eligibleReviewWindow({ ...valid, sitter_id: null }, completed), null);
  assert.equal(eligibleReviewWindow({ ...valid, completed_at: "invalid" }, completed), null);
  assert.equal(eligibleReviewWindow({ ...valid, completed_at: new Date(completed.getTime() - REVIEW_PERIOD_MS) }, completed).open, false);
});

test("deadline stays an absolute seven-day UTC interval across local date changes", () => {
  const completion = new Date("2026-03-06T23:30:00.000Z");
  const deadlineUtc = reviewDeadline(completion);
  assert.equal(deadlineUtc.toISOString(), "2026-03-13T23:30:00.000Z");
  assert.equal(deadlineUtc.getTime() - completion.getTime(), REVIEW_PERIOD_MS);
});

test("review submission validates direction-specific categories, integer scores, lengths, and recommendation", () => {
  const ownerInput = {
    overallRating: 5,
    ratings: OWNER_REVIEW_CATEGORIES.map((category) => ({ category, score: 4 })),
    wouldRecommend: true,
    comment: "  careful care  ",
  };
  assert.deepEqual(validateReviewSubmission(ownerInput, "OWNER_TO_SITTER").value, {
    overall: 5,
    ratings: OWNER_REVIEW_CATEGORIES.map((category) => ({ category, score: 4 })),
    wouldRecommend: true,
    comment: "careful care",
  });
  const sitterInput = { overallRating: 4, ratings: SITTER_REVIEW_CATEGORIES.map((category) => ({ category, score: 3 })), comment: "Nice owner" };
  assert.equal(validateReviewSubmission(sitterInput, "SITTER_TO_OWNER").value.wouldRecommend, null);
  assert.match(validateReviewSubmission({ ...ownerInput, overallRating: 5.5 }, "OWNER_TO_SITTER").error, /overall rating/);
  assert.match(validateReviewSubmission({ ...ownerInput, ratings: ownerInput.ratings.slice(1) }, "OWNER_TO_SITTER").error, /each review category/);
  assert.match(validateReviewSubmission({ ...ownerInput, ratings: ownerInput.ratings.map((row, index) => ({ ...row, category: index ? row.category : SITTER_REVIEW_CATEGORIES[0] })) }, "OWNER_TO_SITTER").error, /category/);
  assert.match(validateReviewSubmission({ ...ownerInput, ratings: ownerInput.ratings.map((row, index) => index ? row : ({ ...row, score: 6 })) }, "OWNER_TO_SITTER").error, /1 to 5/);
  assert.match(validateReviewSubmission({ ...ownerInput, comment: "x".repeat(2001) }, "OWNER_TO_SITTER").error, /2,000/);
  assert.match(validateReviewSubmission({ ...ownerInput, wouldRecommend: undefined }, "OWNER_TO_SITTER").error, /recommend/);
  assert.match(validateReviewSubmission(sitterInput, "OWNER_TO_SITTER").error, /category/);
});

test("review feature switch defaults on and can disable the full system without deleting records", () => {
  assert.equal(isReviewSystemEnabled(undefined), true);
  assert.equal(isReviewSystemEnabled("true"), true);
  assert.equal(isReviewSystemEnabled("false"), false);
  assert.equal(isReviewSystemEnabled("0"), false);
  const unavailable = reviewSystemUnavailable();
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("Retry-After"), "60");
  assert.equal(unavailable.headers.get("Cache-Control"), "no-store");
});
