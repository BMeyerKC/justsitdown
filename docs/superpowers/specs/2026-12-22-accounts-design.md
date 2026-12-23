# Accounts: design

Status: waiting for approval.

## Why

Players should not lose their progress. Today the stars live in one browser, and rulebooks are gone after a reload or after opening another flight.

## What the player gets

- Nobody has to sign in. The whole game stays playable without an account.
- The departures board has a "Sign in to keep your progress" button. It opens a small window with two ways in: Google, or email and password. The window also creates an account and sends a password reset email.
- Once signed in, the board shows the player's email and an "Account" button, with "Sign out" and "Delete account" behind it.
- Each flight remembers the rulebook the player last boarded with, signed in or not.

```
+------------------------------------+
|  Keep your progress                |
|  [ Continue with Google ]          |
|  or                                |
|  Email     [____________________]  |
|  Password  [____________________]  |
|  [ Sign in ]   [ Create account ]  |
|  Forgot your password?             |
|  What we save                      |
+------------------------------------+
```

## Rules that matter

- **The browser saves first.** Progress is written to the browser, then sent to the account. A failed send never disturbs play. The board says that the account is behind, and the next save tries again.
- **Signing in merges.** Each flight keeps the better star result and the more recently used rulebook. Progress made before signing in comes along.
- **Signing out clears this browser's progress**, so the next person on a shared computer does not inherit it. It sends the progress first, and stays signed in if that fails.
- **Deleting an account** asks for confirmation, then removes the saved progress and the sign-in. The copy in this browser stays.
- **A saved rulebook that no longer fits its flight** is dropped. The stars stay.
- **Boarding records stay anonymous.** They never carry an account ID or email.

## What gets saved

| Where | What |
|---|---|
| Firebase Authentication | Email, account ID, sign-in times; a scrambled password, or the name and photo link Google supplies |
| Firestore, `progress/{account ID}` | Best stars per flight, last rulebook per flight and when it was used |

The game shows and uses only the email. Kept until the player deletes the account.

## How it works

1. The browser signs in with the Firebase Authentication library. This is a new dependency. It loads only when the sign-in window opens or the player was signed in before.
2. The game sends its progress and sign-in token to a new function at `/api/progress`. The function checks the token and the progress, merges it with what is saved, and returns the result. The same address deletes the account.
3. The function checks that the account still exists, so another device cannot bring back deleted progress.
4. Cards are checked with the code in `functions/record.js` that already checks boardings. Requests have a size limit and the function a low instance limit.
5. `firestore.rules` does not change: browsers still cannot reach the database.

Google sign-in uses a popup. The sign-in address is the game's own domain, so Google shows that instead of `brandonmeyer-me.firebaseapp.com`.

## Text that changes

- **README, "What the game records":** split into boardings, which stay anonymous, and accounts, which are optional and hold an email. Say what each saves, that Google runs the sign-in, and how to delete an account. Add the new function and the owner's setup steps.
- **The note on the departures board:** still true of boardings. Add that an account is optional and saves an email and progress.
- **docs/DESIGN.md:** stars and rulebooks are saved in the browser, and in the account if there is one.

"What we save" in the sign-in window links to that part of the README.

## Approaches

| Approach | Trade-off |
|---|---|
| Save rulebooks in the browser only | Smallest, but progress stays in one browser. |
| A link that carries progress | No server, but a snapshot the player has to keep. |
| **Accounts (chosen by the owner)** | Follows the player everywhere. Stores emails, and adds a library, a function and sign-in screens. |

For reaching the database, a function was preferred to the browser talking to Firestore: it reuses the existing checks, keeps the database closed and adds less to the download.

**Same Firebase project (proposed).** brandonmeyer.me shares it. Visitors there see no change, but the two share one user list and one name in Google's window and in emails. If brandonmeyer.me ever lets signed-in people do something, it must name who, because every player would count as signed in. A separate project avoids this, but hosting, the function and the saved boardings should move with it.

## Owner's setup, before the release

1. In the Firebase console, register a web app and turn on Google and Email/Password.
2. Add `justsitdown.brandonmeyer.me` to the authorized domains, and its `/__/auth/handler` address to the Google sign-in client.
3. Set the minimum password length to 8, the public name, and the email template.
4. Deploy the new function by hand, as with boardings.

## Limits

- An email address is not verified, because an account guards only game progress. Its real owner can take it over with a password reset.
- A player can send made-up stars, which affects only their own account.
- Two devices used at once: the later rulebook wins.

## Not included

Leaderboards, display names, other sign-in providers, changing an email, and linking boardings to accounts.

## Tests

- The function: no token, a bad token, a deleted account, bad or oversized progress, merging, and deletion.
- The game: rulebooks survive a reload, outdated ones are dropped, storage can be blocked, a failed send does not disturb play, and signing out clears only what was sent.
- By hand before release: both ways in, password reset and deletion, on the real domain, on desktop and phone.
