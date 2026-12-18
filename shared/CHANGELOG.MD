# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow `MAJOR.MINOR.PATCH`, but breaking changes can ship in minor versions (marked **Breaking:**). Patch versions never contain breaking changes.

## [Unreleased]

### Added

- `Timeline.nextStartTime(href, time)`: the earliest start time after `time` of a timeline item in an audio resource, where `locate()` reaches another item

## [2.12.0-beta.1] – 2026-12-16

### Changed

- **Breaking:** `guideForLink` returns the text Guided Navigation document by default, from the link's alternates then the manifest's links, skipping media overlays as `hasMediaOverlays` recognizes them or by their `audioref`s or `videoref`s. `{ overlay: true }` returns the media overlay instead. `skipAudio` is removed: its behavior is the default
- `hasMediaOverlays` also detects a media overlay for the whole publication in the manifest's links, recognized as a media overlay alternate is

## [2.12.0-beta.0] – 2026-12-15

### Added

- `hasMediaOverlay` (link) and `hasMediaOverlays` (publication): whether a reading order resource has a media overlay, without fetching it. That is a Guided Navigation alternate with a `duration`, or served as the Readium streamer's `~readium/media-overlay.json`

## [2.11.0] – 2026-12-10

### Added

- `GuidedNavigationObject.otherProperties` keeps the properties it doesn't map, such as URI-named extension properties, and serializes them back
- `getColspan` and `getRowspan` read the [table extension](https://github.com/readium/guided-navigation/blob/main/extensions/table.md)'s `colspan` and `rowspan` of a `cell`, `columnheader` or `rowheader`, with `TABLE_COLSPAN` and `TABLE_ROWSPAN` as their property names

## [2.10.0] – 2026-12-03

### Changed

- **Breaking:** `GuidedNavigationObject` has an accessible `name` and `description`, both plain strings as defined by [AccName 1.2](https://www.w3.org/TR/accname-1.2/), following the Guided Navigation README. `GuidedNavigationDescription` is removed, and an object `description` is no longer read
- `GuidedNavigationObject.deserialize` accepts an object whose only content is a `name` or `description`

## [2.9.0] – 2026-11-06

### Fixed

- For audio, `Timeline.locate` takes a reference without `t=` as the start of its track, instead of placing the beginning of the track in the next item

### Changed

- `getHtmlId` returns the percent-decoded id, as `locations.fragments` holds percent-encoded fragments without a `#` prefix ([readium/architecture#198](https://github.com/readium/architecture/pull/198)). Decoded and `#`-prefixed fragments are still read, so stored locators keep working. See [`docs/migration-fragment-encoding.md`](docs/migration-fragment-encoding.md)
- `Timeline.locate` matches an HTML id whether it is percent-encoded or not

## [2.8.0] – 2026-10-09

### Added

- `Publication.guideForLink` takes an optional `{ skipAudio }`: a document with `audioref`s is skipped in favour of the manifest's global document, or `undefined` if that one has them too

### Changed

- `GuidedNavigationDescription.deserialize` temporarily accepts a plain string as its text, for documents that don't follow the schema yet

### Fixed

- `Publication.guideForLink` sends the link's href without its fragment as the `ref` template parameter
- `Publication.guideForLink` fetches a non-templated Guided Navigation document once, rather than once per resource referencing it
- `LocatorLocations.deserialize` keeps the `otherLocations` of a `LocatorLocations` from another realm (e.g. a frame), or structured-cloned

## [2.7.0] – 2026-10-01

### Added

- `GuidedNavigationObject.id` and `GuidedNavigationObject.videoref`
- `GuidedNavigationDescription`, the Guided Navigation description object (`audioref`, `imgref`, `textref`, `videoref` and `text`)

### Changed

- **Breaking:** requires Node.js 24 or later
- **Breaking:** Guided Navigation models now follow the Guided Navigation JSON schema:
  - `GuidedNavigationObject.level` is removed
  - `GuidedNavigationDocument.links` is removed, and `GuidedNavigationDocument.guided` is required
  - `GuidedNavigationObject.description` is a `GuidedNavigationDescription`
  - `GuidedNavigationDocument.deserialize` returns `undefined` when `guided` has no valid object
  - `GuidedNavigationObject.deserialize` returns `undefined` for an object with none of `audioref`, `imgref`, `textref`, `videoref`, `text` or `children`, and invalid children are dropped
  - `GuidedNavigationText.deserialize` returns `undefined` for an empty string or an object with neither `plain` nor `ssml`

### Deprecated

- `HTMLResourceContentIterator`: use `@readium/guided-navigation` and `@readium/speech` instead
- `TextContentTokenizer`/`ContentTokenizer` and the text tokenizers (`Tokenizer`, `TextTokenizer`, `TextUnit`, `Range`, `DefaultTextContentTokenizer`, `IntlTextTokenizer`, `NaiveTextTokenizer`, `speakableToken`): `@readium/speech` segments text itself

## [2.6.0] – 2026-09-29

### Added

- `Resource.read()` accepts an optional `ResourceReadOptions` with an `AbortSignal`, which `HttpResource` forwards to its request
- `MediaType.essence` returns the media type without its parameters, e.g. `text/html` for `text/html;charset=utf-8`

### Changed

- **Breaking:** `Resource.readAsXML()` now returns a `Document` and parses HTML resources with their own media type (`text/html` or `application/xhtml+xml`) instead of always as XML
- **Breaking:** `LocatorLocations.fragments` is now optional
- `Manifest.links` now defaults to an empty `Links`, and empty `links` are no longer serialized

### Fixed

- `Manifest.baseURL` now correctly strips the query string and fragment of the `self` link, and always ends in `/`

## [2.5.1] – 2026-09-15

### Fixed

- `Accessibility.deserialize` no longer throws when `conformsTo`, `accessMode`, `feature`, `hazard`, `exemption`, or `accessModeSufficient` are serialized as a bare string or another non-array value instead of an array ([#254](https://github.com/readium/ts-toolkit/pull/254))

## [2.5.0] – 2026-09-08

### Added

- `getTextFragment` resolves a WICG Text Fragment directive (`:~:text=...`) from `LocatorLocations.fragments`, via `@readium/helpers`'s new `decodeTextFragmentDirective` ([#249](https://github.com/readium/ts-toolkit/pull/249))

## [2.4.0] – 2026-07-23

### Changed

- **Breaking:** `Timeline.adjacentTo()` has been renamed to `navigableFrom()` to better express its purpose ([#244](https://github.com/readium/ts-toolkit/pull/244))

## [2.3.2] – 2026-07-22

### Fixed

- `Timeline` no longer matches hrefless toc entries (e.g. `<span>` grouping headings, which carry no `href`) against every resource; they are now correctly excluded as candidates ([#243](https://github.com/readium/ts-toolkit/pull/243))

## [2.3.1] – 2026-07-16

### Fixed

- `Timeline.tocEntryFor()` now falls back to the nearest preceding resource's toc entry when a resource has no toc entry of its own — the case where one toc entry spans several consecutive reading-order resources ([#242](https://github.com/readium/ts-toolkit/pull/242))

## [2.3.0] – 2026-07-16

### Added

- `Timeline` can now be built for HTML-based publications, not just audiobooks, via the new `buildTimeline`/`buildHtmlTimeline` helpers ([#234](https://github.com/readium/ts-toolkit/pull/234))
- Added `formatNptTime()` utility, formatting a duration in seconds as `H:MM:SS`/`M:SS` ([#234](https://github.com/readium/ts-toolkit/pull/234))
- Added `./html`, `./epub`, `./opds`, and `./encryption` subpath exports, so consumers can import only the format-specific extensions they need ([#228](https://github.com/readium/ts-toolkit/pull/228))
- Spanish (`es`), Estonian (`et`), Finnish (`fi`), Polish (`pl`), and Greek (`el`) are now supported accessibility metadata display-guide languages, registered in `SUPPORTED_LANGUAGES` and `Localization` ([#228](https://github.com/readium/ts-toolkit/pull/228))

### Changed

- **Breaking:** All format-specific prototype augmentations (on `LocatorLocations`, EPUB/OPDS `Properties`, `Publication`, `Metadata`, etc.) have been replaced with standalone exported functions, e.g. `loc.time()` → `getTime(loc)`. Augmentation modules were side-effect-only and incompatible with the package's new `sideEffects: false`/tree-shakeable build. See [`docs/migration-standalone-extensions.md`](docs/migration-standalone-extensions.md) for the full before/after mapping ([#228](https://github.com/readium/ts-toolkit/pull/228))
- **Breaking:** As part of the above, `getSpace(loc)` (formerly `loc.space()`) now returns `{ unit: "pixel" | "percent", x, y, width, height }` instead of a `[number, number, number, number]` tuple, to support percentage-based spatial media fragments ([#235](https://github.com/readium/ts-toolkit/pull/235))
- **Breaking:** Dropped the CommonJS/UMD build; the package is now ESM-only ([#228](https://github.com/readium/ts-toolkit/pull/228))
- Vendored `@edrlab/thorium-locales` locale files directly under `src/locales/` instead of depending on the package at install time; added an `update-locales` script to refresh them ([#228](https://github.com/readium/ts-toolkit/pull/228))

## [2.2.3] – 2026-06-23

### Changed

- References to OPDS specs have been updated to `specs.opds.io` ([#230](https://github.com/readium/ts-toolkit/pull/230))

### Fixed

- `LocatorLocations.time()` now handles decimals properly, which fixes the retrieval of timeline items ([#232](https://github.com/readium/ts-toolkit/pull/232))

## [2.2.2] – 2026–06–04

### Removed

- Removed unused type in `Publication`

## [2.2.1] – 2026–04–27

### Fixed

- Fixed `PublicationContentIterator` always returning `null` ([#220](https://github.com/readium/ts-toolkit/pull/220))
- Fixed deserialization of subcollections ([#225](https://github.com/readium/ts-toolkit/pull/225))

## [2.2.0] – 2026-04-14

### Added

- Support for AVIF in `MediaType` and `isBitmap()` helper
- Helper to `getCover()` of the publication
- Initialized Timeline on `Publication`

### Fixed

- Imports and exports now include file extension ([#205](https://github.com/readium/ts-toolkit/pull/205))

## [2.1.5] – 2026-02-03

### Fixed

- Fixed type generation issues by ensuring clean rebuild of declaration files

## [2.1.4] – 2026-02-02

### Changed

- Migrated accessibility metadata display-guide to use `@edrlab/thorium-locales` package.
- Updated `Localization` to use dynamic imports for locale files.

## [2.1.3] – 2026-01-22

### Changed

- `LocalizedString` now uses `und` instead of `undefined` as the unknown language.
- Updated dependencies

## [2.1.2] – 2025–12–18

### Fixed

- Corrected `sortAs` property in `Contributor` and `Subject` to be a `LocalizedString` instead of a plain `string`. ([#182](https://github.com/readium/ts-toolkit/issues/182))

## [2.1.1] – 2025–09–10

### Fixed

- Replaced `instanceof` checks with `Array.isArray` and `typeof === 'object'` to ensure compatibility with the `iframe` context. ([#159](https://github.com/readium/ts-toolkit/issues/159))
- Removed `postinstall` script generating locale files as it was failing when installed as a dependency ([#160](https://github.com/readium/ts-toolkit/issues/160)).

## [2.1.0] - 2025-08-29

### Added

- `Accessibility` class has been added to the default profile.
- `Accessibility` property has been added to `Metadata`.
- `AccessibilityMetadataDisplayGuide` class has been added as a helper to handle display of accessibility metadata for user-facing features.

## [2.0.0] - 2025-08-01

### Added

- `AltIdentifier` class has been added to the default profile.
- `GuidedNavigationText` class has been added to the default Profile.
- `TDM` class has been added to the default Profile.
- `MediaOverlay` class has been added to the EPUB extension (`Metadata`).
- `altIdentifiers` property has been added to `Contributor`.
- `altIdentifier` property has been added to `Metadata`.
- `size` property has been added to `Link`.
- `tdm` and `conformsTo` properties have been added to `Metadata`.
- `level` and `description` properties have been added to `GuidedNavigation`.
- `Profile` enum is available to check the profile of a publication through `Metadata.conformsTo`. It contains values `EPUB`, `AUDIOBOOK`, `PDF`, and `DIVINA`.

### Changed

- `GuidedNavigation` has been updated to the latest schema. Property `text` is now using `GuidedNavigationText` instead of `string`.
- `Presentation.layout` has been superseded by `Metadata.layout`. You can now use `Metadata.effectiveLayout` to get the layout of the publication based on the `Profile` found in `conformsTo`. ([#143](https://github.com/readium/ts-toolkit/issues/143))
- `getPage()` method has been replaced with `page` property in `Properties`.
- `EPUBLayout` enum has been replaced with `Layout`, which contains an additional `scrolled` value. ([#143](https://github.com/readium/ts-toolkit/issues/143))
- `ReadingProgression` enum has been updated to only contain `ltr` and `rtl` values. Values `auto`, `ttb`, and `btt` have been removed.

### Removed

- `getPresentation()` method has been removed from `Metadata`. Use `effectiveLayout` instead. ([#143](https://github.com/readium/ts-toolkit/issues/143))
- `getLayout()` method has been removed from `Properties` in the EPUB extension. ([#143](https://github.com/readium/ts-toolkit/issues/143))
- `layoutOf()` method has been removed from `Presentation` in the EPUB extension. ([#143](https://github.com/readium/ts-toolkit/issues/143))
- `getClipped()`, `getFit()`, `getOrientation()`, `getOverflow`, `getPage()`, and `getSpread()` methods, and their enums, have been removed with the `Presentation` class. ([#143](https://github.com/readium/ts-toolkit/issues/143))

## [1.3.0] - 2025-07-04

### Fixed

- Parsing of `toc` was not working correctly if a `Link` had an empty `href` attribute. Its `children` would not be parsed, resulting in an incomplete table of contents. ([#131](https://github.com/readium/ts-toolkit/issues/131))

## [1.2.1] - 2024-11-22

### Fixed

- Export of `Resource` and `services` folder was missing in build, preventing usage of `Resource`, `ContentTokenizer`, `Tokenizer`, `Iterator`, etc.