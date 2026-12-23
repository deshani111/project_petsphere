import { test, expect } from '@playwright/test';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { randomUUID } from 'node:crypto';

test.skip(!process.env.PETSPHERE_E2E_DATABASE_URL, 'Requires the disposable local browser database.');

test('authenticated release, bank account, payout request and simulated completion', async ({ browser }) => {
  test.setTimeout(60000);
  const url = new URL(process.env.PETSPHERE_E2E_DATABASE_URL!);
  expect(['localhost', '127.0.0.1']).toContain(url.hostname);
  expect(url.pathname).toBe('/template1');
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  const suffix = Date.now().toString(36);
  const base = 1000000000 + Math.floor(Math.random() * 100000000);
  const ownerId = base, sitterId = base + 1, adminId = base + 2;
  const ownerEmail = `finance-owner-${suffix}@example.invalid`;
  const sitterEmail = `finance-sitter-${suffix}@example.invalid`;
  const adminEmail = `finance-admin-${suffix}@example.invalid`;
  const password = 'FinanceBrowser1!';
  const hash = await bcrypt.hash(password, 10);
  try {
    for (const [id, email, role] of [[ownerId, ownerEmail, 'pet_owner'], [sitterId, sitterEmail, 'pet_sitter'], [adminId, adminEmail, 'admin']] as const) {
      await db.query('INSERT INTO users(user_id,first_name,last_name,email,password_hash,role,is_verified,"emailVerified",account_status) VALUES($1,$2,$3,$4,$5,$6,true,true,\'active\')', [id, 'Finance', role, email, hash, role]);
    }
    await db.query('INSERT INTO pet_owner(owner_id,user_id) VALUES($1,$1)', [ownerId]);
    await db.query('INSERT INTO pet_sitter(sitter_id,user_id,is_verified,boarding_capacity) VALUES($1,$1,true,2)', [sitterId]);
    await db.query('INSERT INTO admin(admin_id,user_id) VALUES($1,$1)', [adminId]);
    await db.query('INSERT INTO pet(pet_id,owner_id,pet_name) VALUES($1,$2,\'Finance Test Pet\')', [base + 3, ownerId]);
    await db.query('INSERT INTO booking(booking_id,owner_id,sitter_id,pet_id,status,completed_at,total_amount) VALUES($1,$2,$3,$4,\'completed\',NOW(),5000)', [base + 4, ownerId, sitterId, base + 3]);
    await db.query('INSERT INTO payment(payment_id,booking_id,amount,status,currency,verified_at,gateway_payment_id) VALUES($1,$2,5000,\'completed\',\'LKR\',NOW(),$3)', [base + 5, base + 4, `test-${suffix}`]);
    await db.query('INSERT INTO sitter_earning(earning_id,payment_id,booking_id,sitter_id,gross_amount,commission_bps,commission_amount,sitter_amount,currency,status) VALUES($1,$2,$3,$4,5000,500,250,4750,\'LKR\',\'PENDING\')', [base + 6, base + 5, base + 4, sitterId]);
  } finally { await db.end(); }

  const baseURL = process.env.PETSPHERE_E2E_BASE_URL || (process.env.PETSPHERE_E2E_PRODUCTION === '1' ? 'http://localhost:3101' : 'http://localhost:3100');
  const admin = await browser.newContext({ baseURL });
  const sitter = await browser.newContext({ baseURL });
  try {
    for (const [context, email] of [[admin, adminEmail], [sitter, sitterEmail]] as const) {
      const response = await context.request.post('/api/auth/login', {
        data: { email, password },
        headers: { 'x-real-ip': 'unknown', 'x-forwarded-for': randomUUID() },
      });
      expect(response.status(), `${email} login`).toBe(200);
    }
    const financeApi = await admin.request.get(`/api/admin/finance?sitterId=${sitterId}`);
    expect(financeApi.status(), await financeApi.text()).toBe(200);
    const adminPage = await admin.newPage();
    await adminPage.goto('/admin/finance');
    await expect(adminPage.getByRole('heading', { name: 'Finance operations' })).toBeVisible();
    await adminPage.getByRole('button', { name: 'Filters' }).click();
    await adminPage.getByLabel('Sitter ID').fill(String(sitterId));
    const earningRow = adminPage.getByRole('row').filter({ hasText: sitterEmail });
    await expect(earningRow.getByRole('button', { name: 'Release funds' })).toBeVisible();
    await earningRow.getByRole('button', { name: 'Release funds' }).click();
    await adminPage.getByRole('dialog', { name: 'Release funds?' }).getByRole('button', { name: 'Release funds' }).click();
    await expect(adminPage.getByRole('status').getByText('Finance record updated.')).toBeVisible();

    const sitterPage = await sitter.newPage();
    const earningsResponsePromise = sitterPage.waitForResponse(response => new URL(response.url()).pathname === '/api/sitter/earnings');
    await sitterPage.goto('/sitter/earnings', { waitUntil: 'domcontentloaded' });
    const earningsResponse = await earningsResponsePromise;
    expect(earningsResponse.status()).toBe(200);
    const earningsPayload = await earningsResponse.json();
    expect(earningsPayload.transactions).toEqual(expect.arrayContaining([
      expect.objectContaining({ earningStatus: 'AVAILABLE', withdrawableAmount: 4750 }),
    ]));
    await expect(sitterPage.locator('tbody tr').filter({ hasText: 'withdrawable' })).toHaveCount(1);
    await sitterPage.getByRole('button', { name: 'Add account' }).click();
    await sitterPage.getByLabel('Account holder name').fill('Finance Test Sitter');
    await sitterPage.getByLabel('Bank name').fill('Test Bank');
    await sitterPage.getByLabel('Branch name').fill('Test Branch');
    await sitterPage.getByLabel('Account number').fill('12345678');
    const bankSaveResponse = sitterPage.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === '/api/sitter/finance/bank-account' && response.request().method() === 'PUT';
    }, { timeout: 15000 });
    await sitterPage.getByRole('button', { name: 'Save bank account' }).click();
    const bankSave = await bankSaveResponse;
    const bankSaveBody = await bankSave.json();
    expect(bankSave.status(), JSON.stringify(bankSaveBody)).toBe(200);
    await expect(sitterPage.getByText('Test Bank, Test Branch', { exact: true })).toBeVisible();
    await expect(sitterPage.getByText('•••• 5678')).toBeVisible();
    await sitterPage.getByLabel('Amount (LKR)').fill('3000');
    await sitterPage.getByRole('button', { name: 'Request payout' }).dblclick();
    await expect(sitterPage.getByText(/Payout request #.*submitted/)).toBeVisible();
    await expect(sitterPage.getByText(/withdrawable Rs\. 1,750\.00/)).toBeVisible();

    await adminPage.reload();
    await adminPage.getByRole('button', { name: 'Filters' }).click();
    await adminPage.getByLabel('Sitter ID').fill(String(sitterId));
    const payoutRow = adminPage.getByRole('row').filter({ hasText: sitterEmail });
    await expect(payoutRow.getByRole('button', { name: 'Mark processing' })).toBeVisible();
    await payoutRow.getByRole('button', { name: 'Mark processing' }).click();
    await expect(payoutRow.getByRole('button', { name: 'Confirm transfer' })).toBeVisible();
    const transferReference = `TEST-BANK-${suffix}`;
    await payoutRow.getByRole('button', { name: 'Confirm transfer' }).click();
    const transferDialog = adminPage.getByRole('dialog', { name: 'Confirm transfer' });
    await transferDialog.getByLabel('Bank transfer reference').fill(transferReference);
    await transferDialog.getByLabel('Actual transfer date').fill(new Date().toISOString().slice(0, 10));
    await transferDialog.getByRole('button', { name: 'Confirm transfer' }).click();
    await expect(payoutRow.getByText(transferReference)).toBeVisible();
    await sitterPage.reload();
    await expect(sitterPage.getByText('Paid out', { exact: true })).toBeVisible();
    await expect(sitterPage.getByRole('region', { name: 'Payout history' }).getByText(transferReference)).toBeVisible();
    await expect(sitterPage.getByText(/withdrawable Rs\. 1,750\.00/)).toBeVisible();
  } finally { await Promise.allSettled([admin.close(), sitter.close()]); }
});
