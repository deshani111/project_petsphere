import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const calls = [];
globalThis.adminDashboardTest = {
  revenueRows: [
    { date: '2026-12-10', amount: 250.5, count: 3 },
    { date: '2026-12-11', amount: 100, count: 1 },
  ],
  prisma: {
    $queryRaw: async (strings, ...values) => { calls.push(['revenue', strings.join('?'), values]); return globalThis.adminDashboardTest.revenueRows; },
    users: { count: async () => 0, findMany: async () => [] },
    pet_sitter: { count: async () => 0, findMany: async () => [] },
    booking: { count: async () => 0, findMany: async () => [] },
    service_type: { findMany: async () => [] },
  },
};
const source = code => 'data:text/javascript,' + encodeURIComponent(code);
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith('/lib/prisma')) return { url: source('export const prisma=globalThis.adminDashboardTest.prisma'), shortCircuit: true };
  if (specifier.endsWith('/lib/authorization')) return { url: source('export const authorizeAdmin=async()=>({})'), shortCircuit: true };
  if (specifier.endsWith('/modules/sitter/verification-documents')) return { url: source('export const VERIFICATION_DOCUMENT_TYPES=[]'), shortCircuit: true };
  if (specifier.startsWith('.') && !/\.[mc]?js$/.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
    const url = new URL(specifier + '.js', context.parentURL);
    if (existsSync(fileURLToPath(url))) return next(url.href, context);
  }
  return next(specifier, context);
} });
const { getAdminDashboardData } = await import('../modules/admin/admin.service.js');
test.after(() => { hooks.deregister(); delete globalThis.adminDashboardTest; });

test('admin revenue history is returned as daily/monthly database aggregates, not payment rows', async () => {
  const data = await getAdminDashboardData();
  assert.deepEqual(data.revenue, globalThis.adminDashboardTest.revenueRows);
  assert.equal(calls.length, 1);
  assert.match(calls[0][1], /date_trunc\('day', payment_date\)/);
  assert.match(calls[0][1], /date_trunc\('month', payment_date\)/);
  assert.match(calls[0][1], /SUM\(amount\)/);
  assert.match(calls[0][1], /COUNT\(\*\)/);
});
