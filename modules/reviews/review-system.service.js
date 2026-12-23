import { prisma } from "../../lib/prisma.js";
import { canModerateReviewStatus, eligibleReviewWindow, reviewDeadline, REVIEW_PERIOD_MS, userCanViewReviewStatus } from "./review-rules.mjs";
import { OWNER_REVIEW_CATEGORIES, SITTER_REVIEW_CATEGORIES, validateReviewSubmission } from "./review-validation.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_REASONS = new Set([
  "ABUSIVE_LANGUAGE", "FALSE_INFORMATION", "HARASSMENT", "DISCRIMINATION", "SPAM",
  "PRIVATE_INFORMATION", "IRRELEVANT", "MANIPULATION", "OTHER",
]);

function displayUserName(user, lastInitial = false) {
  if (user?.account_status === "deleted") return "Deleted User";
  const firstName = user?.first_name ?? "";
  const lastName = user?.last_name ?? "";
  return `${firstName} ${lastInitial && lastName ? `${lastName.slice(0, 1)}.` : lastName}`.trim();
}

export class ReviewError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function id(value) {
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) throw new ReviewError("Invalid identifier.");
  try { return BigInt(value); } catch { throw new ReviewError("Invalid identifier."); }
}

function serialize(value) {
  return JSON.parse(JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item));
}

function windowFor(booking) {
  return eligibleReviewWindow(booking);
}

function bookingServiceLabel(booking) {
  const services = [...new Set((booking?.booking_services ?? []).map((line) => line.service_name).filter(Boolean))];
  return services.join(", ") || booking?.service_type?.name || "Pet care";
}

async function actorScope(userId, role) {
  const key = id(String(userId));
  if (role === "pet_owner") {
    const owner = await prisma.pet_owner.findUnique({ where: { user_id: key }, select: { owner_id: true } });
    if (!owner) throw new ReviewError("Owner access is required.", 403);
    return { userId: key, role, ownerId: owner.owner_id };
  }
  if (role === "pet_sitter") {
    const sitter = await prisma.pet_sitter.findUnique({ where: { user_id: key }, select: { sitter_id: true } });
    if (!sitter) throw new ReviewError("Sitter access is required.", 403);
    return { userId: key, role, sitterId: sitter.sitter_id };
  }
  throw new ReviewError("Review access is required.", 403);
}

