# ts-toolkit

Readium's TypeScript toolkit: a pnpm workspace (`pnpm@11`, Node 24+). Run commands per package with `pnpm -F @readium/<package> <script>`.

## Packages

| Directory | Package | Depends on |
|---|---|---|
| `helpers` | General-purpose browser helpers | — |
| `shared` | Publication models (manifest, locators, Guided Navigation…) | helpers |
| `guided-navigation` | Guided Navigation documents from HTML/XHTML | helpers, shared |
| `navigator-html-injectables` | Scripts injected into publication frames, including the decoration renderer | helpers, shared, guided-navigation |
| `decorator` | Standalone decoration controller | shared, navigator-html-injectables |
| `navigator` | The navigators | all of the above, and `@readium/speech` |

[`@readium/speech`](https://github.com/readium/speech) is a separate repository (npm, not pnpm) that depends on helpers, shared, guided-navigation and decorator, and that `navigator`'s read-aloud is built on. Changes to what Speech consumes have to be released in order: see the release skill.

## Conventions

- Internal dependencies stay `workspace:*` in source. `pnpm publish` rewrites them to exact versions; `npm publish` would ship the literal string.
- Cross-package imports go through the package name and its barrel, never into another package's `src/` or `types/`.
- Packages resolve each other's sources through the `ts-toolkit-source` export condition, so nothing needs building first. Never rename it to a condition real bundlers know, such as `source`.
- Each package has its own `.gitignore` for `dist`, `types` and `node_modules`.
- Breaking changes can ship in minor versions, never in patches. Changelogs follow Keep a Changelog, with `**Breaking:**` entries, under `## [Unreleased]` until released.
- Comments only state what the code can't: a hidden constraint, an invariant, an external workaround. Short, and never about the change that introduced them.
- Guided Navigation output follows the Guided Navigation specification, then WAI-ARIA, AccName, HTML-AAM and DPUB-ARIA.

## Skills

Task guides live in `.claude/skills/`; read the relevant one before starting:

- [`release`](.claude/skills/release/SKILL.md): version bumps, changelogs, transitive republishes, and ordering with Speech.
- [`gnd-fixtures`](.claude/skills/gnd-fixtures/SKILL.md): guided-navigation conformance fixtures, their Speech size check, and what belongs in unit tests instead.
- [`testing`](.claude/skills/testing/SKILL.md): what tests each package has and how to run and extend them.
- [`navigator-changes`](.claude/skills/navigator-changes/SKILL.md): EPUB/WebPub parity, frames and comms, rebuilding injectables.
- [`speech-update`](.claude/skills/speech-update/SKILL.md): moving navigator to a new Speech release.
