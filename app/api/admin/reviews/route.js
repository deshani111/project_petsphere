import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../modules/admin/admin.service";
import { getAdminReviewsData } from "../../../../modules/admin/reviews.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../modules/reviews/review-feature.mjs";

export async function GET(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const admin = await getCurrentAdmin();

  if (!admin) {
    return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  }

  try {
    const url = new URL(request.url);
    const search = url.searchParams.get("search") || "";
    const rating = url.searchParams.get("rating") || "all";
    const sort = url.searchParams.get("sort") || "newest";
    const status = url.searchParams.get("status") || "all";
    const direction = url.searchParams.get("direction") || "all";
    const page = url.searchParams.get("page") || "1";
    const reviews = await getAdminReviewsData({ search, rating, sort, status, direction, page });
    return NextResponse.json(reviews);
  } catch (error) {
    console.error("Admin reviews data could not be loaded:", error);
    return NextResponse.json({ message: "Reviews data could not be loaded." }, { status: 500 });
  }
}
