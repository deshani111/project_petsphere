import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import styles from "../page.module.css";

export default function SummaryCard({ href, label, value, detail, icon: Icon, featured = false, alert = false }) {
  return (
    <Link href={href} className={`${styles.summaryCard} ${featured ? styles.summaryFeatured : ""} ${alert ? styles.summaryAlert : ""}`}>
      <div className={styles.summaryTop}>
        <span className={styles.summaryIcon}><Icon size={19} aria-hidden="true" /></span>
        {label}
        <ArrowUpRight size={16} aria-hidden="true" />
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </Link>
  );
}
