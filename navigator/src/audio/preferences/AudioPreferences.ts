import { ConfigurablePreferences } from "../../preferences/Configurable.ts";
import {
  ensureBoolean,
  ensureEnumValue,
  ensureValueInRange,
  ensureNonNegative
} from "../../preferences/guards.ts";
import {
  volumeRangeConfig,
  playbackRateRangeConfig,
  skipIntervalRangeConfig
} from "../../preferences/Types.ts";

/**
 * When playback pauses on its own: never, at the end of each resource,
 * or on reaching another timeline item, including at the end of each resource.
 */
export const AudioAutoPause = {
  none: "none",
  resource: "resource",
  timelineItem: "timelineItem",
} as const;
export type AudioAutoPause = typeof AudioAutoPause[keyof typeof AudioAutoPause];

export interface IAudioPreferences {
  volume?: number | null;
  playbackRate?: number | null;
  preservePitch?: boolean | null;
  skipBackwardInterval?: number | null;
  skipForwardInterval?: number | null;
  pollInterval?: number | null;
  /** @deprecated Use `autoPause: "resource"`. Applies only while `autoPause` is `"none"`. */
  autoPlay?: boolean | null;
  autoPause?: AudioAutoPause | null;
  enableMediaSession?: boolean | null;
}

export class AudioPreferences implements ConfigurablePreferences<AudioPreferences> {
  public volume: number | null | undefined;
  public playbackRate: number | null | undefined;
  public preservePitch: boolean | null | undefined;
  public skipBackwardInterval: number | null | undefined;
  public skipForwardInterval: number | null | undefined;
  public pollInterval: number | null | undefined;
  /** @deprecated Use `autoPause: "resource"`. Applies only while `autoPause` is `"none"`. */
  public autoPlay: boolean | null | undefined;
  public autoPause: AudioAutoPause | null | undefined;
  public enableMediaSession: boolean | null | undefined;

  constructor(preferences: IAudioPreferences = {}) {
    this.volume = ensureValueInRange(preferences.volume, volumeRangeConfig.range);
    this.playbackRate = ensureValueInRange(preferences.playbackRate, playbackRateRangeConfig.range);
    this.preservePitch = ensureBoolean(preferences.preservePitch);
    this.skipBackwardInterval = ensureValueInRange(preferences.skipBackwardInterval, skipIntervalRangeConfig.range);
    this.skipForwardInterval = ensureValueInRange(preferences.skipForwardInterval, skipIntervalRangeConfig.range);
    this.pollInterval = ensureNonNegative(preferences.pollInterval);
    this.autoPlay = ensureBoolean(preferences.autoPlay);
    this.autoPause = ensureEnumValue<AudioAutoPause>(preferences.autoPause, AudioAutoPause);
    this.enableMediaSession = ensureBoolean(preferences.enableMediaSession);
  }

  merging(other: AudioPreferences): AudioPreferences {
    const merged: IAudioPreferences = { ...this };
    for (const key of Object.keys(other) as (keyof IAudioPreferences)[]) {
      if (other[key] !== undefined) {
        (merged as Record<string, unknown>)[key] = other[key];
      }
    }
    return new AudioPreferences(merged);
  }
}
