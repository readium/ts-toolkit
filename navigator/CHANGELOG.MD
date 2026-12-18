# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow `MAJOR.MINOR.PATCH`, but breaking changes can ship in minor versions (marked **Breaking:**). Patch versions never contain breaking changes.

## [2.20.0-beta.5] – 2026-12-18

### Added

- `nextStep`, `previousStep` and `escapable` read-aloud preferences from `@readium/speech`: how far `next()` and `previous()` move with speech, and the structures they move over whole, also after an auto-pause and across reading units. `NavigationStep`, `navigationSteps` and `escapableRoles` are exported, the values they take

## [2.20.0-beta.4] – 2026-12-18

### Changed

- With `HeadlessNavigator`, `ReadAloudNavigator` keeps the screen awake only while speech reads, as browsers stop speech synthesis once the screen sleeps. Media overlays let it turn off

## [2.20.0-beta.3] – 2026-12-18

### Added

- `"resource"` and `"timelineItem"` read-aloud `autoPause` values, pausing on reaching another resource or another timeline item, in every layout, with speech and media overlays
- `autoPause` audio preference: `"none"`, `"resource"` to pause at the end of each track, or `"timelineItem"` to pause on reaching another timeline item, at its start in a track and at the end of each track. `AudioAutoPause` lists its values

### Deprecated

- `autoPlay` audio preference: use `autoPause: "resource"`. `false` still pauses at the end of each track while `autoPause` is `"none"`

### Fixed

- Read aloud with media overlays pauses as `autoPause` sets when the text reached starts another audio file, instead of playing on, and stays playing while that file loads

## [2.20.0-beta.2] – 2026-12-17

### Added

- `HeadlessNavigator`, navigating a publication without displaying it: going to a locator only moves its position, reported with `positionChanged` and `timelineItemChanged` once loaded and on each move, as by the other navigators, and its `keyboardPeripherals` reported with `peripheral`, as by `AudioNavigator`. With it, `ReadAloudNavigator` reads a publication aloud, with speech or its media overlays, without displaying anything, moving it to the first clip from a resource without clips when reading media overlays
- `go(locator)` on `ReadAloudNavigator` and `MediaOverlayNavigator`, moving to a locator as `play(locator)` does, but reading on only when playing: paused or not started, it stays paused there
- `MediaOverlays.withText(locator)`, adding the text of the element a locator's CSS selector selects, read from its resource
- The locators `utteranceChanged` receives have the `progression` in their resource where the utterance starts, and with the publication's positions in the new `positions` configuration, the `position` and `totalProgression` of the last position starting by then
- `timelineItemChanged` read-aloud listener, receiving the timeline item of the text being read when it changes, whatever the navigator displays
- `remotePlayback` on `ReadAloudNavigator` and the `remotePlaybackStateChanged` read-aloud listener, casting the audio of media overlays as with `AudioNavigator`
- `enableMediaSession` read-aloud preference, `true` by default: the browser's media controls show the publication and the table of contents entry being read, and play, pause and move by utterance. With media overlays, they replace those of their `AudioNavigator`, which moved by audio file

### Fixed

- Read aloud with media overlays referencing their text by element gives that text to `utteranceChanged` and `wordChanged`, and switching to speech goes on from the same text instead of the start of its resource
- Read aloud started from a locator with only a progression, such as a position, starts at the first utterance or clip from there in its resource instead of at its start, with speech and media overlays, as does `MediaOverlays.clipFor`
- Media overlays started or moved to a clip of the first audio file before it has loaded start at that clip instead of the start of the file
- Reattaching read aloud with media overlays goes back to the text being read when the reader moved to another resource, as with speech, instead of staying there
- Read aloud started from a locator with an HTML id, such as a table of contents link's, starts from its element instead of the start of its resource, with speech and media overlays, as from a CSS selector: speech starts at the first utterance in or after it when none has its selector
- Speech starting from a locator's text finds it when it runs over several utterances, such as a paragraph starting with a short sentence, instead of starting from the start of its resource

## [2.20.0-beta.1] – 2026-12-16

### Added

- `firstVisibleElementLocator()` on `VisualNavigator`, resolving to the locator of the first content element on screen, as in the Kotlin and Swift toolkits. `EpubNavigator` and `WebPubNavigator` resolve the first block element visible in reflowable resources, with its CSS selector and text, and fixed layouts and the other navigators the current locator

### Changed

- **Breaking:** `MediaOverlays.clipFor(locator)` resolves asynchronously, and finds the clip of any element a locator's CSS selector selects, such as the one `firstVisibleElementLocator()` returns: the first clip in, containing or following it, read from its resource, else the first clip of the next resource with one. A locator without a clip of its own, or without a CSS selector, resolves to the first clip of its resource or of the next one with one, and a locator in one of the audio files to the clip heard at its time
- `MediaOverlayNavigator.play(locator)` starts from the clip `clipFor` resolves
- `MediaOverlays.load()` fetches only media overlays, never a text-only Guided Navigation document listed before them

## [2.20.0-beta.0] – 2026-12-15

### Added

