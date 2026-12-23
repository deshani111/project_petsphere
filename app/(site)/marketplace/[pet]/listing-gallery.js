"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./page.module.css";

const FALLBACK = "/marketplace-cooper.webp";

export default function ListingGallery({ title, photos }) {
  const [failed, setFailed] = useState(false);
  const images = photos.length ? photos : [null];
  const source = failed ? FALLBACK : (images[0] || FALLBACK);

  return (
    <div className={styles.gallery}>
      <div className={styles.imageWrap}>
        <Image
          src={source}
          alt={`${title} listing photo`}
          fill
          priority
          sizes="(max-width: 850px) 100vw, 66vw"
          onError={() => setFailed(true)}
        />
        <div className={styles.imageOverlay}>
          <span>Available now</span>
          <p>{title}</p>
        </div>
      </div>
    </div>
  );
}
