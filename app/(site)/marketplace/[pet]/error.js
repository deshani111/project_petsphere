"use client";

import Link from "next/link";

export default function MarketplaceListingError({ reset }) {
  return (
    <main style={{ minHeight: "60vh", display: "grid", placeItems: "center", padding: 32, textAlign: "center" }}>
      <div>
        <h1>We couldn’t load this listing</h1>
        <p>Please try again, or return to the marketplace.</p>
        <button type="button" onClick={() => reset()} style={{ marginRight: 12 }}>Try again</button>
        <Link href="/marketplace">Back to marketplace</Link>
      </div>
    </main>
  );
}
