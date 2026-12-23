// The only file that touches Firebase. Load it with import(), so that players who never sign in do not download it.
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, createUserWithEmailAndPassword, getAuth, GoogleAuthProvider, onAuthStateChanged,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut,
} from 'firebase/auth';

export interface User {
  email: string;
  /** Proves to the server who this is. Firebase renews it when needed. */
  token(): Promise<string>;
}

export interface SignIn {
  /** Tells the listener who is signed in, now and after every change. */
  watch(onChange: (user: User | null) => void): void;
  google(): Promise<void>;
  password(email: string, password: string): Promise<void>;
  create(email: string, password: string): Promise<void>;
  reset(email: string): Promise<void>;
  signOut(): Promise<void>;
}

export async function createSignIn(): Promise<SignIn> {
  // Firebase Hosting knows the project's settings.
  const response = await fetch('/__/firebase/init.json');
  if (!response.ok) throw new Error('This copy of the game has no accounts');
  // On its own address, Google names the game, and browsers do not see a sign-in from another site.
  const auth = getAuth(initializeApp({ ...await response.json(), authDomain: location.host }));
  if (location.hostname === 'localhost') connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

  // On a shared computer, Google should ask which account.
  const provider = new GoogleAuthProvider().setCustomParameters({ prompt: 'select_account' });
  return {
    watch: (onChange) => void onAuthStateChanged(auth, (user) => onChange(user && { email: user.email ?? '', token: () => user.getIdToken() })),
    google: async () => void await signInWithPopup(auth, provider),
    password: async (email, password) => void await signInWithEmailAndPassword(auth, email, password),
    create: async (email, password) => void await createUserWithEmailAndPassword(auth, email, password),
    reset: (email) => sendPasswordResetEmail(auth, email),
    signOut: () => signOut(auth),
  };
}
