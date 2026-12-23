import styles from "../page.module.css";

const colors = ["#ab4047", "#438980", "#e6a356", "#8270b3", "#6897c4", "#b3a9a7"];

export default function ServiceBookings({ services }) {
  const ranked = services.filter(service => service.bookings > 0).sort((a, b) => b.bookings - a.bookings);
  const total = ranked.reduce((sum, service) => sum + service.bookings, 0);
  if (!total) return <p className={styles.emptyState}>No service bookings yet.</p>;

  const entries = ranked.slice(0, 5);
  const remaining = total - entries.reduce((sum, entry) => sum + entry.bookings, 0);
  if (remaining) entries.push({ name: "Other services", bookings: remaining });

  const segments = entries.map(({ bookings }, index) => {
    const start = entries.slice(0, index).reduce((sum, entry) => sum + entry.bookings, 0);
    return `${colors[index]} ${start / total * 100}% ${(start + bookings) / total * 100}%`;
  });

  return (
    <div className={styles.breakdown}>
      <div className={styles.ring} style={{ background: `conic-gradient(${segments.join(", ")})` }}>
        <strong>{total.toLocaleString("en-LK")}</strong>
        <span>Bookings</span>
      </div>
      <ul className={styles.legend}>
        {entries.map(({ name, bookings }, index) => (
          <li key={name}>
            <i style={{ background: colors[index] }} />
            <span>{name}</span>
            <strong>{bookings.toLocaleString("en-LK")}</strong>
            <span>{(bookings / total * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
