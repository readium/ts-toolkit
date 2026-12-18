# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow `MAJOR.MINOR.PATCH`, but breaking changes can ship in minor versions (marked **Breaking:**). Patch versions never contain breaking changes.

## [2.12.0-beta.1] – 2026-12-16

### Changed

- Republished against `@readium/guided-navigation@1.7.1-beta.1`/`@readium/shared@2.12.0-beta.1`

## [2.12.0-beta.0] – 2026-12-15

### Added

- `ClassNames` module (`class_names`) adding class names to what a locator targets and removing them, in groups like decorations. Text targets (DOM ranges, text fragments, quotes) have their exact text wrapped in `span` (`tspan` in SVG) elements, unwrapped on removal; other locators target the element of their CSS selector or fragment ids, and `:root` the document element.

## [2.11.3] – 2026-12-10

### Changed

- Republished against `@readium/guided-navigation@1.7.0`/`@readium/shared@2.11.0`

## [2.11.2] – 2026-12-03

### Changed

- Republished against `@readium/guided-navigation@1.6.0`/`@readium/shared@2.10.0`

## [2.11.1] – 2026-11-24

### Changed

- Republished against `@readium/guided-navigation@1.5.0`

## [2.11.0] – 2026-11-17

### Added

- `pointed_piece` takes `rules`, of type `PointedPieceRule`, to resolve the pressed element to a container whose first piece is returned, matched by Guided Navigation role and an optional CSS selector, and the `current` piece, for rules that apply while it plays in that container

### Changed

- `pointed_piece` returns the innermost piece under the point, or containing the pressed element, instead of the first, so a piece nested in a larger one is found
- Depends on `@readium/guided-navigation`

## [2.10.2] – 2026-11-10

### Fixed

- Decorations with `layout: bounds` or `width: bounds` whose text is split across the layout are drawn per part, instead of as one box covering all parts and the space between them, or only the first part with `width: page`
- The `rect` of a decoration's activation and hover events is the box of the part under the pointer when its text is split across the layout, instead of one rect covering all parts
- Decorations holding a whole multi-column element, such as one located by its selector, no longer draw, mask or react to the pointer over the box of that element, which covers all its columns and the space between them

## [2.10.1] – 2026-11-06

### Fixed

- A locator's HTML id fragment is percent-decoded before looking up its element, so percent-encoded ids, such as non-ASCII ones, are found
- Taps, clicks and the first visible locator no longer throw in frames where the injected CSS selector generator can't run, e.g. without `allow-scripts` or under a CSP

## [2.10.0] – 2026-11-04

### Added

- `thickness` (CSS pixels) and `lineStyle` (`solid`, `dashed`, `dotted`, `wavy`) on built-in decoration styles, so nested decorations of the same type can be told apart without relying on color. A wavy `strikethrough` with `layout: bounds` is drawn solid. On `textColor`, `thickness` thickens the text, except in WebKit

### Changed

- `expand` on an `underline` decoration also moves the line away from the text, as it already did with `layout: bounds`
- The lines of `underline` and `highlightUnderline` decorations drawn over the page sit just outside the text instead of inside it, so thicker lines grow away from the text, as with the CSS Highlight API

### Fixed

- `expand` is now applied in CSS pixels when the document is zoomed in Blink, instead of shrinking with the zoom level
- `outline` decorations with `width: page` or `width: viewport` are no longer clipped at the viewport edges when the document is zoomed in Blink
- Decorations drawn over the page draw one box per line when the text contains inline elements such as `sup` or `code`, instead of overlapping boxes per element, notably in vertical writing
- `outline` and `highlightUnderline` decorations no longer draw a separate box around ruby annotations, as `underline` and `strikethrough` already did
- `underline` and `strikethrough` decorations drawn over the page include images and other content without text, instead of leaving them out
- `underline` and `strikethrough` lines drawn over the page keep the position of the surrounding text past raised elements such as `sup`, and images, as CSS text decorations do
- In vertical-rl pages whose root element isn't positioned, decorations drawn over the page sit on their text instead of being shifted by the document's scrollable width, and `mask` decorations cover the whole document
- `outline` decorations are drawn in WebKit in vertical-rl
- `underline` and `highlightUnderline` decorations are drawn in Chromium in vertical Japanese and Korean documents
- Dotted lines are drawn dotted in WebKit on high-density screens, where its dotted borders could be painted solid depending on their length
- `textColor` decorations with Bounds layout or width color their text in right-to-left documents

