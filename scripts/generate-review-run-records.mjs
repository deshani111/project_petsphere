import fs from "node:fs";

const testPlan = fs.readFileSync("REVIEW_SYSTEM_TEST_PLAN.md", "utf8");
const taskPlan = fs.readFileSync("REVIEW_SYSTEM_IMPLEMENTATION_PLAN.md", "utf8");
const policy = "tests/review-rules.test.mjs (12/12 passed)";
const schema = "tests/reviews-pglite.integration.test.mjs (1/1 passed; isolated PGlite, not native PostgreSQL)";
const worker = "tests/reviews-worker-pglite.integration.test.mjs (1/1 passed; controlled UTC timestamps, publication/reminder dedupe)";
const performance = "tests/review-performance-pglite.integration.test.mjs (1/1 passed; 60-row aggregate, private-direction exclusion, 50-row cap, cursor, index plan)";
const legacyAudit = "tests/legacy-review-audit.test.mjs (1/1 passed; local read-only, PII-free inventory)";
const browser = "tests/reviews.e2e.spec.js (4/4 passed; authenticated lifecycle, eligibility, scheduler, mobile/keyboard)";
const partialCases = new Map([
  ["RV-001", `${browser}; eligible=true verified, deadline/own-state assertions incomplete`],
  ["RV-002", `${browser}; sitter submission works, independent eligibility privacy matrix incomplete`],
  ["RV-005", `${policy}; exact unit boundaries verified, authenticated database boundary not exercised`],
  ["RV-009", `${browser}; owner submission saved pending then pair-published`],
  ["RV-010", `${browser}; sitter submission completed the pair publication`],
  ["RV-014", `${browser}; sitter blind-read endpoint returned no peer review before submission`],
  ["RV-019", `${browser} + ${schema}; pair published on second submission; full atomic failure injection not exercised`],
  ["RV-020", `${browser} + ${schema}; pair publication checked; service-level paired-notification dedupe not independently asserted`],
  ["RV-021", `${worker}; one due review publishes once; counterpart absence and native PostgreSQL locking not covered`],
  ["RV-022", `${policy}; empty-window decision tested without invoking database worker`],
  ["RV-025", `${browser}; publication completed without an admin approval step`],
  ["RV-034", `${schema} + ${browser}; published owner-to-sitter mean/count and removal count checked; all categories/distributions incomplete`],
  ["RV-035", `${browser}; removal excluded rating; hide/restore sequence not exercised`],
  ["RV-037", `${browser}; recipient response created; duplicate, edit window and unrelated-author cases incomplete`],
  ["RV-039", `${browser}; valid review and response reports created; full reason/input matrix incomplete`],
  ["RV-042", `${browser}; response report resolved with reason; other transitions incomplete`],
  ["RV-043", `${browser}; reasoned removal and history verified; empty reason/other state transitions incomplete`],
  ["RV-045", `${browser}; owner moderation/report resolution and scheduler invocation rejected (401/403); other endpoints/roles incomplete`],
  ["RV-048", `${worker}; publication/reminder retries dedupe; all notification payload/privacy cases incomplete`],
  ["RV-055", `${browser}; owner submit/blind/pair-publication/removal path exercised; UI edit/report status coverage incomplete`],
  ["RV-056", `${browser}; sitter submit/blind/report path exercised; complete response UI/report status journey incomplete`],
  ["RV-057", `${browser}; admin removal/history/report resolution exercised; filter/hide/restore/restriction matrix incomplete`],
  ["RV-063", `${worker}; controlled six-day timestamp generated one 3-day reminder for outstanding actor; production clock omitted`],
  ["RV-064", `${worker}; controlled 24-hour and 3-day reminders deduped; independent schedule/time-zone matrix incomplete`],
  ["RV-065", `${browser}; removed review absent from owner list; public/sitter/cache endpoints not all checked`],
  ["RV-066", `${browser} + ${schema}; removed review excluded from sitter rating mean/count; every summary field not checked`],
  ["RV-067", `${browser} + ${schema}; reasoned moderation history persisted; author notification delivery not asserted`],
  ["RV-070", `${browser}; unauthorized moderation and report resolution rejected`],
  ["RV-071", `${browser}; patch to published review returned 409`],
  ["RV-017", `${browser}; pending owner review updates in place; sitter edit coverage remains open`],
  ["RV-018", `${browser}; pending review edit after the seven-day deadline returns 409`],
  ["RV-068", `${browser}; due low-rating review was automatically published without admin approval`],
  ["RV-069", `${browser}; removed review disappears from owner list; sitter/admin/cache exposure matrix remains open`],
  ["RV-060", `${browser}; review form loaded with stable structure and eligibility error states; all loading/empty/error variants remain open`],
  ["RV-003", `${browser}; cancelled, missing-completion, and unassigned bookings denied; other states remain open`],
  ["RV-004", `${browser}; foreign-owner eligibility returns 404`],
  ["RV-006", `${browser}; unrelated owner cannot inspect eligibility or submit`],
  ["RV-011", `${browser}; pending review updates in place; response uniqueness/edit limits remain open`],
  ["RV-012", `${schema} + ${browser}; unique keys and duplicate report are covered; concurrent duplicate attempts remain open`],
  ["RV-013", `${browser}; foreign account receives 404`],
  ["RV-015", `${browser}; cross-role endpoints reject access; full route/cache matrix remains open`],
  ["RV-016", `${policy}; feature switch behavior and scheduler bearer auth covered; disabled API/UI integration remains open`],
  ["RV-024", `${worker}; worker retry is idempotent; injected DB/notification failure remains open`],
  ["RV-026", `${browser}; review eligibility is based on completion; direct dispute fixture remains open`],
  ["RV-027", `${browser}; direct refund/chargeback independence fixture remains open`],
  ["RV-028", `${browser}; cancelled booking is denied; refunded-before-completion case remains open`],
  ["RV-029", "Suspended-account policy and pending-review behavior remain untested."],
  ["RV-031", `${performance}; public results include published owner-to-sitter reviews and exclude private direction`],
  ["RV-032", `${browser}; peer content is blind before submission; authorized private-history matrix remains open`],
  ["RV-033", "No-sitter-review UI empty state was not directly exercised."],
  ["RV-036", `${performance}; DB aggregation, bounded cursor page, and index plan verified on PGlite; production latency budget remains open`],
  ["RV-038", `${performance}; private sitter-to-owner sentinel is excluded from public data`],
  ["RV-040", `${browser}; duplicate report returns 409; burst/rate limit remains open`],
  ["RV-041", `${browser}; review was still public before moderation; target-specific report assertion remains open`],
  ["RV-044", `${browser}; published review patch returns 409; unknown-field matrix remains open`],
  ["RV-047", `${performance}; public cursor pagination verified; admin filter/pagination matrix remains open`],
  ["RV-049", `${worker}; reminders cover outstanding participant at controlled time; full schedule matrix remains open`],
  ["RV-051", "`prisma/seed-reviews.js` requires explicit non-production opt-in; dry-run not executed."],
  ["RV-052", `${performance}; PGlite query-plan and bounded results verified; native p95/load target remains open`],
  ["RV-053", "`tests/bookings.integration.test.mjs` passed 3/3 with review migration in its embedded PGlite fixture."],
  ["RV-054", "`tests/bookings.integration.test.mjs` passed booking/finance regression and performance fixture; `tests/finance-lifecycle.e2e.spec.ts` passed authenticated release, bank account, payout request, and transfer journey on the isolated browser DB."],
  ["RV-058", `${browser}; owner form has no horizontal overflow at 390px; admin/dashboard responsive checks remain open`],
  ["RV-059", `${browser}; owner rating radio supports arrow-key movement; screen-reader/dialog audit remains open`],
  ["RV-061", `${browser}; text rendering exercised; explicit XSS payload matrix remains open`],
  ["RV-062", `${browser}; duplicate report and role/eligibility gates checked; burst/self-review matrix remains open`],
  ["RV-063", `${worker}; fixed six-day reminder point exercised`],
  ["RV-064", `${worker}; fixed 3-day/24-hour reminders do not duplicate on retry`],
  ["RV-065", `${browser}; removed review absent from owner list and sitter count; all other caches/surfaces remain open`],
  ["RV-066", `${browser} + ${performance}; public mean/count and removal exclusion checked; remaining aggregates open`],
  ["RV-067", `${browser}; moderation action/reason history persisted; notification delivery remains open`],
]);

