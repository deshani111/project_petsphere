import { timingSafeEqual } from "node:crypto";

export function isAuthorizedReviewCron(header, secret) {
  const supplied = String(header ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || supplied.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(secret));
}
