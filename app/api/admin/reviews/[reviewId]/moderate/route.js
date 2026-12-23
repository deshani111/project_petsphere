import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../../modules/admin/admin.service";
import { moderateReview, ReviewError } from "../../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function POST(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  try {
    const { reviewId } = await params;
    const body = await request.json();
    if (Object.keys(body ?? {}).some((key) => !["action", "reason", "restrictionDays"].includes(key))) return NextResponse.json({ message: "Unexpected moderation fields." }, { status: 400 });
    const result = await moderateReview(admin.id, reviewId, body.action, body.reason, body.restrictionDays);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Moderation action could not be completed." }, { status: error instanceof ReviewError ? error.status : 500, headers: { "Cache-Control": "no-store" } });
  }
}
