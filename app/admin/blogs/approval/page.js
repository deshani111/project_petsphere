"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, X } from "lucide-react";
import AdminSelect from "../../components/admin-select";
import styles from "./page.module.css";

export default function ArticleApprovalPage() {
  const [articles, setArticles] = useState([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/blogs/approvals", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Articles could not be loaded.");
        setArticles(Array.isArray(data.blogs) ? data.blogs : []);
      })
      .catch((cause) => { if (cause.name !== "AbortError") setError(cause.message || "Articles could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!review) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !busy) setReview(null);
      if (event.key !== "Tab") return;
      const controls = [...document.querySelectorAll('[data-article-review] a[href], [data-article-review] button:not(:disabled)')];
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus();
    };
  }, [review, busy]);

  const visible = useMemo(() => articles
    .filter((article) => !search || [article.title, article.author, article.category, article.excerpt]
      .some((value) => String(value || "").toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : sort === "oldest"
      ? new Date(a.createdAt) - new Date(b.createdAt) : new Date(b.createdAt) - new Date(a.createdAt)), [articles, search, sort]);

  async function decide(status) {
    if (!review || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/admin/blogs/approvals/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: status === "approved" ? "approve" : "reject" }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409 || response.status === 404) {
          setArticles((current) => current.filter((article) => article.id !== review.id));
          setReview(null);
        }
        throw new Error(data.message || "Article decision could not be saved.");
      }
      setArticles((current) => current.filter((article) => article.id !== review.id));
      setSuccess(`“${review.title}” ${status === "approved" ? "approved" : "rejected"}.`);
      setReview(null);
    } catch (cause) {
      setError(cause.message || "Article decision could not be saved.");
    } finally { setBusy(false); }
  }

  return <section className={styles.page} aria-labelledby="approval-title">
    <header className={styles.hero}>
      <div className={styles.heroTitle}>
        <Link className={styles.back} href="/admin/blogs" aria-label="Back to Blog Management" title="Back to Blog Management"><ArrowLeft size={18} aria-hidden="true" /></Link>
        <h1 id="approval-title">Article approval</h1>
      </div>
      <span className={styles.queueBadge}>{articles.length} in the queue</span>
    </header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {success && <p className={styles.success} role="status">{success}</p>}
    <form className={styles.toolbar} role="search" onSubmit={(event) => { event.preventDefault(); setSearch(draft.trim()); }}>
      <input aria-label="Search articles by title, author, or category" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Search" />
      <button type="submit" className={styles.searchButton}>Search</button>
      <AdminSelect value={sort} onValueChange={setSort} ariaLabel="Sort articles" variant="reference" options={[{ value: "newest", label: "SORT BY" }, { value: "oldest", label: "Oldest first" }, { value: "title", label: "Title" }]} />
    </form>
    <article className={styles.card} aria-labelledby="articles-title">
      <div className={styles.cardHeading}><div><h2 id="articles-title">Articles awaiting approval</h2><span>{visible.length} {visible.length === 1 ? "article" : "articles"}</span></div></div>
      <div className={styles.tableWrap}><table><thead><tr><th scope="col">Article</th><th scope="col">Author</th><th scope="col">Category</th><th scope="col">Submitted</th><th scope="col">Actions</th></tr></thead>
        <tbody>{visible.map((article) => <tr key={article.id}>
          <td data-label="Article"><div className={styles.article}><strong>{article.title}</strong><small>{article.excerpt || "No excerpt available"}</small></div></td>
          <td data-label="Author">{article.author || "Unknown author"}</td>
          <td data-label="Category">{article.category || "General"}</td>
          <td data-label="Submitted">{article.date || "—"}</td>
          <td data-label="Actions"><button type="button" className={styles.reviewButton} onClick={(event) => { triggerRef.current = event.currentTarget; setError(""); setReview(article); }}>Review article</button></td>
        </tr>)}</tbody></table>
        {loading && <div className={styles.empty} role="status">Loading articles…</div>}
        {!loading && !error && !visible.length && <div className={styles.empty}>No articles awaiting approval{articles.length ? " match your search." : "."}</div>}
      </div>
      <footer className={styles.footer}>Showing {visible.length} of {articles.length} pending articles</footer>
    </article>
    {review && <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setReview(null); }}>
      <section className={styles.modal} data-article-review role="dialog" aria-modal="true" aria-labelledby="review-title">
        <div className={styles.modalHeader}><div><h2 id="review-title">Review article</h2><p>Submitted by {review.author || "Unknown author"} · {review.date || "Date unavailable"}</p></div><button ref={closeRef} type="button" aria-label="Close review" onClick={() => setReview(null)} disabled={busy}><X size={20} /></button></div>
        <div className={styles.modalBody}><h3>{review.title}</h3><span className={styles.category}>{review.category || "General"}</span><p>{review.excerpt || "No excerpt available."}</p><Link href={`/admin/blogs/${review.id}`} target="_blank" rel="noopener noreferrer">Read full article ↗</Link></div>
        {error && <p className={styles.modalError} role="alert">{error}</p>}
        <div className={styles.modalActions}><button type="button" className={styles.cancel} onClick={() => setReview(null)} disabled={busy}>Close</button><button type="button" className={styles.reject} onClick={() => decide("rejected")} disabled={busy}>Reject</button><button type="button" className={styles.approve} onClick={() => decide("approved")} disabled={busy}><Check size={16} />{busy ? "Saving…" : "Approve article"}</button></div>
      </section>
    </div>}
  </section>;
}
