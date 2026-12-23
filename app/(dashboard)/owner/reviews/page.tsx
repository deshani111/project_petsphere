"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Clock3, MessageCircle, Pencil, Star } from "lucide-react";
import { SkeletonCard } from "../../../../components/shared/skeleton";
import { ReviewActions } from "../../../../components/reviews/review-actions";
import { OwnerReviewForm } from "../../../../components/reviews/owner-review-form";
import styles from "./reviews.module.css";

type ReviewRow = {
  id: string;
  bookingId: string;
  status: string;
  own: boolean;
  direction: string;
  overallRating: number | null;
  comment: string | null;
  submittedAt: string;
  publishedAt: string | null;
  service: string;
  reviewerName: string | null;
  recipientName: string | null;
  response: { response_id: string; content: string; status: string } | null;
};

type Awaiting = {
  bookingId: string;
  deadline: string;
  completedAt: string;
  service: string;
  counterpartyName: string;
};

const filters = ["All reviews", "Written", "Received"] as const;
const enabled = process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED !== "false";
const dateFormatter = new Intl.DateTimeFormat("en-LK", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Colombo",
});

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : dateFormatter.format(date);
}

function ReviewAvatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return <span className={styles.avatar} aria-hidden="true">{initials || <MessageCircle size={18} />}</span>;
}

function RatingStars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className={styles.rating}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star key={value} size={15} fill={value <= rating ? "currentColor" : "none"} />
      ))}
      <strong>{rating}/5</strong>
    </span>
  );
}

function ReviewEntry({ review }: { review: ReviewRow }) {
  const name = (review.own ? review.recipientName : review.reviewerName) || "Sitter";
  const status = review.status === "PENDING"
    ? "Private · awaiting publication"
    : review.status.charAt(0) + review.status.slice(1).toLowerCase();

  return (
    <article className={styles.review}>
      <div className={styles.entryHead}>
        <div className={styles.identity}>
          <ReviewAvatar name={name} />
          <div>
            <h3>{review.own ? "To" : "From"} {name}</h3>
            <p>{review.service} · Booking #{review.bookingId}</p>
          </div>
        </div>
        <div className={styles.entryStatus}>
          <span className={styles.badge} data-status={review.status}>{status}</span>
          <time dateTime={review.submittedAt}>{formatDate(review.submittedAt)}</time>
        </div>
      </div>
      {review.overallRating != null && <RatingStars rating={review.overallRating} />}
      {review.comment && (review.own || review.status === "PUBLISHED") && (
        <p className={styles.comment}>{review.comment}</p>
      )}
      {(!review.own || review.response) && (
        <ReviewActions role="owner" reviewId={review.id} own={review.own} response={review.response} />
      )}
    </article>
  );
}

type ReviewData = { reviews: ReviewRow[]; awaiting: Awaiting[] };

export default function OwnerReviewsPage() {
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState("");
  const [request, setRequest] = useState(0);
  const [filter, setFilter] = useState<(typeof filters)[number]>("All reviews");
  const [selectedBooking, setSelectedBooking] = useState<Awaiting | null>(null);
  const bookingDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch("/api/owner/reviews", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Reviews could not be loaded.");
        if (!controller.signal.aborted) setData({ reviews: body.reviews || [], awaiting: body.awaiting || [] });
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Reviews could not be loaded.");
      });
    return () => controller.abort();
  }, [request]);

  useEffect(() => {
    if (selectedBooking && !bookingDialog.current?.open) bookingDialog.current?.showModal();
  }, [selectedBooking]);

  function reload() {
    setError("");
    setRequest((current) => current + 1);
  }

  const reviews = data?.reviews ?? [];
  const awaiting = data?.awaiting ?? [];
  const written = reviews.filter((review) => review.own);
  const received = reviews.filter((review) => !review.own);
  const visible = filter === "Written" ? written : filter === "Received" ? received : reviews;

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <h1>Reviews</h1>
        {!enabled ? (
          <section className={styles.empty}>
            <h2>Reviews are temporarily unavailable</h2>
          </section>
        ) : (
          <>
            {error && (
              <div role="alert" className={styles.error}>
                <p>{error}</p>
                <button type="button" onClick={reload} className={styles.secondary}>Try again</button>
              </div>
            )}
            <section className={styles.summary} aria-label="Review summary">
              {[
                { label: "To review", value: awaiting.length, icon: Star, tone: styles.rose },
                { label: "Written", value: written.length, icon: Pencil, tone: styles.mint },
                { label: "Received", value: received.length, icon: MessageCircle, tone: styles.lilac },
              ].map(({ label, value, icon: Icon, tone }) => (
                <div key={label}>
                  <span className={tone}><Icon size={22} /></span>
                  <div>{label}<strong>{data ? value : "—"}</strong></div>
                </div>
              ))}
            </section>

            {!data && !error && (
              <div className={styles.columns} role="status" aria-label="Loading reviews">
                <SkeletonCard image={false} /><SkeletonCard image={false} />
              </div>
            )}

            {data && (
              <div className={styles.columns}>
                <section className={styles.panel} aria-labelledby="bookings-to-review">
                  <div className={styles.panelHead}><h2 id="bookings-to-review">Bookings to review</h2></div>
                  {awaiting.length ? awaiting.map((item) => (
                    <article key={item.bookingId} className={styles.pending}>
                      <div className={styles.identity}>
                        <ReviewAvatar name={item.counterpartyName} />
                        <div>
                          <h3>{item.counterpartyName}</h3>
                          <p>{item.service} · Booking #{item.bookingId}</p>
                        </div>
                      </div>
                      <div className={styles.dates}>
                        <span><CalendarDays size={15} /> Completed {formatDate(item.completedAt)}</span>
                        <span><Clock3 size={15} /> Due {formatDate(item.deadline)}</span>
                      </div>
                      <button type="button" className={styles.primary} onClick={() => setSelectedBooking(item)}>
                        <Pencil size={16} /> Write a review
                      </button>
                    </article>
                  )) : (
                    <div className={styles.empty}>
                      <span className={styles.mint}><Check size={23} /></span>
                      <h3>You’re all caught up</h3>
                      <p>Completed bookings appear here while their review window is open.</p>
                    </div>
                  )}
                </section>

                <section className={styles.panel} aria-labelledby="review-history">
                  <div className={styles.panelHead}>
                    <h2 id="review-history">Review history</h2>
                    <div className={styles.filters} role="group" aria-label="Filter review history">
                      {filters.map((option) => (
                        <button key={option} type="button" aria-pressed={filter === option}
                          onClick={() => setFilter(option)}>{option}</button>
                      ))}
                    </div>
                  </div>
                  {visible.length ? visible.map((review) => <ReviewEntry key={review.id} review={review} />) : (
                    <div className={styles.empty} role="status">
                      <span className={styles.lilac}><MessageCircle size={22} /></span>
                      <h3>{filter === "All reviews" ? "No reviews yet" : `No ${filter.toLowerCase()} reviews`}</h3>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </div>

      <dialog ref={bookingDialog} onClose={() => setSelectedBooking(null)} aria-label="Write a booking review" className={styles.dialog}>
        {selectedBooking && (
          <OwnerReviewForm key={selectedBooking.bookingId} bookingId={selectedBooking.bookingId} embedded
            onClose={() => bookingDialog.current?.close()} onSubmitted={reload} />
        )}
      </dialog>
    </main>
  );
}
