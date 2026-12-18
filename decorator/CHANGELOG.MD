# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow `MAJOR.MINOR.PATCH`, but breaking changes can ship in minor versions (marked **Breaking:**). Patch versions never contain breaking changes.

## [1.4.7-beta.1] – 2026-12-16

### Changed

- Republished against `@readium/navigator-html-injectables@2.12.0-beta.1`/`@readium/shared@2.12.0-beta.1`

## [1.4.7-beta.0] – 2026-12-15

### Changed

- Republished against `@readium/navigator-html-injectables@2.12.0-beta.0`/`@readium/shared@2.12.0-beta.0`

## [1.4.6] – 2026-12-10

### Changed

- Republished against `@readium/navigator-html-injectables@2.11.3`/`@readium/shared@2.11.0`

## [1.4.5] – 2026-12-03

### Changed

- Republished against `@readium/navigator-html-injectables@2.11.2`/`@readium/shared@2.10.0`

## [1.4.4] – 2026-11-24

### Changed

- Republished against `@readium/navigator-html-injectables@2.11.1`

## [1.4.3] – 2026-11-17

### Changed

- Republished against `@readium/navigator-html-injectables@2.11.0`

## [1.4.2] – 2026-11-10

### Fixed

- Republished against `@readium/navigator-html-injectables@2.10.2`

## [1.4.1] – 2026-11-06

### Fixed

- Republished against `@readium/navigator-html-injectables@2.10.1`/`@readium/shared@2.9.0`

## [1.4.0] – 2026-11-04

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

## [1.3.2] – 2026-10-23

### Fixed

- An `outline` decoration spanning several lines is drawn as one shape following the text, instead of one outline per line
- Decorations added together are all drawn, instead of only the last one, when not drawn with the CSS Highlight API
- A `mask` decoration no longer dims the space between its lines, nor other decorations drawn over the document
- Areas that `mask` decorations leave clear no longer get dimmed where they overlap, for instance with lines widened to the page, nor between consecutive lines of different decorations
- A `mask` decoration without a tint is drawn with the default one when the document has no background color, instead of being invisible

## [1.3.1] – 2026-10-12

### Changed

- Republished against `@readium/navigator-html-injectables@2.9.1`

## [1.3.0] – 2026-10-09

### Changed

- **Breaking:** requires Node.js 24 or later

## [1.2.5] – 2026-10-01

### Changed

- Republished against `@readium/navigator-html-injectables@2.8.5`/`@readium/shared@2.7.0`

## [1.2.4] – 2026-09-29

### Changed

- Republished against `@readium/navigator-html-injectables@2.8.4`/`@readium/shared@2.6.0`

## [1.2.3] – 2026-09-23

### Fixed

- Removing a decoration near certain inline elements no longer leaves stale highlight pixels on-screen in WebKit, via updated `@readium/navigator-html-injectables`

## [1.2.2] – 2026-09-18

### Fixed

- Decorations could render invisible, hidden behind the page's own content, in some layouts, via updated `@readium/navigator-html-injectables`

## [1.2.1] – 2026-09-15

### Fixed

- Republished against `@readium/navigator-html-injectables@2.8.1`/`@readium/shared@2.5.1` ([#254](https://github.com/readium/ts-toolkit/pull/254))

## [1.2.0] – 2026-09-10

### Added

- `DecorationController` can now watch additional elements for resize via `resizeWatchSelectors` (config) and `addDecorationResizeTarget`/`removeDecorationResizeTarget`, so decoration overlays relay out when an element resizes for reasons that don't affect the document's own size — e.g. a sidebar collapsing and the reading pane reflowing inside it, via updated `@readium/navigator-html-injectables`

### Fixed

- Removing the last `Mask` decoration no longer leaks an orphaned shadow-host element or removes other decorations sharing the same shadow root, via updated `@readium/navigator-html-injectables`

## [1.1.1] – 2026-09-09

### Fixed

- Decorations rendered via the DOM overlay path no longer stay frozen at their original position when the reader scrolls, and every group is now correctly relaid out on resize, including ones that only use the CSS Highlight API, via updated `@readium/navigator-html-injectables`
- `Highlight` decorations with `layout: Bounds` no longer render as an opaque block hiding the underlying text on iPadOS Safari, via updated `@readium/navigator-html-injectables`

## [1.1.0] – 2026-09-08

### Added

- Decorations can now be positioned via a `Locator`'s `domRange` or a WICG text-fragment directive, in addition to `text.highlight`, via updated `@readium/navigator-html-injectables`/`@readium/shared` ([#249](https://github.com/readium/ts-toolkit/pull/249))

## [1.0.2] – 2026-07-29

### Fixed

- Republished against current `@readium/navigator-html-injectables`/`@readium/shared` versions; the previous release still pinned `2.6.1`/`2.3.0`, causing installs alongside `@readium/navigator` to resolve two copies of `@readium/shared` and break `instanceof` checks across them

## [1.0.1] – 2026-07-16

### Fixed

- Internal `@readium/*` dependencies were published with an unresolved `workspace:*` version, making the package uninstallable outside the monorepo; they now point to real published versions

## [1.0.0] – 2026-07-16

### Added

- Initial release: standalone decoration controller (`DecorationController`) and renderer (`Decorator`) for rendering visual annotations (highlights, underlines, strikethroughs, outlines, text color, masks, custom HTML templates) over text ranges in HTML content, extracted from `@readium/navigator-html-injectables` and `@readium/navigator` ([#228](https://github.com/readium/ts-toolkit/pull/228))
