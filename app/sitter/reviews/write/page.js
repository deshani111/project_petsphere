"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const categories = [
  ["COMMUNICATION", "Communication"],
  ["PET_INFO_ACCURACY", "Pet information accuracy"],
  ["COOPERATION", "Cooperation"],
  ["PUNCTUALITY", "Punctuality"],
];

export default function SitterWriteReviewPage() {
  const search = useSearchParams();
  const bookingId = search.get("bookingId") || "";
  const [eligibility, setEligibility] = useState(null);
  const [rating, setRating] = useState(5);
  const ratingButtons = useRef([]);
  const [ratings, setRatings] = useState(Object.fromEntries(categories.map(([key]) => [key, 5])));
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!bookingId) { Promise.resolve().then(() => { setError("Choose an eligible completed booking."); setLoading(false); }); return; }
    let active = true;
    fetch(`/api/sitter/reviews?bookingId=${encodeURIComponent(bookingId)}`, { cache: "no-store" })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.message || "Review details could not be loaded."); return body; })
      .then((body) => { if (active) { setEligibility(body); if (body.ownReview) { setRating(body.ownReview.overallRating); setComment(body.ownReview.comment || ""); setRatings(Object.fromEntries(body.ownReview.ratings.map((item) => [item.category, item.score]))); } } })
      .catch((reason) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookingId]);

  async function submit(event) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const editing = Boolean(eligibility?.ownReview);
      const response = await fetch(editing ? `/api/sitter/reviews/${eligibility.ownReview.id}` : "/api/sitter/reviews", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, overallRating: rating, ratings: categories.map(([category]) => ({ category, score: ratings[category] })), comment }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "Review could not be saved.");
      setMessage(body.publishedTogether ? "Both reviews are now published." : "Your review is saved privately until the automatic publication rule is met.");
      const refreshed = await fetch(`/api/sitter/reviews?bookingId=${encodeURIComponent(bookingId)}`, { cache: "no-store" });
      if (refreshed.ok) setEligibility(await refreshed.json());
    } catch (reason) { setError(reason.message || "Review could not be saved."); }
    finally { setSaving(false); }
  }

  const editable = eligibility?.eligible && (eligibility.canEdit || !eligibility.ownReview);
  if (process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED === "false") return <main className="p-6"><h1 className="text-2xl font-bold">Reviews are temporarily unavailable</h1><p className="mt-2">Your existing reviews are retained.</p></main>;
  return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
    <Link href="/sitter/reviews" className="inline-flex rounded-lg border border-[#ead8d5] bg-white px-4 py-2 text-sm font-semibold text-[#a63e40]">← Back to reviews</Link>
    <header><p className="text-xs font-bold uppercase tracking-[.16em] text-[#a63e40]">Sitter review</p><h1 className="mt-1 text-3xl font-bold text-[#241c1d]">Review this booking</h1><p className="mt-2 text-sm text-[#6f6263]">Your review remains private until both participants submit or the seven-day period ends.</p></header>
    {loading ? <div className="rounded-2xl border bg-white p-6">Loading booking…</div> : error && !eligibility ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p> : eligibility && <section className="rounded-2xl border border-[#efdfdc] bg-white p-5 sm:p-7">
      <p className="font-semibold">{eligibility.booking.service} · {eligibility.booking.counterpartyName}</p><p className="mt-1 text-sm text-[#6f6263]">Review deadline: {new Date(eligibility.booking.deadline).toLocaleString()}</p>
      {!editable ? <p className="mt-5 rounded-lg bg-[#fff7f5] p-4">{eligibility.ownReview?.status === "PUBLISHED" ? "This review is published and can no longer be edited." : "The review period has ended or this booking is not eligible."}</p> : <form onSubmit={submit} className="mt-6 space-y-5">
        <fieldset><legend className="font-semibold">Overall rating</legend><div className="mt-2 flex gap-2" role="radiogroup" aria-label="Overall rating">{[1, 2, 3, 4, 5].map((value) => <button type="button" role="radio" key={value} ref={(element) => { ratingButtons.current[value - 1] = element; }} aria-checked={rating === value} tabIndex={rating === value ? 0 : -1} aria-label={`${value} stars`} onKeyDown={(event) => { const next = event.key === "ArrowRight" || event.key === "ArrowUp" ? Math.min(5, value + 1) : event.key === "ArrowLeft" || event.key === "ArrowDown" ? Math.max(1, value - 1) : event.key === "Home" ? 1 : event.key === "End" ? 5 : null; if (next !== null) { event.preventDefault(); setRating(next); ratingButtons.current[next - 1]?.focus(); } }} onClick={() => setRating(value)} className={`rounded-lg border px-4 py-2 ${rating === value ? "border-[#a63d40] bg-[#a63d40] text-white" : "border-[#ead8d5]"}`}>{value} ?</button>)}</div></fieldset>
        {categories.map(([key, label]) => <label key={key} className="block font-semibold">{label}<select className="mt-1 block w-full rounded-lg border border-[#ead8d5] p-3" value={ratings[key]} onChange={(event) => setRatings((current) => ({ ...current, [key]: Number(event.target.value) }))}>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} {value === 1 ? "star" : "stars"}</option>)}</select></label>)}
        <label className="block font-semibold">Comment <span className="font-normal text-[#75696a]">(optional)</span><textarea className="mt-1 block w-full rounded-lg border border-[#ead8d5] p-3" rows={5} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{message && <p role="status" className="text-sm text-green-800">{message}</p>}
        <button disabled={saving} className="rounded-lg bg-[#a63e40] px-5 py-3 font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : eligibility.ownReview ? "Save changes" : "Submit review"}</button>
      </form>}
    </section>}
  </main>;
}