- `applyClassNames(classNames, group)` on `EpubNavigator` and `WebPubNavigator`, adding class names to what locators target in the displayed resources, through the injectables' `ClassNames` module, and removing them, in groups like decorations
- `MediaOverlays`, the audio reading order of a publication's media overlays: the clips synchronizing audio with text, each media overlay in the order the reading order first reaches it and its clips in its own order, and `audioPublication()` to play their audio files as an audiobook with `AudioNavigator`
- `MediaOverlayNavigator`, playing a publication's media overlays through their audio reading order with an `AudioNavigator`, and reporting the text synchronized with the audio and its text range through `textChanged`. It starts from a locator's clip, with `next()`/`previous()` by text range or clip, and pauses between text ranges with `autoPause` set to `utterance` or a `pauseDuration`
- `mediaOverlays` read-aloud configuration and `mediaOverlay` preference: read aloud plays the publication's media overlays in place of speech, highlighting and following the text the audio is synchronized with, as it does for speech. `utteranceChanged` gives the text range, or the text outside one, and `wordChanged` the text in a text range. Switching while playing goes on from the same text with the other
- `classNames` read-aloud preference, effective with media overlays: the publication's `activeClass` goes on the text read, in place of the highlights, and its `playbackActiveClass` on the text's document while playing. When the publication has no `activeClass`, the `mediaOverlayClassNames` read-aloud configuration gives both

### Changed

- Read aloud creates its speech engine once speech is first used, not with the navigator
- Speech's own read-aloud preferences (`voice`, `pitch`, `format`, `interruptions`, `verbosity`, `skip`, `contextualize`, `language`, `segmentation`, `reconstruct` and `primaryLanguageOverride`) aren't effective while media overlays are read, nor is `autoPause` set to `block`

## [2.19.1] – 2026-12-11

### Fixed

- `isPlaying` on `WebAudioEngine` and `AudioNavigator` no longer gets stuck at `true` when `pause()` or `stop()` comes right after `play()`, which made later `play()` calls do nothing
- When pitch preservation runs through Web Audio, playback no longer starts anyway after a `pause()` or `stop()` that comes right after `play()` or while a playback-rate change reloads the track

## [2.19.0] – 2026-12-10

### Changed

- Read aloud uses `@readium/speech` 0.27: a table's header rows are announced as "Header:" and its footer rows as "Footer:", cells spanning several columns or rows are matched to the right column header, a row header spanning several rows is read in each of them, and footer cells are read without a column header. The new `kind` entry of `contextualizationOverrides` changes that wording

### Fixed

- Changing an extraction-affecting read-aloud preference while a node is read in several parts resumes at that part instead of the node's start, if the node is still read in as many parts
- `AudioNavigator` no longer reports a pause when a track ends and the next one plays automatically
- Pausing or stopping `AudioNavigator` while a track loads — after a track ends, during `go()`, or from a load-completion listener (`trackLoaded`, `timelineItemChanged`, `positionChanged`) — keeps it paused instead of playing once the track finishes loading, and calls the `pause` listener right away
- `AudioNavigator` calls the `pause` listener when it was playing and loading or seeking the next track fails
- `AudioNavigator.play()` while a track loads calls the `play` listener right away, starts playback once loaded (including on Safari and iOS Safari), and resumes position updates
- `AudioNavigator.isPlaying` is `true`, and `isPaused` `false`, while a track loads that will play once loaded, e.g. during an automatic track change
- `trackEnded` listeners can now stop or start playback by calling `pause()`, `play()`, or toggling `autoPlay` (including alongside `go()`)
- `AudioNavigator.isPaused` and `WebAudioEngine.isPaused()` stay `true` once another track loads after a pause, e.g. from a `trackEnded` listener or before `go()`
- `play()` and `pause()` during overlapping `go()` calls, or a `go()` before the initial track finishes loading, apply to the newest navigation instead of being undone by an earlier load
- Tracks without a finite duration (such as live or unfinalized MSE streams) now finish loading without stalling on a seek, and report the position they are actually at

## [2.18.0] – 2026-12-04

### Added

- `waiting` read-aloud listener, called with `true` when playback is asked for but the engine doesn't have the utterance's audio yet, e.g. while a speech server synthesizes it, and with `false` once the wait ends

### Changed

- Read aloud uses `@readium/speech` 0.26: descriptions are announced at the `"most"` verbosity and can be skipped, and an image, figure or table whose caption holds more than text, e.g. a note reference, is announced before its caption is read. A node's name and description are spoken only when the verbosity announces its role, and a name read in place of a heading's or link's content, e.g. from `aria-label`, stands for all of it. A note or page break at the very start of its block is read before the block, and with `interruptions` set to `"inline"`, notes and page breaks are read as utterances of their own where they stand
- **Breaking:** in `contextualizationOverrides`, the catalog entry for a node's description is `accessibleDescription`, no longer `description`, and the `{{ description }}` placeholder is `{{ name }}`

### Fixed

- An utterance starting with a link or other inline element highlights its paragraph, instead of that element alone
- A note, bibliography entry or definition without text of its own on the page is no longer highlighted in its reference's text
- With a `SpeechServerEngine`, pausing while an utterance is synthesized pauses it, and a prefetched utterance arriving while paused no longer resumes playback

## [2.17.0] – 2026-11-25

### Changed

- Read aloud uses `@readium/speech` 0.24: comics panels, panel groups, speech bubbles and sounds are announced, and a node's description is read after its announcement and before its content, instead of after its content
- `wordChanged` gives the word with up to 32 characters of text before and after it

### Fixed

- A spoken word in a sentence its element repeats, e.g. "He ran. He ran.", is highlighted where it's read, instead of in the first sentence

## [2.16.1] – 2026-11-20

### Fixed

- An announcement, e.g. of a heading, is no longer highlighted or followed, as it has nothing on the page

## [2.16.0] – 2026-11-20

### Added

