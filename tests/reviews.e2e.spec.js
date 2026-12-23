import { test, expect } from "@playwright/test";
import pg from "pg";
import path from "node:path";

const databaseUrl = process.env.PETSPHERE_E2E_DATABASE_URL;
const axeScriptPath = path.resolve(process.cwd(), "node_modules/axe-core/axe.min.js");
test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query("TRUNCATE review_privilege_restriction, review_moderation_log, review_report, review_response, review_rating, review_entry, notification RESTART IDENTITY CASCADE");
    await db.query('TRUNCATE TABLE "SecurityRateLimit" RESTART IDENTITY CASCADE');
    await db.query("SELECT setval(pg_get_serial_sequence('booking','booking_id'), GREATEST(COALESCE((SELECT MAX(booking_id) FROM booking), 1), 1), true)");
    await db.query("UPDATE booking SET status='completed', completed_at=now()-interval '1 day' WHERE booking_id=2");
  } finally { await db.end(); }
});

async function signedIn(browser, email, expectedPath) {
  const page = await browser.newPage();
  await page.goto("/login");
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill("BrowserSitter1!");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(new RegExp(expectedPath));
  return page;
}

async function createBooking({ ownerId = "900000002", status = "completed", daysAgo = 1, completed = true, sitterId = "900000001" } = {}) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    const pet = await db.query("SELECT pet_id FROM pet WHERE owner_id=$1 ORDER BY pet_id LIMIT 1", [ownerId]);
    const service = await db.query("SELECT service_type_id FROM booking WHERE booking_id=2");
    const completedAt = completed ? new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString().replace("T", " ").replace("Z", "") : null;
    const result = await db.query(
      "INSERT INTO booking(owner_id,sitter_id,pet_id,status,completed_at,service_type_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING booking_id",
      [ownerId, sitterId, pet.rows[0].pet_id, status, completedAt, service.rows[0].service_type_id],
    );
    return String(result.rows[0].booking_id);
  } finally { await db.end(); }
}