async function bookingForActor(tx, bookingId, actor, lock = false) {
  const bookingKey = id(String(bookingId));
  if (lock) await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id = ${bookingKey} FOR UPDATE`;
  const booking = await tx.booking.findUnique({
    where: { booking_id: bookingKey },
    select: {
      booking_id: true, owner_id: true, sitter_id: true, status: true, completed_at: true,
      pet_owner: { select: { user_id: true, users: { select: { user_id: true, first_name: true, last_name: true, account_status: true } } } },
      pet_sitter: { select: { sitter_id: true, users: { select: { user_id: true, first_name: true, last_name: true, account_status: true } } } },
      service_type: { select: { name: true } },
      booking_services: { select: { service_name: true }, orderBy: { booking_service_id: "asc" } },
    },
  });
  if (!booking) throw new ReviewError("Booking not found.", 404);
  const isOwner = actor.role === "pet_owner" && booking.pet_owner.user_id === actor.userId;
  const isSitter = actor.role === "pet_sitter" && booking.pet_sitter?.users.user_id === actor.userId;
  if (!isOwner && !isSitter) throw new ReviewError("Booking not found.", 404);
  return { booking, isOwner, direction: isOwner ? "OWNER_TO_SITTER" : "SITTER_TO_OWNER" };
}

function ownReviewDto(review, deadline) {
  if (!review) return null;
  return {
    id: String(review.review_id),
    direction: review.direction,
    status: review.status,
    overallRating: review.overall_rating,
    wouldRecommend: review.would_recommend,
    comment: review.comment ?? "",
    ratings: review.ratings.map((rating) => ({ category: rating.category, score: rating.score })),
    submittedAt: review.submitted_at,
    publishedAt: review.published_at,
    deadline,
  };
}

export async function getReviewEligibility(userId, role, bookingId) {
  const actor = await actorScope(userId, role);
  const { booking, direction } = await bookingForActor(prisma, bookingId, actor);
  const window = windowFor(booking);
  const own = window ? await prisma.review_entry.findUnique({
    where: { booking_id_reviewer_user_id: { booking_id: booking.booking_id, reviewer_user_id: actor.userId } },
    include: { ratings: true },
  }) : null;
  const allowedCategories = direction === "OWNER_TO_SITTER" ? OWNER_REVIEW_CATEGORIES : SITTER_REVIEW_CATEGORIES;
  const counterparty = direction === "OWNER_TO_SITTER" ? booking.pet_sitter?.users : booking.pet_owner.users;
  const visibleOwn = own && ["PENDING", "PUBLISHED"].includes(own.status) ? own : null;
  return serialize({
    booking: {
      id: booking.booking_id,
      service: bookingServiceLabel(booking),
      completedAt: booking.completed_at,
      deadline: window?.deadline ?? null,
    counterpartyName: counterparty ? displayUserName(counterparty) : "Pet care provider",
    },
    direction,
    categories: allowedCategories,
    eligible: Boolean(window?.open && (!own || own.status === "PENDING")),
    canEdit: Boolean(window?.open && own?.status === "PENDING"),
    ownReview: ownReviewDto(visibleOwn, window?.deadline ?? null),
  });
}

// Only show a sitter reviews this owner previously wrote about this sitter.
// The booking itself is scoped to the authenticated sitter and must still be
// awaiting a decision; this avoids turning the panel into a general owner lookup.
export async function getPriorOwnerReviewsForSitterBooking(sitterId, bookingId) {
  const bookingKey = id(String(bookingId));
  const sitterKey = id(String(sitterId));
  const booking = await prisma.booking.findFirst({
    where: { booking_id: bookingKey, sitter_id: sitterKey, status: "pending" },
    select: {
      booking_id: true,
      pet_owner: { select: { user_id: true } },
      pet_sitter: { select: { user_id: true } },
    },
  });
  if (!booking?.pet_owner?.user_id || !booking.pet_sitter?.user_id) return [];
  const reviews = await prisma.review_entry.findMany({
    where: {
      booking_id: { not: booking.booking_id },
      reviewer_user_id: booking.pet_owner.user_id,
      recipient_user_id: booking.pet_sitter.user_id,
      sitter_id: sitterKey,
      direction: "OWNER_TO_SITTER",
      status: "PUBLISHED",
    },
    select: {
      review_id: true,
      overall_rating: true,
      comment: true,
      published_at: true,
      reviewer: { select: { first_name: true, last_name: true, account_status: true } },
    },
    orderBy: [{ published_at: "desc" }, { review_id: "desc" }],
    take: 3,
  });
  return serialize(reviews.map((review) => ({
    id: review.review_id,
    rating: review.overall_rating,
    comment: review.comment,
    publishedAt: review.published_at,
    ownerName: displayUserName(review.reviewer, true) || "Owner",
  })));
}

function cleanReview(input, direction) {
  const result = validateReviewSubmission(input, direction);
  if (result.error) throw new ReviewError(result.error);
  return result.value;
}

async function addNotification(tx, userId, key, type, message, link) {
  await tx.notification.createMany({
    data: [{ user_id: userId, dedupe_key: key, type, message, link }],
    skipDuplicates: true,
  });
}

async function publishPair(tx, bookingId, now) {
  const pending = await tx.review_entry.findMany({
    where: { booking_id: bookingId, status: "PENDING" },
    select: { review_id: true, reviewer_user_id: true, recipient_user_id: true, direction: true },
  });
  if (pending.length !== 2) return false;
  await tx.review_entry.updateMany({
    where: { booking_id: bookingId, status: "PENDING" },
    data: { status: "PUBLISHED", published_at: now },
  });
  for (const review of pending) {
    const authorLink = review.direction === "OWNER_TO_SITTER" ? "/owner/reviews" : "/sitter/reviews";
    const recipientLink = review.direction === "OWNER_TO_SITTER" ? "/sitter/reviews" : "/owner/reviews";
    await addNotification(tx, review.reviewer_user_id, `review:published:${review.review_id}:${review.reviewer_user_id}`, "review", "Your booking review is now published.", authorLink);
    await addNotification(tx, review.recipient_user_id, `review:published:${review.review_id}:${review.recipient_user_id}`, "review", "A booking review is now available.", recipientLink);
  }
  return true;
}

export async function submitReview(userId, role, input) {
  const actor = await actorScope(userId, role);
  const bookingId = id(String(input?.bookingId));
  return prisma.$transaction(async (tx) => {
    const { booking, direction } = await bookingForActor(tx, bookingId, actor, true);
    const window = windowFor(booking);
    if (!window || !window.open) throw new ReviewError("The seven-day review period has ended.", 409);
    const restriction = await tx.review_privilege_restriction.findFirst({
      where: { user_id: actor.userId, starts_at: { lte: new Date() }, ends_at: { gt: new Date() } },
      select: { restriction_id: true },
    });
    if (restriction) throw new ReviewError("Review submission is currently restricted for this account.", 403);
    const clean = cleanReview(input, direction);
    const now = new Date();
    const publishImmediately = actor.role === "pet_owner";
    const reviewerUserId = actor.userId;
    const recipientUserId = direction === "OWNER_TO_SITTER" ? booking.pet_sitter.users.user_id : booking.pet_owner.users.user_id;
    const existing = await tx.review_entry.findUnique({
      where: { booking_id_reviewer_user_id: { booking_id: bookingId, reviewer_user_id: reviewerUserId } },
      select: { review_id: true, status: true },
    });
    if (existing?.status !== undefined && existing.status !== "PENDING") throw new ReviewError("Published reviews cannot be edited.", 409);
    let review;
    if (existing) {
      review = await tx.review_entry.update({
        where: { review_id: existing.review_id },
        data: {
          overall_rating: clean.overall,
          would_recommend: clean.wouldRecommend,
          comment: clean.comment,
          submitted_at: now,
          ...(publishImmediately ? { status: "PUBLISHED", published_at: now, publish_at: now } : {}),
          ratings: { deleteMany: {}, create: clean.ratings },
        },
        include: { ratings: true },
      });
    } else {
      review = await tx.review_entry.create({
        data: {
          booking_id: bookingId,
          reviewer_user_id: reviewerUserId,
          recipient_user_id: recipientUserId,
          sitter_id: booking.sitter_id,
          direction,
          status: publishImmediately ? "PUBLISHED" : "PENDING",
          overall_rating: clean.overall,
          would_recommend: clean.wouldRecommend,
          comment: clean.comment,
          publish_at: publishImmediately ? now : window.deadline,
          ...(publishImmediately ? { published_at: now } : {}),
          ratings: { create: clean.ratings },
        },
        include: { ratings: true },
      });
    }
    if (publishImmediately) {
      await addNotification(tx, reviewerUserId, `review:published:${review.review_id}:${reviewerUserId}`, "review", "Your booking review is now published.", "/owner/reviews");
      await addNotification(tx, recipientUserId, `review:published:${review.review_id}:${recipientUserId}`, "review", "A booking review is now available.", "/sitter/reviews");
    }
    const publishedTogether = publishImmediately ? false : await publishPair(tx, bookingId, now);
    const saved = publishedTogether
      ? await tx.review_entry.findUnique({ where: { review_id: review.review_id }, include: { ratings: true } })
      : review;
    return serialize({ review: ownReviewDto(saved, window.deadline), publishedTogether });
  }, { maxWait: 5000, timeout: 15000 });
}

export async function updateOwnReview(userId, role, reviewId, input) {
  const actor = await actorScope(userId, role);
  const current = await prisma.review_entry.findFirst({
    where: { review_id: id(String(reviewId)), reviewer_user_id: actor.userId },
    select: { booking_id: true, status: true },
  });
  if (!current || !userCanViewReviewStatus(current.status, true)) throw new ReviewError("Review not found.", 404);
  if (current.status !== "PENDING") throw new ReviewError("Published reviews cannot be edited.", 409);
  return submitReview(userId, role, { ...input, bookingId: String(current.booking_id) });
}

export async function listMyReviews(userId, role) {
  const actor = await actorScope(userId, role);
  const now = new Date();
  const [rows, bookings] = await Promise.all([prisma.review_entry.findMany({
    where: {
      OR: [
        { reviewer_user_id: actor.userId, status: { in: ["PENDING", "PUBLISHED"] } },
        { recipient_user_id: actor.userId, status: "PUBLISHED" },
      ],
    },
    orderBy: [{ submitted_at: "desc" }, { review_id: "desc" }],
    take: 50,
    include: {
      ratings: true,
      response: true,
      booking: { select: { booking_id: true, completed_at: true, service_type: { select: { name: true } }, booking_services: { select: { service_name: true }, orderBy: { booking_service_id: "asc" } } } },
      reviewer: { select: { first_name: true, last_name: true, account_status: true } },
      recipient: { select: { first_name: true, last_name: true, account_status: true } },
    },
  }), prisma.booking.findMany({
    where: {
      status: "completed",
      sitter_id: { not: null },
      completed_at: { gt: new Date(now.getTime() - REVIEW_PERIOD_MS) },
      review_entries: { none: { reviewer_user_id: actor.userId } },
      ...(actor.role === "pet_owner" ? { owner_id: actor.ownerId } : { sitter_id: actor.sitterId }),
    },
    orderBy: { completed_at: "desc" },
    take: 50,
    select: {
      booking_id: true, completed_at: true, service_type: { select: { name: true } },
      booking_services: { select: { service_name: true }, orderBy: { booking_service_id: "asc" } },
      pet_owner: { select: { users: { select: { first_name: true, last_name: true, account_status: true } } } },
      pet_sitter: { select: { users: { select: { first_name: true, last_name: true, account_status: true } } } },
    },
  })]);
  const reviews = rows.filter((row) => userCanViewReviewStatus(row.status, row.reviewer_user_id === actor.userId)).map((row) => ({
    id: row.review_id,
    bookingId: row.booking_id,
    direction: row.direction,
    status: row.status,
    own: row.reviewer_user_id === actor.userId,
    overallRating: row.overall_rating,
    wouldRecommend: row.would_recommend,
    comment: row.comment,
    ratings: row.ratings,
    submittedAt: row.submitted_at,
    publishedAt: row.published_at,
    service: bookingServiceLabel(row.booking),
    response: row.response?.status === "PUBLISHED" ? row.response : null,
    reviewerName: row.status === "PUBLISHED" ? displayUserName(row.reviewer) : null,
    recipientName: row.status === "PUBLISHED" ? displayUserName(row.recipient) : null,
  }));
  const awaiting = bookings.map((booking) => ({
    bookingId: booking.booking_id,
    completedAt: booking.completed_at,
    deadline: reviewDeadline(booking.completed_at),
    service: bookingServiceLabel(booking),
    counterpartyName: actor.role === "pet_owner"
      ? displayUserName(booking.pet_sitter?.users)
      : displayUserName(booking.pet_owner.users),
  }));
  return serialize({ reviews, awaiting });
}

export async function processReviewBookingEvents(limit = 100) {
  const boundedLimit = Math.min(Math.max(Number(limit) || 100, 1), 250);
  const queued = await prisma.review_booking_event.findMany({
    where: { status: "PENDING" },
    select: { event_id: true },
    orderBy: [{ created_at: "asc" }, { event_id: "asc" }],
    take: boundedLimit,
  });
  let processed = 0;
  let failed = 0;
  for (const { event_id: eventId } of queued) {
    try {
      const completed = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw`SELECT event_id FROM review_booking_event WHERE event_id = ${eventId} AND status = 'PENDING' FOR UPDATE SKIP LOCKED`;
        if (!locked.length) return false;
        const event = await tx.review_booking_event.findUnique({
          where: { event_id: eventId },
          include: { booking: { select: {
            booking_id: true,
            pet_owner: { select: { users: { select: { user_id: true, account_status: true } } } },
            pet_sitter: { select: { users: { select: { user_id: true, account_status: true } } } },
          } } },
        });
        if (!event) return false;
        const owner = event.booking.pet_owner.users;
        const sitter = event.booking.pet_sitter?.users;
        const notifications = [
          owner?.account_status === "active" && { user_id: owner.user_id, dedupe_key: `review:available:${event.booking_id}:${owner.user_id}`, type: "review_available", message: `Booking #${event.booking_id} is complete. You have seven days to leave a review.`, link: "/owner/reviews" },
          sitter?.account_status === "active" && { user_id: sitter.user_id, dedupe_key: `review:available:${event.booking_id}:${sitter.user_id}`, type: "review_available", message: `Booking #${event.booking_id} is complete. You have seven days to leave a review.`, link: "/sitter/reviews" },
        ].filter(Boolean);
        if (notifications.length) await tx.notification.createMany({ data: notifications, skipDuplicates: true });
        await tx.review_booking_event.update({ where: { event_id: eventId }, data: { status: "PROCESSED", attempts: { increment: 1 }, last_error: null, processed_at: new Date() } });
        return true;
      });
      if (completed) processed += 1;
    } catch (error) {
      failed += 1;
      const message = String(error?.message ?? "Review completion notification failed.").slice(0, 500);
      await prisma.review_booking_event.updateMany({ where: { event_id: eventId, status: "PENDING" }, data: { attempts: { increment: 1 }, last_error: message } }).catch((auditError) => {
        console.error("Review completion outbox failure could not be recorded.", auditError);
      });
      console.error("Review completion notification delivery failed; event remains queued for retry.", { eventId: String(eventId), error: message });
    }
  }
  return { scanned: queued.length, processed, failed };
}

