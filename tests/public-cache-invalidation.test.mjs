import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const calls = [];
const cacheEntries = [];
const blogCalls = [];
const pendingPost = {
  blog_id: 1n, author_user_id: 2n, title: 'A short test post', content: 'A small amount of test content.',
  medical_notes: '{"status":"pending"}', created_date: new Date('2026-01-01T00:00:00Z'),
  users: { user_id: 2n, first_name: 'Test', last_name: 'Author', full_name: 'Test Author' },
};
globalThis.publicCacheTest = {
  calls,
  cacheEntries,
  prisma: {
    advertisement: {
      count: async () => { calls.push('count'); return 61; },
      findMany: async () => { calls.push('findMany'); return []; },
      updateMany: async () => ({ count: 1 }),
    },
    blog_post: {
      findMany: async () => { blogCalls.push('findMany'); return []; },
      findUnique: async () => { blogCalls.push('findUnique'); return pendingPost; },
      updateMany: async () => ({ count: 1 }),
    },
  },
};

const source = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith('/lib/prisma')) {
    return { url: source('export const prisma=globalThis.publicCacheTest.prisma'), shortCircuit: true };
  }
  if (specifier === 'next/cache') {
    return { url: source(`
      export function unstable_cache(fn,key,options){
        const entry={fn,key,options,value:undefined,loaded:false};
        globalThis.publicCacheTest.cacheEntries.push(entry);
        return async()=>{if(!entry.loaded){entry.value=await fn();entry.loaded=true;}return entry.value;};
      }
      export function revalidateTag(tag,options){
        globalThis.publicCacheTest.revalidations ||= [];
        globalThis.publicCacheTest.revalidations.push({tag,options});
        for(const entry of globalThis.publicCacheTest.cacheEntries){if(entry.options.tags.includes(tag))entry.loaded=false;}
      }
    `), shortCircuit: true };
  }
  if (specifier.startsWith('.') && !/\.[mc]?js$/.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
    const url = new URL(`${specifier}.js`, context.parentURL);
    if (existsSync(fileURLToPath(url))) return next(url.href, context);
  }
  return next(specifier, context);
} });

const marketplace = await import('../modules/marketplace/marketplace.service.js');
const blogs = await import('../modules/admin/blog.service.js');
test.after(() => { hooks.deregister(); delete globalThis.publicCacheTest; });

test('public marketplace cache shares approved results and moderation invalidates the tagged entry', async () => {
  const first = await marketplace.getPublicMarketplaceSnapshot();
  const second = await marketplace.getPublicMarketplaceSnapshot();
  assert.deepEqual(first, { count: 61, listings: [] });
  assert.deepEqual(second, first);
  assert.equal(calls.filter((call) => call === 'findMany').length, 1);
  const config = cacheEntries.find((entry) => entry.key.includes('petsphere-public-marketplace-v1'));
  assert.equal(config.options.revalidate, 60);
  assert.deepEqual(config.options.tags, ['petsphere-public-marketplace']);

  assert.deepEqual(await marketplace.moderateListing('42', '9', 'reject', 'duplicate'), { status: 'rejected' });
  assert.deepEqual(globalThis.publicCacheTest.revalidations.at(-1), {
    tag: 'petsphere-public-marketplace', options: { expire: 0 },
  });
  await marketplace.getPublicMarketplaceSnapshot();
  assert.equal(calls.filter((call) => call === 'findMany').length, 2);
});

test('approved blog cache is shared and pending-post approval invalidates it', async () => {
  assert.deepEqual(await blogs.listPublicBlogPosts(), []);
  assert.deepEqual(await blogs.listPublicBlogPosts(), []);
  assert.equal(blogCalls.filter((call) => call === 'findMany').length, 1);
  const config = cacheEntries.find((entry) => entry.key.includes('petsphere-public-approved-blogs-v1'));
  assert.equal(config.options.revalidate, 60);
  assert.deepEqual(config.options.tags, ['petsphere-public-approved-blogs']);

  const result = await blogs.decidePendingAdminBlogPost('1', 'approve');
  assert.equal(result.outcome, 'updated');
  assert.deepEqual(globalThis.publicCacheTest.revalidations.at(-1), {
    tag: 'petsphere-public-approved-blogs', options: { expire: 0 },
  });
});
