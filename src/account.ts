// Keeps this browser's progress and the player's account in step. The browser's copy comes first, so nothing here can disturb play.
import type { SignIn, User } from './signIn.ts';
import { merge, noProgress, type Progress } from './ui/progress.ts';

/** Set while someone is signed in, so that the next visit knows to load Firebase. */
const KEY = 'justsitdown.account';
const PATIENCE = 15_000;

export interface Account {
  /** Null when nobody is signed in. */
  readonly email: string | null;
  /** Whether the last send failed. */
  readonly behind: boolean;
  /** Picks up where the last visit left off, if someone was signed in. */
  resume(): void;
  /** Loads what the sign-in window needs. */
  open(): Promise<SignIn>;
  /** Sends the progress and keeps what comes back. False when it could not be saved. */
  sync(): Promise<boolean>;
  /** Sends the progress, then clears it from this browser for the next person. False, and still signed in, when it could not be sent. */
  signOut(): Promise<boolean>;
  /** Deletes the account and keeps this browser's copy. False when it could not be deleted. */
  remove(): Promise<boolean>;
}

interface Options {
  load(): Promise<SignIn>;
  read(): Progress;
  keep(progress: Progress): void;
  /** Someone signed in or out, or the account fell behind or caught up. */
  changed(): void;
}

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch { /* Private windows can refuse. */ }
}

function wasSignedIn(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function createAccount({ load, read, keep, changed }: Options): Account {
  let signIn: SignIn | null = null;
  let loading: Promise<SignIn> | null = null;
  let user: User | null = null;
  let behind = false;
  let running: Promise<boolean> | null = null;
  let waiting: Promise<boolean> | null = null;

  const open = () => (loading ??= load().then((loaded) => {
    signIn = loaded;
    loaded.watch((next) => {
      user = next;
      behind = false;
      remember(next !== null);
      changed();
      void sync();
    });
    return loaded;
  }).catch((error: unknown) => {
    loading = null; // so that the player can try again
    throw error;
  }));

  async function ask(asked: User, method: 'POST' | 'DELETE', progress?: Progress): Promise<Response> {
    const response = await fetch('/api/progress', {
      method,
      headers: { Authorization: `Bearer ${await asked.token()}`, 'Content-Type': 'application/json' },
      body: progress && JSON.stringify(progress),
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (response.status === 401 && user === asked) await signIn!.signOut(); // deleted on another device, for example
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    return response;
  }

  async function send(): Promise<boolean> {
    const asked = user!;
    let sent = false;
    try {
      const answer: Progress = await (await ask(asked, 'POST', read())).json();
      if (user !== asked) return false; // the progress now here may be someone else's
      keep(merge(read(), answer)); // play may have gone on in the meantime
      sent = true;
    } catch { /* The next save tries again. */ }
    if (user === asked && behind === sent) {
      behind = !sent;
      changed();
    }
    return sent;
  }

  /** One at a time. Calls made during a send share the next one. */
  function sync(): Promise<boolean> {
    if (!user) return Promise.resolve(true);
    if (running) {
      return waiting ??= running.then(() => {
        waiting = null;
        return sync();
      });
    }
    return running = send().finally(() => (running = null));
  }

  return {
    get email() {
      return user && user.email;
    },
    get behind() {
      return behind;
    },
    resume() {
      if (wasSignedIn()) open().catch(() => {}); // the next visit tries again
    },
    open,
    sync,
    async signOut() {
      if (!await sync()) return false;
      try {
        await signIn!.signOut();
      } catch {
        return false;
      }
      keep(noProgress());
      return true;
    },
    async remove() {
      await sync(); // a send that ends after this would bring the progress back
      if (!user) return false;
      try {
        await ask(user, 'DELETE');
        await signIn!.signOut();
        return true;
      } catch {
        return false;
      }
    },
  };
}
