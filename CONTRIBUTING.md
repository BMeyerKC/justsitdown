# Contributing

Thanks for helping people sit down.

1. Open an issue for every change, one per feature or fix. For anything bigger than a small fix, do it first so we can agree on the idea. The "Later" and "To decide" lists in [docs/DESIGN.md](docs/DESIGN.md) are good places to look.
2. Fork the repo and make your change on a branch.
3. Run `npm test` and `npm run build`. Add a test when you change how the simulation behaves.
4. Open a pull request that says what changed and why. Put `Closes #<number>` in the description for each issue it finishes: the issue stays open for review and closes on merge. Include a screenshot of the change whenever possible; if there is nothing to show, say so.

Use the terms in [GLOSSARY.md](GLOSSARY.md) in code and in text players see. If you change the numbers in `src/sim/tuning.ts`, run `npm run playtest` to see the effect.

Start the title of your pull request with `feat:` for something new, `fix:` for a bug fix, or `docs:`, `test:` or `chore:` when players will not notice. [Release Please](https://github.com/googleapis/release-please) turns these titles into the changelog and the next version number, which the game shows in its bottom right corner. Do not change the version by hand.

Under the title of your commit, say in a few plain sentences what changed and why. It becomes the description in the project's history when the pull request is merged.

Jokes are about habits, never bodies, disability or background.

Merging to `main` does not change the live site. Merging the release pull request that Release Please keeps open does. Your contribution is shared under the [MIT license](LICENSE).
