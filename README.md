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

## Find your way around

- [docs/DESIGN.md](docs/DESIGN.md): how the game works and what is planned
- [GLOSSARY.md](GLOSSARY.md): the words used in the game and the code
- [docs/adr](docs/adr): why the main technical choices were made
- `src/sim`: the boarding simulation, with no drawing code
- `src/render`: drawing with PixiJS
- `src/ui`: the panels around the plane

## Contribute

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