## [2.9.2] – 2026-10-23

### Added

- `TextLineStarts.text` in `text_layout`: the text of a piece watched without one (e.g. a whole element), as it is in the document

### Fixed

- An `outline` decoration spanning several lines is drawn as one shape following the text, instead of one outline per line
- Decorations added together are all drawn, instead of only the last one, when not drawn with the CSS Highlight API
- A `mask` decoration no longer dims the space between its lines, nor other decorations drawn over the document
- Areas that `mask` decorations leave clear no longer get dimmed where they overlap, for instance with lines widened to the page, nor between consecutive lines of different decorations
- A `mask` decoration without a tint is drawn with the default one when the document has no background color, instead of being invisible
- The text of a `highlightUnderline` decoration drawn with the CSS Highlight API is black or white depending on its translucent background as displayed, instead of its opaque tint, so that it stays readable on dark backgrounds

## [2.9.1] – 2026-10-12

### Fixed

- In right-to-left paginated documents, going to a text or an id past the first page no longer goes back to the first page

## [2.9.0] – 2026-10-09

### Added

- `FrameClickEvent.onContent`: whether the press is on rendered content (text, image, SVG, media), not on the empty space around it
- `watch_text_layout` command and `text_layout` event (`TextLayout`, `TextLineStarts`): where watched pieces of text start each line when scrolled, or each page when paginated, along the scroll axis, with the viewport. Reported again whenever the document is scrolled or laid out again
- `pointed_piece` command and event (`PointedPieceRequest`, `PointedPieceResponse`): the first of the given pieces of text under a point, else the first containing the pressed element
- `lock_navigation` command: with `true`, the reader can no longer scroll or swipe the document, which commands still move; `false` unlocks it

### Changed

- **Breaking:** requires Node.js 24 or later

### Fixed

- In paginated reflowable documents, the progression reported on the first page after a swipe no longer is that of the page swiped from

## [2.8.5] – 2026-10-01

### Changed

- Republished against `@readium/helpers@1.2.0`/`@readium/shared@2.7.0`

## [2.8.4] – 2026-09-29

### Changed

- `ColumnSnapper` uses the CSS Typed Object Model, when supported, to apply overscroll transforms

## [2.8.3] – 2026-09-23

### Fixed

- Removing a decoration near `sup`/`sub`/`small`/`code` elements, or other inline elements with non-baseline vertical alignment, mismatched font size, or `inline-block` display, no longer leaves stale highlight pixels on-screen in WebKit

## [2.8.2] – 2026-09-18

### Fixed

- Decorations rendered via the DOM overlay path could render invisible, hidden behind the page's own content, on some layouts; `applyPosition` now sets an explicit `z-index` on every decoration element so it reliably paints above surrounding content

## [2.8.1] – 2026-09-15

### Fixed

