import { NextResponse } from "next/server";
import { getCurrentSession } from "../../../../../../lib/session";
import { consumeRateLimit, rateLimitExceeded } from "../../../../../../lib/security-rate-limit";
import { saveReviewResponse, ReviewError } from "../../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function POST(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_sitter") return NextResponse.json({ message: "Sitter access is required." }, { status: 401 });
  try {
    const rate = await consumeRateLimit({ request, scope: "review-response", accountKey: session.sub, limit: 5, windowSeconds: 3600 });
    if (!rate.allowed) return rateLimitExceeded(NextResponse.json({ message: "Please wait before posting another response." }, { status: 429 }), rate.retryAfterSeconds);
    const { reviewId } = await params;
    const body = await request.json();
    if (Object.keys(body ?? {}).some((key) => key !== "content")) return NextResponse.json({ message: "Unexpected response fields." }, { status: 400 });
    return NextResponse.json(await saveReviewResponse(session.sub, session.role, reviewId, body.content), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Response could not be saved." }, { status: error instanceof ReviewError ? error.status : 500 });
  }
}
