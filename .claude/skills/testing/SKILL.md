---
name: testing
description: What tests cover each ts-toolkit package and how to run and extend them - shared (Jest), guided-navigation (fixtures and Jest), decorator visual regression (Playwright), which also covers navigator-html-injectables' decoration rendering. Use before writing or running tests.
---

# Testing

Tests run against the workspace sources, so nothing needs building first.

| Package | Tests | Run | CI |
|---|---|---|---|
| shared | Jest, `shared/test/` mirrors `src/` | `pnpm -F @readium/shared test` | `CI.yml`: Node 24 and 26 on Linux, Windows, macOS |
| guided-navigation | Fixtures and Jest | `pnpm -F @readium/guided-navigation test` | `CI-guided-navigation.yml`, same matrix |
| decorator | Playwright visual regression | `pnpm -F @readium/decorator test` | `decorator-visual.yml` |
| navigator-html-injectables | Through decorator | — | `decorator-visual.yml` |
| helpers, navigator | None | — | — |

General rules:

- A new test must fail without the change it covers.
- Before changing an expectation, find out why it is what it is (`git log -S`, linked sources). Never update it to whatever the code now outputs.

## shared

Jest in a Node environment. Add tests to the file matching the source in `shared/test/`, e.g. `GuidedNavigation.test.ts` for `src/publication/GuidedNavigation.ts`.

## guided-navigation

See the gnd-fixtures skill: conformance fixtures for HTML → Guided Navigation output, and Jest tests in `guided-navigation/test/` for everything fixtures can't express. `test` also checks the formatting of every `gnd.json`.

## decorator and navigator-html-injectables

The decoration renderer lives in navigator-html-injectables and decorator re-exports it, so decorator's Playwright tests cover both. CI runs them on changes to decorator, navigator-html-injectables, helpers or shared. [`decorator/test/README.md`](../../../decorator/test/README.md) describes the pages and specs.

- `pnpm exec playwright install chromium firefox webkit` once, then `pnpm -F @readium/decorator test`. `pnpm -F @readium/decorator test:serve` serves the pages to check cases by hand.
- References in `decorator/test/snapshots/` are only generated and compared in CI. Local runs compare against `snapshots/local/` (ignored by git), created with `test:update`. Never commit local screenshots.
- CI writes missing references instead of failing and uploads them as the `decorator-snapshots` artifact. After an intended visual change, the "Decorator update snapshots" workflow opens a pull request with new references. Both happen in CI: don't regenerate or list references yourself.
- Test every combination (type × layout × width × line style…) explicitly, including ones expected to look the same. To cut the number of screenshots, group cases into one screenshot; never drop a combination.
