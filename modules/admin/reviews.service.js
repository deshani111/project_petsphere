import { prisma } from "../../lib/prisma";

function formatDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

function buildAvatar(name) {
  return String(name || "")
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const ORDER = {
  newest: [{ submitted_at: "desc" }, { review_id: "desc" }],
  oldest: [{ submitted_at: "asc" }, { review_id: "asc" }],
  rating_high: [{ overall_rating: "desc" }, { submitted_at: "desc" }],
  rating_low: [{ overall_rating: "asc" }, { submitted_at: "desc" }],
};

export async function getAdminReviewsData({ search = "", rating = "all", sort = "newest", status = "all", direction = "all", page = 1, pageSize = 20 } = {}) {
  const selectedSort = ORDER[sort] ? sort : "newest";
  const pageNumber = Math.min(Math.max(Number(page) || 1, 1), 10000);
  const take = Math.min(Math.max(Number(pageSize) || 20, 1), 50);
  const term = String(search || "").trim().slice(0, 100);
  const safeId = /^[1-9]\d{0,18}$/.test(term) && BigInt(term) <= 9223372036854775807n ? BigInt(term) : null;
  const safeStatus = ["PENDING", "PUBLISHED", "HIDDEN", "REMOVED"].includes(status) ? status : "all";
  const safeDirection = ["OWNER_TO_SITTER", "SITTER_TO_OWNER"].includes(direction) ? direction : "all";
  const where = {
    ...(safeStatus !== "all" ? { status: safeStatus } : {}),
    ...(safeDirection !== "all" ? { direction: safeDirection } : {}),
    ...(rating !== "all" && ["1", "2", "3", "4", "5"].includes(String(rating)) ? { overall_rating: Number(rating) } : {}),
    ...(term ? { OR: [
      { comment: { contains: term, mode: "insensitive" } },
      ...(safeId ? [{ review_id: safeId }, { booking_id: safeId }] : []),
      { reviewer: { email: { contains: term, mode: "insensitive" } } },
      { recipient: { email: { contains: term, mode: "insensitive" } } },
    ] } : {}),
  };
  const [totalReviews, matchedCount, average, reviews, statusCounts, reportedCount, directions, ratingDistribution, moderationStats, reviewTrends] = await Promise.all([
    prisma.review_entry.count(),
    prisma.review_entry.count({ where }),
    prisma.review_entry.aggregate({ where: { direction: "OWNER_TO_SITTER", status: "PUBLISHED" }, _avg: { overall_rating: true } }),
    prisma.review_entry.findMany({
      where,
      orderBy: ORDER[selectedSort],
      skip: (pageNumber - 1) * take,
      take,
      include: {
        booking: { select: { service_type: { select: { name: true } }, booking_services: { select: { service_name: true }, orderBy: { booking_service_id: "asc" } } } },
        reviewer: { select: { first_name: true, last_name: true, account_status: true } },
        recipient: { select: { first_name: true, last_name: true, account_status: true } },
        _count: { select: { reports: true } },
      },
    }),
    Promise.all(["PENDING", "PUBLISHED", "HIDDEN", "REMOVED"].map(async (value) => [value, await prisma.review_entry.count({ where: { status: value } })])),
    prisma.review_report.count({ where: { status: { in: ["OPEN", "UNDER_REVIEW"] } } }),
    Promise.all(["OWNER_TO_SITTER", "SITTER_TO_OWNER"].map(async (value) => [value, await prisma.review_entry.count({ where: { direction: value } })])),
    prisma.review_entry.groupBy({ by: ["overall_rating"], where: { direction: "OWNER_TO_SITTER", status: "PUBLISHED" }, _count: { _all: true } }),
    prisma.review_moderation_log.groupBy({ by: ["action"], _count: { _all: true } }),
    prisma.$queryRaw`SELECT date_trunc('week', published_at)::date AS week_start, COUNT(*)::int AS count, ROUND(AVG(overall_rating)::numeric, 2) AS average_rating FROM review_entry WHERE status = 'PUBLISHED' AND direction = 'OWNER_TO_SITTER' AND published_at >= now() - interval '12 weeks' GROUP BY date_trunc('week', published_at) ORDER BY week_start ASC`,
  ]);
  return {
    totalReviews,
    matchedCount,
    averageRating: average._avg.overall_rating == null ? null : Number(average._avg.overall_rating.toFixed(1)),
    statusCounts: Object.fromEntries(statusCounts),
    directionCounts: Object.fromEntries(directions),
    ratingDistribution: [5, 4, 3, 2, 1].map((value) => ({ rating: value, count: ratingDistribution.find((row) => row.overall_rating === value)?._count._all ?? 0 })),
    moderationStats: moderationStats.map((row) => ({ action: row.action, count: row._count._all })),
    reviewTrends: reviewTrends.map((row) => ({ week: new Date(row.week_start).toISOString(), count: Number(row.count), averageRating: row.average_rating == null ? null : Number(row.average_rating) })),
    reportedCount,
    page: pageNumber,
    pageSize: take,
    pageCount: Math.max(1, Math.ceil(matchedCount / take)),
    reviews: reviews.map((row) => {
      const reviewer = row.reviewer.account_status === "deleted" ? "Deleted User" : `${row.reviewer.first_name} ${row.reviewer.last_name}`.trim();
      const recipient = row.recipient.account_status === "deleted" ? "Deleted User" : `${row.recipient.first_name} ${row.recipient.last_name}`.trim();
      const ownerName = row.direction === "OWNER_TO_SITTER" ? reviewer : recipient;
      const sitterName = row.direction === "OWNER_TO_SITTER" ? recipient : reviewer;
      return {
        id: String(row.review_id),
        reviewId: `#REV-${String(row.review_id).padStart(4, "0")}`,
        bookingId: String(row.booking_id),
        reviewerName: reviewer,
        recipientName: recipient,
        direction: row.direction,
        status: row.status,
        ownerName,
        sitterName,
        ownerAvatar: buildAvatar(ownerName),
        sitterAvatar: buildAvatar(sitterName),
        rating: row.overall_rating,
        ratingLabel: Number(row.overall_rating).toFixed(1),
        comment: row.comment || "",
        displayDate: formatDate(row.submitted_at),
        createdAt: row.submitted_at.toISOString(),
        publishedAt: row.published_at?.toISOString() ?? null,
        serviceType: [...new Set((row.booking.booking_services || []).map((line) => line.service_name).filter(Boolean))].join(", ") || row.booking.service_type?.name || "Service",
        reportCount: row._count.reports,
      };
    }),
  };
}
