export const OWNER_REVIEW_CATEGORIES = Object.freeze([
  "PET_CARE_QUALITY", "COMMUNICATION", "RELIABILITY", "PROFESSIONALISM",
]);
export const SITTER_REVIEW_CATEGORIES = Object.freeze([
  "COMMUNICATION", "PET_INFO_ACCURACY", "COOPERATION", "PUNCTUALITY",
]);

export function validateReviewSubmission(input, direction) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Invalid review." };
  const overall = Number(input.overallRating);
  if (!Number.isInteger(overall) || overall < 1 || overall > 5) return { error: "Choose an overall rating from 1 to 5." };
  const categories = direction === "OWNER_TO_SITTER" ? OWNER_REVIEW_CATEGORIES : direction === "SITTER_TO_OWNER" ? SITTER_REVIEW_CATEGORIES : null;
  if (!categories) return { error: "Invalid review direction." };
  const categoryRatingsOptional = direction === "OWNER_TO_SITTER" && (input.ratings === undefined || (Array.isArray(input.ratings) && input.ratings.length === 0));
  const inputRatings = categoryRatingsOptional ? [] : input.ratings;
  if (!Array.isArray(inputRatings) || (!categoryRatingsOptional && inputRatings.length !== categories.length)) return { error: "Rate each review category." };
  const seen = new Set();
  const ratings = [];
  for (const item of inputRatings) {
    if (!item || !categories.includes(item.category) || seen.has(item.category)) return { error: "Invalid review category." };
    const score = Number(item.score);
    if (!Number.isInteger(score) || score < 1 || score > 5) return { error: "Each rating must be from 1 to 5." };
    seen.add(item.category);
    ratings.push({ category: item.category, score });
  }
  if (!categoryRatingsOptional && seen.size !== categories.length) return { error: "Rate each review category." };
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  if (comment.length > 2000) return { error: "Your review must be 2,000 characters or fewer." };
  let wouldRecommend = null;
  if (direction === "OWNER_TO_SITTER") {
    if (typeof input.wouldRecommend !== "boolean") return { error: "Choose whether you would recommend this sitter." };
    wouldRecommend = input.wouldRecommend;
  }
  return { value: { overall, ratings, comment: comment || null, wouldRecommend } };
}
