import styles from "./page.module.css";

export default function Loading() {
  return <main className={styles.profilePage} aria-busy="true" aria-label="Loading listing"><div className={styles.profileContent}><div className={styles.skeleton} /><div className={styles.skeletonRow}><div className={styles.skeletonCard} /><div className={styles.skeletonCard} /></div></div></main>;
}