export async function publishExpiredReviews(now = new Date(), limit = 100) {
  const due = await prisma.review_entry.findMany({
    where: { status: "PENDING", publish_at: { lte: now } },
    select: { booking_id: true },
    distinct: ["booking_id"],
    orderBy: { publish_at: "asc" },
    take: Math.min(Math.max(Number(limit) || 100, 1), 250),
  });
  let published = 0;
  for (const item of due) {
    const changed = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id = ${item.booking_id} FOR UPDATE`;
      const pending = await tx.review_entry.findMany({
        where: { booking_id: item.booking_id, status: "PENDING", publish_at: { lte: now } },
        select: { review_id: true, reviewer_user_id: true, recipient_user_id: true, direction: true },
      });
      if (!pending.length) return 0;
      for (const row of pending) {
        const updated = await tx.review_entry.updateMany({
          where: { review_id: row.review_id, status: "PENDING" },
          data: { status: "PUBLISHED", published_at: now },
        });
        if (updated.count) {
          const authorLink = row.direction === "OWNER_TO_SITTER" ? "/owner/reviews" : "/sitter/reviews";
          const recipientLink = row.direction === "OWNER_TO_SITTER" ? "/sitter/reviews" : "/owner/reviews";
          await addNotification(tx, row.reviewer_user_id, `review:published:${row.review_id}:${row.reviewer_user_id}`, "review", "Your booking review is now published.", authorLink);
          await addNotification(tx, row.recipient_user_id, `review:published:${row.review_id}:${row.recipient_user_id}`, "review", "A booking review is now available.", recipientLink);
        }
      }
      return pending.length;
    });
    published += changed;
  }
  return { processedBookings: due.length, publishedReviews: published };
}

export async function sendReviewReminders(now = new Date(), limit = 200) {
  const bookings = await prisma.booking.findMany({
    where: { status: "completed", sitter_id: { not: null }, completed_at: { lte: new Date(now.getTime() - 4 * DAY_MS), gt: new Date(now.getTime() - REVIEW_PERIOD_MS) } },
    select: {
      booking_id: true,
      completed_at: true,
      pet_owner: { select: { user_id: true } },
      pet_sitter: { select: { users: { select: { user_id: true } } } },
      review_entries: { select: { reviewer_user_id: true } },
    },
    orderBy: { completed_at: "asc" },
    take: Math.min(Math.max(Number(limit) || 200, 1), 500),
  });
  let sent = 0;
  for (const booking of bookings) {
    const deadline = reviewDeadline(booking.completed_at);
    const remaining = deadline.getTime() - now.getTime();
    const candidates = [booking.pet_owner.user_id, booking.pet_sitter.users.user_id]
      .filter((userId) => !booking.review_entries.some((entry) => entry.reviewer_user_id === userId));
    for (const userId of candidates) {
      const events = [];
      if (booking.completed_at.getTime() + 4 * DAY_MS <= now.getTime()) events.push(["3d", "in 3 days"]);
      if (remaining <= DAY_MS) events.push(["24h", "in 24 hours"]);
      for (const [key, label] of events) {
        const result = await prisma.notification.createMany({
          data: [{ user_id: userId, dedupe_key: `review:reminder:${key}:${booking.booking_id}:${userId}`, type: "review_reminder", message: `You have a booking review to complete. The seven-day review period closes ${label}.`, link: userId === booking.pet_owner.user_id ? "/owner/reviews" : "/sitter/reviews" }],
          skipDuplicates: true,
        });
        sent += result.count;
      }
    }
  }
  return { scannedBookings: bookings.length, sent };
}

export async function getPublicSitterReviewData(sitterId, { cursor = null, limit = 20, rating = null } = {}) {
  const sitterKey = id(String(sitterId));
  const activeSitter = await prisma.pet_sitter.findFirst({ where: { sitter_id: sitterKey, users: { account_status: "active" } }, select: { sitter_id: true } });
  if (!activeSitter) throw new ReviewError("Sitter not found.", 404);
  const take = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const where = { sitter_id: sitterKey, direction: "OWNER_TO_SITTER", status: "PUBLISHED" };
  const ratingValue = rating == null || rating === "" ? null : Number(rating);
  const queryWhere = ratingValue && ratingValue >= 1 && ratingValue <= 5 ? { ...where, overall_rating: ratingValue } : where;
  let pageWhere = queryWhere;
  if (cursor) {
    const cursorRow = await prisma.review_entry.findFirst({
      where: { ...where, review_id: id(String(cursor)) },
      select: { review_id: true, published_at: true },
    });
    if (!cursorRow) {
      pageWhere = { ...queryWhere, review_id: { lt: 0n } };
    } else {
      pageWhere = {
        ...queryWhere,
        OR: [
          { published_at: { lt: cursorRow.published_at } },
          { published_at: cursorRow.published_at, review_id: { lt: cursorRow.review_id } },
        ],
      };
    }
  }
  const [aggregate, grouped, rows] = await Promise.all([
    prisma.review_entry.aggregate({ where, _count: { _all: true }, _avg: { overall_rating: true } }),
    prisma.review_entry.groupBy({ by: ["overall_rating"], where, _count: { _all: true } }),
    prisma.review_entry.findMany({
      where: pageWhere,
      orderBy: [{ published_at: "desc" }, { review_id: "desc" }],
      take: take + 1,
      select: {
        review_id: true, overall_rating: true, comment: true, would_recommend: true, published_at: true,
        booking: { select: { service_type: { select: { name: true } }, booking_services: { select: { service_name: true }, orderBy: { booking_service_id: "asc" } } } },
        ratings: { select: { category: true, score: true } },
        reviewer: { select: { first_name: true, last_name: true, account_status: true } },
        response: { select: { content: true, created_at: true, status: true } },
      },
    }),
  ]);
  const categoryAverages = await prisma.review_rating.groupBy({
    by: ["category"],
    where: { review: { sitter_id: sitterKey, direction: "OWNER_TO_SITTER", status: "PUBLISHED" } },
    _avg: { score: true },
    _count: { _all: true },
  });
  const hasMore = rows.length > take;
  const page = rows.slice(0, take);
  const recommendation = await prisma.review_entry.aggregate({ where: { ...where, would_recommend: { not: null } }, _count: { would_recommend: true } });
  const recommendYes = await prisma.review_entry.count({ where: { ...where, would_recommend: true } });
  return serialize({
    totalReviews: aggregate._count._all,
    averageRating: aggregate._avg.overall_rating == null ? null : Number(aggregate._avg.overall_rating),
    categoryAverages: categoryAverages.map((row) => ({ category: row.category, average: row._avg.score == null ? null : Number(row._avg.score), count: row._count._all })),
    recommendationPercent: recommendation._count.would_recommend ? Math.round(recommendYes * 100 / recommendation._count.would_recommend) : null,
    ratingCounts: [5, 4, 3, 2, 1].map((value) => ({ rating: value, count: grouped.find((item) => item.overall_rating === value)?._count._all ?? 0 })),
    reviews: page.map((row) => ({ id: row.review_id, rating: row.overall_rating, comment: row.comment, wouldRecommend: row.would_recommend, publishedAt: row.published_at, reviewer: displayUserName(row.reviewer, true), service: bookingServiceLabel(row.booking), ratings: row.ratings, response: row.response?.status === "PUBLISHED" ? row.response : null })),
    nextCursor: hasMore ? page.at(-1).review_id : null,
  });
}

export async function createReviewReport(userId, role, reviewId, input) {
  const actor = await actorScope(userId, role);
  const targetId = id(String(reviewId));
  const reason = String(input?.reason ?? "");
  const details = typeof input?.details === "string" ? input.details.trim() : "";
  if (!REPORT_REASONS.has(reason)) throw new ReviewError("Choose a valid report reason.");
  if (details.length > 1000) throw new ReviewError("Report details must be 1,000 characters or fewer.");
  const review = await prisma.review_entry.findFirst({ where: { review_id: targetId, status: "PUBLISHED" }, select: { review_id: true, reviewer_user_id: true, recipient_user_id: true, direction: true } });
  if (!review) throw new ReviewError("Review not found.", 404);
  const canReport = review.reviewer_user_id !== actor.userId && (review.recipient_user_id === actor.userId || (review.direction === "OWNER_TO_SITTER" && actor.role === "pet_owner"));
  if (!canReport) throw new ReviewError("Review not found.", 404);
  try {
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.review_report.create({ data: { review_id: targetId, target: "REVIEW", reporter_user_id: actor.userId, reason, details: details || null }, select: { report_id: true, status: true, created_at: true } });
      const admins = await tx.users.findMany({ where: { role: "admin", is_verified: true }, select: { user_id: true } });
      if (admins.length) await tx.notification.createMany({ data: admins.map((admin) => ({ user_id: admin.user_id, dedupe_key: `review:report:${created.report_id}:${admin.user_id}`, type: "review_report", message: `A review report needs investigation. Report #${created.report_id}.`, link: "/admin/reviews" })), skipDuplicates: true });
      return created;
    });
    return serialize(report);
  } catch (error) {
    if (error?.code === "P2002") throw new ReviewError("You have already reported this review.", 409);
    throw error;
  }
}

