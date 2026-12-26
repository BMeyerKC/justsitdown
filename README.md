<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/logo/logo-dark.svg">
    <img src="src/logo/logo.svg" alt="Just Sit Down" width="360">
  </picture>
</h1>

A browser game about boarding a plane. Write the boarding rules, then watch opinionated passengers follow, bend and break them. The fastest order is often the one that annoys the most people.

Play it at [justsitdown.brandonmeyer.me](https://justsitdown.brandonmeyer.me).

## Run it locally

You need [Node.js](https://nodejs.org) 24 or later.

```sh
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run build` | Checks types and builds the game into `dist` |
| `npm run playtest` | Boards the Omaha flight with many rulebooks and prints how each went. Add `-- monday` or another puzzle to try that one |
| `npm run boardings` | Opens a page with the newest saved boardings. Only for the owner, see [below](#what-the-game-records) |

## Find your way around

- [docs/DESIGN.md](docs/DESIGN.md): how the game works and what is planned
- [GLOSSARY.md](GLOSSARY.md): the words used in the game and the code
- [docs/adr](docs/adr): why the main technical choices were made
- `src/sim`: the boarding simulation, with no drawing code
- `src/render`: drawing with PixiJS
- `src/ui`: the panels around the plane
- `src/logo`: the logo, for light and dark backgrounds, the square mark for app icons and the browser tab icon

## What the game records

### Boardings

The live game saves each boarding, to see which rulebooks people invent and whether anyone is playing:

- the flight, the cards and the bag rules
- how it went: stars, time, mood, the worst jams and the angriest passenger
- the time, the game version, the player's country and their browser's time zone
- a random ID that links the boardings of one visit and is gone when the page closes

The recap uses them to show signed-in players how a boarding compares with everyone else's. It gets only totals, never a single boarding.

It saves no names, email addresses, account IDs or IP addresses with them, whether or not the player has an account. Google, which hosts the game, keeps its own request logs for a short time, and those can include IP addresses. `npm run dev` records nothing.

### Accounts

Nobody needs an account. The browser remembers a player's stars and the last rulebook of each flight by itself. An account carries them to other browsers and devices, keeps up to three saved rulebooks for each flight, and shows how each boarding compares with everyone else's. Players sign in with Google, or with an email address and a password. An account saves:

- the email address, and when the account was made and last used
- the best stars and the last rulebook of each flight, and when that rulebook was used
- up to three saved rulebooks for each flight, when each was saved and how it did
- with Google, also the name and the link to the photo that Google passes on. The game does not use them
- with a password, a scrambled form of it that nobody can read back

Google's Firebase Authentication keeps the sign-ins. The progress is in the game's own database, which only its server can reach. Neither is linked to the boardings above.

"Delete account" in the game deletes the sign-in and the progress saved with it at once. The browser keeps its own copy until the player clears it.

### The server

`functions` holds two Firebase functions. `boardings` checks and saves boardings, and adds them up for the recap. `progress` checks who is signed in, and saves or deletes their progress. A new kind of card or bag rule must be added to `functions/record.js` too, or boardings and progress that use it are not saved. Deploy the functions before the release that needs them:

```sh
npm ci --prefix functions
firebase deploy --only functions:justsitdown
```

Accounts need this once, in the [Firebase console](https://console.firebase.google.com):

1. Project settings: add a web app and link it to the `justsitdown` Hosting site. The game reads its settings from there.
2. Authentication, Sign-in method: turn on Email/Password and Google. Google asks for a public-facing name and a support email. Players can see both.
3. Authentication, Settings: add `justsitdown.brandonmeyer.me` and `justsitdown.web.app` to the authorized domains. Require passwords of at least 8 characters.
4. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), open the web client that Firebase made and add `https://justsitdown.brandonmeyer.me/__/auth/handler` and `https://justsitdown.web.app/__/auth/handler` to its redirect addresses.

The project's other sites share its list of accounts. A rule there that lets in anyone who is signed in would let in every player.

To try accounts on your own computer without touching real ones, install Java and the [Firebase CLI](https://firebase.google.com/docs/cli), run `npm ci --prefix functions` once, and then:

```sh
npm run build
npm run emulators
```

The game is then at <http://localhost:5000>. Emails such as a password reset are not sent; their links appear in the terminal.

To look at the saved boardings, the owner installs the [gcloud CLI](https://cloud.google.com/sdk/docs/install), runs `gcloud auth login` once, and then `npm run boardings`. Google refuses anyone without access to the Firebase project. The page is a file in the computer's temporary folder and is never put online.

`firestore.rules` applies to the whole Firebase project, not only to this game. Look at the live rules before deploying it.

## Contribute

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
