import type { GndRole } from "@readium/guided-navigation";
import { ExtractionFormat, Interruption, LanguageMode, NavigationStep, Segmentation, SpeechSettings, VerbosityPreset, VoicePreference } from "@readium/speech";
import { ConfigurableSettings } from "../../preferences/Configurable.ts";
import { ReadAloudDefaults } from "./ReadAloudDefaults.ts";
import { ReadAloudAutoPause, ReadAloudDecorationStyle, ReadAloudPreferences } from "./ReadAloudPreferences.ts";

export class ReadAloudSettings implements ConfigurableSettings {
  format: ExtractionFormat;
  interruptions: Partial<Record<GndRole, Interruption>>;
  verbosity: VerbosityPreset;
  skip: GndRole[];
  contextualize: GndRole[];
  language: LanguageMode;
  segmentation: Segmentation;
  reconstruct: boolean;
  pauseDuration: number;
  voice: VoicePreference | null;
  nextStep: NavigationStep;
  previousStep: NavigationStep;
  escapable: GndRole[];
  autoPause: ReadAloudAutoPause;
  primaryLanguageOverride: string | null;
  startInViewport: boolean;
  keepCentered: boolean;
  detachable: boolean;
  readFromPointer: boolean;
  mediaOverlay: boolean;
  classNames: boolean;
  enableMediaSession: boolean;
  rate: number;
  pitch: number;
  volume: number;
  utteranceStyle: ReadAloudDecorationStyle;
  wordStyle: ReadAloudDecorationStyle;

  /**
   * @param speech The settings speech resolved for its own fields.
   */
  constructor(speech: SpeechSettings, preferences: ReadAloudPreferences, defaults: ReadAloudDefaults) {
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
    this.autoPause = preferences.autoPause ?? defaults.autoPause;
    this.primaryLanguageOverride = preferences.primaryLanguageOverride ?? defaults.primaryLanguageOverride;
    this.startInViewport = preferences.startInViewport ?? defaults.startInViewport;
    this.keepCentered = preferences.keepCentered ?? defaults.keepCentered;
    this.detachable = preferences.detachable ?? defaults.detachable;
    this.readFromPointer = preferences.readFromPointer ?? defaults.readFromPointer;
    this.mediaOverlay = preferences.mediaOverlay ?? defaults.mediaOverlay;
    this.classNames = preferences.classNames ?? defaults.classNames;
    this.enableMediaSession = preferences.enableMediaSession ?? defaults.enableMediaSession;
    this.rate = speech.rate;
    this.pitch = speech.pitch;
    this.volume = speech.volume;
    this.utteranceStyle = preferences.utteranceStyle ?? defaults.utteranceStyle;
    this.wordStyle = preferences.wordStyle ?? defaults.wordStyle;
  }
}