export async function saveReviewResponse(userId, role, reviewId, contentValue) {
  const actor = await actorScope(userId, role);
  const targetId = id(String(reviewId));
  const content = typeof contentValue === "string" ? contentValue.trim() : "";
  if (!content || content.length > 1000) throw new ReviewError("Response must be from 1 to 1,000 characters.");
  return prisma.$transaction(async (tx) => {
    const review = await tx.review_entry.findFirst({ where: { review_id: targetId, status: "PUBLISHED", recipient_user_id: actor.userId }, select: { review_id: true, reviewer_user_id: true, recipient_user_id: true } });
    if (!review) throw new ReviewError("Review not found.", 404);
    const existing = await tx.review_response.findUnique({ where: { review_id: targetId } });
    const now = new Date();
    if (existing) {
      if (existing.author_user_id !== actor.userId || existing.status !== "PUBLISHED") throw new ReviewError("This response cannot be changed.", 409);
      if (now > existing.editable_until) throw new ReviewError("The response editing period has ended.", 409);
      return serialize(await tx.review_response.update({ where: { response_id: existing.response_id }, data: { content }, select: { response_id: true, content: true, created_at: true, updated_at: true, editable_until: true } }));
    }
    const response = await tx.review_response.create({ data: { review_id: targetId, author_user_id: actor.userId, content, editable_until: new Date(now.getTime() + 7 * DAY_MS) }, select: { response_id: true, content: true, created_at: true, updated_at: true, editable_until: true } });
    const reviewerIsSitter = (await tx.review_entry.findUnique({ where: { review_id: targetId }, select: { direction: true } }))?.direction === "SITTER_TO_OWNER";
    await addNotification(tx, review.reviewer_user_id, `review:response:${response.response_id}:${review.reviewer_user_id}`, "review_response", "The other participant responded to a published booking review.", reviewerIsSitter ? "/sitter/reviews" : "/owner/reviews");
    return serialize(response);
  });
}

