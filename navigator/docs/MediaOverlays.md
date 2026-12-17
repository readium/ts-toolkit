# Media Overlays

Media overlays synchronize a publication's text with recorded audio. They're played with the text, highlighted and followed, by [`ReadAloudNavigator`](./ReadAloud.md#media-overlays), or as audio only by `MediaOverlayNavigator`.

## Loading them

`MediaOverlays.load()` fetches the Guided Navigation documents of the reading order, and resolves to `undefined` when none has audio. `hasMediaOverlays(publication)`, from `@readium/shared`, tells whether the publication has media overlays, per resource of the reading order or for the whole publication, without fetching anything.

```ts
import { hasMediaOverlays } from "@readium/shared";
import { MediaOverlays } from "@readium/navigator";

const mediaOverlays = hasMediaOverlays(publication) ? await MediaOverlays.load(publication) : undefined;
```

## Finding the clip of a position

`clipFor(locator)` resolves to the index of a locator's clip in `clips`:

- The first clip whose text, else text range, has the locator's CSS selector.
- Else, when the selector selects another element, the first clip in that element, containing it or following it, else the first clip of the next resource with one. Elements are found by reading the locator's resource.
- Else, when the locator has a progression, such as a position, the first clip from there in its resource, counting clips.
- Else the first clip of the locator's resource, or of the next one with one.
- For a locator in one of the audio files, e.g. from an `AudioNavigator` playing `audioPublication()`, the clip heard at its time: the last starting by then, else the first in that file.

`locatorOf(clip)` returns the locator of a clip's text, which `clipFor` resolves back to that clip, or to the first of the clips sharing its text. Its text is only there when the clip's text reference quotes it. `withText(locator)` adds the text of the element its CSS selector selects, read from its resource, e.g. to start speech from it.

To listen from where reading stopped, save a reader's `firstVisibleElementLocator()` while reading, then start the player from its clip:

```ts
// `saved`: the locator saved while reading
const index = await mediaOverlays.clipFor(saved);
const player = new MediaOverlayNavigator(mediaOverlays, listeners,
  index !== undefined ? mediaOverlays.locatorOf(mediaOverlays.clips[index]) : undefined);
```

Clips are found through their text, whichever Guided Navigation documents they come from: one per resource, or one for the whole publication.

## How they play

The audio drives playback, through the audio reading order:

- Media overlays are played in the order the reading order first reaches them, each once, even when several resources share one.
- Each media overlay plays its clips in its own order, which can go back in an audio file, move to another audio file, or repeat a clip.
- The audio between two clips following each other in an audio file is played too, unless it belongs to another clip. So is the audio before the clip starting earliest in its audio file, and after the clip ending latest.
- The text follows the audio wherever it is, back and forth between the pages of a spread, or skipping resources.
- Resources without media overlays are never reached.

A clip can be in a text range, e.g. a word in a sentence. Moving to the next or previous text moves by text range, or by clip outside one.

## Playing them as audio only

`MediaOverlayNavigator` plays the media overlays with an `AudioNavigator`, and reports the text synchronized with the audio, without displaying it:

```ts
import { MediaOverlayNavigator } from "@readium/navigator";

const player = new MediaOverlayNavigator(mediaOverlays, {
  stateChanged: (state) => {},           // "idle" | "loading" | "playing" | "paused"
  textChanged: (text, range) => {},      // Neither while the audio is outside every clip
  error: (error, locator) => {}
}, locator);                             // Optional: starts at the clip of its text

await player.play();                     // Or play(locator)
await player.go(locator);                // Moves there, playing on only when playing
player.pause();
await player.next();                     // Next text range, or clip outside one
await player.previous();
player.stop();
player.destroy();
```

`play(locator)` starts at the clip `clipFor(locator)` resolves, with the audio before it when it's the clip starting earliest in its audio file, and `go(locator)` moves there the same way, keeping the audio paused when it is. They resolve `false` when there's none.

The constructor can't wait for a resource to be read, so its `locator` starts at the clip of its text, else at the first clip of its resource or of the next one with one. To start from any other element, pass `locatorOf()` the clip `clipFor` resolves.

Its listeners also take `AudioNavigator`'s, and `player.audio` is its `AudioNavigator`, for rate, volume, seeking, the media session and content protection. See [`AudioNavigator`](./audio/AudioNavigator.md).

Its settings, given in the `settings` configuration or with `submitSettings()`, are:

- `autoPause`: `"utterance"` pauses after each text range, or clip outside one. Other values need the text displayed and only apply in `ReadAloudNavigator`.
- `pauseDuration`: milliseconds of silence between text ranges, or clips outside one.

To play the audio files as an audiobook, each once from start to end and with no text, give `mediaOverlays.audioPublication()` to an `AudioNavigator`.