test("owner, sitter, and admin can complete the authenticated review lifecycle", async ({ browser }) => {
  const owner = await signedIn(browser, "browser-owner@example.invalid", "/owner");
  const unauthorizedWorker = await owner.evaluate(async () => fetch("/api/internal/reviews/process").then((response) => response.status));
  expect(unauthorizedWorker).toBe(401);
  await owner.goto("/owner/reviews");
  await expect(owner.getByRole("heading", { name: "Reviews" })).toBeVisible();
  const deniedSitterApi = await owner.evaluate(async (id) => fetch(`/api/sitter/reviews?bookingId=${id}`).then((response) => response.status), "2");
  expect(deniedSitterApi).toBe(401);
  const bookingId = "2";
  const ownerEligibility = await owner.evaluate(async (id) => { const response = await fetch(`/api/owner/reviews?bookingId=${id}`); return { status: response.status, body: await response.json() }; }, bookingId);
  expect(ownerEligibility.body.eligible, JSON.stringify(ownerEligibility)).toBe(true);
  const ownerPost = await owner.evaluate(async (id) => fetch("/api/owner/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 5, ratings: [{ category: "PET_CARE_QUALITY", score: 5 }, { category: "COMMUNICATION", score: 5 }, { category: "RELIABILITY", score: 5 }, { category: "PROFESSIONALISM", score: 5 }], wouldRecommend: true, comment: "Reliable care for our test pet." }) }).then((response) => response.json()), bookingId);
  expect(ownerPost.review.status).toBe("PENDING");
  const ownerEdit = await owner.evaluate(async ({ id, reviewId }) => fetch(`/api/owner/reviews/${reviewId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 4, ratings: [{ category: "PET_CARE_QUALITY", score: 4 }, { category: "COMMUNICATION", score: 4 }, { category: "RELIABILITY", score: 4 }, { category: "PROFESSIONALISM", score: 4 }], wouldRecommend: true, comment: "Updated private feedback." }) }).then((response) => response.json()), { id: bookingId, reviewId: ownerPost.review.id });
  expect(ownerEdit.review.id).toBe(ownerPost.review.id);
  expect(ownerEdit.review.comment).toBe("Updated private feedback.");

  const sitter = await signedIn(browser, "browser-sitter@example.invalid", "/sitter");
  await sitter.goto("/sitter/reviews");
  await expect(sitter.getByText("Review center")).toBeVisible();
  const blind = await sitter.evaluate(async (id) => (await fetch(`/api/sitter/reviews?bookingId=${id}`)).json(), bookingId);
  expect(blind.ownReview).toBeNull();
  const sitterPost = await sitter.evaluate(async (id) => fetch("/api/sitter/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 4, ratings: [{ category: "COMMUNICATION", score: 4 }, { category: "PET_INFO_ACCURACY", score: 4 }, { category: "COOPERATION", score: 4 }, { category: "PUNCTUALITY", score: 4 }], comment: "Owner shared helpful care notes." }) }).then((response) => response.json()), bookingId);
  expect(sitterPost.publishedTogether).toBe(true);

  const admin = await signedIn(browser, "browser-admin@example.invalid", "/admin");
  await admin.goto("/admin/reviews");
  await expect(admin.getByRole("heading", { name: "Review Management" })).toBeVisible();
  const list = await admin.evaluate(async () => (await fetch("/api/admin/reviews?status=PUBLISHED")).json());
  const target = list.reviews.find((row) => row.bookingId === bookingId && row.direction === "OWNER_TO_SITTER");
  const receivedByOwner = list.reviews.find((row) => row.bookingId === bookingId && row.direction === "SITTER_TO_OWNER");
  expect(target).toBeTruthy();
  expect(receivedByOwner).toBeTruthy();
  const moderationRow = admin.getByRole("row").filter({ hasText: target.comment });
  const moderationOpener = moderationRow.getByRole("button", { name: "Moderate" });
  await moderationOpener.click();
  const moderationDialog = admin.getByRole("dialog");
  await expect(moderationDialog).toBeVisible();
  await expect.poll(() => moderationDialog.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  await admin.keyboard.press("Escape");
  await expect(moderationDialog).toBeHidden();
  await expect(moderationOpener).toBeFocused();
  const response = await owner.evaluate(async ({ reviewId }) => fetch(`/api/owner/reviews/${reviewId}/response`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: "Thank you for sharing your feedback." }) }).then((result) => result.json()), { reviewId: receivedByOwner.id });
  expect(response.response_id).toBeTruthy();
  const immutable = await owner.evaluate(async ({ reviewId }) => fetch(`/api/owner/reviews/${reviewId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: "2", overallRating: 1, ratings: [], comment: "Attempt to change a published review" }) }).then((result) => result.status), { reviewId: target.id });
  expect(immutable).toBe(409);
  const reviewReportResponse = await owner.request.post(`/api/owner/reviews/${receivedByOwner.id}/reports`, { data: { reason: "OTHER", details: "Synthetic report lifecycle test." } });
  const reviewReport = await reviewReportResponse.json();
  expect(reviewReportResponse.status()).toBe(201);
  expect(reviewReport.report_id).toBeTruthy();
  const duplicateReport = await owner.request.post(`/api/owner/reviews/${receivedByOwner.id}/reports`, { data: { reason: "OTHER", details: "Duplicate report should be denied." } });
  expect(duplicateReport.status()).toBe(409);
  const responseReport = await sitter.evaluate(async ({ responseId }) => fetch(`/api/sitter/review-responses/${responseId}/reports`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "OTHER", details: "Synthetic response report test." }) }).then((result) => result.json()), { responseId: response.response_id });
  expect(responseReport.report_id).toBeTruthy();
  const unauthorizedResolution = await owner.evaluate(async ({ reportId }) => fetch(`/api/admin/reviews/reports/${reportId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "RESOLVED", reason: "Should be rejected" }) }).then((result) => result.status), { reportId: responseReport.report_id });
  expect(unauthorizedResolution).toBe(403);
  const unauthorizedModeration = await owner.evaluate(async (id) => fetch(`/api/admin/reviews/${id}/moderate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "REMOVE", reason: "Should be rejected" }) }).then((response) => response.status), target.id);
  expect(unauthorizedModeration).toBe(403);
  const publicReviews = () => owner.evaluate(async () => (await fetch("/api/owner/sitters/900000001/reviews?limit=10")).json());
  const publicBeforeModeration = await publicReviews();
  expect(publicBeforeModeration.reviews.some((row) => String(row.id) === String(target.id))).toBe(true);
  const hidden = await admin.evaluate(async ({ id }) => fetch(`/api/admin/reviews/${id}/moderate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "HIDE", reason: "Temporarily hide for lifecycle test." }) }).then((response) => response.json()), { id: target.id });
  expect(hidden.status).toBe("HIDDEN");
  expect((await publicReviews()).totalReviews).toBe(0);
  const restored = await admin.evaluate(async ({ id }) => fetch(`/api/admin/reviews/${id}/moderate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "RESTORE", reason: "Restore after review test." }) }).then((response) => response.json()), { id: target.id });
  expect(restored.status).toBe("PUBLISHED");
  expect((await publicReviews()).totalReviews).toBe(1);
  const removal = await admin.evaluate(async (id) => fetch(`/api/admin/reviews/${id}/moderate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "REMOVE", reason: "Synthetic policy test fixture cleanup" }) }).then(async (response) => ({ status: response.status, body: await response.json() })), target.id);
  expect(removal.status).toBe(200);
  const ownerList = await owner.evaluate(async () => (await fetch("/api/owner/reviews")).json());
  expect(ownerList.reviews.some((row) => row.id === target.id)).toBe(false);
  const sitterRatings = await owner.evaluate(async () => (await fetch("/api/owner/sitters")).json());
  expect(sitterRatings.sitters.find((row) => row.id === "900000001").reviewCount).toBe(0);
  const history = await admin.evaluate(async (id) => (await fetch(`/api/admin/reviews/${id}/history`)).json(), target.id);
  expect(history.some((entry) => entry.action === "HIDE" && entry.reason === "Temporarily hide for lifecycle test.")).toBe(true);
  expect(history.some((entry) => entry.action === "RESTORE" && entry.reason === "Restore after review test.")).toBe(true);
  expect(history.some((entry) => entry.action === "REMOVE" && entry.reason === "Synthetic policy test fixture cleanup")).toBe(true);
  const reports = await admin.evaluate(async () => (await fetch("/api/admin/reviews/reports?status=all")).json());
  const reportTarget = reports.find((report) => String(report.report_id) === String(responseReport.report_id));
  expect(reportTarget.target).toBe("RESPONSE");
  const resolution = await admin.evaluate(async ({ reportId }) => fetch(`/api/admin/reviews/reports/${reportId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "RESOLVED", reason: "Reviewed synthetic response report." }) }).then(async (result) => ({ status: result.status, body: await result.json() })), { reportId: responseReport.report_id });
  expect(resolution.status).toBe(200);
  expect(resolution.body.status).toBe("RESOLVED");
  await Promise.all([owner.close(), sitter.close(), admin.close()]);
});