export async function createReviewResponseReport(userId, role, responseId, input) {
  const actor = await actorScope(userId, role);
  const responseKey = id(String(responseId));
  const reason = String(input?.reason ?? "");
  const details = typeof input?.details === "string" ? input.details.trim() : "";
  if (!REPORT_REASONS.has(reason)) throw new ReviewError("Choose a valid report reason.");
  if (details.length > 1000) throw new ReviewError("Report details must be 1,000 characters or fewer.");
  const response = await prisma.review_response.findFirst({ where: { response_id: responseKey, status: "PUBLISHED", review: { status: "PUBLISHED" } }, select: { response_id: true, author_user_id: true, review_id: true, review: { select: { recipient_user_id: true, reviewer_user_id: true } } } });
  if (!response || response.author_user_id === actor.userId || ![response.review.recipient_user_id, response.review.reviewer_user_id].some((participantId) => participantId === actor.userId)) throw new ReviewError("Response not found.", 404);
  try {
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.review_report.create({ data: { review_id: response.review_id, response_id: response.response_id, target: "RESPONSE", reporter_user_id: actor.userId, reason, details: details || null }, select: { report_id: true, status: true, created_at: true } });
      const admins = await tx.users.findMany({ where: { role: "admin", is_verified: true }, select: { user_id: true } });
      if (admins.length) await tx.notification.createMany({ data: admins.map((admin) => ({ user_id: admin.user_id, dedupe_key: `review:report:${created.report_id}:${admin.user_id}`, type: "review_report", message: `A review response report needs investigation. Report #${created.report_id}.`, link: "/admin/reviews" })), skipDuplicates: true });
      return created;
    });
    return serialize(report);
  } catch (error) {
    if (error?.code === "P2002") throw new ReviewError("You have already reported this response.", 409);
    throw error;
  }
}

