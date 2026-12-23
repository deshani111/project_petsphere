import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import bcrypt from 'bcrypt';

const connectionString = process.env.PETSPHERE_E2E_DATABASE_URL;
assert.ok(connectionString, 'Set PETSPHERE_E2E_DATABASE_URL to a disposable local Prisma dev database.');
const url = new URL(connectionString);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
assert.equal(url.pathname, '/template1');

const client = new pg.Client({ connectionString });
await client.connect();
try {
  const result = await client.query("SELECT to_regclass('public.users') AS users");
  assert.equal(result.rows[0].users, null, 'Browser test database must be empty. Use a fresh named Prisma dev instance.');
  await client.query(readFileSync(new URL('./fixtures/booking-baseline.sql', import.meta.url), 'utf8'));
  for (const name of [
    '20261021143000_add_user_account_status', '20261118090000_multi_service_bookings', '20261119090000_owner_profile_features',
    '20261120150000_payhere_sandbox', '20261130_security_hardening',
    '20261205090000_sitter_finance', '20261205093000_payment_chargeback',
    '20261205094500_payout_retry', '20261205100000_nullable_gateway_charges',
    '20261208110000_finance_release_audit', '20261208120000_payout_allocation_and_bank_account',
    '20261213100000_account_deletion_anonymization',
    '20261213110000_review_booking_event_outbox',
  ]) {
    await client.query(readFileSync(new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url), 'utf8'));
  }
  const demoPassword = await bcrypt.hash('BrowserSitter1!', 10);
  for (const [userId, firstName, role, email] of [
    [900000001, 'Sitter', 'pet_sitter', 'browser-sitter@example.invalid'],
    [900000002, 'Owner', 'pet_owner', 'browser-owner@example.invalid'],
    [900000003, 'Admin', 'admin', 'browser-admin@example.invalid'],
    [900000004, 'OtherOwner', 'pet_owner', 'browser-other-owner@example.invalid'],
  ]) {
    await client.query(
      'INSERT INTO users(user_id,first_name,last_name,email,password_hash,role,is_verified,"emailVerified",account_status) VALUES($1,$2,$3,$4,$5,$6,true,true,\'active\')',
      [userId, 'Browser', firstName, email, demoPassword, role],
    );
  }
  await client.query('INSERT INTO pet_sitter(sitter_id,user_id,is_verified,boarding_capacity) VALUES(900000001,900000001,true,2)');
  await client.query('INSERT INTO pet_owner(owner_id,user_id) VALUES(900000002,900000002)');
  await client.query('INSERT INTO admin(admin_id,user_id) VALUES(900000003,900000003)');
  await client.query('INSERT INTO pet_owner(owner_id,user_id) VALUES(900000004,900000004)');
  await client.query("INSERT INTO pet(owner_id,pet_name,species) VALUES(900000004,'Other Browser Pet','Dog')");
  console.log('Disposable browser database initialized.');
} finally {
  await client.end();
}