- `readFromPointerRules` read-aloud configuration, with `defaultReadFromPointerRules` and the `ReadFromPointerRule` type, telling which content `readFromPointer()` reads from its start rather than from the pressed utterance, by Guided Navigation role and an optional CSS selector, when idle, playing, or playing in that content
- `interruptionValues` is exported, the values each role in the `interruptions` read-aloud preference takes, `"never"`, `"inline"` and `"after"`
- `ReadiumSpeechPlaybackEvent`, `ReadiumSpeechPlaybackEventDetails` and `ReadiumSpeechBoundaryDetail` are exported, to type a listener given to `ReadiumSpeechPlaybackEngine`'s `on()`
- `contextualizationOverrides` and `segmentationOverrides` read-aloud configurations, given to `@readium/speech` as they are, to reword announcements and change how sentences are split. `builtInSuppressions` and the `ContextualizationOverrides`, `SegmentationOverrides` and `SentenceSegmenter` types are exported
- `ErrorEventDetail` is exported, what the `error` read-aloud listener receives when the engine fails to speak
- `substitutions` read-aloud configuration, given to `@readium/speech` as it is, to change how ASCII imitations of symbols, e.g. "(c)", are read, a `null` rule removing a built-in one. `builtInSubstitutions` and the `SubstitutionTable` and `SubstitutionRule` types are exported
- `AudioMediaElementSetup` is exported, the type of the `mediaElementSetup` audio navigator configuration

### Changed

- `readFromPointer()` reads a figure, unless the press is on its caption, and math from their start. It reads a table, an epigraph, a pullquote, a quote with a `footer` attribution and a definition, from its term, from their start too, unless that content is the one being played
- `readFromPointer()` starts from the innermost utterance under the press, so an utterance nested in a larger one is the one read
- `findPointedPiece()` on `EpubNavigator` and `WebPubNavigator` takes optional `rules` and `current` arguments
- Read aloud uses `@readium/speech` 0.21: a figure is labelled only by `aria-label`, `aria-labelledby` or `aria-describedby`, announced as "Figure: {{ description }}", and an unlabelled one is now announced too, as "Figure.". Its `<figcaption>` no longer labels it but is read as content
- **Breaking:** the `languageOverride` read-aloud preference is renamed `primaryLanguageOverride`, as it corrects the publication's primary language, not an entry of `@readium/speech`'s `languageOverrides`
- **Breaking:** `on()` on the re-exported `ReadiumSpeechPlaybackEngine` is generic, its events' `detail` typed per event type instead of `any`

### Fixed

- With `@readium/speech` 0.22, a word spoken in place of a substitution's text, e.g. "carbon" in "carbon dioxide" for "CO2", highlights that text, and a word of an aria label read in place of its element highlights that element, instead of the previous word staying highlighted
- `play()` from a locator with only a text quote, such as a selection's, starts at the utterance holding that text when it's spoken otherwise, e.g. "1/2" as "½" or an abbreviation with its expansion, or when the utterance is SSML, instead of at the resource's first utterance
- A spoken word with nothing on the page, e.g. an inline page number or an image's text alternative, clears the word highlight instead of leaving the previous word highlighted
- Without sentence segmentation, a word after an abbreviation or a footnote reference, or of an abbreviation's expansion, is followed where it is in its element, instead of at the element's start, which could turn the page while it's in view

## [2.15.0] – 2026-11-06

### Added

- `voicesChanged` read-aloud listener, called when the voices `settings.voice` gives each language change, e.g. once picked
- `languageFallback` read-aloud listener, called once per language without a voice, whose content is then spoken with another
- `DecorationLineStyle` is exported, for the `lineStyle` of built-in decoration styles from `@readium/decorator` 1.4.0

### Changed

- Read aloud gives content in each of the publication's languages a voice of its own language, picked by `@readium/speech` 0.19's `ReadiumSpeechNavigator`, and `settings.voice` has one for each of them before any is set
- The default `WebSpeechEngine` also has the voices of the reader's languages (`navigator.languages`), so `languageFallback` is called when none of the publication's languages has a voice, and `getVoices()` lists them too
- Read aloud takes the reader's language as the publication's when its metadata has none, so `languageOverride` applies to it as to a metadata language
- The injected CSS selector generator is updated to `css-selector-generator` 3.9.4

### Fixed