export async function moderateReviewResponse(adminUserId, responseId, action, reason) {
  const responseKey = id(String(responseId));
  const adminId = id(String(adminUserId));
  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (!new Set(["HIDE", "RESTORE", "REMOVE"]).has(action) || cleanReason.length < 3 || cleanReason.length > 1000) throw new ReviewError("Choose a moderation action and enter a valid reason.");
  return prisma.$transaction(async (tx) => {
    const response = await tx.review_response.findUnique({ where: { response_id: responseKey }, select: { response_id: true, review_id: true, author_user_id: true, status: true, review: { select: { direction: true } } } });
    if (!response) throw new ReviewError("Response not found.", 404);
    const allowed = action === "HIDE" ? "PUBLISHED" : action === "RESTORE" ? "HIDDEN" : ["PUBLISHED", "HIDDEN"].includes(response.status) ? response.status : null;
    if (!allowed || response.status !== allowed) throw new ReviewError("Response state changed. Refresh and try again.", 409);
    const next = action === "HIDE" ? "HIDDEN" : action === "RESTORE" ? "PUBLISHED" : "REMOVED";
    const update = await tx.review_response.updateMany({ where: { response_id: responseKey, status: response.status }, data: { status: next } });
    if (!update.count) throw new ReviewError("Response state changed. Refresh and try again.", 409);
    const logAction = action === "HIDE" ? "HIDE_RESPONSE" : action === "RESTORE" ? "RESTORE_RESPONSE" : "REMOVE_RESPONSE";
    await tx.review_moderation_log.create({ data: { review_id: response.review_id, admin_user_id: adminId, action: logAction, reason: cleanReason, previous_status: response.status, new_status: next } });
    if (action === "REMOVE") await addNotification(tx, response.author_user_id, `review:response-removed:${response.response_id}`, "review_moderation", `Your review response was removed. Reason: ${cleanReason}`, response.review.direction === "OWNER_TO_SITTER" ? "/sitter/reviews" : "/owner/reviews");
    return { id: String(responseKey), status: next };
  });
}

