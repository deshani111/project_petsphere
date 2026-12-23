import { NextResponse } from "next/server";
import { getCurrentOwnerId } from "../../../../../../lib/session";
import { getPublicSitterReviewData, ReviewError } from "../../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function GET(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  if (!await getCurrentOwnerId()) return NextResponse.json({ message: "Owner access is required." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  try {
    const { sitterId } = await params;
    const url = new URL(request.url);
    const data = await getPublicSitterReviewData(sitterId, { cursor: url.searchParams.get("cursor"), rating: url.searchParams.get("rating"), limit: url.searchParams.get("limit") });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Sitter reviews could not be loaded." }, { status: error instanceof ReviewError ? error.status : 500, headers: { "Cache-Control": "private, no-store" } });
  }
}