- In fixed-layout publications, frames unloaded after paging no longer throw when a keyboard peripheral condition changes, which kept read aloud from activating
- In fixed-layout publications, paging back and forth quickly no longer leaves an unhandled `Offscreen load timeout` rejection
- In WebPub, links to another resource with a fragment, such as `chapter.html#note`, go to that element instead of being reported as not in the reading order
- Locators with a percent-encoded HTML id fragment, such as a table of contents link to a non-ASCII id, go to that element and update the current timeline item. Stored locators keep working. See [`@readium/shared`'s migration guide](../shared/docs/migration-fragment-encoding.md)
- Taps, clicks and other frame events keep being reported when the shown frame is rebuilt while loading, e.g. when settings change as a resource opens
- In fixed-layout publications, a page that fails to load is shown blank, sized like the rest of its spread, instead of keeping the spread from showing
- In reflowable publications, moving to a resource that fails to load reports the failure instead of blocking further navigation
- Resources whose `head` is empty, and empty WebPub HTML resources, open instead of failing
- `AudioNavigator` seeks to the start of a track, e.g. going to time 0 of the current track, instead of staying where it is
- `AudioNavigator` keeps its playback rate when the track changes, instead of going back to normal speed

## [2.14.0] – 2026-10-23

### Added

- `readAloud.detached` tells whether the reader moved away from the spoken text, and the `detachedChanged` read-aloud listener reports it. `readAloud.reattach()` goes back to the spoken text and follows it again, without changing whether it's playing or paused
- `interruptions` read-aloud preference, from `@readium/speech` 0.17: how note references, page breaks, bibliography and glossary references, and abbreviations are read where they interrupt the text, each `"never"`, `"inline"` or `"after"` (the default). `interruptionRoles` and the `Interruption` type are exported
- Abbreviations are read with their expansion, and bibliography and glossary references with the entry or definition they point to, following `interruptions`
- `viewportChanged` listener and `watchViewport()` on visual navigators, reporting the visible portion of the publication whenever it changes

### Changed

- **Breaking:** `interruptions` replaces the `inlineContextualization` read-aloud preference and setting, and `interruptionRoles` replaces `inlineContextualizationRoles`. It applies under every `verbosity`, so reading notes or page breaks no longer takes `verbosity: "custom"` and `skip`
- `verbosity` presets no longer skip footnotes, note references, page breaks and bibliography references, as `interruptions` decides how they're read
- In fixed-layout publications, read aloud no longer turns pages: with any `autoPause` but `"none"`, it pauses before reaching a page that isn't displayed, and resumes once the reader turns to the next page or spread. With one page displayed, `"spread"` pauses at every page
- After any auto-pause, `next()` and `previous()` resume playback, `next()` from the highlighted utterance when it hasn't been spoken yet
- With `keepCentered`, the middle of the spoken utterance is kept centered rather than its current line, when it fits in view
- `pauseDuration` is also waited when read aloud moves on to the next resource or page, or resumes as the reader turns to it after an auto-pause, counted from the end of the previous utterance or the turn

### Fixed

- A decoration moved to another resource of a spread is removed from the one it was in, instead of staying there
- A resource displayed again no longer shows decorations removed while it was out of view
- Read-aloud highlights stay in place while the content to read next is loaded, for instance when reading from a click or tap, instead of disappearing until it's spoken
- Read aloud keeps its place within a paragraph when submitted preferences rebuild what it reads, instead of going back to the paragraph's first sentence
- Read aloud follows and, with `keepCentered`, centers utterances that are a whole element, such as a short paragraph or a heading, instead of leaving them off center or out of view
- In `WebPubNavigator`, a navigation that fails no longer leaves every later `go()` failing

## [2.13.2] – 2026-10-19

### Fixed

- In Safari, changing the rate, pitch or volume while reading aloud or paused, including repeatedly while dragging a slider, no longer speaks the restarted utterance twice, first without word highlights, as `@readium/speech` now waits until 250 ms after it last interrupted speech there. Moving to another utterance while reading aloud may thus start it up to 250 ms later

## [2.13.1] – 2026-10-16

### Fixed

- With the `language` read-aloud preference set to `none`, a per-language `voice` (e.g. `{ en: "…" }`) applies to the publication's language instead of being replaced by the engine's voice, as `ReadAloudNavigator` gives `@readium/speech` the publication's language with its content
- In Safari, changing the rate, pitch, volume or voice while reading aloud no longer skips to the next resource
- In Safari, moving to the previous or next utterance while reading aloud no longer stops it for a moment, which could restart reading from the viewport or load the next resource
- In Chrome, Edge and Opera, long utterances read with a Google voice are no longer cut off, as `@readium/speech` no longer takes these browsers for Safari
- With `segmentation: "sentence"`, content without `lang`/`xml:lang` is read in the publication's language instead of English, and a publication language like `en_US` no longer stops reading aloud
- With `segmentation: "sentence"`, a closing guillemet spaced after the sentence's last mark, as in French (`« Il n’y a rien ! »`), is read with its sentence
- Word highlights in substituted text (e.g. `100deg` read as `100°`) locate the source text again when a voice applies to the utterance

## [2.13.0] – 2026-10-15

### Added

- `ReadAloudNavigator` keeps the screen awake while playing, where the browser grants a screen wake lock. Disable it with `keepAwake: false` in its configuration
- `startInViewport` read-aloud preference, to start a session at the first utterance starting in view rather than at the start of the resource
- `keepCentered` read-aloud preference, to keep the spoken line in the middle of the frame when scrolled
- `readFromPointer` read-aloud preference, to turn off reading from a click or tap, `readFromPointer()` then resolving `false`
- `voice` read-aloud preference, from `@readium/speech`: a voice id for all content, or one per language (e.g. `{ en: "…", fr: "…" }`), content in a language without one being spoken with the engine's voice. `settings.voice` falls back to the engine's voice, which the default engine picks in the publication's language. `VoicePreference` is exported, as is speech's `Preference` as `SpeechPreference`
- `extractLangRegionFromBCP47`, `getLanguageDisplayName`, `getVoiceId` and `valueForLanguage` are re-exported from `@readium/speech`, to split and name a language, get the id the `voice` preference takes for a voice, and read a per-language `voice` the way it is applied
- `ReadAloudNavigator.getLanguages()`: the base languages voices can be had in, e.g. to pick a `languageOverride`. With the default engine, those of every voice of the browser, without loading their voices
- `ReadAloudNavigator.getPublicationLanguages()`: the publication's languages, with `languageOverride` in place of the primary one
- `languageOverride` read-aloud preference, to speak a publication whose metadata's primary language is wrong in its actual language, which the voices, their `getVoices()` ranking and the default voice follow

### Changed

- **Breaking:** `inlineContextualization` read-aloud preference takes a list of roles instead of a boolean, so notes (`noteref`) and page breaks (`pagebreak`) can be spoken inline separately, following `@readium/speech`. `inlineContextualizationRoles` lists the accepted roles, and `true` becomes `["noteref", "pagebreak"]`
- **Breaking:** `ReadAloudNavigator`'s `setVoice()` and `getCurrentVoice()` are removed, set voices with the `voice` preference instead. Word boundaries and timing follow the voice each utterance is actually spoken with
- **Breaking:** the `speakInContentLanguage` read-aloud preference is removed, as `@readium/speech` always speaks an utterance in its language now, `language: "none"` keeping one voice throughout. Map languages to voices with the `voice` preference
- **Breaking:** `detachable` is a read-aloud preference instead of a `ReadAloudNavigator` configuration option, and can be changed while reading aloud. Set it in `defaults` or `preferences`

### Fixed

- With `detachable: false`, `ReadAloudNavigator` no longer locks navigating in the content after submitting preferences that change its utterances while paused
- In right-to-left paginated EPUBs, `ReadAloudNavigator` follows the spoken text past the first page instead of going back to it, as does going to a locator's text or fragment, via updated `@readium/navigator-html-injectables`
- When scrolled, `ReadAloudNavigator` follows the spoken text once it goes under `EpubNavigator`'s `scrollPaddingTop` or `scrollPaddingBottom`, instead of reading it hidden behind the UI they leave room for
- Keyboard peripherals can share a key combo under different conditions, instead of only the first being kept
- Keyboard peripherals' conditions apply when focus is outside the content too, instead of only inside it, in `EpubNavigator`, `WebPubNavigator` and `AudioNavigator`

## [2.12.1] – 2026-10-09

### Fixed

- Projects not depending on `@readium/speech` directly can emit declarations using `ReadAloudState` or `ReadAloudPreferencesEditor`'s speech preferences, which failed with TS2742. `ReadiumSpeechPlaybackState`, `SpeechSettings` and `StringArrayPreference` are exported, as are speech's `BooleanPreference`, `EnumPreference` and `RangePreference` as `SpeechBooleanPreference`, `SpeechEnumPreference` and `SpeechRangePreference`

## [2.12.0] – 2026-10-09

### Added

- `GuidedNavigationProvider`, and `PublicationGuidedNavigationProvider` implementing it: the Guided Navigation objects of a resource, with textrefs qualified by its href. The publication's Guided Navigation document is used when every object with text can be located in the resource, by its textref or, for images of the reading order (Divina), its imgref, otherwise one is generated from the resource's markup with `@readium/guided-navigation`. Only the resource's objects are kept from a document covering the whole publication. With `generateFromMarkup`, it is always generated from the markup
- `ReadAloudNavigator`: reads a publication aloud with a `@readium/speech` engine alongside the navigator displaying it, from the navigator's current position or a given locator, continuing into the next spread or resource. Sentences are reconstructed across resources (e.g. the pages of a fixed-layout spread), and listeners receive each utterance with one locator per piece, each in its own resource, and, with voices `@readium/speech` lists as reporting word boundaries, each spoken word's locator. The utterance and word are highlighted and the navigator follows them, turning pages as needed. Fixed layouts are read a displayed spread at a time, other publications one resource at a time. Divina is read page by page, and its utterances are located on their page. The Guided Navigation of neighbouring resources is fetched ahead, and released once reading moves away. The reader can move away, which stops following until back, or, with `detachable: false`, navigating in the content is locked while playing
- `EpubNavigator.watchTextLayout()` and `WebPubNavigator.watchTextLayout()`: report where the text of locators in one reflowable resource starts each line or column along the scroll axis, with the viewport, again whenever that resource is scrolled or laid out again
- `EpubNavigator.findPointedPiece()` and `WebPubNavigator.findPointedPiece()`: the first of the given locators under the point of a `FrameClickEvent`, else the first containing the element it targets
- `EpubNavigator.lockNavigation()` and `WebPubNavigator.lockNavigation()`: lock or unlock navigating in the content (scrolling, swiping, tapping its edges, following its links), while calls to the navigator still move it
- `ReadAloudPreferences`, `ReadAloudDefaults`, `ReadAloudSettings` and `ReadAloudPreferencesEditor`: speech's preferences, plus the utterance and word decoration styles (`false` for none), and `autoPause` also pausing on reaching another page (`page`) or spread (`spread`). In reflowable publications, `page` pauses on reaching the next set of columns or the next resource, and `spread` doesn't apply. Neither has an effect when scrolled

### Changed

- **Breaking:** requires Node.js 24 or later

### Fixed

- In reflowable EPUBs, moving to the next or previous resource from the edge of the current one (e.g. by swiping) no longer shows the new resource at the progression the previous one had, unable to move on to another resource

## [2.11.1] – 2026-09-30

### Fixed

- Hiding the page for more than 10 seconds while a frame is being shown or navigated no longer blocks all further navigation ([#261](https://github.com/readium/ts-toolkit/issues/261))
- Showing, hiding, loading or destroying a frame while another of these operations is still in progress on it no longer drops the pending one, which could leave a blank page and block all further navigation
- `EpubNavigator.destroy()` no longer hangs with fixed-layout publications after navigating

## [2.11.0] – 2026-09-29

### Added

- `DivinaNavigator`, a new navigator for Divina publications (comics, manga, webtoons), displaying bitmap pages without iframes in paged mode, with optional two-page spreads, or in scrolled mode as a continuous vertical strip. It supports the Timeline API, and its preferences are `backgroundColor`, `constraint`, `quality`, `scrolled`, `spreads`, and `stripWidth`
- `EpubNavigator` accepts an `upgradeInsecureRequests` configuration option (`"always"`, the default, `"never"`, or `"auto"` to upgrade only when the publication is served over `https:`), controlling whether frames' Content Security Policy includes `upgrade-insecure-requests` ([#256](https://github.com/readium/ts-toolkit/pull/256))
- `EpubNavigator` and `WebPubNavigator` accept locators without an `href`, in `initialPosition` and `go`, resolving them from `locations.position` or, failing that, `locations.totalProgression` (e.g. OPDS progressions)
- `AudioNavigator` accepts an `initialPosition` whose `href` isn't in the reading order but that has a `locations.totalProgression`, resolving it from the reading order items' `duration`
- `AudioNavigator` accepts `mediaElementSetup` and `mseLoaderFactory` configuration options to take over media loading, e.g. for encrypted audio through Media Source Extensions. `AudioMseLoader` and `AudioMseLoaderFactory` are exported, and `AudioEngine.changeSrc()` takes an optional media type

### Changed

- EPUB frame documents are now parsed through `Resource.readAsXML()`, so custom fetchers can control how they are parsed
- Reflowable EPUB frames are shown as soon as the target resource is ready, with neighboring resources preloaded in the background and more of them kept in the pool
- Image resources in EPUB frames are decoded before being displayed, and get a viewport matching their dimensions
- Layout-heavy style updates use the CSS Typed Object Model when supported
- Images in frames are loaded with `referrerpolicy="origin"`
- Keyboard peripherals are cleaned up on `pagehide` instead of `unload`, so pages remain eligible for the back/forward cache

### Fixed

- The frame Content Security Policy no longer blocks every publication resource when the manifest's `self` link has a query string, via updated `@readium/shared`
- `EpubNavigator` and `WebPubNavigator` no longer attach frames when destroyed while `load()` is in progress
- Frames are now actually hidden from assistive technologies: `aria-hidden` was set as a CSS property instead of an attribute
- Rapid navigation or preference changes no longer leave a stale frame displayed, or no frame at all when switching between paginated and scrolled
- `AudioNavigator` now reports the final position when the last track ends
- `EpubNavigator` and `WebPubNavigator` now retry loading a resource that previously failed, instead of failing again immediately on every navigation to it
- Updating CSS properties while a frame is being shown or hidden no longer halts its communication, which could leave a blank page and block all further navigation

## [2.10.3] – 2026-09-23

### Fixed

- Removing a decoration near certain inline elements no longer leaves stale highlight pixels on-screen in WebKit, via updated `@readium/decorator`/`@readium/navigator-html-injectables`

## [2.10.2] – 2026-09-18

### Fixed

- Decorations could render invisible, hidden behind the page's own content, in some layouts, via updated `@readium/decorator`/`@readium/navigator-html-injectables`

## [2.10.1] – 2026-09-15

### Fixed

- Republished against `@readium/decorator@1.2.1`/`@readium/navigator-html-injectables@2.8.1`/`@readium/shared@2.5.1` ([#254](https://github.com/readium/ts-toolkit/pull/254))

## [2.10.0] – 2026-09-10

### Added

- `EpubNavigator` and `WebPubNavigator` now accept `resizeWatchSelectors` (decorator config) and expose `addDecorationResizeTarget`/`removeDecorationResizeTarget`, so decoration overlays relay out when a watched element within the current content document resizes for reasons that don't affect the document's own size — e.g. a sidebar collapsing and the reading pane reflowing inside it, via updated `@readium/decorator`/`@readium/navigator-html-injectables`

### Fixed

- Removing the last `Mask` decoration no longer leaks an orphaned shadow-host element or removes other decorations sharing the same shadow root, via updated `@readium/decorator`/`@readium/navigator-html-injectables`

## [2.9.1] – 2026-09-09

### Fixed

- Decorations rendered via the DOM overlay path no longer stay frozen at their original position when the reader scrolls, and every group is now correctly relaid out on resize, including ones that only use the CSS Highlight API, via updated `@readium/decorator`/`@readium/navigator-html-injectables`
- `Highlight` decorations with `layout: Bounds` no longer render as an opaque block hiding the underlying text on iPadOS Safari, via updated `@readium/decorator`/`@readium/navigator-html-injectables`

## [2.9.0] – 2026-09-08

### Added

- Decorations positioned by a `Locator`'s `domRange` or a WICG text-fragment directive are now resolved, in addition to `text.highlight`, via updated `@readium/decorator`/`@readium/navigator-html-injectables`/`@readium/shared` ([#249](https://github.com/readium/ts-toolkit/pull/249))

### Changed

- `@readium/helpers` is now bundled as an external dependency instead of being inlined into the build output ([#249](https://github.com/readium/ts-toolkit/pull/249))

## [2.8.2] – 2026-08-03

### Fixed

- `AudioPreferencesEditor`, `WebPubPreferencesEditor`, and `EpubPreferencesEditor` now clone the preferences passed to their constructor instead of aliasing the navigator's live preferences object, so staged edits no longer mutate navigator state before `submitPreferences()` is called
- `clear()` on all three preferences editors now resets every field to an explicit `null` instead of leaving it `undefined`, so it actually takes effect when submitted through `submitPreferences()`

## [2.8.1] – 2026-07-29

### Fixed

- Republished against `@readium/decorator@1.0.2` — the previous release still pinned `@readium/decorator@1.0.1`, which itself pinned outdated `@readium/shared`/`@readium/navigator-html-injectables` versions, causing installs to resolve two copies of `@readium/shared`

## [2.8.0] – 2026-07-23

### Changed

- **Breaking:** `Timeline.adjacentTo()` (via `@readium/shared`) has been renamed to `navigableFrom()` ([#244](https://github.com/readium/ts-toolkit/pull/244))

### Fixed

- `EpubNavigator`/`WebPubNavigator` now proxy `timeline.navigableFrom()` so that `previous`/`next` skip every fragment currently visible on screen — not just the single resolved current item — anchoring on the ends of that visible run and, at a resource's actual scroll start, on the outermost ancestor still within that resource ([#244](https://github.com/readium/ts-toolkit/pull/244))

## [2.7.3] – 2026-07-22

### Fixed

- Timeline matching no longer matches hrefless toc entries (e.g. `<span>` grouping headings) against every resource (via `@readium/shared`) ([#243](https://github.com/readium/ts-toolkit/pull/243))
- Snappers now align id monitoring with the actual centering behaviour of `goId`/`goText` (via `@readium/navigator-html-injectables`), so `timeline` stays in sync when navigating to an id ([#243](https://github.com/readium/ts-toolkit/pull/243))

## [2.7.2] – 2026-07-16

### Fixed

- `Timeline.tocEntryFor()` (via `@readium/shared`) now falls back to the nearest preceding resource's toc entry when a resource has no toc entry of its own — the case where one toc entry spans several consecutive reading-order resources ([#242](https://github.com/readium/ts-toolkit/pull/242))

## [2.7.1] – 2026-07-16

### Fixed

- Internal `@readium/*` dependencies were published with an unresolved `workspace:*` version, making the package uninstallable outside the monorepo; they now point to real published versions

## [2.7.0] – 2026-07-16

### Added

- `Timeline` is now available on every navigator (not just audio) via the new abstract `Navigator.timeline` getter; `EpubNavigator` and `WebPubNavigator` expose it and fire a new `timelineItemChanged` listener as the current timeline item changes ([#234](https://github.com/readium/ts-toolkit/pull/234))
- `ProgressionRange` now carries an optional `fragmentId` for the active timeline anchor ([#234](https://github.com/readium/ts-toolkit/pull/234))

### Changed

- **Breaking:** Decoration-related types and functions (`Decoration`, `DecorationObserver`, `decorationsEqual`, `resolveDecorationForWire`, `supportsDecorationStyle`, etc.) are now re-exported from the new `@readium/decorator` package instead of being defined locally; `DecorationObserver` gains `onDecorationPointerEnter`/`onDecorationPointerLeave` callbacks ([#228](https://github.com/readium/ts-toolkit/pull/228))
- **Breaking:** Dropped the CommonJS/UMD build; the package is now ESM-only ([#228](https://github.com/readium/ts-toolkit/pull/228))

## [2.6.1] – 2026-06-23

### Fixed

- `LocatorLocations.time()` now handles decimals properly, which fixes the retrieval of timeline items ([#232](https://github.com/readium/ts-toolkit/pull/232))

## [2.6.0] – 2026–06–04

### Added

- Implemented Decorator API ([#209](https://github.com/readium/ts-toolkit/pull/209))

## [2.5.8] – 2026–06–04

### Added

- Added a check for trusted events in Keyboard Peripherals to ignore synthetic key events ([#227](https://github.com/readium/ts-toolkit/pull/227))

## [2.5.7] – 2026–04–27

### Fixed

- Safari-specific follow-up for keyboard peripheral input being hijacked by a previously focused `iframe` after navigation ([#221](https://github.com/readium/ts-toolkit/issues/221))

## [2.5.6] – 2026–04–27

### Fixed

- Fixed an issue where keyboard peripheral input would be hijacked by a previously focused `iframe` after navigation ([#221](https://github.com/readium/ts-toolkit/issues/221))
- Added a navigation lock so that FramePool Managers do not become overwhelmed with quick-fire navigation ([#190](https://github.com/readium/ts-toolkit/issues/190))

## [2.5.5] – 2026–05–21

### Fixed

- `positionChanged` event now fires reliably for FXL in EPUBNavigator (([#218](https://github.com/readium/ts-toolkit/pull/218)))

## [2.5.4] – 2026–05–13

### Changed

- Readium CSS update – it no longer uses `default` as JSON property

## [2.5.3] – 2026-05-11

### Fixed

- Fixed data type for `listeners.peripheral` event in Audio Navigator

## [2.5.2] – 2026-05-07

### Added

- `KeyCombo` objects have two new properties, to suppress handling on interactive elements, and on an observable condition
- `Peripheral` event data now returns the interactive element currently focused
- Package provides types for the new JSON of Readium CSS (settings and i18n)

### Changed

- Readium CSS has been updated
- in Preferences API line-height range has been updated with a larger `max` value to accommodate non-latin scripts

### Fixed

- Keyboard combinations are now properly matched when combinators are `undefined`
- `Peripheral` event now returns the correct type of `data`

## [2.5.1] – 2026-04-27

### Fixed

- Added missing keyboard combinations for dev tools in Content Protection API

## [2.5.0] – 2026–04–23

### Added

- Support for Right-to-left Scripts and vertical writing 

### Fixed

- `canGoBackward` and `canGoForward` helpers now return correctly for Fixed-Layout when displayed in single page ([#203](https://github.com/readium/css/issues/203))

## [2.4.0] – 2026-04-14

### Added

- Audio Navigator and a `Media Navigator` abstract for media playback navigators
- Expose `Timeline` in Audio Navigator

### Fixed

- Corrects `printProtection` in all Navigators

## [2.3.1] – 2026–03–19

### Fixed

- Fixed context menu event propagation in WebPub Navigator ([#201](https://github.com/readium/ts-toolkit/pull/201))

## [2.3.0] – 2026-02-24

### Added

- Implemented content protection ([#194](https://github.com/readium/ts-toolkit/pull/194))
- Implemented keyboard peripherals ([#194](https://github.com/readium/ts-toolkit/pull/194))

### Changed

- Updated Readium CSS to stable `v2.0.0` and resolved `pageGutter` and `scrollPadding` conflict in Preference API ([#195](https://github.com/readium/ts-toolkit/pull/195))

### Removed

- Readium CSS fonts are no longer bundled with the package as they were removed from Readium CSS itself. See [readium/css#209](https://github.com/readium/css/issues/209)

## [2.2.9] – 2026-02-03

### Fixed

- Fixed code from `Shared` being duplicated in the build output ([#192](https://github.com/readium/ts-toolkit/issues/192))
- Fixed type generation issues by ensuring clean rebuild of declaration files

### Changed

- Migrated internal resources i.e. blobified stylesheets and scripts from `BlobBuilders` to new Injection API

## [2.2.8] – 2026-02-02

### Added

- Experimental Injection API (Injectable types + `Injector` class) for injecting static resources into content documents

### Changed

- Migrated internal resources i.e. blobified stylesheets and scripts from `BlobBuilders` to new Injection API

## [2.2.7] – 2026-01-22

### Changed

- Updated dependencies and created a script to handle `css-selector-generator` and resolve a bug with namespaced attributes ([#117](https://github.com/readium/ts-toolkit/issues/117)).

## [2.2.6] – 2026-01-19

### Added

- Added `highlight-id` data attribute to non-experimental decoration items, containing the ID of the Decorator ([#184](https://github.com/readium/ts-toolkit/pull/184))

## [2.2.5] - 2025-11-28

### Added

- More defenses to iframes in EpubNavigator
- Support for ReadiumCSS experimental flags in Preferences API ([#176](https://github.com/readium/ts-toolkit/pull/176))

### Changed

- Updated ReadiumCSS to `v2.0.0-beta.24`

## [2.2.4] - 2025-11-06

### Added

- Added the handling of iOS and iPadOS patches to the WebPub Preferences API

### Changed

- Updated ReadiumCSS to `v2.0.0-beta.22`
- Switched experimental WebPublication Navigator Preferences to ReadiumCSS
- Updated ligatures handling in EpubPreferencesEditor to match ReadiumCSS

## [2.2.3] - 2025-11-01

### Fixed

- Implements fix from ReadiumCSS where text normalization would override the font weight set through the Preferences API

### Changed

- Updates ReadiumCSS with some slight improvement for text alignment

## [2.2.2] - 2025-10-30

### Added

- Guard `WebPubSettings` assignment on `displayTransformability`

### Fixed

- Corrects `isEffective` check in `WebPubPreferencesEditor`

## [2.2.1] - 2025-10-28

### Added

- Implemented Preferences API for WebPublication Navigator

## [2.2.0] - 2025-10-17

### Added

- Experimental WebPublication Navigator

## [2.1.1] - 2025-09-10

### Changed

- Updated shared models ([#159](https://github.com/readium/ts-toolkit/issues/159)) as some checks were not working properly in the `iframe` context.

### Removed

- Removed `appearance` property from `UserProperties` and `ReadiumCSS`, `Theme` enum and `theme` property from the Preferences API, since ReadiumCSS is no longer providing reading modes (night, sepia) as of `v2.0.0-beta.19`.

## [2.1.0] - 2025-08-29

### Added

- `Publication.metadata` now has an `accessibility` property.

### Changed

- Updated shared models.

### Fixed

- Fix `n > 1` discrepancy in ReadiumCSS `paginate` method when falling back to 1 column.

## [2.0.0] - 2025-08-01

### Added

- Implemented the Preferences API for the reflowable EpubNavigator and its `PreferencesEditor`. ([#82](https://github.com/readium/ts-toolkit/issues/82))
- Added a `viewport` property to the `EpubNavigator` class, which returns the `href`, `progressions` and `positions` visible in the current viewport.
- Added helpers methods to the `EpubNavigator` class to get the start/end of resources and publication. They can be used in replacement of the scroll anchors that were previously injected. ([#96](https://github.com/readium/ts-toolkit/issues/96), [#65](https://github.com/readium/ts-toolkit/issues/65))
- Added `scroll` event to the `EpubNavigatorListeners` interface. ([#151](https://github.com/readium/ts-toolkit/issues/151))

### Changed

- The Readium CSS dependency is now on the latest 2.x beta version.
- `layout` uses the updated `Layout` enum from `@readium/shared`. The value can now be `scrolled` in addition to `reflowable` and `fixed`. `EpubNavigator` will return `scrolled` for a reflowable publication if `scroll` is set to `true` in the `settings` (through `submitPreferences`).

### Removed

- `currentNumbers` property has been removed from the `EpubNavigator` class. Use `viewport.positions` instead.
- `setReadingProgression()` method has been removed from the `EpubNavigator` class.

### Fixed

- FramePoolManager and FrameManager now accept a `progression` of `0` when showing iframes already in the pool. Previously, a frame in the pool would be shown with its in-memory progression. ([#132](https://github.com/readium/ts-toolkit/issues/132))

## [1.3.4] - 2025-01-16

### Fixed

- Fix bug preventing iFrame from being properly hidden, add more safeguards to iFrame management

## [1.3.3] - 2024-11-22

### Added

- Fix export of `sML` utility to be named
- Add export of `FrameBlobBuilder` utility

## [1.3.2] - 2024-11-22

### Added

- Export of `sML` utility is now exposed for User Agent sniffing

## [1.3.1] - 2024-11-22

### Fixed

- Incorrect NPM publishing, requires new version

## [1.3.0] - 2024-11-22

### Changed

- `findNearestPosition` in the (`EPUBNavigator`)[https://github.com/readium/ts-toolkit/blob/develop/navigator/src/epub/EpubNavigator.ts] has been replaced by `findLastPositionInProgressionRange` and `findNearestPositions` (#62).
- The Readium CSS dependency is now on the latest 1.x version, and added as a dependency using the `@readium/css` NPM package.