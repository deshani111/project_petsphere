import { getCurrentSitter } from "../sitter.service";
import { getPublicSitterReviewData } from "../../reviews/review-system.service";
import { prisma } from "../../../lib/prisma";

function bookingPet(booking) {
  const pets = booking?.booking_pets?.length ? booking.booking_pets.map((item) => item.pet) : booking?.pet ? [booking.pet] : [];
  return { name: pets.map((pet) => pet.pet_name).join(", ") || "Pet", species: pets[0]?.species || "", breed: pets[0]?.breed || "" };
}

export async function getCurrentSitterReviews() {
  const sitter = await getCurrentSitter();
  if (!sitter) return null;

  // Owner reviews submitted before immediate publication was enabled may
  // still be pending. Publish those when the sitter opens their review feed.
  await prisma.review_entry.updateMany({
    where: { sitter_id: sitter.sitter_id, direction: "OWNER_TO_SITTER", status: "PENDING" },
    data: { status: "PUBLISHED", published_at: new Date() },
  });

  const data = await getPublicSitterReviewData(sitter.sitter_id, { limit: 50 });
  const details = data.reviews.length ? await prisma.review_entry.findMany({
    where: {
      review_id: { in: data.reviews.map((review) => BigInt(review.id)) },
      sitter_id: sitter.sitter_id,
      direction: "OWNER_TO_SITTER",
      status: "PUBLISHED",
    },
    select: {
      review_id: true,
      booking_id: true,
      booking: { select: {
        pet: { select: { pet_name: true, species: true, breed: true } },
        booking_pets: { select: { pet: { select: { pet_name: true, species: true, breed: true } } }, orderBy: { pet_id: "asc" } },
      } },
    },
  }) : [];
  const detailsByReview = new Map(details.map((row) => [String(row.review_id), row]));
  const reviews = data.reviews.map((review) => {
    const detail = detailsByReview.get(String(review.id));
    return {
      ...review,
      reviewDate: review.publishedAt,
      reviewerInitials: review.reviewer.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase(),
      pet: bookingPet(detail?.booking),
      service: review.service,
      bookingId: detail ? String(detail.booking_id) : null,
    };
  });
  const ratingCounts = data.ratingCounts;

  return {
    sitter: {
      name: `${sitter.users.first_name} ${sitter.users.last_name}`.trim(),
      verified: sitter.is_verified,
    },
    totalReviews: data.totalReviews,
    averageRating: data.averageRating == null ? null : Number(Number(data.averageRating).toFixed(1)),
    ratingCounts,
    fiveStarShare: data.totalReviews ? Math.round((ratingCounts[0].count / data.totalReviews) * 100) : 0,
    recommendationPercent: data.recommendationPercent,
    recent: reviews.slice(0, 3),
    highlighted: reviews.find((review) => Number(review.rating) >= 4) ?? reviews[0] ?? null,
    reviews,
  };
}
