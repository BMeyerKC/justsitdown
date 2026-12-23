# Just Sit Down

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

## What the game records

The live game saves each boarding, to see which rulebooks people invent and whether anyone is playing:

- the flight, the cards and the bag rules
- how it went: stars, time, mood, the worst jams and the angriest passenger
- the time, the game version, the player's country and their browser's time zone
- a random ID that links the boardings of one visit and is gone when the page closes

The recap uses them to show how a boarding compares with everyone else's. It gets only totals, never a single boarding.

It saves no names or IP addresses with them. Google, which hosts the game, keeps its own request logs for a short time, and those can include IP addresses. `npm run dev` records nothing.

`functions` holds the Firebase function that checks and saves boardings, and adds them up for the recap. A new kind of card or bag rule must be added to `functions/record.js` too, or boardings that use it are not saved. Deploy it before the release that needs it:

```sh
npm ci --prefix functions
firebase deploy --only functions:justsitdown
```

To look at the saved boardings, the owner installs the [gcloud CLI](https://cloud.google.com/sdk/docs/install), runs `gcloud auth login` once, and then `npm run boardings`. Google refuses anyone without access to the Firebase project. The page is a file in the computer's temporary folder and is never put online.

`firestore.rules` applies to the whole Firebase project, not only to this game. Look at the live rules before deploying it.

## Contribute

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
