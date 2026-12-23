import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../modules/admin/admin.service";
import { prisma } from "../../../../../lib/prisma";
import { ReviewError } from "../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../modules/reviews/review-feature.mjs";

export async function GET(_request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  if (!await getCurrentAdmin()) return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  try {
    const { reviewId } = await params;
    if (!/^[1-9]\d{0,18}$/.test(reviewId)) throw new ReviewError("Review not found.", 404);
    const review = await prisma.review_entry.findUnique({
      where: { review_id: BigInt(reviewId) },
      include: {
        ratings: true,
        booking: { select: { booking_id: true, status: true, completed_at: true, owner_id: true, sitter_id: true, service_type: { select: { name: true } }, booking_services: { select: { service_name: true }, orderBy: { booking_service_id: "asc" } } } },
        reviewer: { select: { user_id: true, first_name: true, last_name: true, email: true } },
        recipient: { select: { user_id: true, first_name: true, last_name: true, email: true } },
        response: true,
        reports: { orderBy: { created_at: "desc" }, include: { reporter: { select: { user_id: true, first_name: true, last_name: true } } } },
        moderation_logs: { orderBy: { created_at: "desc" }, include: { administrator: { select: { first_name: true, last_name: true } } } },
      },
    });
    if (!review) throw new ReviewError("Review not found.", 404);
    return NextResponse.json(JSON.parse(JSON.stringify(review, (_, value) => typeof value === "bigint" ? value.toString() : value)), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Review details could not be loaded." }, { status: error instanceof ReviewError ? error.status : 500, headers: { "Cache-Control": "no-store" } });
  }
}
