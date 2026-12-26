import './accountPanel.css';
import type { Account } from '../account.ts';
import type { SignIn } from '../signIn.ts';
import { el, setText } from './dom.ts';

const SHORTEST_PASSWORD = 8;
const NO_MATCH = 'That email and password do not match. If you signed up with Google, use the Google button.';
const PROBLEMS: Record<string, string> = {
  'auth/invalid-credential': NO_MATCH,
  'auth/wrong-password': NO_MATCH,
  'auth/user-not-found': NO_MATCH,
  'auth/email-already-in-use': 'This email already has an account. Sign in instead, or continue with Google.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/weak-password': `Use at least ${SHORTEST_PASSWORD} characters for the password.`,
  'auth/password-does-not-meet-requirements': `Use at least ${SHORTEST_PASSWORD} characters for the password.`,
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this page, then try again.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'No connection. Check it, then try again.',
};

/** What to tell the player. Empty when they changed their mind themselves. */
export const problemText = (error: unknown): string =>
  PROBLEMS[(error as { code?: string } | null)?.code ?? ''] ?? 'Something went wrong. Try again in a moment.';

export interface AccountPanel {
  /** For the departures board: who is signed in, and the button that opens the window. */
  bar: HTMLElement;
  /** Opens the window. */
  open(): void;
  /** Call when the account changed. */
  update(): void;
}

export function createAccountPanel(root: HTMLElement, account: Account): AccountPanel {
  let signIn: SignIn | null = null;
  /** Who the window was opened for. It closes when that changes. */
  let shownFor: string | null = null;

  const who = el('span');
  const late = el('span', { className: 'account-late', role: 'status' });
  const opener = el('button', { type: 'button' });
  const bar = el('div', 'account-bar', who, late, opener);

  const message = el('p', { className: 'account-message', role: 'status' });
  const title = el('h2', { id: 'account-title', tabIndex: -1 });
  const content = el('div', 'account-content');
  const close = el('button', { type: 'button', className: 'account-close', textContent: 'Close' });
  const dialog = el('dialog', 'account', title, content, message, close);
  dialog.setAttribute('aria-labelledby', title.id);
  close.addEventListener('click', () => dialog.close());
  root.append(dialog);

  const button = (label: string, onClick: () => void, className = '') => {
    const made = el('button', { type: 'button', className, textContent: label });
    made.addEventListener('click', onClick);
    return made;
  };

  /** One thing at a time. `work` returns what to say when it is done. */
  async function run(work: () => Promise<string>) {
    const buttons = [...content.querySelectorAll('button')];
    for (const b of buttons) b.disabled = true;
    message.textContent = 'One moment.';
    try {
      message.textContent = await work();
    } catch (error) {
      message.textContent = problemText(error);
    }
    for (const b of buttons) b.disabled = false;
  }

  function show(heading: string, ...children: (Node | string)[]) {
    title.textContent = heading;
    message.textContent = '';
    content.replaceChildren(...children);
    title.focus();
  }

  // ---------- Signed out ----------

  const email = el('input', { type: 'email', id: 'account-email', autocomplete: 'email', required: true });
  const password = el('input', { type: 'password', id: 'account-password', autocomplete: 'current-password', required: true });

  function showSignIn() {
    password.value = '';
    const enter = async (how: Promise<void>) => {
      await how; // `update` closes the window
      return '';
    };
    const form = el(
      'form',
      {},
      el('label', { htmlFor: email.id }, 'Email'),
      email,
      el('label', { htmlFor: password.id }, 'Password'),
      password,
      el(
        'div',
        'account-buttons',
        el('button', { type: 'submit', className: 'primary', textContent: 'Sign in' }),
        button('Create account', () => {
          if (!form.reportValidity()) return;
          void run(async () => {
            if (password.value.length < SHORTEST_PASSWORD) return PROBLEMS['auth/weak-password'];
            return enter(signIn!.create(email.value, password.value));
          });
        }),
      ),
      button('Forgot your password?', () => {
        if (!email.reportValidity()) return;
        void run(async () => {
          // Never says whether the email has an account.
          await signIn!.reset(email.value).catch((error: { code?: string }) => {
            if (error.code !== 'auth/user-not-found') throw error;
          });
          return 'If that email has an account, a reset link is on its way.';
        });
      }, 'account-link'),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void run(() => enter(signIn!.password(email.value, password.value)));
    });
    show(
      'Keep your progress',
      el('p', {}, 'An account saves rulebooks for you to come back to, and carries them and your stars to other devices. It also shows how your boardings compare with everyone else\'s. You can play without one.'),
      button('Continue with Google', () => void run(() => enter(signIn!.google())), 'account-google'),
      el('p', 'account-or', 'or'),
      form,
      el('p', {}, el('a', { href: 'https://github.com/BMeyerKC/justsitdown#accounts', target: '_blank', rel: 'noopener' }, 'What an account saves')),
    );
    void run(async () => {
      try {
        signIn = await account.open();
        return '';
      } catch {
        for (const part of content.querySelectorAll('button, input')) part.remove();
        return 'Accounts are not available right now. Your progress is still saved in this browser.';
      }
    });
  }

  // ---------- Signed in ----------

  function showAccount() {
    show(
      'Your account',
      el('p', {}, `You are signed in as ${account.email}. Your stars and rulebooks follow you to other devices.`),
      el(
        'div',
        'account-buttons',
        button('Sign out', () => void run(async () => {
          if (await account.signOut()) return '';
          return 'Your latest progress could not be sent, so you are still signed in. Try again in a moment.';
        })),
        button('Delete account', showDelete),
      ),
      el('p', 'account-hint', 'Signing out clears your progress from this browser. It stays in your account.'),
    );
  }

  function showDelete() {
    show(
      'Delete your account?',
      el('p', {}, 'This deletes your sign-in and the progress saved with it. It cannot be undone. This browser keeps its own copy of your progress.'),
      el(
        'div',
        'account-buttons',
        button('Keep it', showAccount),
        button('Delete account', () => void run(async () => {
          if (await account.remove()) return '';
          return 'Your account could not be deleted. Try again in a moment.';
        }), 'account-danger'),
      ),
    );
  }

  function open() {
    shownFor = account.email;
    dialog.showModal();
    if (account.email === null) showSignIn();
    else showAccount();
  }
  opener.addEventListener('click', open);

  function update() {
    setText(who, account.email ?? '');
    setText(late, account.behind ? 'Your latest progress is not in your account yet. The next boarding tries again.' : '');
    setText(opener, account.email === null ? 'Sign in to keep your progress' : 'Account');
    if (account.email !== null) email.value = ''; // the next person here may be someone else
    if (dialog.open && shownFor !== account.email) dialog.close();
  }
  update();
  return { bar, open, update };
}
