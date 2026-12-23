import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import bcrypt from "bcrypt";

const migrations = [
  "20261021143000_add_user_account_status",
  "20261118090000_multi_service_bookings",
  "20261119090000_owner_profile_features",
  "20261120150000_payhere_sandbox",
  "20261130_security_hardening",
  "20261205090000_sitter_finance",
  "20261205093000_payment_chargeback",
  "20261205094500_payout_retry",
  "20261205100000_nullable_gateway_charges",
  "20261208110000_finance_release_audit",
  "20261208120000_payout_allocation_and_bank_account",
  "20261212120000_review_system",
  "20261213100000_account_deletion_anonymization",
  "20261213110000_review_booking_event_outbox",
];

export async function startReviewPgliteDatabase() {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1", maxConnections: 8 });
  let prisma;
  try {
    await db.exec(await readFile(new URL("../fixtures/booking-baseline.sql", import.meta.url), "utf8"));
    for (const name of migrations) {
      await db.exec(await readFile(new URL(`../../prisma/migrations/${name}/migration.sql`, import.meta.url), "utf8"));
    }
    const passwordHash = await bcrypt.hash("BrowserSitter1!", 10);
    await db.exec(`
      INSERT INTO users(user_id,first_name,last_name,email,password_hash,role,is_verified,"emailVerified",account_status)
      VALUES (900000001,'Browser','Sitter','browser-sitter@example.invalid','${passwordHash}','pet_sitter',true,true,'active'),
             (900000002,'Browser','Owner','browser-owner@example.invalid','${passwordHash}','pet_owner',true,true,'active'),
             (900000003,'Browser','Admin','browser-admin@example.invalid','${passwordHash}','admin',true,true,'active'),
             (900000004,'Other','Owner','browser-other-owner@example.invalid','${passwordHash}','pet_owner',true,true,'active');
      INSERT INTO pet_sitter(sitter_id,user_id,is_verified,boarding_capacity) VALUES (900000001,900000001,true,2);
      INSERT INTO pet_owner(owner_id,user_id) VALUES (900000002,900000002),(900000004,900000004);
      INSERT INTO admin(admin_id,user_id) VALUES (900000003,900000003);
      INSERT INTO pet(pet_id,owner_id,pet_name,species) VALUES (900000002,900000002,'Review Test Pet','Dog'),(900000004,900000004,'Other Review Pet','Dog');
      INSERT INTO service_type(service_type_id,name) VALUES (900000001,'Review Test Service');
      INSERT INTO booking(booking_id,owner_id,sitter_id,pet_id,service_type_id,status,completed_at,total_amount)
      VALUES (2,900000002,900000001,900000002,900000001,'completed',now()-interval '1 day',1000);
    `);
    await server.start();
    const connectionString = `postgres://postgres:postgres@${server.getServerConn()}/template1?sslmode=disable`;
    const [{ PrismaPg }, { PrismaClient }] = await Promise.all([
      import("@prisma/adapter-pg"),
      import("../../app/generated/prisma/client.js"),
    ]);
    process.env.NODE_ENV = "production";
    process.env.DATABASE_URL = connectionString;
    delete process.env.PETSPHERE_E2E_DATABASE_URL;
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
    globalThis.prisma = prisma;
    return {
      db,
      server,
      prisma,
      connectionString,
      async close() {
        if (globalThis.prisma === prisma) delete globalThis.prisma;
        await prisma.$disconnect();
        await server.stop();
        await db.close();
      },
    };
  } catch (error) {
    await server.stop().catch(() => {});
    await db.close().catch(() => {});
    throw error;
  }
}
