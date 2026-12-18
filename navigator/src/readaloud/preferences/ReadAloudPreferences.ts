import type { GndRole } from "@readium/guided-navigation";
import { ExtractionFormat, Interruption, LanguageMode, NavigationStep, Segmentation, SpeechPreferences, VerbosityPreset, VoicePreference } from "@readium/speech";
import { ConfigurablePreferences } from "../../preferences/Configurable.ts";
import { ensureBoolean, ensureDecorationStyle, ensureEnumValue, ensureString } from "../../preferences/guards.ts";
import { BuiltinDecorationStyle, NamedDecorationStyle } from "../../decorations/index.ts";

/**
 * When playback pauses on its own: never, after every utterance, before every block,
 * or before the first utterance starting on another page, outside the displayed spread,
 * in another resource, or in another timeline item.
 */
export const ReadAloudAutoPause = {
  none: "none",
  utterance: "utterance",
  block: "block",
  page: "page",
  spread: "spread",
  resource: "resource",
  timelineItem: "timelineItem",
} as const;
export type ReadAloudAutoPause = typeof ReadAloudAutoPause[keyof typeof ReadAloudAutoPause];

/** A decoration style, or `false` to not decorate at all. */
export type ReadAloudDecorationStyle = BuiltinDecorationStyle | NamedDecorationStyle | false;

export interface IReadAloudPreferences {
  format?: ExtractionFormat | null,
  interruptions?: Partial<Record<GndRole, Interruption>> | null,
  verbosity?: VerbosityPreset | null,
  skip?: GndRole[] | null,
  contextualize?: GndRole[] | null,
  language?: LanguageMode | null,
  segmentation?: Segmentation | null,
  /** With `segmentation: "sentence"`, joins a sentence split across elements, e.g. fixed-layout text fragments */
  reconstruct?: boolean | null,
  pauseDuration?: number | null,
  /** A voice id for all content, or one per language */
  voice?: VoicePreference | null,
  /** How far `next()` moves: to the next utterance, or to the next block */
  nextStep?: NavigationStep | null,
  /** How far `previous()` moves: to the previous utterance, or to the start of the current or previous block */
  previousStep?: NavigationStep | null,
  /** Structures, from speech's `escapableRoles`, that `next()` and `previous()` move over whole */
  escapable?: GndRole[] | null,
  autoPause?: ReadAloudAutoPause | null,
  /** BCP 47 tag of the language the publication is actually in, when its metadata is wrong */
  primaryLanguageOverride?: string | null,
  startInViewport?: boolean | null,
  keepCentered?: boolean | null,
  detachable?: boolean | null,
  readFromPointer?: boolean | null,
  /** Whether the media overlays given in the configuration are read, in place of speech */
  mediaOverlay?: boolean | null,
  /** Whether the media overlays' `activeClass` goes on the text read, in place of highlights, and their `playbackActiveClass` on its document while playing */
  classNames?: boolean | null,
  /** Whether the browser's media controls (lock screen, notification, media keys) show and control what is read */
  enableMediaSession?: boolean | null,
  rate?: number | null,
  pitch?: number | null,
  volume?: number | null,
  /** Style of the utterance being spoken */
  utteranceStyle?: ReadAloudDecorationStyle | null,
  /** Style of the word being spoken */
  wordStyle?: ReadAloudDecorationStyle | null
}

export class ReadAloudPreferences implements ConfigurablePreferences<ReadAloudPreferences> {
  format?: ExtractionFormat | null;
  interruptions?: Partial<Record<GndRole, Interruption>> | null;
  verbosity?: VerbosityPreset | null;
  skip?: GndRole[] | null;
  contextualize?: GndRole[] | null;
  language?: LanguageMode | null;
  segmentation?: Segmentation | null;
  reconstruct?: boolean | null;
  pauseDuration?: number | null;
  voice?: VoicePreference | null;
  nextStep?: NavigationStep | null;
  previousStep?: NavigationStep | null;
  escapable?: GndRole[] | null;
  autoPause?: ReadAloudAutoPause | null;
  primaryLanguageOverride?: string | null;
  startInViewport?: boolean | null;
  keepCentered?: boolean | null;
  detachable?: boolean | null;
  readFromPointer?: boolean | null;
  mediaOverlay?: boolean | null;
  classNames?: boolean | null;
  enableMediaSession?: boolean | null;
  rate?: number | null;
  pitch?: number | null;
  volume?: number | null;
  utteranceStyle?: ReadAloudDecorationStyle | null;
  wordStyle?: ReadAloudDecorationStyle | null;

  constructor(preferences: IReadAloudPreferences = {}) {
    const { primaryLanguageOverride, startInViewport, keepCentered, detachable, readFromPointer, mediaOverlay, classNames, enableMediaSession, ...speechPreferences } = preferences;
    const speech = new SpeechPreferences({ ...speechPreferences, autoPause: undefined });
    this.format = speech.format;
    this.interruptions = speech.interruptions;
    this.verbosity = speech.verbosity;
    this.skip = speech.skip;
    this.contextualize = speech.contextualize;
    this.language = speech.language;
    this.segmentation = speech.segmentation;
    this.reconstruct = speech.reconstruct;
    this.pauseDuration = speech.pauseDuration;
    this.voice = speech.voice;
    this.nextStep = speech.nextStep;
    this.previousStep = speech.previousStep;
    this.escapable = speech.escapable;
    this.autoPause = ensureEnumValue<ReadAloudAutoPause>(preferences.autoPause, ReadAloudAutoPause);
    this.primaryLanguageOverride = ensureString(primaryLanguageOverride);
    this.startInViewport = ensureBoolean(startInViewport);
    this.keepCentered = ensureBoolean(keepCentered);
    this.detachable = ensureBoolean(detachable);
    this.readFromPointer = ensureBoolean(readFromPointer);
    this.mediaOverlay = ensureBoolean(mediaOverlay);
    this.classNames = ensureBoolean(classNames);
    this.enableMediaSession = ensureBoolean(enableMediaSession);
    this.rate = speech.rate;
    this.pitch = speech.pitch;
    this.volume = speech.volume;
    this.utteranceStyle = ensureDecorationStyle(preferences.utteranceStyle);
    this.wordStyle = ensureDecorationStyle(preferences.wordStyle);
  }

  static serialize(preferences: ReadAloudPreferences): string {
    const { ...properties } = preferences;
    return JSON.stringify(properties);
  }

  static deserialize(preferences: string): ReadAloudPreferences | null {
    try {
      const parsedPreferences = JSON.parse(preferences);
      return new ReadAloudPreferences(parsedPreferences);
    } catch (error) {
      console.error("Failed to deserialize preferences:", error);
      return null;
    }
  }

  merging(other: ReadAloudPreferences): ReadAloudPreferences {
    const merged: IReadAloudPreferences = { ...this };
    for (const key of Object.keys(other) as (keyof IReadAloudPreferences)[]) {
      if (other[key] !== undefined) {
        (merged as Record<string, unknown>)[key] = other[key];
      }
    }
    return new ReadAloudPreferences(merged);
  }
}
