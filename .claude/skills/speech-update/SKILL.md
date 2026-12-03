---
name: speech-update
description: Update navigator to a new @readium/speech release - bump the range, adapt ReadAloudNavigator, expose new Speech options through read-aloud preferences and configuration, update docs/ReadAloud.md and the changelog, and trace the edge cases. Use whenever navigator moves to a new Speech version or wires in a Speech API.
---

# Updating navigator to a Speech release

Read the release skill first: navigator only moves to a Speech version once that version is published, and only after the toolkit packages it depends on are released.

## 1. Read what changed

Read Speech's changelog from the current version to the target one, and its docs for any new API. List what affects navigator:

- changes to what Speech reads from Guided Navigation objects;
- new or changed playback events, engine methods and types;
- new preferences or configurations;
- breaking changes.

## 2. Bump

Raise `@readium/speech` in `navigator/package.json`. A `^0.x.y` range never reaches the next `0.x`, so every Speech minor is an explicit bump. Run `pnpm install` so `pnpm-lock.yaml` follows.

## 3. Adapt

- `src/readaloud/ReadAloudNavigator.ts` drives Speech: it builds Guided Navigation through `GuidedNavigationProvider` and hands it to Speech as is, so Speech's reading of the model is the contract.
- A Speech preference becomes a read-aloud preference: `ReadAloudPreferences`, `ReadAloudDefaults`, `ReadAloudSettings`, `ReadAloudPreferencesEditor` in `src/readaloud/preferences/`, applied through Speech's preferences API, never around it (e.g. not `engine.setVoice`).
- A Speech configuration set once is passed through `ReadAloudNavigator`'s configuration as is.
- Types consumers need for those (events, details, configuration shapes) are re-exported from `src/readaloud/index.ts`.
- Fix bugs in navigator using Speech's existing behavior first. Don't change Speech to fix a navigator bug unless there is no other way, and then with the smallest option, never new state or semantics.

## 4. Trace before calling it done

Trace each changed behavior through:

- the engine navigator creates (scoped to the publication's languages) and custom engines;
- publications without a metadata language, and `primaryLanguageOverride`;
- empty voice lists;
- idle, loading and paused states, and units with nothing to read;
- every guard and early return on those paths.

List the gaps found instead of reporting the update as ready.

## 5. Docs and changelog

- `navigator/docs/ReadAloud.md`: new preferences and configurations, with Speech's docs linked rather than repeated.
- `navigator/CHANGELOG.MD`, under `## [Unreleased]`: one entry saying "Read aloud uses `@readium/speech` <minor>:" followed by what readers will notice, plus entries for new exports and preferences, and `**Breaking:**` for renamed or removed ones.
