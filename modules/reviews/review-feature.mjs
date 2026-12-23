export function isReviewSystemEnabled(value = process.env.REVIEW_SYSTEM_ENABLED) {
  return value !== "false" && value !== "0";
}

export function reviewSystemUnavailable() {
  return Response.json(
    { message: "Review features are temporarily unavailable." },
    { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" } },
  );
}
