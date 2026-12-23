import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const connectionString = process.env.REVIEW_TEST_POSTGRES_URL;

test("native PostgreSQL serializes review writes on one booking row", { skip: !connectionString && "Set REVIEW_TEST_POSTGRES_URL to a dedicated local native PostgreSQL test database." }, async (t) => {
  const databaseUrl = new URL(connectionString);
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname), "Native review tests only accept loopback PostgreSQL.");
  assert.notEqual(connectionString, process.env.DATABASE_URL, "Never use the configured application database.");
  assert.match(databaseUrl.pathname, /review[-_]test/i, "Use a dedicated database whose name includes review_test.");

  const admin = new pg.Client({ connectionString });
  await admin.connect();
  const identity = await admin.query("SELECT current_database() AS name, version() AS version");
  assert.match(identity.rows[0].name, /review[-_]test/i);
  assert.doesNotMatch(identity.rows[0].version, /emscripten|pglite|wasm/i, "This suite requires native PostgreSQL.");

  const schema = `review_concurrency_${process.pid}`;
  await admin.query(`CREATE SCHEMA ${schema}`);
  const lockA = new pg.Client({ connectionString });
  const lockB = new pg.Client({ connectionString });
  t.after(async () => {
    await lockA.query("ROLLBACK").catch(() => {});
    await lockB.query("ROLLBACK").catch(() => {});
    await lockA.end().catch(() => {});
    await lockB.end().catch(() => {});
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
    await admin.end();
  });
  await Promise.all([lockA.connect(), lockB.connect()]);
  await Promise.all([
    lockA.query(`SET search_path TO ${schema}`),
    lockB.query(`SET search_path TO ${schema}`),
  ]);
  await admin.query(`SET search_path TO ${schema};
    CREATE TABLE booking_lock (booking_id bigint PRIMARY KEY);
    CREATE TABLE review_lock (booking_id bigint NOT NULL, reviewer_user_id bigint NOT NULL, UNIQUE(booking_id, reviewer_user_id));
    INSERT INTO booking_lock VALUES (1);`);

  const pids = await Promise.all([lockA.query("SELECT pg_backend_pid() AS pid"), lockB.query("SELECT pg_backend_pid() AS pid")]);
  assert.notEqual(pids[0].rows[0].pid, pids[1].rows[0].pid);
  await lockA.query("BEGIN");
  await lockA.query("SELECT booking_id FROM booking_lock WHERE booking_id=1 FOR UPDATE");
  await lockB.query("BEGIN");
  const secondWrite = (async () => {
    await lockB.query("SELECT booking_id FROM booking_lock WHERE booking_id=1 FOR UPDATE");
    const duplicate = await lockB.query("SELECT 1 FROM review_lock WHERE booking_id=1 AND reviewer_user_id=10");
    if (!duplicate.rowCount) await lockB.query("INSERT INTO review_lock VALUES (1,10)");
    await lockB.query("COMMIT");
  })();
  let waiting = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const result = await admin.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1", [pids[1].rows[0].pid]);
    if (result.rows[0]?.wait_event_type === "Lock") { waiting = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(waiting, true, "The second independent connection must block on the booking row lock.");
  await lockA.query("INSERT INTO review_lock VALUES (1,10)");
  await lockA.query("COMMIT");
  await secondWrite;
  assert.equal(Number((await admin.query("SELECT count(*)::int AS total FROM review_lock WHERE booking_id=1 AND reviewer_user_id=10")).rows[0].total), 1);
});
