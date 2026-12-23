"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Clock, Link2 } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { blogPosts, getClientPosts, subscribeToBlogPosts } from "../../../../lib/blog-data";
import styles from "./page.module.css";

function SafeImage({ src, alt, fallback, fill, width, height, priority = false, sizes, loading }) {
  const [imageSrc, setImageSrc] = useState(src);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <div className={styles.imageFallback} role="img" aria-label={alt}>{alt}</div>;
  }

  return (
    <Image
      src={imageSrc}
      alt={alt}
      fill={fill}
      width={width}
      height={height}
      priority={priority}
      loading={loading}
      sizes={sizes}
      onError={() => {
        if (imageSrc !== fallback) setImageSrc(fallback);
        else setFailed(true);
      }}
    />
  );
}

function ArticleSkeleton() {
  return <main className={styles.articlePage}><div className={styles.loadingState} aria-label="Loading article"><span /><span /><span /><div /></div></main>;
}

function getContentItems(content) {
  if (Array.isArray(content)) return content;
  if (!content || !Array.isArray(content.sections)) return [];

  return [
    content.intro ? { type: "paragraph", text: content.intro } : null,
    ...content.sections.flatMap((section) => [
      section.title ? { type: "heading", text: section.title } : null,
      ...(Array.isArray(section.paragraphs) ? section.paragraphs.map((text) => ({ type: "paragraph", text })) : []),
      section.quote ? { type: "paragraph", text: section.quote } : null,
      section.callout ? { type: "paragraph", text: `PetSphere tip: ${section.callout}` } : null,
      section.heading ? { type: "heading", text: section.heading } : null,
      Array.isArray(section.list) && section.list.length ? { type: "list", items: section.list } : null,
    ]),
  ].filter(Boolean);
}

export default function BlogPostPage() {
  const params = useParams();
  const slug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const posts = useSyncExternalStore(subscribeToBlogPosts, getClientPosts, () => blogPosts);
  const [communityPost, setCommunityPost] = useState(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [failedSlug, setFailedSlug] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyStatus("Link copied");
    } catch {
      setCopyStatus("Copy the URL from your address bar");
    }
  }

  useEffect(() => {
    if (!slug?.startsWith("community-")) return;
    const id = slug.slice("community-".length);
    fetch(`/api/blogs/${id}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (!payload?.blog) return setFailedSlug(slug);
        const blog = payload.blog;
        setCommunityPost({ ...blog, slug, subtitle: blog.excerpt, imageAlt: blog.imageAlt || blog.title, imageCaption: blog.imageCaption || "", author: { name: blog.author, avatar: "PS" }, readTime: blog.readTimeLabel, content: (blog.content || "").split(/\n{2,}/).map((text) => ({ type: "paragraph", text })) });
      }).catch(() => setFailedSlug(slug));
  }, [slug]);

  const post = communityPost?.slug === slug ? communityPost : posts.find((item) => item.slug === slug);

  if (!slug) return <ArticleSkeleton />;

  if (!post && failedSlug === slug) {
    return <main className={styles.articlePage}><section className={styles.notFound}><h1>This article is unavailable.</h1><Link className={styles.backLink} href="/blog">Back to blog</Link></section></main>;
  }
  if (!post && !slug.startsWith("community-")) {
    return <main className={styles.articlePage}><section className={styles.notFound}><p className={styles.category}>404</p><h1>Sorry, we could not find this post.</h1><Link className={styles.backLink} href="/blog">Back to Blog</Link></section></main>;
  }

  if (!post) return <ArticleSkeleton />;

  const relatedPosts = (post.relatedSlugs || []).map((relatedSlug) => posts.find((item) => item.slug === relatedSlug)).filter(Boolean).slice(0, 3);
  const previousPost = posts.find((item) => item.slug === post.previousSlug);
  const nextPost = posts.find((item) => item.slug === post.nextSlug);
  const fallbackImage = "/petsphere-mark.svg";
  const contentItems = getContentItems(post.content);
  const author = post.author?.name || "PetSphere";
  const initials = author.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const summary = post.subtitle?.trim();
  const opening = contentItems.map(item => item.text).join(" ").replace(/\s+/g, " ").trim();

  return (
    <main className={styles.articlePage}>
      <article className={styles.article}>
        <div className={styles.toolbar}>
          <Link className={styles.backLink} href="/blog" aria-label="Back to blog" title="Back to blog"><ArrowLeft size={16} /></Link>
          <span>PetSphere Blog</span>
          <button type="button" onClick={copyLink}><Link2 size={16} /><span aria-live="polite">{copyStatus || "Copy link"}</span></button>
        </div>
        <div className={styles.hero}>
          <header className={styles.articleHeader}>
            <div className={styles.meta}>
              <span className={styles.category}>{post.category}</span>
              <span><Clock size={14} />{post.readTime}</span>
            </div>
            <h1>{post.title}</h1>
            {summary && !opening.startsWith(summary.replace(/(…|\.{3})$/, "").trim()) && <p>{summary}</p>}
            <div className={styles.byline}>
              <span aria-hidden="true">{initials}</span>
              <div><strong>{author}</strong><time>{post.date}</time></div>
            </div>
          </header>
          <div className={styles.coverImage}>
            <SafeImage key={post.slug} src={post.image || fallbackImage} fallback={fallbackImage} alt={post.imageAlt || post.title} fill priority sizes="(max-width: 800px) 100vw, (max-width: 1200px) 50vw, 580px" />
          </div>
        </div>
        {post.imageCaption && <p className={styles.caption}>{post.imageCaption}</p>}

        <div className={styles.articleBody}>
          {contentItems.map((item, index) => item.type === "heading"
            ? <h2 key={`${item.text}-${index}`}>{item.text}</h2>
            : item.type === "list"
              ? <ul key={`${item.items.join("-")}-${index}`}>{item.items.map((text) => <li key={text}>{text}</li>)}</ul>
              : <p key={`${item.text}-${index}`}>{item.text}</p>)}

          {!!post.tags?.length && <div className={styles.tags}>{post.tags.map(tag => <span key={tag}>{tag}</span>)}</div>}

        </div>
      </article>

      {(previousPost || nextPost) && <nav className={styles.postNav} aria-label="Post navigation">
        {previousPost ? <Link href={`/blog/${previousPost.slug}`}><span>Previous post</span>{previousPost.title}</Link> : <span />}
        {nextPost ? <Link href={`/blog/${nextPost.slug}`}><span>Next post</span>{nextPost.title}</Link> : <span />}
      </nav>}

      {!!relatedPosts.length && <section className={styles.related} aria-labelledby="related-title">
        <h2 id="related-title">More posts you may like</h2>
        <div className={styles.relatedGrid}>
          {relatedPosts.map((related) => <Link className={styles.relatedCard} href={`/blog/${related.slug}`} key={related.slug}><div><SafeImage src={related.image} fallback={fallbackImage} alt={related.imageAlt} fill sizes="(max-width: 700px) 100vw, 33vw" loading="lazy" /></div><h3>{related.title}</h3><span>{related.readTime}</span></Link>)}
        </div>
      </section>}

    </main>
  );
}
