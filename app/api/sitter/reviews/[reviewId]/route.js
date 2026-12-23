import { NextResponse } from "next/server";
import { getCurrentSession } from "../../../../../lib/session";
import { consumeRateLimit, rateLimitExceeded } from "../../../../../lib/security-rate-limit";
import { ReviewError, updateOwnReview } from "../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../modules/reviews/review-feature.mjs";

export async function PATCH(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_sitter") return NextResponse.json({ message: "Sitter access is required." }, { status: 401 });
  try {
    const rate = await consumeRateLimit({ request, scope: "review-submit", accountKey: session.sub, limit: 5, windowSeconds: 60 });
    if (!rate.allowed) return rateLimitExceeded(NextResponse.json({ message: "Please wait before editing your review." }, { status: 429 }), rate.retryAfterSeconds);
    const { reviewId } = await params;
    return NextResponse.json(await updateOwnReview(session.sub, session.role, reviewId, await request.json()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Review could not be updated." }, { status: error instanceof ReviewError ? error.status : 500, headers: { "Cache-Control": "no-store" } });
  }
}
