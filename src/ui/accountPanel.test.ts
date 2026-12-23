import { expect, it } from 'vitest';
import { problemText } from './accountPanel.ts';

const text = (code: string) => problemText(Object.assign(new Error('Firebase: no'), { code: `auth/${code}` }));

it.each([
  ['invalid-credential', /do not match/],
  ['wrong-password', /do not match/],
  ['user-not-found', /do not match/],
  ['email-already-in-use', /already has an account/],
  ['invalid-email', /email/],
  ['weak-password', /8 characters/],
  ['password-does-not-meet-requirements', /8 characters/],
  ['popup-blocked', /pop-ups/],
  ['too-many-requests', /few minutes/],
  ['network-request-failed', /connection/],
  ['something-new', /went wrong/],
])('explains %s', (code, words) => expect(text(code)).toMatch(words));

it('says nothing when the player closes the Google window', () => {
  expect([text('popup-closed-by-user'), text('cancelled-popup-request')]).toEqual(['', '']);
});

it('explains an error that is not from Firebase', () => expect(problemText(new Error('x'))).toMatch(/went wrong/));
