"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Eligibility = {
  booking: { id: string; service: string; completedAt: string; deadline: string | null; counterpartyName: string };
  eligible: boolean;
  canEdit: boolean;
  ownReview: null | { id: string; status: string; overallRating: number; wouldRecommend: boolean | null; comment: string; ratings: Array<{ category: string; score: number }>; publishedAt: string | null };
};

function Rating({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  return <fieldset className="flex flex-wrap items-center justify-between gap-2 border-0 p-0">
    <legend className="text-sm font-medium text-[#392e2f]">{label}</legend>
    <div className="flex gap-2" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((score) => <button key={score} ref={(element) => { buttons.current[score - 1] = element; }} type="button" role="radio" aria-checked={value === score} aria-label={`${score} out of 5 stars`} tabIndex={value === score || (value === 0 && score === 1) ? 0 : -1}
        onKeyDown={(event) => { const next = event.key === "ArrowRight" || event.key === "ArrowUp" ? Math.min(5, score + 1) : event.key === "ArrowLeft" || event.key === "ArrowDown" ? Math.max(1, score - 1) : event.key === "Home" ? 1 : event.key === "End" ? 5 : null; if (next !== null) { event.preventDefault(); onChange(next); buttons.current[next - 1]?.focus(); } }}
        onClick={() => onChange(score)} style={{ fontSize: "42px", lineHeight: 1 }} className="flex h-12 w-12 items-center justify-center rounded text-[#a13d3f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a13d3f]">{score <= value ? "★" : "☆"}</button>)}
    </div>
  </fieldset>;
}

export function OwnerReviewForm({ bookingId, embedded = false, onClose, onSubmitted }: { bookingId: string; embedded?: boolean; onClose?: () => void; onSubmitted?: () => void }) {
  const [data, setData] = useState<Eligibility | null>(null);
  const [overall, setOverall] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(Boolean(bookingId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    if (!bookingId) {
      return () => { active = false; };
    }
    fetch(`/api/owner/reviews?bookingId=${encodeURIComponent(bookingId)}`, { cache: "no-store" })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.message || "Review eligibility could not be loaded."); return body as Eligibility; })
      .then((body) => {
        if (!active) return;
        setData(body);
        if (body.ownReview) {
          setOverall(body.ownReview.overallRating);
          setComment(body.ownReview.comment);
        }
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Review eligibility could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookingId]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setError(""); setSuccess(""); setSaving(true);
    const payload = { bookingId, overallRating: overall, ratings: [], wouldRecommend: overall >= 4, comment };
    try {
      const response = await fetch(data.ownReview ? `/api/owner/reviews/${data.ownReview.id}` : "/api/owner/reviews", {
        method: data.ownReview ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "Review could not be saved.");
      setSuccess(body.publishedTogether ? "Both booking reviews are now published." : body.review?.status === "PUBLISHED" ? "Your review is now published." : "Your review was saved.");
      onSubmitted?.();
      const refreshed = await fetch(`/api/owner/reviews?bookingId=${encodeURIComponent(bookingId)}`, { cache: "no-store" });
      if (refreshed.ok) setData(await refreshed.json());
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Review could not be saved."); }
    finally { setSaving(false); }
  }

  const canEdit = Boolean(data?.eligible && (!data.ownReview || data.canEdit));
  const content = <section className={`rounded-2xl border border-[#efdfdc] bg-white p-5 shadow-sm sm:p-8 ${embedded ? "" : "mt-5"}`}>
    <div className="flex items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">{data ? `How was your experience with ${data.booking.counterpartyName}?` : "Review your booking"}</h1></div>{embedded && onClose && <button type="button" aria-label="Close review form" onClick={onClose} className="shrink-0 rounded-lg border border-[#ead7d5] bg-white px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a13d3f]">Close</button>}</div>
    {data && <p className="mt-2 text-sm text-[#746769]">{data.booking.service} · Booking #{data.booking.id} · Completed {new Date(data.booking.completedAt).toLocaleDateString()}</p>}
    {data?.booking.deadline && <p className="mt-4 rounded-xl bg-[#fff6ee] p-3 text-sm text-[#76552a]">Submit by {new Date(data.booking.deadline).toLocaleString()}. Your review will be published as soon as you submit it.</p>}
    {loading && <p className="mt-6" role="status">Loading booking details…</p>}
    {!loading && !bookingId && <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">Choose a completed booking to review.</p>}
    {!loading && error && <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
    {success && <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm text-green-800" role="status">{success}</p>}
    {!loading && data?.ownReview?.status === "PUBLISHED" && <p className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-900">Your review was published on {data.ownReview.publishedAt ? new Date(data.ownReview.publishedAt).toLocaleString() : "the scheduled date"}. Published reviews cannot be edited.</p>}
    {!loading && data && !canEdit && !data.ownReview && <p className="mt-5 rounded-xl bg-[#f8f4f3] p-4 text-sm text-[#65585a]">This booking is not eligible for a new review. The seven-day review period may have ended.</p>}
    {!loading && canEdit && <form onSubmit={submit} className="mt-7 space-y-5">
      <Rating label="Overall experience" value={overall} onChange={setOverall} />
      <div><label className="block text-sm font-medium" htmlFor={`review-comment-${bookingId}`}>Written review <span className="font-normal text-[#877a7b]">(optional)</span></label><textarea id={`review-comment-${bookingId}`} maxLength={2000} rows={5} value={comment} onChange={(event) => setComment(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ead7d5] p-3 text-sm outline-none focus:border-[#a13d3f]" placeholder="Share details about the care your pet received." /><p className="mt-1 text-right text-xs text-[#877a7b]">{comment.length} / 2,000</p></div>
      <button disabled={saving} className="min-h-11 rounded-xl bg-[#a13d3f] px-6 text-sm font-bold text-white disabled:opacity-60">{saving ? "Saving…" : data?.ownReview ? "Save changes" : "Submit review"}</button>
    </form>}
  </section>;

  if (embedded) return content;
  return <main className="min-h-[calc(100vh-60px)] bg-[#fffafa] px-4 py-8 text-[#2d2526] sm:px-8"><div className="mx-auto max-w-2xl"><Link href={data?.booking.id ? `/owner/bookings/${data.booking.id}` : "/owner/bookings"} className="inline-flex min-h-10 items-center rounded-xl border border-[#ead7d5] bg-white px-4 text-sm font-semibold text-[#8e3438]">← Booking details</Link>{content}</div></main>;
}
