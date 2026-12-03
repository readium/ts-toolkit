---
name: release
description: Prepare a release of ts-toolkit packages - version bumps, changelogs, transitive republishes of dependents, and ordering with @readium/speech so navigator is only released once Speech is ready. Use whenever asked to release, prepare a release, bump versions or republish.
---

# Releasing

Agents prepare releases. The maintainer publishes, tags and creates the GitHub releases: never run `npm publish` or `pnpm publish`, push tags or create releases.

## 1. Check what is published

For every package involved, run `npm view @readium/<package> version` and check its last tag (`<directory>/<version>`, e.g. `guided-navigation/1.5.0`). A published version is frozen: never edit its changelog section or date. Anything after it goes in a new section with a new version.

## 2. List the packages to release

1. Packages with entries under `## [Unreleased]`.
2. Every workspace dependent of those, transitively. `workspace:*` publishes as an exact version, so a dependent keeps the old version until it is republished. Find them with `grep '"@readium/<package>"' */package.json`, then repeat for each hit:

   - helpers → shared, guided-navigation, navigator-html-injectables, navigator
   - shared → guided-navigation, navigator-html-injectables, decorator, navigator
   - guided-navigation → navigator-html-injectables, navigator
   - navigator-html-injectables → decorator, navigator
   - decorator → navigator

3. `navigator`: see section 5 first.

List all of them up front, republishes included.

## 3. Versions and changelogs

- Breaking change: minor bump at least (breaking changes ship in minors). Never a patch.
- Republish only: patch bump.
- Change only `version` in `package.json`. Leave `workspace:*` ranges as they are.
- Rename `## [Unreleased]` to `## [<version>] – <YYYY-MM-DD>` (en dash).
- A package released only because of a dependency gets its own section:

  ```md
  ## [1.4.5] – 2026-12-03

  ### Changed

  - Republished against `@readium/navigator-html-injectables@2.11.2`/`@readium/shared@2.10.0`
  ```

  Use `### Fixed` instead only when the republish fixes a real bug, such as duplicate package copies from stale pins. A package with changes of its own gets no "Republished against" line.

## 4. Guided Navigation

Before bumping `guided-navigation`, run its fixtures through Speech, as described in the gnd-fixtures skill ("Check against Speech"). An oversized fixture only shows up in Speech, after the release.

## 5. Speech and navigator

`@readium/speech` depends on helpers, shared, guided-navigation and decorator, and `navigator` depends on Speech: `ReadAloudNavigator` hands Guided Navigation objects to it as they are.

When a change affects anything Speech consumes (the Guided Navigation model in shared, guided-navigation's output, decorator's API), release in this order:

1. ts-toolkit: every package from section 2 except `navigator`.
2. Speech: adapt to the change, raise its `@readium/*` ranges to the new versions, regenerate its utterances, release.
3. ts-toolkit: raise `navigator`'s `@readium/speech` range (a `^0.x.y` range never reaches the next `0.x`), adapt `ReadAloudNavigator` and its docs, release `navigator`.

Never release `navigator` between steps 1 and 3: it would ship the new toolkit packages with a Speech that can't read them. In this workspace, `pnpm-workspace.yaml` overrides resolve Speech's `@readium/*` dependencies to the local packages, so local builds passing says nothing about the published Speech.

When nothing Speech consumes changed, `navigator` is released with the others.

## 6. Hand-off

Give the maintainer:

- each package with its old → new version, in publish order (dependencies first: helpers, shared, guided-navigation, navigator-html-injectables, decorator, navigator);
- what is still pending, e.g. the Speech release that `navigator` waits for.

Tags are `<directory>/<version>`, and GitHub releases are titled `<Package Name> <version>` with the changelog section as body.
