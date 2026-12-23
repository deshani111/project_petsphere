"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import styles from "./page.module.css";
import { SkeletonCard } from "../../../components/shared/skeleton";
const emptyListings = [];

function formatPrice(price) {
  if (!price) return "Contact seller";
  const amount = Number(price);
  return Number.isFinite(amount)
    ? `Rs. ${new Intl.NumberFormat("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`
    : `Rs. ${price}`;
}

function capitalizeFirstLetter(value) {
  if (!value) return value;
  const firstLetterIndex = value.search(/[A-Za-z]/);
  if (firstLetterIndex === -1) return value;
  return `${value.slice(0, firstLetterIndex)}${value[firstLetterIndex].toUpperCase()}${value.slice(firstLetterIndex + 1)}`;
}

function formatListingDate(date) {
  if (!date) return "Recently listed";
  const formattedDate = new Date(date);
  if (Number.isNaN(formattedDate.getTime())) return "Recently listed";
  return `Listed ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(formattedDate)}`;
}

export default function MarketplaceListings({ initialListings = null }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [remoteListings, setListings] = useState(null);
  const listings = remoteListings ?? initialListings ?? emptyListings;
  const [state, setState] = useState(initialListings === null ? "loading" : "ready");
  const [filters, setFilters] = useState(() => ({ category: searchParams.get("category") || "all", minPrice: searchParams.get("min") || "", maxPrice: searchParams.get("max") || "", location: searchParams.get("location") || "" }));
  const [sort, setSort] = useState(() => searchParams.get("sort") || "newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [failedImages, setFailedImages] = useState({});
  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.category !== "all") params.set("category", filters.category);
    if (filters.minPrice) params.set("min", filters.minPrice);
    if (filters.maxPrice) params.set("max", filters.maxPrice);
    if (filters.location.trim()) params.set("location", filters.location.trim());
    if (sort !== "newest") params.set("sort", sort);
    const query = params.toString();
    const current = searchParams.toString();
    if (query !== current) router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [filters, sort, pathname, router, searchParams]);

  useEffect(() => {
    if (initialListings !== null) return;
    const controller = new AbortController();
    fetch("/api/marketplace/ads", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load listings.");
        return response.json();
      })
      .then((ads) => {
        setListings(ads);
        setState("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [initialListings]);

  const filteredListings = useMemo(() => {
    if (filters.minPrice !== "" && filters.maxPrice !== "" && Number(filters.minPrice) > Number(filters.maxPrice)) return [];
    const minPrice = filters.minPrice === "" ? null : Number(filters.minPrice);
    const maxPrice = filters.maxPrice === "" ? null : Number(filters.maxPrice);
    const locationQuery = filters.location.trim().toLowerCase();

    return listings
      .filter((listing) => {
        const categoryMatches = filters.category === "all"
          || (listing.petType || "").toLowerCase() === filters.category;
        const price = listing.price === null ? null : Number(listing.price);
        const minMatches = minPrice === null || (price !== null && Number.isFinite(price) && price >= minPrice);
        const maxMatches = maxPrice === null || (price !== null && Number.isFinite(price) && price <= maxPrice);
        const locationMatches = !locationQuery || (listing.location || "").toLowerCase().includes(locationQuery);
        return categoryMatches && minMatches && maxMatches && locationMatches;
      })
      .sort((left, right) => sort === "price-low"
        ? (Number(left.price) || Number.POSITIVE_INFINITY) - (Number(right.price) || Number.POSITIVE_INFINITY)
        : sort === "price-high"
          ? (Number(right.price) || 0) - (Number(left.price) || 0)
          : new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  }, [filters, listings, sort]);

  function updateFilter(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  }

  function clearFilters() {
    setFilters({ category: "all", minPrice: "", maxPrice: "", location: "" });
  }

  function retryListings() {
    setState("loading");
    fetch("/api/marketplace/ads", { cache: "no-store" })
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((ads) => { setListings(ads); setState("ready"); })
      .catch(() => setState("error"));
  }

  const invalidRange = filters.minPrice !== "" && filters.maxPrice !== "" && Number(filters.minPrice) > Number(filters.maxPrice);

  if (state === "loading") return <div aria-busy="true" aria-label="Loading marketplace listings"><div className={styles.loadingFilters} aria-hidden="true" /><section className={styles.listingGrid}>{Array.from({ length: 6 }, (_, index) => <SkeletonCard key={index} />)}</section></div>;
  if (state === "error") return <div className={styles.stateMessage} role="alert"><strong>Listings could not be loaded.</strong><p>Check your connection and try again.</p><button type="button" onClick={retryListings}>Try again</button></div>;

  return (
    <>
      <form className={styles.filters} onSubmit={(event) => event.preventDefault()}>
        <div className={styles.filterTop}><h2 className={styles.filterTitle}>Refine your search</h2><button type="button" className={styles.mobileFilterToggle} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}>Filters</button><button type="button" onClick={clearFilters} disabled={filters.category === "all" && !filters.minPrice && !filters.maxPrice && !filters.location}>Clear all</button></div>
        <div className={`${styles.filterFields} ${filtersOpen ? styles.filterFieldsOpen : ""}`}>
          <label>Category<select name="category" aria-label="Filter by category" value={filters.category} onChange={updateFilter}><option value="all">All pets</option><option value="dog">Dogs</option><option value="cat">Cats</option><option value="bird">Birds</option><option value="other">Other</option></select></label>
          <fieldset><legend>Price range (LKR)</legend><div className={styles.priceFields}><label><span className="sr-only">Minimum price</span><input name="minPrice" type="number" min="0" inputMode="decimal" placeholder="Min" value={filters.minPrice} onChange={updateFilter} aria-invalid={invalidRange} /></label><label><span className="sr-only">Maximum price</span><input name="maxPrice" type="number" min="0" inputMode="decimal" placeholder="Max" value={filters.maxPrice} onChange={updateFilter} aria-invalid={invalidRange} /></label></div>{invalidRange&&<small className={styles.validationMessage} role="alert">Minimum price must be less than maximum price.</small>}</fieldset>
          <label>Location<input name="location" aria-label="Filter by location" placeholder="City or district" value={filters.location} onChange={updateFilter} /><small className={styles.fieldHint}>Search by city or district name.</small></label>
        </div>
      </form>
      <div className={styles.gridHeading}><span aria-live="polite">Showing {filteredListings.length} of {listings.length} listings</span><label className={styles.sortControl}><span className={styles.sortLabel}>Sort by</span><select className={styles.sortButton} aria-label="Sort listings" value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest first</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></label></div>
      {!listings.length ? <div className={styles.stateMessage}><strong>No approved listings are available yet.</strong><p>Be the first to post a pet listing.</p><Link href="/marketplace/new" className={styles.stateAction}>Post an ad <ArrowUpRight size={15} aria-hidden="true" /></Link></div> : !filteredListings.length ? <div className={styles.stateMessage}><strong>No listings match your filters.</strong><p>Try adjusting your price, category, or location.</p><button type="button" onClick={clearFilters}>Clear filters</button></div> : <section className={styles.listingGrid} aria-label="Approved pets for sale">
      {filteredListings.map((listing, index) => {
        const title = capitalizeFirstLetter(listing.petName || listing.title);
        const location = capitalizeFirstLetter(listing.location);
        const imageSource = failedImages[listing.id] ? "/marketplace-cooper.webp" : (listing.image || "/marketplace-cooper.webp");

        return (
          <article key={listing.id} className={styles.petCard}>
            <div className={styles.petImage}>
              <Image
                src={imageSource}
                alt={`${title}${listing.breed ? `, ${listing.breed}` : ""}`}
                fill
                loading={index === 0 ? "eager" : "lazy"}
                sizes="(max-width: 700px) 100vw, (max-width: 980px) 50vw, 33vw"
                onError={() => setFailedImages((current) => ({ ...current, [listing.id]: true }))}
              />
            </div>
            <div className={styles.petDetails}>
              <div className={styles.nameRow}>
                <h3>{title}</h3>
                <strong>{formatPrice(listing.price)}</strong>
              </div>
              <span className={styles.trustBadge}>Approved listing</span>
              {listing.sellerName ? <p className={styles.sellerName}>Listed by {listing.sellerName}</p> : null}
              <div className={styles.location}><MapPin size={14} aria-hidden="true" /><span>{location || "Location available on request"}</span></div>
              <p className={styles.petSummary}>{listing.petType || "Pet type not specified"}{listing.breed ? ` · ${listing.breed}` : ""}</p>
              {listing.description ? <p className={styles.description}>{listing.description}</p> : null}
              <div className={styles.cardFooter}>
                <span className={styles.listedDate}><CalendarDays size={13} aria-hidden="true" />{formatListingDate(listing.createdAt)}</span>
                <Link href={`/marketplace/${listing.id}`} aria-label={`View listing for ${title}`}>View listing <ArrowUpRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
          </article>
        );
      })}
    </section>}
    </>
  );
}
