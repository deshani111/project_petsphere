import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../app/generated/prisma/client.js';

const { Client } = pg;
const migrationNames = [
  '20261021143000_add_user_account_status', '20261118090000_multi_service_bookings',
  '20261120150000_payhere_sandbox', '20261205090000_sitter_finance',
  '20261205093000_payment_chargeback', '20261205094500_payout_retry',
  '20261205100000_nullable_gateway_charges', '20261208110000_finance_release_audit',
  '20261208120000_payout_allocation_and_bank_account',
];

test('independent PostgreSQL connections cannot over-reserve a payout', { skip: !process.env.FINANCE_TEST_POSTGRES_URL }, async t => {
  const adminUrl = new URL(process.env.FINANCE_TEST_POSTGRES_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(adminUrl.hostname), 'Test server must be local');
  assert.equal(adminUrl.pathname, '/template1', 'Use only the named disposable Prisma dev instance');
  const database = `petsphere_finance_${process.pid}`;
  const admin = new Client({ connectionString: adminUrl.href });
  await admin.connect();
  const url = new URL(adminUrl.href); url.pathname = `/${database}`;
  const setup = new Client({ connectionString: url.href });
  let prisma, blocker, observer, hooks;
  let created = false, connected = false;
  t.after(async () => {
    hooks?.deregister();
    if (globalThis.prisma === prisma) delete globalThis.prisma;
    await prisma?.$disconnect();
    await blocker?.end(); await observer?.end();
    if (connected) await setup.end();
    if (created) await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
    await admin.end();
  });
  await admin.query(`CREATE DATABASE ${database} TEMPLATE template0`);
  const createdDatabase = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
  created = createdDatabase.rowCount === 1;
  await setup.connect(); connected = true;
  const databaseInfo = await setup.query('SELECT current_database() AS name, to_regtype(\'"AdvertisementStatus"\') AS existing_type');
  if (databaseInfo.rows[0].name !== database) {
    t.skip('The local database proxy routes every connection to one database; run this concurrency test on PostgreSQL with per-database URLs.');
    return;
  }
  assert.equal(databaseInfo.rows[0].existing_type, null, 'Disposable database must be empty');
  await setup.query(readFileSync(new URL('./fixtures/booking-baseline.sql', import.meta.url), 'utf8'));
  for (const name of migrationNames) {
    await setup.query(readFileSync(new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url), 'utf8'));
  }
  await setup.query(`INSERT INTO users(user_id,first_name,last_name,email,password_hash,role) VALUES
    (10,'Owner','Test','owner@finance.test','unused','pet_owner'),
    (20,'Sitter','Test','sitter@finance.test','unused','pet_sitter');
    INSERT INTO pet_owner(owner_id,user_id) VALUES(1,10);
    INSERT INTO pet_sitter(sitter_id,user_id,is_verified,boarding_capacity) VALUES(1,20,true,2);
    INSERT INTO pet(pet_id,owner_id,pet_name) VALUES(1,1,'Test pet');
    INSERT INTO booking(booking_id,owner_id,sitter_id,pet_id,status,completed_at,total_amount)
      VALUES(1,1,1,1,'completed',NOW(),5000);
    INSERT INTO payment(payment_id,booking_id,amount,status,currency,verified_at,gateway_payment_id)
      VALUES(1,1,5000,'completed','LKR',NOW(),'local-concurrency-payment');
    INSERT INTO sitter_earning(earning_id,payment_id,booking_id,sitter_id,gross_amount,commission_bps,commission_amount,sitter_amount,currency,status,released_at)
      VALUES(1,1,1,1,5000,500,250,4750,'LKR','AVAILABLE',NOW());`);
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href, max: 8 }) });
  globalThis.prisma = prisma;
  hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.[mc]?js$/.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
      for (const ext of ['.js', '.ts']) {
        const path = new URL(specifier + ext, context.parentURL);
        if (existsSync(fileURLToPath(path))) return next(path.href, context);
      }
    }
    return next(specifier, context);
  } });
  const finance = await import('../modules/finance/finance.service.js');
  process.env.BANK_ACCOUNT_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  const bank = await finance.saveSitterBankAccount(1n, {
    accountHolderName: 'Test Sitter', bankName: 'Test Bank', branchName: 'Test Branch', accountNumber: '12345678',
  });
  blocker = new Client({ connectionString: url.href }); observer = new Client({ connectionString: url.href });
  await blocker.connect(); await observer.connect();
  const [blockerPid, observerPid] = await Promise.all([
    blocker.query('SELECT pg_backend_pid() AS pid'), observer.query('SELECT pg_backend_pid() AS pid'),
  ]);
  assert.notEqual(blockerPid.rows[0].pid, observerPid.rows[0].pid);
  await blocker.query('BEGIN');
  await blocker.query('SELECT booking_id FROM booking WHERE booking_id=1 FOR UPDATE');
  const requests = [
    finance.requestPayout(1n, 20n, { amount: '3000.00', bankAccountId: bank.bankAccountId, idempotencyKey: '11111111-1111-4111-8111-111111111111' }),
    finance.requestPayout(1n, 20n, { amount: '3000.00', bankAccountId: bank.bankAccountId, idempotencyKey: '22222222-2222-4222-8222-222222222222' }),
  ];
  let overlapping = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const result = await observer.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND pid <> pg_backend_pid()`);
    if (result.rows[0].n >= 2) { overlapping = true; break; }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  await blocker.query('COMMIT');
  const settled = await Promise.allSettled(requests);
  assert.equal(overlapping, true, 'Two application transactions must overlap on independent connections');
  assert.equal(settled.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal(settled.filter(row => row.status === 'rejected').length, 1);
  const summary = await finance.sitterFinance(1n);
  assert.equal(Number(summary.summary.available), 1750);
  assert.equal(Number(summary.summary.reserved), 3000);
  assert.equal(await prisma.sitter_payout.count(), 1);
  const allocations = await prisma.sitter_payout_allocation.findMany();
  assert.equal(allocations.length, 1);
  assert.equal(Number(allocations[0].amount), 3000);
  console.log('multi-connection payout: 2 blocked transactions, 1 accepted, 1 rejected, available=1750, reserved=3000');
});
