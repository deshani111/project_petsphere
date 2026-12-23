import { OwnerReviewForm } from "../../../../components/reviews/owner-review-form";

export default async function LeaveReviewPage({ searchParams }: { searchParams: Promise<{ bookingId?: string | string[] }> }) {
  const params = await searchParams;
  const bookingId = typeof params.bookingId === "string" ? params.bookingId : "";

  if (process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED === "false") return <main className="min-h-screen bg-[#fffafa] p-6 text-[#2d2526]"><h1 className="text-2xl font-bold">Reviews are temporarily unavailable</h1><p className="mt-2 text-sm text-[#786b6c]">Your existing booking information and reviews are retained.</p></main>;
  return <OwnerReviewForm bookingId={bookingId} />;
}
