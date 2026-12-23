import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../modules/admin/admin.service";
import { prisma } from "../../../../../lib/prisma";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../modules/reviews/review-feature.mjs";

export async function GET(request) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  if (!await getCurrentAdmin()) return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  const status = new URL(request.url).searchParams.get("status") || "OPEN";
  const allowed = ["OPEN", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];
  const rows = await prisma.review_report.findMany({
    where: status === "all" ? {} : { status: allowed.includes(status) ? status : "OPEN" },
    orderBy: [{ created_at: "desc" }, { report_id: "desc" }],
    take: 100,
    select: {
      report_id: true, review_id: true, response_id: true, target: true, reason: true, details: true, status: true, created_at: true,
      review: { select: { direction: true, status: true, overall_rating: true, comment: true, reviewer: { select: { first_name: true, last_name: true } } } },
    },
  });
  return NextResponse.json(JSON.parse(JSON.stringify(rows, (_, value) => typeof value === "bigint" ? value.toString() : value)), { headers: { "Cache-Control": "no-store" } });
}
