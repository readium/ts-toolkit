import type { GndRole } from "@readium/guided-navigation";
import { Layout } from "@readium/shared";
import {
  BooleanPreference as SpeechBooleanPreference,
  EnumPreference as SpeechEnumPreference,
  Preference as SpeechPreference,
  RangePreference as SpeechRangePreference,
  SpeechPreferencesEditor,
  StringArrayPreference,
} from "@readium/speech";
import type {
  ExtractionFormat,
  Interruption,
  LanguageMode,
  NavigationStep,
  Segmentation,
  VerbosityPreset,
  VoicePreference
} from "@readium/speech";
import { IPreferencesEditor } from "../../preferences/PreferencesEditor.ts";
import { BooleanPreference, EnumPreference, Preference } from "../../preferences/Preference.ts";
import { ReadAloudAutoPause, ReadAloudDecorationStyle, ReadAloudPreferences } from "./ReadAloudPreferences.ts";
import { ReadAloudSettings } from "./ReadAloudSettings.ts";

type SpeechPreferenceValue<P> = P extends SpeechPreference<infer T> ? T : never;

interface SpeechPreferenceOptions<T> {
  initialValue?: T | null;
  effectiveValue?: T | null;
  isEffective: boolean;
  onChange: (newValue: T | null | undefined) => void;
}

/**
 * Edits read-aloud preferences, speech's own fields through speech's editor.
 */
export class ReadAloudPreferencesEditor implements IPreferencesEditor {
  private speechEditor: () => SpeechPreferencesEditor;
  private own: ReadAloudPreferences;
  private settings: ReadAloudSettings;
  private layout: Layout;

  /**
   * @param speechEditor Speech's editor, read each time as speech replaces it.
   * @param layout How the publication is displayed: `Layout.reflowable` for columns, `Layout.scrolled` when scrolled.
   */
  constructor(initialPreferences: ReadAloudPreferences, settings: ReadAloudSettings, speechEditor: () => SpeechPreferencesEditor, layout: Layout) {
    const { primaryLanguageOverride, startInViewport, keepCentered, detachable, readFromPointer, mediaOverlay, classNames, enableMediaSession } = initialPreferences;
    this.speechEditor = speechEditor;
    this.own = new ReadAloudPreferences({
      autoPause: initialPreferences.autoPause,
      primaryLanguageOverride,
      startInViewport,
      keepCentered,
      detachable,
      readFromPointer,
      mediaOverlay,
      classNames,
      enableMediaSession,
      utteranceStyle: initialPreferences.utteranceStyle,
      wordStyle: initialPreferences.wordStyle
    });
    this.settings = settings;
    this.layout = layout;
  }

  private get speech(): SpeechPreferencesEditor {
    return this.speechEditor();
  }

  get preferences(): ReadAloudPreferences {
    return new ReadAloudPreferences({
      ...this.speech.preferences,
      autoPause: this.own.autoPause,
      primaryLanguageOverride: this.own.primaryLanguageOverride,
      startInViewport: this.own.startInViewport,
      keepCentered: this.own.keepCentered,
      detachable: this.own.detachable,
      readFromPointer: this.own.readFromPointer,
      mediaOverlay: this.own.mediaOverlay,
      classNames: this.own.classNames,
      enableMediaSession: this.own.enableMediaSession,
      utteranceStyle: this.own.utteranceStyle,
      wordStyle: this.own.wordStyle
    });
  }

  clear(): void {
    this.speech.clear();
    this.own = new ReadAloudPreferences({
      autoPause: null,
      primaryLanguageOverride: null,
      startInViewport: null,
      keepCentered: null,
      detachable: null,
      readFromPointer: null,
      mediaOverlay: null,
      classNames: null,
      enableMediaSession: null,
      utteranceStyle: null,
      wordStyle: null
    });
  }

  // Speech's own preference, effective only while speech reads: rebuilt with `inactive` while media overlays are read.
  private speechOnly<P extends SpeechPreference<any>>(preference: P, inactive: (options: SpeechPreferenceOptions<SpeechPreferenceValue<P>>) => P): P {
    if (!this.settings.mediaOverlay) return preference;
    return inactive({
      initialValue: preference.value,
      effectiveValue: preference.effectiveValue,
      isEffective: false,
      onChange: newValue => {
        preference.value = newValue;
      }
    });
  }

  private updatePreference<K extends keyof ReadAloudPreferences>(key: K, value: ReadAloudPreferences[K]) {
    this.own[key] = value;
  }

  get format(): SpeechEnumPreference<ExtractionFormat> {
    const preference = this.speech.format;
    return this.speechOnly(preference, options => new SpeechEnumPreference({ ...options, supportedValues: preference.supportedValues }));
  }

  get interruptions(): SpeechPreference<Partial<Record<GndRole, Interruption>>> {
    return this.speechOnly(this.speech.interruptions, options => new SpeechPreference(options));
  }

  get verbosity(): SpeechEnumPreference<VerbosityPreset> {
    const preference = this.speech.verbosity;
    return this.speechOnly(preference, options => new SpeechEnumPreference({ ...options, supportedValues: preference.supportedValues }));
  }

  get skip(): StringArrayPreference {
    return this.speechOnly(this.speech.skip, options => new StringArrayPreference(options));
  }

  get contextualize(): StringArrayPreference {
    return this.speechOnly(this.speech.contextualize, options => new StringArrayPreference(options));
  }

  get language(): SpeechEnumPreference<LanguageMode> {
    const preference = this.speech.language;
    return this.speechOnly(preference, options => new SpeechEnumPreference({ ...options, supportedValues: preference.supportedValues }));
  }