test("eligibility rejects expired, incomplete, unassigned, and cross-account bookings", async ({ browser }) => {
  const expiredId = await createBooking({ daysAgo: 8 });
  const cancelledId = await createBooking({ status: "cancelled" });
  const missingTimestampId = await createBooking({ completed: false });
  const unassignedId = await createBooking({ sitterId: null });
  const foreignId = await createBooking({ ownerId: "900000004" });
  const owner = await signedIn(browser, "browser-owner@example.invalid", "/owner");
  for (const bookingId of [expiredId, cancelledId, missingTimestampId, unassignedId]) {
    const eligibility = await owner.evaluate(async (id) => fetch(`/api/owner/reviews?bookingId=${id}`).then((response) => response.json()), bookingId);
    expect(eligibility.eligible, `booking ${bookingId}`).toBe(false);
  }
  const foreignStatus = await owner.evaluate(async (id) => fetch(`/api/owner/reviews?bookingId=${id}`).then((response) => response.status), foreignId);
  expect(foreignStatus).toBe(404);
  for (const bookingId of [expiredId, cancelledId, missingTimestampId, unassignedId]) {
    const response = await owner.evaluate(async (id) => fetch("/api/owner/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 5, ratings: [{ category: "PET_CARE_QUALITY", score: 5 }, { category: "COMMUNICATION", score: 5 }, { category: "RELIABILITY", score: 5 }, { category: "PROFESSIONALISM", score: 5 }], wouldRecommend: true }) }).then((result) => result.status), bookingId);
    expect(response).toBe(409);
  }
  const pendingCutoffId = await createBooking();
  const pending = await owner.evaluate(async (id) => fetch("/api/owner/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 5, ratings: [{ category: "PET_CARE_QUALITY", score: 5 }, { category: "COMMUNICATION", score: 5 }, { category: "RELIABILITY", score: 5 }, { category: "PROFESSIONALISM", score: 5 }], wouldRecommend: true }) }).then((response) => response.json()), pendingCutoffId);
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query("UPDATE booking SET completed_at=now()-interval '8 days' WHERE booking_id=$1", [pendingCutoffId]);
    await db.query('TRUNCATE TABLE "SecurityRateLimit" RESTART IDENTITY CASCADE');
  }
  finally { await db.end(); }
  const editAfterCutoff = await owner.evaluate(async ({ id, reviewId }) => fetch(`/api/owner/reviews/${reviewId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 4, ratings: [{ category: "PET_CARE_QUALITY", score: 4 }, { category: "COMMUNICATION", score: 4 }, { category: "RELIABILITY", score: 4 }, { category: "PROFESSIONALISM", score: 4 }], wouldRecommend: true }) }).then((response) => response.status), { id: pendingCutoffId, reviewId: pending.review.id });
  expect(editAfterCutoff).toBe(409);
  await owner.close();
});

test("scheduler publishes an expired pending review and rejects participant credentials", async ({ browser }) => {
  const bookingId = await createBooking({ daysAgo: 8 });
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    const due = new Date(Date.now() - 1000).toISOString().replace("T", " ").replace("Z", "");
    const review = await db.query("INSERT INTO review_entry(booking_id,reviewer_user_id,recipient_user_id,sitter_id,direction,status,overall_rating,would_recommend,comment,publish_at) VALUES($1,900000002,900000001,900000001,'OWNER_TO_SITTER','PENDING',2,false,'A due low rating remains valid.', $2) RETURNING review_id", [bookingId, due]);
    await db.query("INSERT INTO review_rating(review_id,category,score) VALUES($1,'PET_CARE_QUALITY',2),($1,'COMMUNICATION',2),($1,'RELIABILITY',2),($1,'PROFESSIONALISM',2)", [review.rows[0].review_id]);
  } finally { await db.end(); }
  const owner = await signedIn(browser, "browser-owner@example.invalid", "/owner");
  const denied = await owner.evaluate(async () => fetch("/api/internal/reviews/process").then((response) => response.status));
  expect(denied).toBe(401);
  const response = await owner.evaluate(async () => fetch("/api/internal/reviews/process", { headers: { Authorization: "Bearer browser-only-review-cron-secret" } }).then(async (result) => ({ status: result.status, body: await result.json() })));
  expect(response.status).toBe(200);
  expect(response.body.publication.publishedReviews).toBe(1);
  const review = await owner.evaluate(async (id) => fetch(`/api/owner/reviews?bookingId=${id}`).then((result) => result.json()), bookingId);
  expect(review.ownReview.status).toBe("PUBLISHED");
  const expiredSubmit = await owner.evaluate(async (id) => fetch("/api/owner/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, overallRating: 5, ratings: [{ category: "PET_CARE_QUALITY", score: 5 }, { category: "COMMUNICATION", score: 5 }, { category: "RELIABILITY", score: 5 }, { category: "PROFESSIONALISM", score: 5 }], wouldRecommend: true }) }).then((result) => result.status), bookingId);
  expect(expiredSubmit).toBe(409);
  await owner.close();
});

test("owner review form stays within a mobile viewport and its rating control supports keyboard arrows", async ({ browser }) => {
  const bookingId = await createBooking();
  const owner = await signedIn(browser, "browser-owner@example.invalid", "/owner");
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto(`/owner/leave-review?bookingId=${bookingId}`);
  const overall = owner.getByRole("radiogroup", { name: "Overall experience" });
  await expect(overall).toBeVisible();
  const width = await owner.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(width).toBe(true);
  const oneStar = overall.getByRole("radio", { name: "1 out of 5 stars" });
  await oneStar.focus();
  await owner.keyboard.press("ArrowRight");
  const twoStars = overall.getByRole("radio", { name: "2 out of 5 stars" });
  await expect(twoStars).toHaveAttribute("aria-checked", "true");
  await expect(twoStars).toBeFocused();
  await owner.close();
});

test("owner, sitter, and admin review pages pass automated WCAG checks", async ({ browser }) => {
  const surfaces = [
    ["browser-owner@example.invalid", "/owner/reviews"],
    ["browser-sitter@example.invalid", "/sitter/reviews"],
    ["browser-admin@example.invalid", "/admin/reviews"],
  ];
  for (const [email, route] of surfaces) {
    const page = await signedIn(browser, email, route.startsWith("/admin") ? "/admin" : route.startsWith("/sitter") ? "/sitter" : "/owner");
    await page.goto(route);
    await page.addScriptTag({ path: axeScriptPath });
    const result = await page.evaluate(async () => window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    }));
    expect(result.violations.map(({ id, impact, description, nodes }) => ({
      id, impact, description, nodes: nodes.map(({ target, any }) => ({
        target,
        contrast: any.map(({ data }) => ({ fgColor: data?.fgColor, bgColor: data?.bgColor, ratio: data?.contrastRatio, expected: data?.expectedContrastRatio })),
      })),
    })), `${route} accessibility violations`).toEqual([]);
    await page.close();
  }
});
