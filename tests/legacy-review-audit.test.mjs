import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { startReviewPgliteDatabase } from "./helpers/review-pglite-server.mjs";

const isolated = await startReviewPgliteDatabase();
const connectionString = isolated.connectionString;
const url = new URL(connectionString);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
test.after(() => isolated.close());

test("legacy inventory uses an explicit read-only connection and emits aggregate counts without PII", async () => {
  const child = spawn(process.execPath, ["scripts/audit-legacy-reviews.mjs"], {
    env: { ...process.env, DATABASE_URL: "", LEGACY_REVIEW_AUDIT_DATABASE_URL: connectionString },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  const [code] = await once(child, "exit");
  assert.equal(code, 0, stderr || stdout);
  const report = JSON.parse(stdout);
  assert.equal(report.readOnly, true);
  assert.equal(report.piiIncluded, false);
  assert.equal(report.legacyRows.total_rows, 0);
  assert.match(report.disposition, /do not backfill or publish/i);
});