- Republished against `@readium/shared@2.5.1` ([#254](https://github.com/readium/ts-toolkit/pull/254))

## [2.8.0] – 2026-09-10

### Added

- `Decorator` can now watch additional elements for resize via `resizeWatchSelectors` (config) and `addDecorationResizeTarget`/`removeDecorationResizeTarget`, so decoration overlays relay out when an element resizes for reasons that don't affect the document's own size — e.g. a sidebar collapsing and the reading pane reflowing inside it

### Fixed

- Removing the last `Mask` decoration in a group no longer leaves an orphaned, unreachable shadow-host element attached to the document, and no longer removes other decorations sharing the same shadow root along with it

## [2.7.1] – 2026-09-09

### Fixed

- Decorations rendered via the DOM overlay path (`Outline`, `Template`, `Mask`, `Bounds`/`Viewport`/`Page` width, `expand`, or any style when the browser lacks `CSS.highlights` support) are now repositioned when the reader scrolls, instead of staying frozen at their original position. `Decorator` also now relayouts every group on resize, including ones that only use the CSS Highlight API — previously skipped entirely, leaving their hit-testing rects stale
- `rangeFromLocator` now resolves a `domRange`'s `textNodeIndex` against direct-child text nodes only, matching the Locator spec; it previously walked every text-node descendant, so any container with a nested inline element (`<a>`, `<em>`, `<span>`, ...) resolved the wrong node and threw `IndexSizeError`
- `Highlight` decorations with `layout: Bounds` no longer render as an opaque block hiding the underlying text on iPadOS Safari; `mix-blend-mode` was silently failing to blend there

## [2.7.0] – 2026-09-08

### Added

- `rangeFromLocator` can now resolve a `Locator`'s `domRange` (an exact node/offset selection) or a WICG text-fragment directive found in `locations.fragments`, in addition to `text.highlight` and element/id fallbacks — trying each strategy in turn and falling through safely if one is invalid or unresolvable ([#249](https://github.com/readium/ts-toolkit/pull/249))

## [2.6.3] – 2026-07-23

### Changed

- Scroll-based tracking of the reader's position no longer relies on `IntersectionObserver` at all — current position and everything currently visible are now computed directly from live scroll position instead. As a result, every part of a resource currently on screen can now be reported, not just a single current spot ([#244](https://github.com/readium/ts-toolkit/pull/244))

## [2.6.2] – 2026-07-22

### Fixed

- Snappers now align id monitoring with the actual centering behaviour of `goId`/`goText`, so Timeline stays in sync when navigating to an id ([#243](https://github.com/readium/ts-toolkit/pull/243))

## [2.6.1] – 2026-07-16

### Fixed

- Internal `@readium/*` dependencies were published with an unresolved `workspace:*` version, making the package uninstallable outside the monorepo; they now point to real published versions

## [2.6.0] – 2026-07-16

### Changed

- **Breaking:** Decoration types and equality/style-support logic (`decorationsEqual`, `resolveDecorationForWire`, `supportsDecorationStyle`, etc.) have moved to the new standalone `@readium/decorator` package; the `Decorator` module now delegates rendering to it ([#228](https://github.com/readium/ts-toolkit/pull/228))
- **Breaking:** `@readium/shared` is now a runtime dependency instead of a dev dependency, and `@readium/helpers` (extracted from `@readium/shared`) is a new dependency ([#228](https://github.com/readium/ts-toolkit/pull/228))
- **Breaking:** Dropped the CommonJS/UMD build; the package is now ESM-only ([#228](https://github.com/readium/ts-toolkit/pull/228))
- Snappers now track timeline anchors to support Timeline-driven navigation in HTML publications ([#234](https://github.com/readium/ts-toolkit/pull/234))

## [2.5.0] – 2026–06–04

### Added

- Implemented Decorator API ([#209](https://github.com/readium/ts-toolkit/pull/209))

### Changed

- Snappers and Decorator modules will avoid running callbacks on mutation when not necessary
- `BasicTextSelection` now returns a ready-to-use `Locator`
- Decorations appended into the DOM are now appended into the Shadow DOM

## [2.4.4] – 2026–06–04

### Added

- Added a check for trusted events in Keyboard Peripherals to ignore synthetic key events ([#227](https://github.com/readium/ts-toolkit/pull/227))

## [2.4.3] – 2026–04–27

### Fixed

- Fixed an issue where keyboard peripheral input would be hijacked by a previously focused `iframe` after navigation ([#221](https://github.com/readium/ts-toolkit/issues/221))

## [2.4.2] – 2026-05-07

### Added

- `KeyCombo` objects have two new properties, to suppress handling on interactive elements, and on an observable condition
- `Peripheral` event data now returns the interactive element currently focused

### Fixed

- Keyboard combinations are now properly matched when combinators are `undefined`
- `Peripheral` event now returns the correct type of `data`

## [2.4.1] – 2026-04-27

### Fixed

- Added missing keyboard combinations for dev tools in Content Protection API

## [2.4.0] – 2026-04-23

### Added

- Vertical snapper to provide limited support for publications with vertical `writing-mode` (only scroll)

### Changed

- Column snapper now supports RTL progression direction

## [2.3.1] – 2026-04-14

### Fixed

- Imports and exports now include file extension ([#205](https://github.com/readium/ts-toolkit/pull/205))

## [2.3.0] – 2026-02-24

### Added

- Implemented content protection ([#194](https://github.com/readium/ts-toolkit/pull/194))
- Implemented keyboard peripherals ([#194](https://github.com/readium/ts-toolkit/pull/194))

## [2.2.5] – 2026-02-03

### Fixed

- Resolved `Navigator` build issue by aliasing `Shared` module in vite config
- Fixed type generation issues by ensuring clean rebuild of declaration files

## [2.2.4] – 2026-01-22

### Changed

- Updated dependencies, specifically `css-selector-generator` for consistency with `Navigator`.

## [2.2.3] – 2026-01-19

### Added

- Added `highlight-id` data attribute to non-experimental decoration items, containing the ID of the Decorator ([#184](https://github.com/readium/ts-toolkit/pull/184))


## [2.2.2] - 2025-11-28

### Added

- `Decorator` now applies a contrasting color for highlighted text, based on the `tint` and the `background-color` of the document element. ([#173](https://github.com/readium/ts-toolkit/pull/173))
- `Decorator` now observes mutation events on the document element to update the contrasting color and `mix-blend-mode` of the fallback implementation. ([#173](https://github.com/readium/ts-toolkit/pull/173))

### Changed

- To be consistent with the other injectables, `Decorator` rects are now using className `readium-highlight` instead of `r2-highlight-0`, and a `data-readium` attribute set to `true`.

### Fixed

- Fixed check of selection range that cannot use the Highlight API. Previously, the check was catching ranges for which the ancestor contained an incompatible element e.g. `img`. It now makes sure this element is in the actual range. ([#170](https://github.com/readium/ts-toolkit/pull/170))

## [2.2.1] - 2025-10-28

### Added

- Implemented Preferences API for WebPublication Navigator

## [2.2.0] - 2025-10-17

### Added

- Experimental Module for WebPublication Navigator, with its setup and snapper

## [2.1.1] - 2025-09-10

### Changed

- Updated shared models ([#159](https://github.com/readium/ts-toolkit/issues/159)) as some checks were not working properly in the `iframe` context.

## [2.1.0] - 2025-08-29

### Changed

- Updated shared models.

## [2.0.0] - 2025-08-01

### Added

- Added support for `scroll` event. It now reports progress and triggers a `scroll` event on the `EpubNavigator`. ([#151](https://github.com/readium/ts-toolkit/issues/151), [#72](https://github.com/readium/ts-toolkit/issues/72))

### Changed

- Improved SSR support.
- `ColumnSnapper` can now support more than 2 columns. ([#61](https://github.com/readium/ts-toolkit/issues/61))

### Removed

- Scroll Anchors have been removed. ([#96](https://github.com/readium/ts-toolkit/issues/96))

### Fixed

## [1.3.3] - 2025-01-31

### Fixed

- Impose limitations on CSS selectors generated by the  `findFirstVisibleLocator` function to avoid issues/crashes.

## [1.3.2] - 2024-11-22

### Fixed

- Export of `Decorator` was missing in build, preventing its usage.

## [1.3.1] - 2024-11-22

### Fixed

- Incorrect NPM publishing, requires new version.

## [1.3.0] - 2024-11-22

### Added

- (`epubReadingSystem`)[https://www.w3.org/TR/epub-rs-33/#app-epubReadingSystem] is available to publications.

### Fixed

- Ensure CSS-only locator ranges are correct, especially relevant when using the `go_text` command (#77).

### Changed

- The `ColumnSnapper` and `ScrollSnapper` report progress that now includes a reference progression – a.k.a. progression by a ReadiumWindow viewport – in addition to the current one (#62).