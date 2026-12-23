import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../../modules/admin/admin.service";
import { moderateReviewResponse, ReviewError } from "../../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function POST(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  try {
    const { responseId } = await params;
    const body = await request.json();
    if (Object.keys(body ?? {}).some((key) => !["action", "reason"].includes(key))) return NextResponse.json({ message: "Unexpected moderation fields." }, { status: 400 });
    return NextResponse.json(await moderateReviewResponse(admin.id, responseId, body.action, body.reason), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Response moderation failed." }, { status: error instanceof ReviewError ? error.status : 500 }); }
}