const completeCases = new Set(["RV-007", "RV-008", "RV-025"]);
const notApplicableCases = new Set(["RV-050"]);

const cases = testPlan.split(/\r?\n/).filter((line) => /^\| RV-\d{3} \|/.test(line));
const results = [
  "# Review System Test Results", "",
  "**Updated:** 2026-12-13 (Asia/Colombo)", "",
  "**Environment:** two separate local Prisma Dev instances, `petsphere-review-test` on `localhost:51231` and `petsphere-review-browser` on `localhost:51233`. Both report PostgreSQL 19.0 PGlite 0.6.1 WASM with `current_database() = template1`. Each named instance is isolated from the application database and from the other instance. PGlite supports schema constraints and transactions exercised here, but it is not native PostgreSQL and this test run does not verify independent-session row-lock semantics.", "",
  "## Test case reconciliation (RV-001–RV-071)", "",
  "Every original case RV-001–RV-062 and each seven-day requirement addition RV-063–RV-071 is listed. `Partial` means the named evidence passed but one or more criteria in the case remain untested; `Blocked` means no direct execution evidence was collected.", "",
  "| ID | Case | Status | Evidence / remaining gap |", "|---|---|---|---|",
];
for (const line of cases) {
  const cells = line.split("|").map((part) => part.trim());
  const id = cells[1];
  const status = notApplicableCases.has(id) ? "N/A" : completeCases.has(id) ? "Complete" : partialCases.has(id) ? "Partial" : "Blocked";
  const evidence = partialCases.get(id) ?? (status === "N/A" ? "Attachments are explicitly omitted from the MVP; no upload/storage surface exists." : status === "Complete" ? `${policy}; direction-specific categories, score bounds, comment length and recommendation validation passed.` : "No direct execution evidence; requires native PostgreSQL, broader route/security/UI fixture, product/operations decision, or performance baseline.");
  results.push(`| ${id} | ${cells[2]} | ${status} | ${evidence} |`);
}
results.push(
  "", "## Executed checks", "", "| Check | Result | Evidence |", "|---|---|---|",
  "| Policy rules | Passed, 12/12 | Seven-day UTC boundary, eligibility gates, category/length/recommendation validation, publication decisions, visibility, moderation rules, scheduler auth, feature switch. |",
  `| Isolated schema integration | Passed, 1/1 | ${schema}; migration-applied PGlite instance, enum/check/unique constraints, transaction rollback, publication writes, rating removal query, response/report uniqueness, audit row. |`,
  `| Scheduled worker integration | Passed, 1/1 | ${worker}; actual worker functions run with a controlled timestamp; publication and reminders re-run idempotently. |`,
  `| Public query/performance integration | Passed, 1/1 | ${performance}; aggregate, cursor, private-direction separation, page cap and index plan checked. |`,
  `| Legacy audit safety | Passed, 1/1 | ${legacyAudit}; explicit local read-only connection, no PII output. |`,
  `| Authenticated browser lifecycle | Passed, 4/4 | ${browser}; authenticated owner/sitter/admin, booking gates, scheduled publication, moderation, response/report, and mobile/keyboard checks. |`,
  "| Existing regression unit suites | Passed, 35/35 | Finance rules, PayHere, encrypted payout details, pagination/performance/cache/dashboard checks, and review policy tests. |",
  "| Booking/finance PGlite integration | Passed, 3/3 | `tests/bookings.integration.test.mjs`; embedded disposable PGlite schema applied the review migration and exercised booking completion, finance/payout regression, and seeded performance queries. |",
  "| Authenticated finance payout browser regression | Passed, 1/1 | `tests/finance-lifecycle.e2e.spec.ts`; isolated browser database, release confirmation dialog, bank details, payout request, and simulated transfer completion. |",
  "| `npx prisma validate` | Passed | Prisma schema valid. |",
  "| `npx tsc --noEmit` | Passed | No TypeScript diagnostics. |",
  "| `npm run lint` | Passed with warnings | 0 errors, 27 existing workspace warnings. |",
  "| Isolated `npm run build` | Passed | Next 16.4.6 production build compiled, passed TypeScript, generated 136 static pages and listed review routes. |",
  "| Native PostgreSQL row-lock/concurrency | Blocked | No local native PostgreSQL server/container was available; the available Prisma Dev engine is PGlite WASM. A two-client `FOR UPDATE` probe stalled. |",
  "| Deployment scheduler | Blocked on external configuration | No hosting-provider scheduler configuration exists in this repository. See production activation requirements in the final verification report. |",
  "", "The database migration was applied only to the two disposable local instances. No production or configured application database was read or modified. Full case evidence and release boundaries are in `REVIEW_SYSTEM_FINAL_VERIFICATION.md`.",
);
fs.writeFileSync("REVIEW_SYSTEM_TEST_RESULTS.md", results.join("\n") + "\n");

