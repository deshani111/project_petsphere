import { NextResponse } from "next/server";
import { getCurrentSession } from "../../../../lib/session";
import { consumeRateLimit, rateLimitExceeded } from "../../../../lib/security-rate-limit";
import { getReviewEligibility, listMyReviews, ReviewError, submitReview } from "../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../modules/reviews/review-feature.mjs";

function errorResponse(error) {
  return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Reviews could not be processed." }, { status: error instanceof ReviewError ? error.status : 500, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_owner") return NextResponse.json({ message: "Owner access is required." }, { status: 401 });
  try {
    const bookingId = new URL(request.url).searchParams.get("bookingId");
    const data = bookingId ? await getReviewEligibility(session.sub, session.role, bookingId) : await listMyReviews(session.sub, session.role);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_owner") return NextResponse.json({ message: "Owner access is required." }, { status: 401 });
  try {
    const rate = await consumeRateLimit({ request, scope: "review-submit", accountKey: session.sub, limit: 5, windowSeconds: 60 });
    if (!rate.allowed) return rateLimitExceeded(NextResponse.json({ message: "Please wait before submitting another review." }, { status: 429 }), rate.retryAfterSeconds);
    return NextResponse.json(await submitReview(session.sub, session.role, await request.json()), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
