import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../../modules/admin/admin.service";
import { prisma } from "../../../../../../lib/prisma";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function GET(_request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  if (!await getCurrentAdmin()) return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  const { reviewId } = await params;
  if (!/^[1-9]\d{0,18}$/.test(reviewId)) return NextResponse.json({ message: "Review not found." }, { status: 404 });
  const rows = await prisma.review_moderation_log.findMany({ where: { review_id: BigInt(reviewId) }, orderBy: [{ created_at: "desc" }, { log_id: "desc" }], take: 100, include: { administrator: { select: { first_name: true, last_name: true } } } });
  return NextResponse.json(JSON.parse(JSON.stringify(rows, (_, value) => typeof value === "bigint" ? value.toString() : value)), { headers: { "Cache-Control": "no-store" } });
}
