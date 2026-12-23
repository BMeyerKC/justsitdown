import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAccount } from './account.ts';
import type { SignIn, User } from './signIn.ts';
import { noProgress, type Progress } from './ui/progress.ts';

const stars = (all: Record<string, number>): Progress => ({ stars: all, rulebooks: {} });

/** A browser with a player, and a server that remembers. */
function setUp({ here = noProgress(), there = noProgress(), signedInBefore = false } = {}) {
  const saved = new Map(signedInBefore ? [['justsitdown.account', 'on']] : []);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k),
  });
  let onChange: (user: User | null) => void = () => {};
  const user: User = { email: 'sam@example.com', token: async () => 'abc' };
  const signIn = {
    watch: (listener: typeof onChange) => {
      onChange = listener;
      onChange(signedInBefore ? user : null);
    },
    signOut: vi.fn(async () => onChange(null)),
  };
  const server = {
    progress: there,
    status: 200,
    /** Resolves before the server answers. */
    gate: Promise.resolve(),
    requests: [] as { method: string; body: Progress | undefined; token: string }[],
    busy: 0,
  };
  vi.stubGlobal('fetch', async (_: string, init: { method: string; body?: string; headers: Record<string, string> }) => {
    expect(server.busy++).toBe(0); // never two at once
    const body = init.body ? JSON.parse(init.body) as Progress : undefined;
    server.requests.push({ method: init.method, body, token: init.headers.Authorization });
    await server.gate;
    server.busy--;
    if (server.status === 0) throw new TypeError('offline');
    const ok = server.status < 300;
    if (ok && body) server.progress = { stars: { ...server.progress.stars, ...body.stars }, rulebooks: {} };
    return { ok, status: server.status, json: async () => server.progress };
  });
  const browser = { progress: here };
  const load = vi.fn(async () => signIn as unknown as SignIn);
  const changed = vi.fn();
  const account = createAccount({ load, read: () => browser.progress, keep: (p) => void (browser.progress = p), changed });
  return { account, browser, server, signIn, load, changed, saved, enter: () => onChange(user) };
}
const settled = () => new Promise((resolve) => setTimeout(resolve));
/** Someone signed in, with everything sent. */
async function signedIn(options = {}) {
  const all = setUp(options);
  await all.account.open();
  all.enter();
  await settled();
  return all;
}

beforeEach(() => void vi.useRealTimers());
afterEach(() => void vi.unstubAllGlobals());

it('loads nothing for someone who never signed in', async () => {
  const { account, load, server } = setUp();
  account.resume();
  expect(await account.sync()).toBe(true);
  expect(load).not.toHaveBeenCalled();
  expect(server.requests).toEqual([]);
});

it('brings the progress of this browser and the account together', async () => {
  const { account, browser, server, saved } = await signedIn({ here: stars({ a: 2 }), there: stars({ b: 3 }) });
  expect(account.email).toBe('sam@example.com');
  expect(server.requests).toEqual([{ method: 'POST', body: stars({ a: 2 }), token: 'Bearer abc' }]);
  expect(browser.progress).toEqual(stars({ a: 2, b: 3 }));
  expect(saved.get('justsitdown.account')).toBe('on');
});

it('is still signed in on the next visit', async () => {
  const { account, server } = setUp({ signedInBefore: true });
  account.resume();
  await settled();
  expect(account.email).toBe('sam@example.com');
  expect(server.requests).toHaveLength(1);
});

it('keeps what changed while a send was under way, and sends it next', async () => {
  const { account, browser, server } = await signedIn();
  let answer = () => {};
  server.gate = new Promise((resolve) => (answer = resolve));
  const first = account.sync();
  await settled();
  browser.progress = stars({ a: 3 });
  const second = account.sync();
  const third = account.sync();
  answer();
  expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
  expect(browser.progress).toEqual(stars({ a: 3 }));
  expect(server.progress).toEqual(stars({ a: 3 }));
  expect(server.requests).toHaveLength(3); // signing in, the first, and one for both others
});

it.each([0, 500])('says so when the account is behind, and catches up later (%i)', async (status) => {
  const { account, browser, server } = await signedIn({ here: stars({ a: 1 }) });
  server.status = status;
  expect(await account.sync()).toBe(false);
  expect(account.behind).toBe(true);
  expect(browser.progress).toEqual(stars({ a: 1 }));
  server.status = 200;
  expect(await account.sync()).toBe(true);
  expect(account.behind).toBe(false);
});

it('signs out when the account was deleted elsewhere, and keeps this copy', async () => {
  const { account, browser, server, saved } = await signedIn({ here: stars({ a: 1 }) });
  server.status = 401;
  expect(await account.sync()).toBe(false);
  expect(account.email).toBeNull();
  expect(browser.progress).toEqual(stars({ a: 1 }));
  expect(saved.has('justsitdown.account')).toBe(false);
});

it('sends everything before it clears this browser', async () => {
  const { account, browser, server } = await signedIn();
  browser.progress = stars({ a: 3 });
  expect(await account.signOut()).toBe(true);
  expect(server.progress).toEqual(stars({ a: 3 }));
  expect(browser.progress).toEqual(noProgress());
  expect(account.email).toBeNull();
});

it('stays signed in when the last send fails', async () => {
  const { account, browser, server } = await signedIn({ here: stars({ a: 3 }) });
  server.status = 0;
  expect(await account.signOut()).toBe(false);
  expect(account.email).toBe('sam@example.com');
  expect(browser.progress).toEqual(stars({ a: 3 }));
});

it('ignores an answer that arrives after someone signed out', async () => {
  const { account, browser, server, signIn } = await signedIn({ there: stars({ a: 3 }) });
  let answer = () => {};
  server.gate = new Promise((resolve) => (answer = resolve));
  const late = account.sync();
  await settled();
  await signIn.signOut(); // for example in another tab
  browser.progress = noProgress();
  answer();
  expect(await late).toBe(false);
  expect(browser.progress).toEqual(noProgress());
});

it('deletes the account and keeps this copy', async () => {
  const { account, browser, server } = await signedIn({ here: stars({ a: 3 }) });
  server.status = 500;
  expect(await account.remove()).toBe(false);
  expect(account.email).toBe('sam@example.com');
  server.status = 204;
  expect(await account.remove()).toBe(true);
  expect(server.requests.at(-1)).toMatchObject({ method: 'DELETE', token: 'Bearer abc' });
  expect(account.email).toBeNull();
  expect(browser.progress).toEqual(stars({ a: 3 }));
});

it('can try again when the sign-in library did not load', async () => {
  const { account, load } = setUp();
  load.mockRejectedValueOnce(new Error('offline'));
  await expect(account.open()).rejects.toThrow('offline');
  await expect(account.open()).resolves.toBeDefined();
});
