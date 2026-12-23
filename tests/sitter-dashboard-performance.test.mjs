import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const calls = [];
globalThis.sitterDashboardTest = {
  sitter: { sitter_id: 7n, user_id: 8n, profile_image: null, is_verified: true, users: { first_name: 'Test', last_name: 'Sitter' } },
  prisma: {
    booking: {
      groupBy: async (options) => { calls.push(['groupBy', options]); return [
        { status: 'completed', _count: { _all: 4 }, _sum: { total_amount: '400.00' } },
        { status: 'pending', _count: { _all: 3 }, _sum: { total_amount: '300.00' } },
        { status: 'cancelled', _count: { _all: 1 }, _sum: { total_amount: '50.00' } },
        { status: 'rejected', _count: { _all: 2 }, _sum: { total_amount: '80.00' } },
      ]; },
      aggregate: async (options) => { calls.push(['aggregate', options]); return { _sum: { total_amount: '125.00' } }; },
      count: async (options) => { calls.push(['count', options]); return 6; },
    },
    message: { count: async (options) => { calls.push(['message', options]); return 2; } },
    notification: { count: async (options) => { calls.push(['notification', options]); return 5; } },
    review_entry: { aggregate: async (options) => { calls.push(['reviewEntry', options]); return { _avg: { overall_rating: '4.50' }, _count: { _all: 9 } }; } },
    pet_sitter_service: { count: async (options) => { calls.push(['service', options]); return 3; } },
  },
  listSitterBookings: async (id, where, options) => {
    calls.push(['preview', id, where, options]);
    return where.status === 'pending' ? [{ id: '1' }] : [{ id: '2' }, { id: '3' }];
  },
};

const source = code => 'data:text/javascript,' + encodeURIComponent(code);
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'next/server') return next('next/server.js', context);
  if (specifier.endsWith('/lib/prisma')) return { url: source('export const prisma=globalThis.sitterDashboardTest.prisma'), shortCircuit: true };
  if (specifier.endsWith('/modules/sitter/sitter.service')) return { url: source('export const getCurrentSitter=async()=>globalThis.sitterDashboardTest.sitter'), shortCircuit: true };
  if (specifier.endsWith('/modules/bookings/booking.service')) return { url: source('export const listSitterBookings=(...args)=>globalThis.sitterDashboardTest.listSitterBookings(...args)'), shortCircuit: true };
  if (specifier.startsWith('.') && !/\.[mc]?js$/.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
    const url = new URL(specifier + '.js', context.parentURL);
    if (existsSync(fileURLToPath(url))) return next(url.href, context);
  }
  return next(specifier, context);
} });
const { GET } = await import('../app/api/sitter/dashboard/route.js');
test.after(() => { hooks.deregister(); delete globalThis.sitterDashboardTest; });

test('sitter dashboard aggregates counts and amounts and reads only bounded booking previews', async () => {
  const response = await GET();
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(data.stats, {
    totalBookings: 10, pending: 3, upcoming: 6, completed: 4, cancelled: 3,
    totalEarnings: 400, monthEarnings: 125, averageRating: 4.5, reviewCount: 9,
    activeServices: 3, unreadMessages: 2, unreadNotifications: 5,
  });
  assert.deepEqual(data.pending, [{ id: '1' }]);
  assert.deepEqual(data.upcomingBookings, [{ id: '2' }, { id: '3' }]);
  const previews = calls.filter(([kind]) => kind === 'preview');
  assert.deepEqual(previews.map(([, , where, options]) => [where.status, options.take]), [['pending', 2], [{ in: ['confirmed', 'in_progress'] }, 5]]);
  assert.equal(calls.some(([kind]) => kind === 'findMany'), false);
});

test('sitter dashboard preserves authorization before issuing queries', async () => {
  globalThis.sitterDashboardTest.sitter = null;
  const priorCalls = calls.length;
  assert.equal((await GET()).status, 401);
  assert.equal(calls.length, priorCalls);
});
