export const REVIEW_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;

export function reviewDeadline(completedAt) {
  const timestamp = new Date(completedAt).getTime();
  if (!Number.isFinite(timestamp)) return null;
  return new Date(timestamp + REVIEW_PERIOD_MS);
}

export function eligibleReviewWindow(booking, now = new Date()) {
  if (!booking || booking.status !== "completed" || !booking.completed_at || !booking.sitter_id) return null;
  const deadline = reviewDeadline(booking.completed_at);
  if (!deadline) return null;
  return { deadline, open: canSubmitReview(now, deadline) };
}

export function canSubmitReview(now, deadline) {
  const nowMs = new Date(now).getTime();
  const deadlineMs = new Date(deadline).getTime();
  return Number.isFinite(nowMs) && Number.isFinite(deadlineMs) && nowMs < deadlineMs;
}

export function publicationDecision({ now, deadline, submittedCount }) {
  const count = Number(submittedCount);
  if (count >= 2) return "PUBLISH_ALL_NOW";
  if (!canSubmitReview(now, deadline)) return count === 1 ? "PUBLISH_REMAINING" : "CLOSE_EMPTY";
  return "WAIT";
}

export function userCanViewReviewStatus(status, isAuthor) {
  return isAuthor ? status === "PENDING" || status === "PUBLISHED" : status === "PUBLISHED";
}

export function contributesToPublicSitterRating(status, direction) {
  return status === "PUBLISHED" && direction === "OWNER_TO_SITTER";
}

export function canModerateReviewStatus(status, action) {
  if (!["PUBLISHED", "HIDDEN"].includes(status)) return false;
  if (action === "HIDE") return status === "PUBLISHED";
  if (action === "RESTORE") return status === "HIDDEN";
  return ["REMOVE", "WARN_USER", "RESTRICT_REVIEWS"].includes(action);
}
