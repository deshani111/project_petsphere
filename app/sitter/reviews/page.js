"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Filter, Search, ShieldCheck, Star } from "lucide-react";
import styles from "./page.module.css";
import { SkeletonPage } from "../../../components/shared/skeleton";
import { ReviewActions } from "../../../components/reviews/review-actions";

const fallback = {
  sitter: { name: "Your reviews", verified: false },
  averageRating: null,
  totalReviews: 0,
  fiveStarShare: 0,
  ratingCounts: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: 0 })),
  reviews: [],
};

function formatDate(value) {
  return new Date(value).toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric"});
}

function Stars({ rating }) {
  return <span className={styles.stars} role="img" aria-label={rating + " out of 5 stars"}>
    {[0, 1, 2, 3, 4].map(index => (
      <span key={index}>
        <Star size={16} fill="currentColor" />
        <Star size={16} fill="currentColor" style={{ width: "16px", clipPath: "inset(0 " + Math.min(100, Math.max(0, (index + 1 - rating) * 100)) + "% 0 0)" }} />
      </span>
    ))}
  </span>;
}

export default function SitterReviewsPage() {
  const [data, setData] = useState(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [ratingFilter, setRatingFilter] = useState("all");

  useEffect(() => {
    let mounted = true;
    fetch("/api/sitter/reviews")
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || body.message || "Unable to load reviews.");
        return body;
      })
      .then((body) => { if (mounted) setData({ ...fallback, ...body }); })
      .catch((reason) => { if (mounted) setError(reason.message || "Unable to load reviews."); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const filteredReviews = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (data.reviews || []).filter((review) => {
      const text = [review.reviewer, review.pet?.name, review.service, review.comment].filter(Boolean).join(" ").toLowerCase();
      return (!term || text.includes(term)) && (ratingFilter === "all" || Number(review.rating) === Number(ratingFilter));
    });
  }, [data.reviews, query, ratingFilter]);

  if (loading) return <SkeletonPage variant="table" />;
  if (process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED === "false") return <main className="p-6 text-[#2d2526]"><h1 className="text-2xl font-bold">Reviews are temporarily unavailable</h1><p className="mt-2 text-sm">Your existing reviews are retained.</p></main>;
  if (error) return <div className={styles.page}><div className={styles.content}>
    <Link href="/sitter" className={styles.back} aria-label="Back to dashboard"><ArrowLeft size={16} /></Link>
    <section className={styles.errorState} aria-labelledby="reviews-error-title"><h1 id="reviews-error-title">Reviews are unavailable</h1><p role="alert">{error}</p><div className={styles.errorActions}><button type="button" onClick={() => window.location.reload()}>Try again</button><Link href="/login">Sign in</Link></div></section>
  </div></div>;

  return <div className={styles.page}>
    <div className={styles.content}>
      <h1>Review center</h1>
      {data.totalReviews === 0 ? (
        <section className={styles.welcome}>
          <h2>No client reviews yet</h2>
          <p>Once pet owners publish feedback on completed bookings, their ratings and comments will appear here.</p>
          <Link href="/sitter/bookings">View bookings</Link>
        </section>
      ) : (
        <div className={styles.layout}>
          <aside className={styles.summary} aria-label="Review summary">
            <div className={styles.score}>
              <h2>Overall rating</h2>
              <strong>{data.averageRating?.toFixed(1) ?? "—"} <small>/ 5</small></strong>
              {data.averageRating != null && <Stars rating={data.averageRating} />}
              <p>Based on {data.totalReviews} {data.totalReviews === 1 ? "review" : "reviews"}</p>
            </div>
            <div className={styles.breakdown}>
              <h3>Rating breakdown</h3>
              {data.ratingCounts.map(({rating, count}) => (
                <div className={styles.bar} key={rating}>
                  <span>{rating} <Star size={13} fill="currentColor" aria-label="stars" /></span>
                  <div><i style={{width: (count / data.totalReviews * 100) + "%"}} /></div>
                  <span>{count}</span>
                </div>
              ))}
            </div>
            <dl className={styles.metrics}>
              <div><dt>Five-star reviews</dt><dd>{data.fiveStarShare}%</dd></div>
              {data.recommendationPercent != null && <div><dt>Would recommend</dt><dd>{data.recommendationPercent}%</dd></div>}
            </dl>
          </aside>
          <section id="received-reviews" className={styles.panel} aria-labelledby="received-title">
            <div className={styles.panelHead}>
              <h2 id="received-title">Client reviews <span aria-live="polite">{filteredReviews.length}</span></h2>
              {!!data.reviews?.length && <div className={styles.filters}>
                <label className={styles.searchBox}><Search size={16} /><input type="search" aria-label="Search reviews" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search owner, pet, or service" /></label>
                <label className={styles.selectBox}><Filter size={16} /><select aria-label="Filter reviews by rating" value={ratingFilter} onChange={(event) => setRatingFilter(event.target.value)}><option value="all">All ratings</option>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} {value === 1 ? "star" : "stars"}</option>)}</select></label>
              </div>}
            </div>
            {data.totalReviews > data.reviews.length && <p className={styles.resultNote}>Showing the latest {data.reviews.length} of {data.totalReviews} reviews. Search and filters apply to those shown.</p>}
            {filteredReviews.length ? <div className={styles.reviewList}>{filteredReviews.map((review) => <article className={styles.reviewCard} key={review.id}>
              <div className={styles.reviewTop}>
                <div className={styles.avatar} aria-hidden="true">{review.reviewerInitials}</div>
                <div className={styles.reviewIdentity}><strong>{review.reviewer}</strong><small>{review.pet?.name ? `${review.pet.name} · ` : ""}{review.service}</small></div>
                <Stars rating={review.rating} />
              </div>
              <blockquote><p>{review.comment || "No written comment was included with this rating."}</p></blockquote>
              <div className={styles.reviewFoot}><time dateTime={review.reviewDate}>{formatDate(review.reviewDate)}</time>{review.bookingId && <Link href={`/sitter/bookings/${review.bookingId}`}>View booking #{review.bookingId}</Link>}</div>
              <ReviewActions role="sitter" reviewId={String(review.id)} own={false} response={review.response || null} />
            </article>)}</div> : <div className={styles.emptyState}><ShieldCheck size={19} /><div><strong>{data.reviews?.length ? "No reviews match your filters" : "No client reviews yet"}</strong><p>{data.reviews?.length ? "Try a different search or rating." : "Reviews from pet owners will appear here once they are published."}</p>{!!data.reviews.length && <button onClick={() => { setQuery(""); setRatingFilter("all"); }}>Clear filters</button>}</div></div>}
          </section>
        </div>
      )}
    </div>
  </div>;
}
