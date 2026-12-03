---
name: gnd-fixtures
description: Add or change guided-navigation conformance fixtures (guided-navigation/fixtures/<id>/) - one behavior per fixture, platform-neutral expectations, the @readium/speech size check, and when a unit test fits better. Use for any guided-navigation behavior change or new role.
---

# Guided Navigation fixtures

`guided-navigation/fixtures/` is a conformance suite for HTML → Guided Navigation, shipped in the npm package. Other platforms (Swift, Kotlin…) run it against their own converters, and `@readium/speech` derives expected utterances from every fixture. [`fixtures/README.md`](../../../guided-navigation/fixtures/README.md) documents the format.

## Expectations are platform-neutral

- `gnd.json` is hand-written ground truth from the Guided Navigation specification, WAI-ARIA, AccName, HTML-AAM and DPUB-ARIA. Never copy the converter's output into it to make a test pass. When the output is wrong, fix the converter.
- Nothing specific to this implementation goes in: no generated selectors or ids, no whitespace or ordering artefacts, no workaround for a TypeScript limitation. `textref` values aren't compared, so they are left out except where the README says.
- A fixture ported from another platform's cases keeps its `sourceRef`, but its `description` must state what our `gnd.json` expects, including where it diverges from that platform.

## One fixture, one behavior

- Each fixture tests one behavior, with the smallest input that shows it: only the roles under test, one instance per block, no `body`/`main`, header rows or `aside` unless tested. Cut real-world samples down to that.
- Never extend an existing fixture to cover something new: add a fixture.
- If a fixture's input is unrealistic, replace it with a realistic sample of the same behavior. Don't remove the code it exercises.
- Before changing an expected output, find where it came from: `git log -S`, the fixture's `sourceRef`, and the specification's examples.

## Adding a fixture

1. `guided-navigation/fixtures/<id>/`:
   - `input.html`, or `input.xhtml` as a full XHTML document for `epub:type` (see the README);
   - `gnd.json`;
   - `meta.json`: `id` (the directory name), `description`, `role`, `rolesCovered`, `sourceRef` (the specification section or source case), `inputKind` (`fragment` or `document`).
2. `pnpm -F @readium/guided-navigation run generate-fixtures-manifest`: regenerates `manifest.json` and `ROLES_COVERAGE.md`, which are never edited by hand.
3. `pnpm -F @readium/guided-navigation run format:fixtures`.
4. `pnpm -F @readium/guided-navigation test`, and check that the new fixture fails without the converter change.

A new role also needs its mapping in `src/roles.ts` (`ariaRoles`, `epubTypeRoles`, and `nonSelfNestingRoles` when it can't nest in itself), its own fixtures and a changelog entry. Commit 9eb84367 (comics roles) is the model.

## Check against Speech

Speech writes an `utterances.json` per fixture covering every option set for the roles in its tree, so its size grows about 2–4× per role, and its generator refuses files over 10 MB (`maxUtterancesFileBytes` in Speech's `scripts/fixtureCases.js`). Check before any guided-navigation release, and when adding a fixture with several roles:

1. Build: `pnpm -F @readium/helpers -F @readium/shared -F @readium/guided-navigation build`.
2. Point Speech's `node_modules/@readium/shared` and `node_modules/@readium/guided-navigation` to these local packages, temporarily (copies, or the symlinks if already there; not `npm link`).
3. In Speech (npm, not pnpm): `npm run generate-utterances`, then `du -h fixtures/*/utterances.json | sort -h | tail` and `npm test`.

New fixtures show up as new directories in Speech's `fixtures/`, to be committed there.

## When a fixture isn't the right test

Fixtures only compare `parseMarkup(input)` with default options against `gnd.json`. Anything else is a Jest test in `guided-navigation/test/*.test.ts` (jsdom environment):

- options: `textrefs`, `htmlFallback`, `href`…;
- `makeGnd` and other API entry points;
- `textref` encoding and decoding;
- internal algorithms, e.g. `emptyPairs`;
- errors, e.g. malformed XHTML.
