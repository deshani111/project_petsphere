import { startReviewPgliteDatabase } from "../tests/helpers/review-pglite-server.mjs";

const isolated = await startReviewPgliteDatabase();
console.log(`REVIEW_TEST_DATABASE_URL=${isolated.connectionString}`);
let closing = false;
const close = async () => {
  if (closing) return;
  closing = true;
  await isolated.close();
  process.exit(0);
};
process.once("SIGINT", close);
process.once("SIGTERM", close);
await new Promise(() => {});
