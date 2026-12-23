import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const calls = [];
globalThis.ownerPaymentTest = {
  prisma: { payment: {
    findMany: async options => { calls.push(['findMany', options]); return []; },
    count: async options => { calls.push(['count', options]); return 14; },
    groupBy: async options => { calls.push(['groupBy', options]); return [
      { status: 'completed', _sum: { amount: '900.00' }, _count: { _all: 9 } },
      { status: 'pending', _sum: { amount: '125.50' }, _count: { _all: 2 } },
      { status: 'refunded', _sum: { amount: '25.00' }, _count: { _all: 1 } },
      { status: 'chargeback', _sum: { amount: '40.00' }, _count: { _all: 2 } },
    ]; },
  } },
};
const source = code => 'data:text/javascript,' + encodeURIComponent(code);
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith('/lib/prisma')) return { url: source('export const prisma=globalThis.ownerPaymentTest.prisma'), shortCircuit: true };
  if (specifier.endsWith('/modules/bookings/booking-http')) return { url: source('export const endpoint=handler=>handler;export const json=(data,status=200)=>Response.json(data,{status});export const owner=async()=>9n'), shortCircuit: true };
  if (specifier.startsWith('.') && !/\.[mc]?js$/.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
    const url = new URL(specifier + '.js', context.parentURL);
    if (existsSync(fileURLToPath(url))) return next(url.href, context);
  }
  return next(specifier, context);
} });
const { GET } = await import('../app/api/owner/payments/route.js');
test.after(() => { hooks.deregister(); delete globalThis.ownerPaymentTest; });

test('owner payment history queries one bounded filtered page and database totals', async () => {
  const response = await GET(new Request('http://localhost/api/owner/payments?page=2&status=Paid&search=42'));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.pagination.page, 2);
  assert.equal(data.pagination.pageSize, 6);
  assert.equal(data.pagination.total, 14);
  assert.equal(data.pagination.pages, 3);
  assert.deepEqual(data.summary, { paidAmount: 900, pendingAmount: 125.5, refundedAmount: 25, chargebackAmount: 40 });
  const [list, count, groups] = calls;
  assert.equal(list[1].skip, 6);
  assert.equal(list[1].take, 6);
  assert.deepEqual(list[1].where.booking, { owner_id: 9n });
  assert.deepEqual(count[1].where.status, { in: ['paid', 'completed'] });
  assert.deepEqual(groups[1].where, { booking: { owner_id: 9n } });
});

test('owner payment filters are validated before querying', async () => {
  const before = calls.length;
  assert.equal((await GET(new Request('http://localhost/api/owner/payments?page=0'))).status, 400);
  assert.equal((await GET(new Request('http://localhost/api/owner/payments?status=arbitrary'))).status, 400);
  assert.equal(calls.length, before);
});
