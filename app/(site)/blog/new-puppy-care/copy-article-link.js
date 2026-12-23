"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import styles from "./page.module.css";

export default function CopyArticleLink() {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button className={styles.copyLink} type="button" onClick={copyLink}>
      <Link2 size={17} />
      <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
    </button>
  );
}