export async function moderateReview(adminUserId, reviewId, action, reason, restrictionDays = 30) {
  const targetId = id(String(reviewId));
  const adminId = id(String(adminUserId));
  const allowed = new Set(["HIDE", "RESTORE", "REMOVE", "WARN_USER", "RESTRICT_REVIEWS"]);
  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (!allowed.has(action)) throw new ReviewError("Invalid moderation action.");
  if (cleanReason.length < 3 || cleanReason.length > 1000) throw new ReviewError("A moderation reason from 3 to 1,000 characters is required.");
  return prisma.$transaction(async (tx) => {
    const row = await tx.review_entry.findUnique({ where: { review_id: targetId }, select: { review_id: true, status: true, reviewer_user_id: true, recipient_user_id: true, direction: true } });
    if (!row) throw new ReviewError("Review not found.", 404);
    const isPrivilegeAction = ["WARN_USER", "RESTRICT_REVIEWS"].includes(action);
    if (!canModerateReviewStatus(row.status, action)) throw new ReviewError("This review cannot be moderated from its current state.", 409);
    const nextStatus = action === "HIDE" ? "HIDDEN" : action === "RESTORE" ? "PUBLISHED" : action === "REMOVE" ? "REMOVED" : row.status;
    const now = new Date();
    if (!isPrivilegeAction) {
      const updated = await tx.review_entry.updateMany({
        where: { review_id: targetId, status: row.status },
        data: { status: nextStatus, hidden_at: nextStatus === "HIDDEN" ? now : null, removed_at: nextStatus === "REMOVED" ? now : null },
      });
      if (!updated.count) throw new ReviewError("Review state changed. Refresh and try again.", 409);
    }
    await tx.review_moderation_log.create({ data: { review_id: targetId, admin_user_id: adminId, action, reason: cleanReason, previous_status: row.status, new_status: nextStatus } });
    const authorLink = row.direction === "OWNER_TO_SITTER" ? "/owner/reviews" : "/sitter/reviews";
    if (action === "REMOVE") {
      await addNotification(tx, row.reviewer_user_id, `review:removed:${row.review_id}`, "review_moderation", `Your review was removed. Reason: ${cleanReason}`, authorLink);
    }
    if (action === "WARN_USER") {
      await addNotification(tx, row.reviewer_user_id, `review:warning:${row.review_id}:${now.toISOString()}`, "review_moderation", `PetSphere sent a review policy warning. Reason: ${cleanReason}`, authorLink);
    }
    if (action === "RESTRICT_REVIEWS") {
      const days = Number(restrictionDays);
      if (!Number.isInteger(days) || days < 1 || days > 90) throw new ReviewError("Restriction duration must be from 1 to 90 days.");
      const endsAt = new Date(now.getTime() + days * DAY_MS);
      await tx.review_privilege_restriction.create({ data: { user_id: row.reviewer_user_id, admin_user_id: adminId, reason: cleanReason, starts_at: now, ends_at: endsAt } });
      await addNotification(tx, row.reviewer_user_id, `review:restriction:${row.review_id}:${now.toISOString()}`, "review_moderation", `Review submission is restricted for ${days} days. Reason: ${cleanReason}`, authorLink);
    }
    return { id: String(targetId), status: nextStatus };
  });
}
