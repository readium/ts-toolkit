# Read Aloud

`ReadAloudNavigator` reads a publication aloud with a [`@readium/speech`](https://github.com/readium/speech) engine, or plays its [media overlays](#media-overlays), alongside the navigator displaying it. The utterance and the word being spoken are highlighted, and the navigator follows them, turning pages as needed.

## Creating a ReadAloudNavigator

It takes the navigator displaying the publication, an `EpubNavigator`, `WebPubNavigator` or `DivinaNavigator`, once loaded.

```ts
import { EpubNavigator, ReadAloudNavigator, ReadAloudPreferences } from "@readium/navigator";

const navigator = new EpubNavigator(container, publication, listeners, positions);
await navigator.load();

const readAloud = new ReadAloudNavigator(navigator, {
  stateChanged: (state) => {},
  waiting: (isWaiting) => {},
  utteranceChanged: ({ text, locators }) => {},
  timelineItemChanged: (item) => {},
  wordChanged: (locator, word) => {},
  voicesChanged: () => {},
  languageFallback: (language) => {},
  remotePlaybackStateChanged: (state) => {},
  error: (error) => {}
}, {
  preferences: { rate: 1.2 },
  defaults: { autoPause: "page" }
});
```

It speaks with `@readium/speech`'s `WebSpeechEngine`, with the voices of the publication's languages and the reader's. The engine is created once speech is first used.

`error` receives an `ErrorEventDetail` when the engine fails to speak, its `recoverable` being `true` when the engine never reached its server or API, e.g. offline, or what was thrown when a resource can't be loaded for reading.

An utterance can run across several resources, for instance a sentence continuing on the next page of a fixed layout, so `utteranceChanged` receives one locator per resource.

Its locators have the `progression` in their resource where the utterance starts: by the text before it with speech, by the clips before it with media overlays. Given the publication's positions in the `positions` configuration, they also have the `position` and `totalProgression` of the last position starting by then, as the locators of `EpubNavigator` do.

`timelineItemChanged` receives the timeline item of the text being read when it changes, as the navigators' own `timelineItemChanged` does for what they display. While the reader is away from the text being read, the two differ: use it for what follows reading, such as going to the previous or next chapter of the text being read. In a resource several timeline items point into, such as table of contents entries with HTML ids, it is the last one starting by the text being read.

What is read at once, and what is highlighted, depends on the navigator:

| Navigator | Read | Highlighting | Following |
|---|---|---|---|
| `EpubNavigator`, reflowable | One resource at a time | Utterance and word | Pages turned as needed |
| `EpubNavigator`, fixed layout | The displayed spread, then the next one, so sentences continue across its pages but are split at its edges | Utterance and word, on every page they're on | Spreads turned as needed |
| `WebPubNavigator` | One resource at a time | Utterance and word | Pages turned as needed |
| `DivinaNavigator` | One page at a time | None | Page by page |
| `HeadlessNavigator` | One resource at a time | None | Its position, resource by resource |

The word is highlighted, and `wordChanged` called, only with voices `@readium/speech` lists as reporting word boundaries. Voices listed without them may still report some, but unreliably, so they're ignored, and pages are turned by timing the speech instead.

When scrolled, the text is followed once it goes under the `scrollPaddingTop` or `scrollPaddingBottom` of `EpubNavigator`, so set them to the height of the UI overlaying the content.

### Without displaying the publication

With a `HeadlessNavigator`, which navigates a publication without displaying it, it reads without displaying anything, for instance to listen to a publication rather than read it:

```ts
import { HeadlessNavigator, ReadAloudNavigator } from "@readium/navigator";

const navigator = new HeadlessNavigator(publication, {
  positionChanged: (locator) => {},
  timelineItemChanged: (item) => {},
  peripheral: (data) => {}
}, initialPosition, { keyboardPeripherals });
await navigator.load();
const readAloud = new ReadAloudNavigator(navigator, listeners, { positions });
await readAloud.play();
```

It reads as a scrolled navigator would, with no pages: `autoPause` at pages or spreads, `startInViewport` and `readFromPointer()` have no effect. Its position is the `initialPosition`, else the start of the publication, then each resource read, and `play()` starts from it as from any navigator's. Reading media overlays, which read their audio reading order, a position in a resource without clips, such as a cover, moves to the first clip from there, so it shows what plays. Like the other navigators, it reports its position and timeline item with `positionChanged` and `timelineItemChanged` once loaded, before anything is read, then each time it moves to a resource. As the `AudioNavigator`, it reports the `keyboardPeripherals` of its configuration with `peripheral`, as there is no publication on screen to handle keys. `utteranceChanged` gives the text being read within it, to keep the position, and with the `positions` configuration, how far into the publication it is.

## Using another engine

Any `ReadiumSpeechPlaybackEngine` can be given in the `engine` configuration, for instance a `SpeechServerEngine` speaking with a [Readium Speech Server](https://github.com/readium/speech-server):

```ts
import { SpeechServerEngine } from "@readium/speech";

const readAloud = new ReadAloudNavigator(navigator, listeners, {
  engine: new SpeechServerEngine({
    endpoints: {
      voices: "https://example.com/voices",
      synthesize: "https://example.com/synthesize",
      service: "https://example.com/service"
    }
  })
});
```

The engine is used as given: its voices aren't limited to the publication's languages. See [`@readium/speech`](https://github.com/readium/speech)'s documentation for its engines and their options, including falling back from one to another, or speaking each language with a different one.

When playback is asked for, an engine may not have the utterance's audio yet, e.g. while a speech server synthesizes it: the `waiting` listener is then called with `true`. The utterance's start ends the wait, as does a pause, a stop or an error, and calls it with `false`. See [`"waiting"` events](https://github.com/readium/speech/blob/main/docs/Playback.md#waiting-events) in `@readium/speech`'s documentation.

## Customizing announcements and sentences

The `contextualizationOverrides` and `segmentationOverrides` configurations are given to `@readium/speech` as they are, and set once, when the `ReadAloudNavigator` is created:

```ts
const readAloud = new ReadAloudNavigator(navigator, listeners, {
  // Rewords the announcement of a figure without a label
  contextualizationOverrides: {
    contextualizations: { figure: { inline: { unlabelled: "Illustration." } } }
  },
  // Abbreviations that don't end a sentence, added to the built-in ones
  segmentationOverrides: {
    suppressions: { en: ["Fig."] }
  }
});
```

A custom `segmenter` is given only the `suppressions` of this configuration: apply `builtInSuppressions` in it to keep the built-in ones. See [`contextualizationOverrides`](https://github.com/readium/speech/blob/main/docs/Playback.md#contextualizationoverrides) and [`segmentationOverrides`](https://github.com/readium/speech/blob/main/docs/Playback.md#segmentationoverrides) in `@readium/speech`'s documentation.

## Media overlays

Given the publication's [media overlays](./MediaOverlays.md) in the `mediaOverlays` configuration, `ReadAloudNavigator` plays them in place of speech while the `mediaOverlay` preference is on. Without them, speech reads.

```ts
import { MediaOverlays } from "@readium/navigator";

const readAloud = new ReadAloudNavigator(navigator, listeners, {
  mediaOverlays: await MediaOverlays.load(publication),
  defaults: { mediaOverlay: true }
});
```

The audio drives playback, through the audio reading order of the media overlays, and the text follows it, back and forth between the pages of a spread or across resources. Resources without media overlays are never reached. See [How they play](./MediaOverlays.md#how-they-play).

The text range being read is highlighted with `utteranceStyle`, and the text in it with `wordStyle`. Outside a text range, the text is highlighted with `utteranceStyle`. Nothing is highlighted while the audio is outside every clip. `utteranceChanged` receives the text range, or the text outside one, and `wordChanged` the text in a text range, with their text read from their resource when the media overlay only references their element. `next()` and `previous()` move by text range, or by text outside one.

Playing starts from the text at the locator, else at its progression in its resource, else from the first text of its resource, else of the next resource with media overlays. `startInViewport`, `readFromPointer()`, moving away, `autoPause`, `pauseDuration`, `rate` and `volume` apply as they do for speech, except:

- `autoPause: "block"` has no effect, as media overlays don't mark blocks.
- `readFromPointer()` reads from the text pressed, without `readFromPointerRules`.
- `rate` is limited to the 0.5–4 the audio element supports.
- Speech's own preferences (`voice`, `pitch`, `format`, `interruptions`, `verbosity`, `skip`, `contextualize`, `language`, `segmentation`, `reconstruct`, `nextStep`, `previousStep`, `escapable`) and `primaryLanguageOverride` have no effect.

Turning `mediaOverlay` on or off while playing goes on from the same text with the other.

Their audio can be cast as an `AudioNavigator`'s (see [Remote Playback](./audio/RemotePlayback.md)): `remotePlayback` is the RemotePlayback object of its media element while media overlays are read, and `remotePlaybackStateChanged` reports its connection. With speech, which has no media element, `remotePlayback` is undefined.

With the `classNames` preference, the publication's `activeClass` goes on the text being read, in place of the highlights, and its `playbackActiveClass` on the text's document while playing. When the publication has no `activeClass`, give both in the `mediaOverlayClassNames` configuration:

```ts
const readAloud = new ReadAloudNavigator(navigator, listeners, {
  mediaOverlays,
  mediaOverlayClassNames: { activeClass: "reading", playbackActiveClass: "playing" },
  defaults: { mediaOverlay: true, classNames: true }
});
```

Class names are supported by `EpubNavigator` and `WebPubNavigator`.

## Playback

```ts
await readAloud.play();        // From the navigator's current position, or resumes when paused
await readAloud.play(locator); // From a given locator: its element, by CSS selector or HTML id (a table of contents link's), its text, else its progression in its resource, else the start of its resource
await readAloud.go(locator);   // Moves there as play(locator) does, reading on only when playing
readAloud.pause();
readAloud.stop();
await readAloud.next();        // Next utterance, or text range with media overlays
await readAloud.previous();    // Previous utterance, or text range with media overlays
readAloud.state;               // "idle" | "loading" | "ready" | "playing" | "paused"
await readAloud.destroy();
```

Speech starts from the utterance with the locator's CSS selector and text, else its CSS selector, else the first utterance in or after the element it selects, else the utterance its text starts in, even when the text runs over several, else the first utterance from its progression, and otherwise from the start of the locator's resource. An HTML id in its fragments, as in a table of contents link, is read as its CSS selector. Selectors are compared as written, so one written otherwise, such as the one `firstVisibleElementLocator()` returns, is found by the locator's text. Media overlays start as [they do](#media-overlays).

Voices are listed with `getVoices()`, and set with the `voice` preference. `getLanguages()` lists the base languages voices can be had in, for instance to pick a `primaryLanguageOverride`: with the default engine, those of every voice of the browser, without loading the voices of languages other than the publication's. `getPublicationLanguages()` returns the publication's languages as voices are loaded for them, with `primaryLanguageOverride` in place of the primary one.

### Reading from a click or tap

`readFromPointer(event)` starts reading from the utterance under a click or tap in a displayed resource. Call it from the navigator's `tap` and `click` listeners while reading aloud is on. It loads the pressed resource when it isn't the one being read, for instance after pausing and turning pages.

Some content is read from its start rather than from the pressed utterance: a figure, unless the press is on its caption, and math, always; a table, an epigraph, a pullquote, a quote with a `footer` attribution and a definition, from its term, unless it's the one being played. Change this with the `readFromPointerRules` configuration. A rule matches elements by their [guided navigation role](https://github.com/readium/guided-navigation/blob/main/schema/roles.schema.json), narrowed by an optional CSS `selector`. Each rule gives a target when `idle` (ready or paused), when `playing`, and optionally when `active`, i.e. playing an utterance in that element. From the pressed element outwards, the first rule matching an element decides, and the outermost `container` is read from its start:

```ts
const readAloud = new ReadAloudNavigator(navigator, listeners, {
  readFromPointerRules: [
    ...defaultReadFromPointerRules,
    { role: "aside", idle: "container", playing: "container", active: "exact" }
  ]
});
```

An empty list reads from the pressed utterance everywhere.

It resolves `false`, leaving playback untouched, when the `readFromPointer` preference is off, or the press is on a link or another interactive element, on empty space, or on content that isn't read aloud. Handle the event as usual then:

```ts
const onPointer = async (event: FrameClickEvent) => {
  if (readAloudIsOn && await readAloud.readFromPointer(event)) return;
  handleTapClick(event); // Your own handling, e.g. turning pages
};

const listeners: EpubNavigatorListeners = {
  ...
  tap: (event) => { onPointer(event); return true; },
  click: (event) => { onPointer(event); return true; },
  ...
};
```

As `readFromPointer` is asynchronous, the listeners return `true` and handle page turns themselves. It is supported by `EpubNavigator` and `WebPubNavigator`.

### Moving away while reading

By default, the reader can scroll, turn pages or follow links while reading aloud. The navigator then stops following the spoken text until the reader is back on it, or plays, moves to the next or previous utterance, or reads from a click or tap. In fixed layouts, reading goes on one page at a time without turning pages, and with `autoPause: "spread"`, it pauses at the end of the spread being read. Playing again goes back to that spread.

`readAloud.detached` tells whether the reader moved away, and the `detachedChanged` listener reports it. To offer a way back, call `readAloud.reattach()`: it goes to the spoken text and follows it again, without changing whether it's playing or paused.

```ts
const readAloud = new ReadAloudNavigator(navigator, {
  detachedChanged: detached => backButton.hidden = !detached,
});
backButton.onclick = () => readAloud.reattach();
```

With the `detachable` preference set to `false`, the reader can't move away while playing: scrolling, swiping, tapping the edges and following links in the content are locked, and unlocked when paused or stopped. Read aloud still turns pages, and taps and clicks are still reported. Your own navigation, such as a table of contents or page buttons, isn't locked: check `readAloud.detachable` to disable it while playing. Changing it applies right away, also while playing. It is supported by `EpubNavigator` and `WebPubNavigator`.

```ts
const readAloud = new ReadAloudNavigator(navigator, listeners, { defaults: { detachable: false } });
```

### Keeping the screen awake

While playing, `ReadAloudNavigator` requests a screen wake lock, where the browser grants one, and releases it when paused or stopped. With `HeadlessNavigator`, there is no page to keep on screen, so it only requests one while speech reads, as browsers stop speech synthesis once the screen sleeps. If your app manages the screen itself, disable it with `keepAwake: false`.

```ts
const readAloud = new ReadAloudNavigator(navigator, listeners, { keepAwake: false });
```

## Preferences

`ReadAloudNavigator` follows the same preferences API as the navigators, with `submitPreferences()`, `settings` and `preferencesEditor`.

```ts
await readAloud.submitPreferences(new ReadAloudPreferences({
  rate: 1.5,
  autoPause: "spread",
  utteranceStyle: { type: "highlight", tint: "#ffeb3b80" },
  wordStyle: false
}));
```

It has the preferences of `@readium/speech` (`rate`, `pitch`, `volume`, `verbosity`, `segmentation`, etc.), plus:

- `pauseDuration`: as in `@readium/speech`, the pause between utterances, also kept when playback moves on to the next resource or page, or resumes as the reader turns to it after an auto-pause, counted from the end of the previous utterance or the turn. Resuming with `play()`, `next()` or `previous()` doesn't wait.
- `autoPause`: in addition to speech's `"none"`, `"utterance"` and `"block"`, `"page"` pauses on reaching another page, `"spread"` on reaching another spread, `"resource"` on reaching another resource, and `"timelineItem"` on reaching another timeline item, with the first utterance there highlighted. As every resource is a timeline item of its own, `"timelineItem"` pauses at each resource, and in a resource several timeline items point into, at each of them, as `timelineItemChanged` reports them. `"resource"` and `"timelineItem"` apply in every layout, and without displaying anything. In reflowable publications, `"page"` pauses on reaching the next set of columns or the next resource, and `"spread"` doesn't apply. Neither has an effect when scrolled. In fixed-layout publications, with any value but `"none"`, playback pauses before reaching a page that isn't displayed, without turning to it, and resumes once the reader moves on to the next page or spread, however they get there. Other moves leave it paused. With one page displayed, `"spread"` pauses at every page, as `"page"` does. After any auto-pause, `next()` and `previous()` resume playback, `next()` from the highlighted utterance when it hasn't been spoken yet; after `pause()`, they stay paused.
- `nextStep`, `previousStep` and `escapable`: as in `@readium/speech`, how far `next()` and `previous()` move, and the structures they move over whole. They also apply after an auto-pause, and across reading units: moving back into the previous one lands on the start of its last block, or of a listed structure it ends with, as moving back into content does in speech.
- `voice`: a voice id (`getVoiceId(voice)`: a voice's `voiceURI`, or `identifier` for a server voice) for all content, or one per language, e.g. `{ en: "…", fr: "…" }`. Content in a language without one is spoken with a voice picked for its language, as in `@readium/speech`: `settings.voice` has a voice for each of the publication's languages, and those of the content loaded, before any is set, e.g. `{ en: "…", fr: "…" }`. They're picked once the engine has its voices, and again when the `voice` preference, `primaryLanguageOverride` or the engine's voices change: the `voicesChanged` listener is called each time. When no voice is found for a language, its content is spoken with another voice, and the `languageFallback` listener is called once with the language.
- `primaryLanguageOverride`: the BCP 47 tag of the language the publication is actually in, when its metadata's primary language is wrong or missing, `null` by default. Content in the metadata's primary language, or in the reader's when the metadata has none, is spoken in it instead, and the voices, their `getVoices()` ranking and the default voice follow it. Content in other languages is left as is.
- `startInViewport`: whether `play()` without a locator, when idle, starts at the first utterance starting in view rather than at the start of the resource, `false` by default. When none starts in view, it starts at the one going on at the top. It has no effect in fixed-layout publications.
- `keepCentered`: whether, when scrolled, the spoken line is kept in the middle of the frame rather than followed once it goes out of view, `false` by default.
- `detachable`: whether the reader can move away while reading aloud, `true` by default. See [Moving away while reading](#moving-away-while-reading).
- `readFromPointer`: whether `readFromPointer()` starts reading from a click or tap, `true` by default. See [Reading from a click or tap](#reading-from-a-click-or-tap).
- `mediaOverlay`: whether the media overlays given in the `mediaOverlays` configuration are played in place of speech, `false` by default. See [Media overlays](#media-overlays).
- `classNames`: whether, with media overlays, the publication's `activeClass` and `playbackActiveClass` are applied, `false` by default. See [Media overlays](#media-overlays).
- `enableMediaSession`: whether the browser's media controls (lock screen, notification, media keys) show the publication, its author, cover and the table of contents entry being read, and play, pause, and move to the previous or next utterance, `true` by default. With media overlays, they control reading aloud, not the audio files. Browsers may not show them for speech synthesis, as no media element plays.
- `utteranceStyle` and `wordStyle`: the [decoration style](./epub/Decorations.md) of the utterance and the word being spoken, `false` to not decorate them. A custom template is used by registering it in the `EpubNavigator` or `WebPubNavigator` configuration's `decoratorConfig.decorationTemplates` and referencing it by name, e.g. `{ type: "myTemplate" }`.

Decorations are applied in the `readaloud-utterance` and `readaloud-word` groups, and class names in the `readaloud-active` and `readaloud-playback-active` groups.

By default, content is read sentence by sentence (`segmentation: "sentence"`), each element on its own. With `reconstruct: true`, a sentence split across elements and pages, e.g. fixed-layout text fragments, is read as one. With `"structure"`, every element is read on its own, whatever its sentence count.

## Where the text comes from

For each resource, the publication's [Guided Navigation](https://github.com/readium/guided-navigation) document is used when every object with text can be located in the resource. Otherwise, one is generated from the resource's markup. Either way, the text is the resource's as published, not as modified by its scripts.

Divina has no markup, so it's only read when the publication has a Guided Navigation document.

To always generate it from the markup, give a `PublicationGuidedNavigationProvider` with `generateFromMarkup` in the `provider` configuration. Divina then has nothing to read.

```ts
import { PublicationGuidedNavigationProvider } from "@readium/navigator";

const readAloud = new ReadAloudNavigator(navigator, listeners, {
  provider: new PublicationGuidedNavigationProvider(publication, { generateFromMarkup: true })
});
```

You can also provide your own `GuidedNavigationProvider` in the `provider` configuration.
