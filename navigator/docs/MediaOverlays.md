# Media Overlays

Media overlays synchronize a publication's text with recorded audio. They're played with the text, highlighted and followed, by [`ReadAloudNavigator`](./ReadAloud.md#media-overlays), or as audio only by `MediaOverlayNavigator`.

## Loading them

`MediaOverlays.load()` fetches the Guided Navigation documents of the reading order, and resolves to `undefined` when none has audio. `hasMediaOverlays(publication)`, from `@readium/shared`, tells whether a resource of the reading order has media overlays, without fetching anything.

```ts
import { hasMediaOverlays } from "@readium/shared";
import { MediaOverlays } from "@readium/navigator";

const mediaOverlays = hasMediaOverlays(publication) ? await MediaOverlays.load(publication) : undefined;
```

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
}, locator);                             // Optional: starts at its clip

await player.play();                     // Or play(locator)
player.pause();
await player.next();                     // Next text range, or clip outside one
await player.previous();
player.stop();
player.destroy();
```

`play(locator)` starts at the clip of the locator's text, else at the first clip of its resource, else of the next resource with media overlays, with the audio before it when it's the clip starting earliest in its audio file. It resolves `false` when there's none.

Its listeners also take `AudioNavigator`'s, and `player.audio` is its `AudioNavigator`, for rate, volume, seeking, the media session and content protection. See [`AudioNavigator`](./audio/AudioNavigator.md).

Its settings, given in the `settings` configuration or with `submitSettings()`, are:

- `autoPause`: `"utterance"` pauses after each text range, or clip outside one. Other values need the text displayed and only apply in `ReadAloudNavigator`.
- `pauseDuration`: milliseconds of silence between text ranges, or clips outside one.

To play the audio files as an audiobook, each once from start to end and with no text, give `mediaOverlays.audioPublication()` to an `AudioNavigator`.
