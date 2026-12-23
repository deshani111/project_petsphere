"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck, X } from "lucide-react";
import styles from "./page.module.css";

const blank = { totalReviews: 0, matchedCount: 0, averageRating: null, statusCounts: {}, reportedCount: 0, page: 1, pageCount: 1, reviews: [], reviewTrends: [], moderationStats: [] };

export default function AdminReviewsPage() {
  const [data, setData] = useState(blank);
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState("");
  const [rating, setRating] = useState("all");
  const [status, setStatus] = useState("all");
  const [direction, setDirection] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [history, setHistory] = useState([]);
  const [action, setAction] = useState("HIDE");
  const [reason, setReason] = useState("");
  const [restrictionDays, setRestrictionDays] = useState("30");
  const [working, setWorking] = useState(false);
  const moderationDialog = useRef(null);

  useEffect(() => {
    if (!selected) return;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const returnFocus = document.activeElement;
    const dialog = moderationDialog.current;
    const focusable = () => [...(dialog?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])];
    focusable()[0]?.focus();
    function handleKeyDown(event) {
      if (event.key === "Escape") { event.preventDefault(); setSelected(null); return; }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); dialog?.focus(); return; }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => { document.removeEventListener("keydown", handleKeyDown); document.body.style.overflow = previousBodyOverflow; if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus(); };
  }, [selected]);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ search, rating, status, direction, sort, page: String(page) });
      const [reviewResponse, reportResponse] = await Promise.all([
        fetch(`/api/admin/reviews?${params}`, { cache: "no-store" }),
        fetch("/api/admin/reviews/reports?status=all", { cache: "no-store" }),
      ]);
      const [reviewBody, reportBody] = await Promise.all([reviewResponse.json(), reportResponse.json()]);
      if (!reviewResponse.ok) throw new Error(reviewBody.message || "Reviews could not be loaded.");
      if (!reportResponse.ok) throw new Error(reportBody.message || "Reports could not be loaded.");
      setData({ ...blank, ...reviewBody }); setReports(reportBody.filter((report) => ["OPEN", "UNDER_REVIEW"].includes(report.status)));
    } catch (loadError) { setError(loadError.message || "Reviews could not be loaded."); }
    finally { setLoading(false); }
  }, [search, rating, status, direction, sort, page]);

  useEffect(() => { Promise.resolve().then(load); }, [load]);

  async function moderate() {
    if (!selected || reason.trim().length < 3) return;
    setWorking(true); setError("");
    try {
      const response = await fetch(`/api/admin/reviews/${selected.id}/moderate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason, ...(action === "RESTRICT_REVIEWS" ? { restrictionDays: Number(restrictionDays) } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Moderation action failed.");
      setSelected(null); setReason(""); await load();
    } catch (requestError) { setError(requestError.message || "Moderation action failed."); }
    finally { setWorking(false); }
  }

  async function updateReport(reportId, nextStatus) {
    const reportReason = window.prompt("Enter a reason for this report action:");
    if (!reportReason?.trim()) return;
    setWorking(true);
    try {
      const response = await fetch(`/api/admin/reviews/reports/${reportId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: nextStatus, reason: reportReason }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.message || "Report could not be updated.");
      await load();
    } catch (requestError) { setError(requestError.message || "Report could not be updated."); }
    finally { setWorking(false); }
  }

  async function openModal(review) {
    setSelected(review); setSelectedDetails(null); setHistory([]); setReason(""); setAction(review.status === "HIDDEN" ? "RESTORE" : "HIDE");
    try {
      const [detailResponse, historyResponse] = await Promise.all([
        fetch(`/api/admin/reviews/${review.id}`, { cache: "no-store" }),
        fetch(`/api/admin/reviews/${review.id}/history`, { cache: "no-store" }),
      ]);
      const [detail, logs] = await Promise.all([detailResponse.json(), historyResponse.json()]);
      if (!detailResponse.ok) throw new Error(detail.message || "Review details could not be loaded.");
      if (!historyResponse.ok) throw new Error(logs.message || "Moderation history could not be loaded.");
      setSelectedDetails(detail); setHistory(logs);
    } catch (loadError) { setError(loadError.message || "Review details could not be loaded."); }
  }
  async function moderateResponse(response) {
    if (reason.trim().length < 3) return;
    setWorking(true); setError("");
    try {
      const responseResult = await fetch(`/api/admin/review-responses/${response.response_id}/moderate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      const result = await responseResult.json();
      if (!responseResult.ok) throw new Error(result.message || "Response moderation failed.");
      setReason(""); await openModal(selected); await load();
    } catch (requestError) { setError(requestError.message || "Response moderation failed."); }
    finally { setWorking(false); }
  }
  const statusCounts = data.statusCounts || {};
  if (process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED === "false") return <section className={styles.page}><h1>Reviews are temporarily unavailable</h1><p>Your existing reviews and moderation history are retained.</p></section>;

  return <section className={styles.page}>
    <header className={styles.pageHeading}><div><h1>Review management</h1><p>Monitor published reviews and resolve reports. Reviews publish automatically.</p></div><strong>{data.totalReviews.toLocaleString()} total reviews</strong></header>
    <section className={styles.overview} aria-label="Review overview">
      {[{ label: "Total reviews", value: data.totalReviews, icon: "✦" }, { label: "Published", value: statusCounts.PUBLISHED || 0, icon: "✓" }, { label: "Awaiting publication", value: statusCounts.PENDING || 0, icon: "◷", tone: styles.pendingTone }, { label: "Open reports", value: data.reportedCount || 0, icon: "⚑", tone: styles.activeTone }].map((item) => <article key={item.label} className={styles.statCard}><span className={`${styles.statIcon} ${item.tone || ""}`} aria-hidden="true">{item.icon}</span><div><span>{item.label}</span><strong>{item.value}</strong></div></article>)}
    </section>
    <section className={styles.insightsPanel} aria-label="Published review insights">
      <article className={styles.averageInsight}><span>Published sitter average</span><strong>{data.averageRating == null ? "?" : data.averageRating.toFixed(1)}<small> / 5</small></strong><p>{data.totalReviews} published {data.totalReviews === 1 ? "review" : "reviews"}</p></article>
      <article className={styles.directionInsight}><span className={styles.insightLabel}>Review direction</span><div><span>Owner <b>?</b> sitter <strong>{data.directionCounts?.OWNER_TO_SITTER || 0}</strong></span><span>Sitter <b>?</b> owner <strong>{data.directionCounts?.SITTER_TO_OWNER || 0}</strong></span></div></article>
      <article className={styles.distributionInsight}><span className={styles.insightLabel}>Rating distribution</span><div>{(data.ratingDistribution || []).map((row) => <div className={styles.distributionRow} key={row.rating}><span>{row.rating}<i aria-hidden="true">?</i></span><div><i style={{ width: `${data.totalReviews ? Math.round(row.count * 100 / data.totalReviews) : 0}%` }} /></div><strong>{row.count}</strong></div>)}</div></article>
    </section>
    <div className={styles.analyticsGrid}>
      <section className={styles.analyticsCard}><header className={styles.analyticsHeader}><div><h2>Published review trend</h2><p>Reviews published over the last 12 weeks</p></div><span>12 weeks</span></header>
        {data.reviewTrends?.length ? <div className={styles.trendChart} role="img" aria-label="Weekly review counts for the last 12 weeks">{data.reviewTrends.map((row) => <div className={styles.trendColumn} key={row.week} title={`${new Date(row.week).toLocaleDateString()}: ${row.count} reviews`}><strong>{row.count}</strong><div><i style={{ height: `${Math.max(6, Math.min(58, row.count * 9))}px` }} /></div><small>{new Date(row.week).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small></div>)}</div> : <div className={styles.analyticsEmpty}>No published reviews in this period.</div>}
      </section>
      <section className={styles.analyticsCard}><header className={styles.analyticsHeader}><div><h2>Moderation activity</h2><p>Actions recorded by the admin team</p></div></header>
        {data.moderationStats?.length ? <div className={styles.moderationList}>{data.moderationStats.map((item) => <div key={item.action}><span>{item.action.replaceAll("_", " ")}</span><strong>{item.count}</strong></div>)}</div> : <div className={styles.analyticsEmpty}><span aria-hidden="true">?</span><strong>No moderation actions</strong><p>Actions will appear here when a review is moderated.</p></div>}
      </section>
    </div>
    <form className={styles.toolbar} onSubmit={(event) => { event.preventDefault(); setPage(1); load(); }}>
      <label className={styles.searchField}><input aria-label="Search reviews" value={search} onChange={(event) => { setLoading(true); setError(""); setSearch(event.target.value); setPage(1); }} placeholder="Search review, booking, or user" /></label>
      <select aria-label="Review status" value={status} onChange={(event) => { setLoading(true); setError(""); setStatus(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="PENDING">Awaiting publication</option><option value="PUBLISHED">Published</option><option value="HIDDEN">Hidden</option><option value="REMOVED">Removed</option></select>
      <select aria-label="Review direction" value={direction} onChange={(event) => { setLoading(true); setError(""); setDirection(event.target.value); setPage(1); }}><option value="all">All directions</option><option value="OWNER_TO_SITTER">Owner to sitter</option><option value="SITTER_TO_OWNER">Sitter to owner</option></select>
      <select aria-label="Rating" value={rating} onChange={(event) => { setLoading(true); setError(""); setRating(event.target.value); setPage(1); }}><option value="all">All ratings</option>{[5, 4, 3, 2, 1].map((value) => <option value={value} key={value}>{value} stars</option>)}</select>
      <select aria-label="Sort reviews" value={sort} onChange={(event) => { setLoading(true); setError(""); setSort(event.target.value); }}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="rating_high">Highest rating</option><option value="rating_low">Lowest rating</option></select>
    </form>
    {error && <div className={styles.errorState} role="alert">{error}</div>}
    <article className={styles.tableCard}><div className={styles.tableWrap} tabIndex={0} aria-label="Review results table; scroll horizontally to see all columns"><table><thead><tr><th>Review</th><th>Booking</th><th>Reviewer → recipient</th><th>Direction</th><th>Rating</th><th>Submitted</th><th>Status</th><th>Reports</th><th>Moderation</th></tr></thead><tbody>
      {data.reviews.map((review) => <tr key={review.id}><td><strong className={styles.reviewReference}>{review.reviewId}</strong><p className={styles.reviewExcerpt}>{review.comment || "No written comment"}</p></td><td><strong>#{review.bookingId}</strong><small className={styles.cellSubtext}>{review.serviceType}</small></td><td><div className={styles.participantNames}><strong>{review.reviewerName}</strong><span aria-hidden="true">&rarr;</span><strong>{review.recipientName}</strong></div></td><td><span className={styles.directionBadge}>{review.direction === "OWNER_TO_SITTER" ? <>Owner &rarr; sitter</> : <>Sitter &rarr; owner</>}</span></td><td><span className={styles.ratingBadge}>&#9733; {review.rating}/5</span></td><td><time className={styles.submittedDate}>{new Date(review.createdAt).toLocaleString()}</time></td><td><span className={`${styles.statusBadge} ${styles["status" + review.status] || ""}`}>{review.status.replaceAll("_", " ")}</span></td><td><span className={styles.reportBadge}>{review.reportCount}</span></td><td><button type="button" className={styles.searchButton} onClick={() => openModal(review)}>{review.status === "PENDING" ? "View" : "Moderate"}</button></td></tr>)}
    </tbody></table>{!loading && !data.reviews.length && <div className={styles.emptyState}><strong>No reviews found</strong><span>Change the search or filters.</span></div>}{loading && <div className={styles.loadingState}>Loading reviews…</div>}</div>
      <footer className={styles.pagination}><span>{data.matchedCount} matching reviews · Page {data.page} of {data.pageCount}</span><div><button type="button" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</button><button type="button" disabled={page >= data.pageCount || loading} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</button></div></footer>
    </article>
    <section className={styles.tableCard}><header className={styles.reportsHeading}><div><h2>Open review reports</h2><p>Reports do not hide reviews automatically.</p></div><span>{reports.length} open</span></header>{reports.length ? reports.map((report) => <article key={report.report_id} className={styles.reportRow}><div><strong>Report #{report.report_id} ? Review #{report.review_id}</strong><p>{report.reason.replaceAll("_", " ")} ? {report.status.replaceAll("_", " ")}</p><p className={styles.reportDetails}>{report.details || report.review.comment || "No additional details provided."}</p></div><div className={styles.reportActions}><button className={styles.filterButton} disabled={working} onClick={() => updateReport(report.report_id, "UNDER_REVIEW")}>Investigate</button><button className={styles.searchButton} disabled={working} onClick={() => updateReport(report.report_id, "RESOLVED")}>Resolve</button><button className={styles.filterButton} disabled={working} onClick={() => updateReport(report.report_id, "DISMISSED")}>Dismiss</button></div></article>) : <div className={styles.reportsEmpty}><span aria-hidden="true">?</span><div><strong>No open reports</strong><p>New reports will appear here for review.</p></div></div>}</section>
    {selected && createPortal(<div className={styles.modalBackdrop}><section ref={moderationDialog} className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="moderate-title" tabIndex={-1}><header className={styles.modalHeader}><span className={styles.modalIcon}><ShieldCheck size={19} aria-hidden="true" /></span><div><span>REVIEW MODERATION</span><h2 id="moderate-title">{selected.reviewId}</h2></div><button type="button" className={styles.modalClose} aria-label="Close moderation details" onClick={() => setSelected(null)}><X size={18} aria-hidden="true" /></button></header><div className={styles.reviewContext}><span className={styles.statusBadge}>{selected.status.replaceAll("_", " ")}</span><span>Booking #{selected.bookingId}</span><span>{selected.reviewerName} &rarr; {selected.recipientName}</span><strong>&#9733; {selected.rating}/5</strong></div>
      {selectedDetails ? <section className={styles.reviewDetails}><div><strong>Booking service</strong><span>{selectedDetails.booking?.booking_services?.map((item) => item.service_name).filter(Boolean).join(", ") || selectedDetails.booking?.service_type?.name || selected.serviceType}</span></div><div><strong>Booking status</strong><span>{selectedDetails.booking?.status || "Not available"}</span></div><div><strong>Completed</strong><span>{selectedDetails.booking?.completed_at ? new Date(selectedDetails.booking.completed_at).toLocaleString() : "Date unavailable"}</span></div><div><strong>Reviewer</strong><span>{selectedDetails.reviewer?.email || selected.reviewerName}</span></div><div><strong>Recipient</strong><span>{selectedDetails.recipient?.email || selected.recipientName}</span></div>{(selectedDetails.ratings || []).length > 0 && <div className={styles.categoryRatings}>{selectedDetails.ratings.map((item) => <span key={item.category}>{item.category.replaceAll("_", " ")} <b>{item.score}/5</b></span>)}</div>}</section> : <div className={styles.detailsLoading}>Loading review details?</div>}
      <blockquote className={styles.reviewQuote}>{selectedDetails?.comment || selected.comment || "No written comment"}</blockquote>
      {selectedDetails?.response && <section className={styles.responsePanel}><strong>Response · {selectedDetails.response.status}</strong><p className="my-2 whitespace-pre-wrap text-sm">{selectedDetails.response.content}</p><label className="block text-sm">Response action<select className="mt-1 w-full rounded-lg border p-2" value={action} onChange={(event) => setAction(event.target.value)}><option value="HIDE">Hide response</option><option value="RESTORE">Restore response</option><option value="REMOVE">Remove response</option></select></label><label className="mt-2 block text-sm">Required reason<textarea value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded-lg border p-2" rows={2} /></label><button className="mt-2" disabled={working || reason.trim().length < 3} onClick={() => moderateResponse(selectedDetails.response)}>Moderate response</button></section>}
      {!!selectedDetails?.reports?.length && <div className={styles.detailReports}><strong>Reports</strong>{selectedDetails.reports.map((report) => <p className="border-t py-2 text-sm" key={report.report_id}>#{report.report_id} · {report.target} · {report.reason} · {report.status}{report.details ? ` — ${report.details}` : ""}</p>)}</div>}
      <section className={styles.historyPanel}><h3>Moderation history</h3>{history.length ? history.map((entry) => <p className="border-t py-2 text-xs" key={entry.log_id}>{new Date(entry.created_at).toLocaleString()} · {entry.action} · {entry.administrator?.first_name} {entry.administrator?.last_name} · {entry.reason}</p>) : <p className="text-sm text-[#786b6c]">No moderation actions recorded.</p>}</section>
      <div className={styles.actionPanel}>
      {selected.status !== "PENDING" && <><label className="block text-sm font-semibold">Action<select className="mt-1 w-full rounded-lg border p-2" value={action} onChange={(event) => setAction(event.target.value)}>{selected.status === "HIDDEN" ? <option value="RESTORE">Restore review</option> : <><option value="HIDE">Temporarily hide</option><option value="REMOVE">Remove for policy violation</option><option value="WARN_USER">Warn reviewer</option><option value="RESTRICT_REVIEWS">Restrict reviewer</option></>}</select></label>{action === "RESTRICT_REVIEWS" && <label className="mt-3 block text-sm">Restriction days<input type="number" min="1" max="90" value={restrictionDays} onChange={(event) => setRestrictionDays(event.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>}<label className="mt-3 block text-sm font-semibold">Required reason<textarea value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded-lg border p-2" rows={3} /></label><button className="mt-3" disabled={working || reason.trim().length < 3} onClick={moderate}>{working ? "Saving…" : "Record moderation action"}</button></>}
      </div>
      {selected.status === "PENDING" && <p className="text-sm text-[#786b6c]">This review is awaiting automatic publication. Admins cannot approve, reject, or delay publication.</p>}
      <footer className={styles.modalFooter}><span>Moderation actions are recorded in the review history.</span></footer></section></div>, document.body)}
  </section>;
}
