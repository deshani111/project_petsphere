import { NextResponse } from "next/server";
import { processReviewBookingEvents, publishExpiredReviews, sendReviewReminders } from "../../../../../modules/reviews/review-system.service";
import { isAuthorizedReviewCron } from "../../../../../modules/reviews/scheduler-auth.mjs";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../modules/reviews/review-feature.mjs";

async function processReviews(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  if (!isAuthorizedReviewCron(request.headers.get("authorization"), process.env.REVIEW_CRON_SECRET)) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  try {
    const [completionEvents, publication, reminders] = await Promise.all([processReviewBookingEvents(), publishExpiredReviews(), sendReviewReminders()]);
    return NextResponse.json({ completionEvents, publication, reminders }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Review scheduled processing failed.", error);
    return NextResponse.json({ message: "Review scheduled processing failed." }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
  }
}

export const GET = processReviews;
export const POST = processReviews;
