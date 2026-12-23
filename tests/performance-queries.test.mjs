import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const calls = [];
let groupCalls = 0;
let feeCalls = 0;
let payoutCalls = 0;
globalThis.performanceTest = {
  admin: { id: '1' }, snapshots: 0,
  prisma: {
    payment: {
      findMany: async options => {
        calls.push(options);
        return [{ payment_id: 1n, payment_date: new Date(), amount: '100.00', status: 'completed',
          earnings: { commission_amount: '10.00', sitter_amount: '90.00', earning_adjustment: '0', payout: [{ amount: '90.00', status: 'COMPLETED' }] }, booking: null }];
      },
      count: async ({ where }) => where.status === 'completed' ? 29 : 42,
      groupBy: async () => {
        const amount = groupCalls++ % 2 === 0 ? '100.00' : '50.00';
        return [{ status: 'completed', _sum: { amount }, _count: { _all: 1 } }];
      },
    },
    sitter_earning: { aggregate: async () => ({ _sum: { commission_amount: feeCalls++ % 2 === 0 ? '10.00' : '5.00' } }) },
    sitter_payout: { aggregate: async () => ({ _sum: { amount: payoutCalls++ % 2 === 0 ? '90.00' : '45.00' } }) },
    service_type: { findMany: async () => [{ name: 'Pet Sitting' }, { name: 'Pet Boarding' }] },
  },
};
const source = code => 'data:text/javascript,' + encodeURIComponent(code);
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'next/server') return next('next/server.js', context);
  if (specifier.endsWith('/lib/prisma')) return { url: source('export const prisma=globalThis.performanceTest.prisma'), shortCircuit: true };
  if (specifier.endsWith('/modules/admin/admin.service')) return { url: source('export const getCurrentAdmin=async()=>globalThis.performanceTest.admin'), shortCircuit: true };
  if (specifier.endsWith('/modules/finance/finance.service')) return { url: source('export const financeOverview=async()=>{globalThis.performanceTest.snapshots++;return {sentinel:true}}'), shortCircuit: true };
  if (specifier.startsWith('.') && !/\.[mc]?js$/.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
    const url = new URL(specifier + '.js', context.parentURL);
    if (existsSync(fileURLToPath(url))) return next(url.href, context);
  }
  return next(specifier, context);
} });
const { GET } = await import('../app/api/admin/earnings/route.js');
test.after(() => { hooks.deregister(); delete globalThis.performanceTest; });

test('earnings list opt-out preserves totals and avoids financial snapshot and comparison rows', async () => {
  const response = await GET(new Request('http://localhost/api/admin/earnings?includeFinancialSummary=false'));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(globalThis.performanceTest.snapshots, 0);
  assert.equal(data.summary.totalVolume, 100);
  assert.equal(data.summary.platformFees, 10);
  assert.equal(data.summary.successfulPayouts, 90);
  assert.equal(data.summary.volumeTrend, 100);
  assert.equal(data.summary.feeTrend, 100);
  assert.equal(data.summary.payoutTrend, 100);
  assert.equal(data.transactions[0].amountLabel, 'Rs. 100.00');
  assert.equal(calls.length, 1, 'comparison must not materialize payment rows');
  assert.equal(calls[0].select.customer, undefined, 'do not load customer JSON');
});

test('legacy API consumers retain the financial summary', async () => {
  const data = await (await GET(new Request('http://localhost/api/admin/earnings'))).json();
  assert.deepEqual(data.financialSummary, { sentinel: true });
  assert.equal(globalThis.performanceTest.snapshots, 1);
});

test('history pagination applies database filters and returns matching count and service options', async () => {
  const response = await GET(new Request('http://localhost/api/admin/earnings?includeFinancialSummary=false&page=3&status=paid&service=Pet%20Sitting'));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.page, 3);
  assert.equal(data.pageSize, 12);
  assert.equal(data.totalPages, 3);
  assert.equal(data.totalTransactions, 29);
  assert.deepEqual(data.serviceOptions, ['Pet Sitting', 'Pet Boarding']);
  assert.equal(calls.at(-1).skip, 24);
  assert.equal(calls.at(-1).take, 12);
  assert.equal(calls.at(-1).where.status, 'completed');
  assert.equal(calls.at(-1).where.booking.service_type.name, 'Pet Sitting');
});

test('authorization still rejects before issuing earnings queries', async () => {
  globalThis.performanceTest.admin = null;
  const count = calls.length;
  assert.equal((await GET(new Request('http://localhost/api/admin/earnings?includeFinancialSummary=false'))).status, 403);
  assert.equal(calls.length, count);
});
