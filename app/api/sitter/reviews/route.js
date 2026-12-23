import { NextResponse } from "next/server";
import { getCurrentSitterReviews } from "../../../../modules/sitter/reviews/reviews.service";
import { getCurrentSession } from "../../../../lib/session";
import { consumeRateLimit, rateLimitExceeded } from "../../../../lib/security-rate-limit";
import { getReviewEligibility, listMyReviews, ReviewError, submitReview } from "../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../modules/reviews/review-feature.mjs";

export async function GET(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_sitter") return NextResponse.json({ success: false, error: "Sitter access is required." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const bookingId = new URL(request.url).searchParams.get("bookingId");
  if (bookingId) {
    try { return NextResponse.json(await getReviewEligibility(session.sub, session.role, bookingId), { headers: { "Cache-Control": "no-store" } }); }
    catch (error) { return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Review data could not be loaded." }, { status: error instanceof ReviewError ? error.status : 500 }); }
  }
  if (new URL(request.url).searchParams.get("tab") === "mine") {
    try { return NextResponse.json(await listMyReviews(session.sub, session.role), { headers: { "Cache-Control": "no-store" } }); }
    catch (error) { return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Review data could not be loaded." }, { status: error instanceof ReviewError ? error.status : 500 }); }
  }
  const data = await getCurrentSitterReviews();

  if (!data) {
    return NextResponse.json({ success: false, error: "Sitter access is required." }, { status: 401 });
  }

  return NextResponse.json({ success: true, ...data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_sitter") return NextResponse.json({ message: "Sitter access is required." }, { status: 401 });
  try {
    const rate = await consumeRateLimit({ request, scope: "review-submit", accountKey: session.sub, limit: 5, windowSeconds: 60 });
    if (!rate.allowed) return rateLimitExceeded(NextResponse.json({ message: "Please wait before submitting another review." }, { status: 429 }), rate.retryAfterSeconds);
    return NextResponse.json(await submitReview(session.sub, session.role, await request.json()), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Review could not be submitted." }, { status: error instanceof ReviewError ? error.status : 500, headers: { "Cache-Control": "no-store" } });
  }
}
