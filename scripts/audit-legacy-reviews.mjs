import pg from "pg";

const connectionString = process.env.LEGACY_REVIEW_AUDIT_DATABASE_URL;
if (!connectionString) throw new Error("Set LEGACY_REVIEW_AUDIT_DATABASE_URL explicitly; this script never falls back to DATABASE_URL.");
const url = new URL(connectionString);
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("This local audit script only connects to localhost. Use a separately approved, read-only process for remote data.");
if (connectionString === process.env.DATABASE_URL) throw new Error("Refusing to use the configured application database.");

const client = new pg.Client({ connectionString, options: "-c default_transaction_read_only=on" });
await client.connect();
try {
  await client.query("BEGIN READ ONLY");
  const result = await client.query(`
    SELECT
      COUNT(*)::int AS total_rows,
      COUNT(*) FILTER (WHERE r.rating < 1 OR r.rating > 5)::int AS invalid_rating_rows,
      COUNT(*) FILTER (WHERE r.owner_id IS NULL OR r.sitter_id IS NULL)::int AS missing_participant_rows,
      COUNT(*) FILTER (WHERE r.booking_id IS NULL)::int AS missing_booking_link_rows,
      COUNT(*) FILTER (WHERE r.booking_id IS NOT NULL AND b.booking_id IS NULL)::int AS orphan_booking_rows,
      COUNT(*) FILTER (WHERE b.booking_id IS NOT NULL AND (b.owner_id IS DISTINCT FROM r.owner_id OR b.sitter_id IS DISTINCT FROM r.sitter_id))::int AS booking_participant_mismatch_rows,
      COUNT(*) FILTER (WHERE b.booking_id IS NOT NULL AND b.status <> 'completed')::int AS noncompleted_booking_rows,
      COUNT(*) FILTER (WHERE b.booking_id IS NOT NULL AND b.completed_at IS NULL)::int AS missing_completion_timestamp_rows,
      COUNT(*) FILTER (WHERE b.booking_id IS NOT NULL AND b.status = 'completed' AND b.completed_at IS NOT NULL AND r.rating BETWEEN 1 AND 5 AND b.owner_id = r.owner_id AND b.sitter_id = r.sitter_id)::int AS structurally_eligible_owner_to_sitter_candidates,
      (SELECT COUNT(*)::int FROM (
        SELECT booking_id FROM review WHERE booking_id IS NOT NULL GROUP BY booking_id HAVING COUNT(*) > 1
      ) duplicates) AS duplicate_booking_groups
    FROM review r
    LEFT JOIN booking b ON b.booking_id = r.booking_id
  `);
  await client.query("ROLLBACK");
  console.log(JSON.stringify({
    database: { host: url.hostname, port: url.port || "5432" },
    readOnly: true,
    piiIncluded: false,
    legacyRows: result.rows[0],
    disposition: "Inventory only. Legacy reviewer identity and synthetic-seed provenance are not proven by this schema; do not backfill or publish these rows automatically.",
  }, null, 2));
} finally {
  await client.end();
}