const taskRows = taskPlan.split(/\r?\n/).filter((line) => /^\| R\d{2} \|/.test(line));
const progress = [
  "# Review System Progress", "", "**Updated:** 2026-12-13 (Asia/Colombo)", "",
  "This source-and-evidence register reconciles all 32 plan tasks. `Partial` means code exists but the stated acceptance criteria are not fully met or verified. `Not started` means no qualifying implementation evidence was found. No task is called complete solely because its page or route exists.", "",
  "| Task | Status | Source evidence | Acceptance / remaining work |", "|---|---|---|---|",
];
const completedTasks = new Set(["R19"]);
const coded = new Set(["R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09", "R10", "R11", "R12", "R13", "R14", "R15", "R16", "R17", "R18", "R20", "R21", "R22", "R23", "R24", "R26", "R27", "R28", "R29", "R30", "R31", "R32"]);
const sourceEvidence = new Map([
  ["R02", "`scripts/audit-legacy-reviews.mjs`; read-only PGlite inventory ran and returned aggregate counts without PII; production inventory still requires approved read-only access"],
  ["R03", "Protected scheduler and explicit activation runbook exist; provider/secret/alert owner remain external"],
  ["R04", "`prisma/schema.prisma`, review migration; applied only to isolated PGlite; native PG remains unverified"],
  ["R05", "Inventory and quarantine decision documented; no data backfill attempted because author identity and seed provenance are absent from the legacy schema"],
  ["R06", "Owner discovery uses published-only sitter averages/counts; private owner-rating summary reconciliation job not present"],
  ["R07", "`REVIEW_SYSTEM_ENABLED` and `NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED` gate APIs, pages, and navigation; records remain in place during rollback"],
  ["R08", "`modules/reviews/review-system.service.js`, `review-rules.mjs`; policy boundary and owner eligibility exercised"],
  ["R09", "Review service/routes; unique SQL constraint and owner/sitter writes exercised; native concurrent duplicate race open"],
  ["R10", "Owner/sitter scoped APIs and review service; blind read exercised, full IDOR/cache matrix open"],
  ["R11", "Response APIs/service and authenticated browser response; edit deadline/duplicate matrix open"],
  ["R12", "Review/response report APIs and admin lifecycle; valid report and resolution exercised"],
  ["R13", "Admin review service/routes; removal, role denial and audit history exercised"],
  ["R14", "Admin and participant query code has bounded read paths; EXPLAIN/load acceptance open"],
  ["R15", "Review routes use shared rate limiter, role checks, validation, no-store responses; full security matrix open"],
  ["R16", "Booking completion path invokes review notification/event behavior; failure-isolation regression not exercised"],
  ["R17", "Protected `/api/internal/reviews/process`, bounded worker functions; controlled due publication passed"],
  ["R18", "Notification dedupe keys and 3-day/24-hour reminders; controlled retry dedupe passed, delivery/outbox reliability open"],
  ["R19", "Complete by MVP decision: review photos/attachments are explicitly omitted; no upload field, URL, storage, or scanner path exists"],
  ["R20", "Owner review center route/components; core authenticated journey exercised, responsive/a11y open"],
  ["R21", "Booking-bound owner review form; actual submission exercised, full keyboard/a11y matrix open"],
  ["R22", "Owner booking detail includes completed-booking review CTA; status/deadline integration across every booking list remains incomplete"],
  ["R23", "Owner review center and shared response/report actions exist; recipient privacy and full report-status UX not fully verified"],
  ["R24", "Sitter review center/submission routes and API; submit/blind-read lifecycle exercised"],
  ["R26", "Published-only owner-to-sitter rating readers; removal recalculation checked, legacy fallback reconciliation open"],
  ["R27", "Admin review queue, reports, detail/history/moderation routes; core resolution exercised, filters/matrix open"],
  ["R28", "Reasoned moderation dialogs/history/report flow; access logging/appeals and full audit UX open"],
  ["R29", "12 policy + schema/worker/query PGlite + audit + 4 review E2E + 35 regression + booking PGlite + finance E2E checks; native concurrency and full 71-case criteria remain open"],
  ["R30", "Bounded-query and synthetic query-plan tests added; PGlite timing is not a production latency/load baseline"],
  ["R31", "Feature rollback and scheduler activation/runbook documented; host-owned schedule/alerts and staging drill remain external"],
  ["R32", "New surfaces use canonical review tables; legacy synthetic seeder is production-guarded and legacy rows are excluded from canonical reads; retention sign-off remains open"],
]);
for (const line of taskRows) {
  const cells = line.split("|").map((part) => part.trim());
  const id = cells[1];
  const status = completedTasks.has(id) ? "Complete" : coded.has(id) ? "Partial" : "Not started";
  const name = cells[3].replaceAll("|", "\\|");
  const evidence = sourceEvidence.get(id) ?? "No implementation/verification evidence sufficient to meet this task was found in the current workspace review.";
  progress.push(`| ${id} | ${status} | ${evidence} | ${name} |`);
}
progress.push(
  "", "## Environment and completed verification", "",
  "- Two local disposable Prisma Dev instances are distinct and run PostgreSQL-compatible PGlite WASM; migration applied to each, not to application/production data.",
  "- Twelve pure policy tests, schema/worker/query PGlite integrations, one read-only audit test, and four authenticated review browser tests passed.",
  "- The existing 35-test regression selection, 3-test booking/finance embedded-PGlite suite, and authenticated finance payout browser test passed.",
  "- Production build and Prisma schema validation passed. ESLint/TypeScript results are in `REVIEW_SYSTEM_TEST_RESULTS.md`.",
  "- The review scheduler endpoint uses constant-time bearer comparison, requires `REVIEW_CRON_SECRET`, processes bounded batches, deduplicates database events, logs failures, and responds 503 with `Retry-After: 30` for scheduler retries.",
  "", "## Remaining release blockers", "",
  "- Native PostgreSQL integration and multi-connection row-lock/concurrency tests.",
  "- Hosting-provider recurring schedule and production secret provisioning; no provider config was detected in the repository.",
  "- Legacy data inventory/backfill/disposition, retention/privacy policy and moderator operating decisions.",
  "- Remaining API authorization/privacy, UI accessibility/responsive, production-scale performance/load, and native database concurrency cases.",
  "- Secure review attachment pipeline is not implemented; attachments remain out of scope.",
);
fs.writeFileSync("REVIEW_SYSTEM_PROGRESS.md", progress.join("\n") + "\n");
