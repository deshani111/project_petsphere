"use client";

import { ArrowLeft, ArrowUpRight, BookOpen, Clock, Files, FileX, PenLine, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./page.module.css";

const filters = [
  ["all", "All posts", Files],
  ["pending", "In review", Clock],
  ["approved", "Published", BookOpen],
  ["rejected", "Rejected", FileX],
  ["draft", "Drafts", PenLine],
];

export default function MyBlogsPage() {
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [blogs, setBlogs] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadBlogs = () => {
    setLoading(true);
    setError("");
    fetch("/api/blogs/mine", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message);
        setBlogs(payload.blogs || []);
      })
      .catch((loadError) => setError(loadError.message || "Your blogs could not be loaded."))
      .finally(() => setLoading(false));
  };

  // The initial request synchronizes this client view with the server.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadBlogs(); }, []);

  const term = query.trim().toLowerCase();
  const visible = blogs.filter(blog =>
    (status === "all" || blog.status === status) &&
    [blog.title, blog.category, blog.excerpt].some(value => value?.toLowerCase().includes(term))
  );
  const createLink = (
    <Link className={styles.create} href="/blog/create"><PenLine size={16} /> Write a blog</Link>
  );
  const empty = !loading && !error && !blogs.length;

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <Link className={styles.back} href="/blog" aria-label="Back to blog" title="Back to blog">
            <ArrowLeft size={16} />
          </Link>
          <h1>My blogs</h1>
          {!empty && createLink}
        </header>
        {loading ? (
          <div className={styles.state} role="status">Loading your posts…</div>
        ) : error ? (
          <div className={styles.state} role="alert">
            <h2>We couldn’t load your blogs</h2>
            <p>{error}</p>
            <button onClick={loadBlogs}>Try again</button>
          </div>
        ) : empty ? (
          <section className={styles.welcome}>
            <h2>Write your first post</h2>
            <p>Share a training tip, a care routine, or a story about your pet. You can track each post here from review to publication.</p>
            {createLink}
          </section>
        ) : (
          <>
            <div className={styles.filters} role="group" aria-label="Filter posts by status">
              {filters.map(([key, label, Icon]) => {
                const count = key === "all" ? blogs.length : blogs.filter(blog => blog.status === key).length;
                if (key === "draft" && !count) return null;
                return (
                  <button key={key} aria-pressed={status === key} onClick={() => setStatus(key)} data-kind={key}>
                    <i><Icon size={18} /></i>{label}<strong>{count}</strong>
                  </button>
                );
              })}
            </div>
            <section className={styles.list} aria-labelledby="submissions-title">
              <div className={styles.toolbar}>
                <h2 id="submissions-title">Submissions <span aria-live="polite">{visible.length}</span></h2>
                <label><Search size={16} /><input type="search" aria-label="Search posts" placeholder="Search posts" value={query} onChange={event => setQuery(event.target.value)} /></label>
              </div>
              {visible.map(blog => (
                <article key={blog.id}>
                  {blog.image && <img src={blog.image} alt="" loading="lazy" />}
                  <div className={styles.info}>
                    <div className={styles.meta}>
                      <span data-kind={blog.status}>{filters.find(([key]) => key === blog.status)?.[1] || blog.status}</span>
                      {blog.category}
                    </div>
                    <h3>{blog.title}</h3>
                    {blog.excerpt && <p>{blog.excerpt}</p>}
                    <small>Submitted {blog.date}</small>
                  </div>
                  {blog.status === "approved" && (
                    <Link className={styles.view} href={`/blog/community-${blog.id}`} aria-label={`View post: ${blog.title}`}>
                      View post <ArrowUpRight size={15} />
                    </Link>
                  )}
                </article>
              ))}
              {!visible.length && (
                <div className={styles.state}>
                  <h3>No matching posts</h3>
                  <button onClick={() => { setStatus("all"); setQuery(""); }}>Clear filters</button>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
