import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../../modules/admin/admin.service";
import { prisma } from "../../../../../../lib/prisma";
import { ReviewError } from "../../../../../../modules/reviews/review-system.service";
import { isReviewSystemEnabled, reviewSystemUnavailable } from "../../../../../../modules/reviews/review-feature.mjs";

export async function POST(request, { params }) {
  if (!isReviewSystemEnabled()) return reviewSystemUnavailable();
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  try {
    const { reportId } = await params;
    if (!/^[1-9]\d{0,18}$/.test(reportId)) throw new ReviewError("Report not found.", 404);
    const body = await request.json();
    const nextStatus = body.status;
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!new Set(["UNDER_REVIEW", "RESOLVED", "DISMISSED"]).has(nextStatus) || reason.length < 3 || reason.length > 1000) throw new ReviewError("Choose a report outcome and enter a reason.");
    const numericId = BigInt(reportId);
    const result = await prisma.$transaction(async (tx) => {
      const report = await tx.review_report.findUnique({ where: { report_id: numericId }, select: { report_id: true, review_id: true, status: true, reporter_user_id: true, reporter: { select: { role: true } } } });
      if (!report) throw new ReviewError("Report not found.", 404);
      if (["RESOLVED", "DISMISSED"].includes(report.status)) throw new ReviewError("This report is already closed.", 409);
      const updated = await tx.review_report.updateMany({ where: { report_id: numericId, status: report.status }, data: { status: nextStatus, resolved_at: ["RESOLVED", "DISMISSED"].includes(nextStatus) ? new Date() : null } });
      if (!updated.count) throw new ReviewError("Report status changed. Refresh and try again.", 409);
      const logAction = nextStatus === "UNDER_REVIEW" ? "INVESTIGATE_REPORT" : nextStatus === "DISMISSED" ? "DISMISS_REPORT" : "RESOLVE_REPORT";
      await tx.review_moderation_log.create({ data: { review_id: report.review_id, admin_user_id: BigInt(admin.id), report_id: report.report_id, action: logAction, reason, previous_status: null, new_status: null, previous_report_status: report.status, new_report_status: nextStatus } });
      await tx.notification.createMany({ data: [{ user_id: report.reporter_user_id, dedupe_key: `review:report-outcome:${report.report_id}`, type: "review_report", message: `Your review report was ${nextStatus === "DISMISSED" ? "dismissed" : nextStatus === "RESOLVED" ? "resolved" : "assigned for investigation"}.`, link: report.reporter.role === "pet_sitter" ? "/sitter/reviews" : "/owner/reviews" }], skipDuplicates: true });
      return { reportId: report.report_id.toString(), status: nextStatus };
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof ReviewError ? error.message : "Report could not be updated." }, { status: error instanceof ReviewError ? error.status : 500 });
  }
}