  get segmentation(): SpeechEnumPreference<Segmentation> {
    const preference = this.speech.segmentation;
    return this.speechOnly(preference, options => new SpeechEnumPreference({ ...options, supportedValues: preference.supportedValues }));
  }

  get reconstruct(): SpeechBooleanPreference {
    return this.speechOnly(this.speech.reconstruct, options => new SpeechBooleanPreference(options));
  }

  get pauseDuration(): SpeechRangePreference<number> { return this.speech.pauseDuration; }
  get rate(): SpeechRangePreference<number> { return this.speech.rate; }

  get pitch(): SpeechRangePreference<number> {
    const preference = this.speech.pitch;
    return this.speechOnly(preference, options => new SpeechRangePreference({ ...options, supportedRange: preference.supportedRange, step: preference.step }));
  }

  get volume(): SpeechRangePreference<number> { return this.speech.volume; }

  get voice(): SpeechPreference<VoicePreference> {
    return this.speechOnly(this.speech.voice, options => new SpeechPreference(options));
  }

  get nextStep(): SpeechEnumPreference<NavigationStep> {
    const preference = this.speech.nextStep;
    return this.speechOnly(preference, options => new SpeechEnumPreference({ ...options, supportedValues: preference.supportedValues }));
  }

  get previousStep(): SpeechEnumPreference<NavigationStep> {
    const preference = this.speech.previousStep;
    return this.speechOnly(preference, options => new SpeechEnumPreference({ ...options, supportedValues: preference.supportedValues }));
  }

  get escapable(): StringArrayPreference {
    return this.speechOnly(this.speech.escapable, options => new StringArrayPreference(options));
  }

  get autoPause(): EnumPreference<ReadAloudAutoPause> {
    return new EnumPreference<ReadAloudAutoPause>({
      initialValue: this.own.autoPause,
      effectiveValue: this.settings.autoPause,
      // Media overlays don't mark blocks.
      isEffective: (!this.settings.mediaOverlay || this.settings.autoPause !== ReadAloudAutoPause.block) &&
        (this.layout === Layout.fixed || this.settings.autoPause !== ReadAloudAutoPause.spread &&
        (this.layout === Layout.reflowable || this.settings.autoPause !== ReadAloudAutoPause.page)),
      onChange: (newValue) => {
        this.updatePreference("autoPause", newValue ?? null);
      },
      supportedValues: Object.values(ReadAloudAutoPause)
        .filter(value => value !== ReadAloudAutoPause.spread || this.layout === Layout.fixed)
    });
  }

  get primaryLanguageOverride(): Preference<string> {
    return new Preference<string>({
      initialValue: this.own.primaryLanguageOverride,
      effectiveValue: this.settings.primaryLanguageOverride,
      isEffective: !this.settings.mediaOverlay,
      onChange: (newValue) => {
        this.updatePreference("primaryLanguageOverride", newValue ?? null);
      }
    });
  }

  get startInViewport(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.startInViewport,
      effectiveValue: this.settings.startInViewport,
      isEffective: this.layout !== Layout.fixed,
      onChange: (newValue) => {
        this.updatePreference("startInViewport", newValue ?? null);
      }
    });
  }

  get keepCentered(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.keepCentered,
      effectiveValue: this.settings.keepCentered,
      isEffective: this.layout === Layout.scrolled,
      onChange: (newValue) => {
        this.updatePreference("keepCentered", newValue ?? null);
      }
    });
  }

  get detachable(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.detachable,
      effectiveValue: this.settings.detachable,
      isEffective: true,
      onChange: (newValue) => {
        this.updatePreference("detachable", newValue ?? null);
      }
    });
  }

  get readFromPointer(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.readFromPointer,
      effectiveValue: this.settings.readFromPointer,
      isEffective: true,
      onChange: (newValue) => {
        this.updatePreference("readFromPointer", newValue ?? null);
      }
    });
  }

  get mediaOverlay(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.mediaOverlay,
      effectiveValue: this.settings.mediaOverlay,
      isEffective: true,
      onChange: (newValue) => {
        this.updatePreference("mediaOverlay", newValue ?? null);
      }
    });
  }

  get classNames(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.classNames,
      effectiveValue: this.settings.classNames,
      isEffective: this.settings.mediaOverlay,
      onChange: (newValue) => {
        this.updatePreference("classNames", newValue ?? null);
      }
    });
  }

  get enableMediaSession(): BooleanPreference {
    return new BooleanPreference({
      initialValue: this.own.enableMediaSession,
      effectiveValue: this.settings.enableMediaSession,
      isEffective: true,
      onChange: (newValue) => {
        this.updatePreference("enableMediaSession", newValue ?? null);
      }
    });
  }

  get utteranceStyle(): Preference<ReadAloudDecorationStyle> {
    return new Preference<ReadAloudDecorationStyle>({
      initialValue: this.own.utteranceStyle,
      effectiveValue: this.settings.utteranceStyle,
      isEffective: true,
      onChange: (newValue) => {
        this.updatePreference("utteranceStyle", newValue ?? null);
      }
    });
  }

  get wordStyle(): Preference<ReadAloudDecorationStyle> {
    return new Preference<ReadAloudDecorationStyle>({
      initialValue: this.own.wordStyle,
      effectiveValue: this.settings.wordStyle,
      isEffective: true,
      onChange: (newValue) => {
        this.updatePreference("wordStyle", newValue ?? null);
      }
    });
  }
}
