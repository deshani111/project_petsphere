import { NextResponse } from "next/server";
import { getCurrentSession } from "../../../../../../lib/session";
import { consumeRateLimit, rateLimitExceeded } from "../../../../../../lib/security-rate-limit";
import { createReviewResponseReport, ReviewError } from "../../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function POST(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const session = await getCurrentSession();
  if (!session || session.role !== "pet_sitter") return NextResponse.json({ message: "Sitter access is required." }, { status: 401 });
  try { const rate = await consumeRateLimit({ request, scope: "review-report", accountKey: session.sub, limit: 5, windowSeconds: 3600 }); if (!rate.allowed) return rateLimitExceeded(NextResponse.json({ message: "Please wait before filing another report." }, { status: 429 }), rate.retryAfterSeconds); const { responseId } = await params; return NextResponse.json(await createReviewResponseReport(session.sub, session.role, responseId, await request.json()), { status: 201 }); }
  catch (error) { return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Report could not be submitted." }, { status: error instanceof ReviewError ? error.status : 500 }); }
}
