"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { blogCategories, blogPosts, getClientPosts, subscribeToBlogPosts } from "../../../lib/blog-data";
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Clock3, PenLine, Search, X } from "lucide-react";
import styles from "./page.module.css";

function StoryImage({ post, featured = false }) {
  const [failed, setFailed] = useState(false);
  const fallback = failed || !post.image;
  return <Image
    src={fallback ? "/about-hero-dog.webp" : post.image}
    alt={fallback ? "" : post.imageAlt || ""}
    fill
    preload={featured}
    unoptimized={post.image?.startsWith("https://")}
    sizes={featured ? "(max-width: 800px) 100vw, 600px" : "(max-width: 640px) 100vw, (max-width: 1050px) 50vw, 400px"}
    onError={() => setFailed(true)}
  />;
}

function Byline({ post }) {
  return (
    <div className={styles.byline}>
      <span className={styles.avatar} aria-hidden="true">{post.author.avatar}</span>
      <div><strong>{post.author.name}</strong><small>{post.date}</small></div>
      <span className={styles.duration}><Clock3 size={14} />{post.readTime}</span>
    </div>
  );
}

export default function BlogPage() {
  const [activeCategory, setActiveCategory] = useState("All");
  const [visibleCount, setVisibleCount] = useState(6);
  const [userRole, setUserRole] = useState(null);
  const [communityPosts, setCommunityPosts] = useState([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [communityError, setCommunityError] = useState("");
  const [query, setQuery] = useState("");
  const posts = useSyncExternalStore(subscribeToBlogPosts, getClientPosts, () => blogPosts);

  useEffect(() => {
    let ignore = false;

    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((account) => {
        if (!ignore) setUserRole(account?.role || null);
      })
      .catch(() => {
        if (!ignore) setUserRole(null);
      });

    return () => {
      ignore = true;
    };
  }, []);


  useEffect(() => {
    fetch("/api/blogs", { cache: "no-store" })
      .then((response) => { if (!response.ok) throw new Error("Could not load community stories."); return response.json(); })
      .then((payload) => { setCommunityError(""); setCommunityPosts((payload.blogs || []).map((blog) => ({
        ...blog,
        slug: `community-${blog.id}`,
        subtitle: blog.excerpt,
        imageAlt: blog.imageAlt || blog.title,
        imageCaption: blog.imageCaption || "",
        author: { name: blog.author, avatar: blog.author.split(/\s+/).map((name) => name[0]).join("").slice(0, 2).toUpperCase() },
        readTime: blog.readTimeLabel,
        featured: false,
      }))); })
      .catch((error) => setCommunityError(error.message || "Could not load community stories."))
      .finally(() => setCommunityLoading(false));
  }, []);

  const allPosts = useMemo(() => [...communityPosts, ...posts].filter((post, index, collection) => collection.findIndex((item) => item.slug === post.slug) === index), [communityPosts, posts]);

  const search = query.trim().toLowerCase();
  const browsing = activeCategory === "All" && !search;
  const featured = allPosts.find(post => post.featured);
  const categories = [...new Set([...blogCategories, ...allPosts.map(post => post.category).filter(Boolean)])];
  const results = allPosts.filter(post => {
    if ((browsing && post === featured) || (activeCategory !== "All" && post.category !== activeCategory)) return false;
    return !search || [post.title, post.excerpt, post.category, post.author.name, ...(post.tags || [])]
      .some(value => String(value || "").toLowerCase().includes(search));
  });

  function updateSearch(value) {
    setQuery(value);
    setVisibleCount(6);
  }

  return (
    <div className={styles.blogPage}>
      <div className={styles.container}>
        <header className={styles.heading}>
          <h1>PetSphere Blog</h1>
          {["pet_owner", "pet_sitter"].includes(userRole) && (
            <nav aria-label="Blog author actions" className={styles.actions}>
              <Link className={styles.secondary} href="/blog/my"><BookOpen size={16} />My blogs</Link>
              <Link className={styles.primary} href="/blog/create" prefetch={false}><PenLine size={16} />Post a blog</Link>
            </nav>
          )}
        </header>

        {featured && (
          <article className={styles.feature}>
            <div className={styles.intro}>
              <div className={styles.kicker}>Featured story</div>
              <h2>{featured.title}</h2>
              <p>{featured.excerpt}</p>
              <Byline post={featured} />
              <Link className={styles.primary} href={`/blog/${featured.slug}`} aria-label={`Read ${featured.title}`}>
                Read the story <ArrowRight size={17} />
              </Link>
            </div>
            <div className={styles.cover}><StoryImage key={featured.slug} post={featured} featured /></div>
          </article>
        )}

        <section id="articles" aria-labelledby="stories-title">
          <div className={styles.heading}>
            <h2 id="stories-title">{browsing ? "Latest stories" : "Results"}
              <span className={styles.count} aria-live="polite" aria-atomic="true">
                {results.length} {results.length === 1 ? "story" : "stories"}
              </span>
            </h2>
            <div className={styles.search}>
              <Search size={17} />
              <input type="text" aria-label="Search stories" placeholder="Search stories, topics or authors"
                value={query} onChange={event => updateSearch(event.target.value)} />
              {query && <button type="button" aria-label="Clear search" onClick={() => updateSearch("")}><X size={16} /></button>}
            </div>
          </div>
          <div className={styles.filters} role="group" aria-label="Filter by category">
            {categories.map(category => (
              <button type="button" key={category} aria-pressed={category === activeCategory}
                onClick={() => { setActiveCategory(category); setVisibleCount(6); }}>
                {category}
              </button>
            ))}
          </div>
          {communityLoading && <p className={styles.notice} role="status">Loading community stories…</p>}
          {communityError && <p className={styles.notice} role="alert">{communityError} <button onClick={() => window.location.reload()}>Try again</button></p>}

          <div className={styles.grid}>
            {results.slice(0, visibleCount).map(post => (
              <article className={styles.card} key={post.slug}>
                <div className={styles.photo}>
                  <StoryImage post={post} />
                  <span>{post.category}</span>
                </div>
                <div className={styles.body}>
                  <h3><Link href={`/blog/${post.slug}`}>{post.title}<ArrowUpRight size={19} /></Link></h3>
                  <p>{post.excerpt}</p>
                  <Byline post={post} />
                </div>
              </article>
            ))}
          </div>
          {!results.length && !communityLoading && (
            <div className={styles.empty}>
              <Search size={26} /><h3>No matching stories</h3>
              <button className={styles.secondary} onClick={() => { setActiveCategory("All"); updateSearch(""); }}>Show all stories</button>
            </div>
          )}
          {results.length > visibleCount && (
            <button className={styles.more} onClick={() => setVisibleCount(count => count + 3)}>
              Load more stories <ArrowDown size={16} />
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
