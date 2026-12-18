# Configuring the AudioNavigator

The Readium AudioNavigator can be configured dynamically, as it implements the `Configurable` interface.

## Overview

You cannot directly overwrite the Navigator settings. Instead, you submit a set of Preferences to the Navigator, which will then recalculate its settings and update the audio playback.

For instance: "volume" is a setting, and the application can submit the volume value `0.8` as a preference.

```js
// 1. Create a set of preferences.
const preferences = {
  volume: 0.8,
  playbackRate: 1.25,
  preservePitch: true,
  skipForwardInterval: 15,
  skipBackwardInterval: 15
}

// 2. Submit the preferences, the Navigator will update its settings and the audio playback.
navigator.submitPreferences(preferences)
```

## Editing Preferences

To assist you in building a preferences user interface or modifying existing preferences, `AudioNavigator` offers a `PreferencesEditor`. This editor includes rules for adjusting preferences, such as the supported values or ranges.

```js
// 1. Create a preferences editor.
const editor = navigator.preferencesEditor;
    
// 2. Modify the preferences through the editor.
editor.volume.decrement(); // Decrease volume by 0.1
editor.playbackRate.increment(); // Increase playback rate by 0.1
editor.preservePitch.toggle();
editor.skipForwardInterval.increment(); // Increase skip interval by 5 seconds

// 3. Submit the edited preferences
navigator.submitPreferences(editor.preferences)
```

## Preferences are low-level

Preferences are low-level technical properties. While some of them can be exposed directly to the user, such as the volume, others should not be displayed as-is.

For instance, `pollInterval` controls how frequently the navigator emits position change events, which is typically not something users would configure directly.

## Setting the initial Navigator preferences and app defaults

When opening an audio publication, you can immediately apply the user preferences by providing them to the `AudioNavigator` constructor.

```js
const navigator = new AudioNavigator(
  publication,
  listeners,
  initialPosition,
  {
    preferences: {
      volume: 0.8,
      playbackRate: 1.25,
      preservePitch: true,
      skipForwardInterval: 15,
      skipBackwardInterval: 15,
      autoPause: "none",
      enableMediaSession: true
    },
    defaults: {
      volume: 1.0,
      playbackRate: 1.0,
      preservePitch: true,
      skipForwardInterval: 30,
      skipBackwardInterval: 30,
      pollInterval: 1000,
      autoPause: "none",
      enableMediaSession: true
    }
  }
);
```

The `defaults` are used as fallback values when the default Navigator settings are not suitable for your application.

You can also provide `contentProtection` and `keyboardPeripherals` in the same configuration object:

```js
const navigator = new AudioNavigator(
  publication,
  listeners,
  initialPosition,
  {
    preferences: { volume: 0.8 },
    defaults: {},
    contentProtection: {
      disableContextMenu: true,
      monitorDevTools: true,
      protectPrinting: { disable: true },
    },
    keyboardPeripherals: [
      {
        type: 'toggle_playback',
        keyCombos: [{ keyCode: 32 }] // Space
      }
    ]
  }
);
```

See [Content Protection](./ContentProtection.md) and [Keyboard Peripherals](./KeyboardPeripherals.md) for full details.

## Custom media loading

By default, the navigator plays each track by setting the media element’s `src` to the track’s URL. For encrypted audio (EME), which browsers poorly support through `src`, you can take over loading with two options:

- `mediaElementSetup(element)`: called once, before the first track loads. Use it to attach `MediaKeys` to the element. If it returns a promise, loading waits for it.
- `mseLoaderFactory(element, href, mimeType)`: called for each track. It returns a loader that feeds the track to the element through [Media Source Extensions](https://developer.mozilla.org/en-US/docs/Web/API/Media_Source_Extensions_API).

The factory must return an object implementing the `AudioMseLoader` interface, exported by `@readium/navigator`. It has two methods: `start()`, called right after the loader is created, and `destroy()`, called when the navigator moves to another track.

```js
const navigator = new AudioNavigator(
  publication,
  listeners,
  initialPosition,
  {
    preferences: {},
    defaults: {},
    mediaElementSetup: async (element) => {
      await element.setMediaKeys(mediaKeys);
    },
    mseLoaderFactory: (element, href, mimeType) => ({
      start() { /* Attach a MediaSource to the element and feed it the track */ },
      destroy() { /* Stop loading and release the MediaSource */ }
    })
  }
);
```

## Building a Settings Interface

TBD.

## Appendix: Audio Preference Details

Exact ranges, steps, and defaults are defined in [`src/preferences/Types.ts`](../../src/preferences/Types.ts) and [`src/audio/preferences/AudioPreferencesEditor.ts`](../../src/audio/preferences/AudioPreferencesEditor.ts). Refer to those files as the source of truth — the descriptions below are intentionally free of specific values.

### Playback Control Preferences

| Preference | Type | Description |
| ---------- | ---- | ----------- |
| volume | RangePreference<number> | Audio volume level (`volumeRangeConfig`) |
| playbackRate | RangePreference<number> | Playback speed multiplier (`playbackRateRangeConfig`) |
| preservePitch | BooleanPreference | Best-effort pitch preservation when changing playback rate: uses native browser support if available, otherwise falls back to an audio worklet (requires CORS) |
| autoPause | EnumPreference<AudioAutoPause> | When playback pauses on its own: `"none"` never, `"resource"` at the end of each track, without playing the next one, and `"timelineItem"` on reaching another timeline item, at the start of the next one in a track, and at the end of each track, as `timelineItemChanged` reports them |
| autoPlay | BooleanPreference | Deprecated: `false` acts as `autoPause: "resource"`, only while `autoPause` is `"none"` |

### Navigation Preferences

| Preference | Type | Description |
| ---------- | ---- | ----------- |
| skipForwardInterval | RangePreference<number> | Seconds to skip forward when using `skipForward()` (`skipIntervalRangeConfig`) |
| skipBackwardInterval | RangePreference<number> | Seconds to skip backward when using `skipBackward()` (`skipIntervalRangeConfig`) |

### System Preferences

| Preference | Type | Description |
| ---------- | ---- | ----------- |
| pollInterval | Preference<number> | Milliseconds between position change events |
| enableMediaSession | BooleanPreference | Whether to integrate with the browser's Media Session API |

### Notes

- `pollInterval`: lower values give more frequent position updates but may impact performance.
- `enableMediaSession`: when enabled, integrates with system media controls (lock screen, notification center, media keys).
- `preservePitch` is best-effort: pitch preservation relies on native browser support when available, and falls back to an audio worklet otherwise. The worklet requires CORS headers from the server for the audio resource.