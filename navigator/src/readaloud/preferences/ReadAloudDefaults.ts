import { DecorationStyleType } from "../../decorations/index.ts";
import { ensureBoolean, ensureDecorationStyle, ensureEnumValue, ensureString } from "../../preferences/guards.ts";
import { IReadAloudPreferences, ReadAloudAutoPause, ReadAloudDecorationStyle } from "./ReadAloudPreferences.ts";

export type IReadAloudDefaults = IReadAloudPreferences;

export class ReadAloudDefaults {
  /** Defaults of the speech fields, validated by speech itself. */
  speech: IReadAloudPreferences;
  autoPause: ReadAloudAutoPause;
  primaryLanguageOverride: string | null;
  startInViewport: boolean;
  keepCentered: boolean;
  detachable: boolean;
  readFromPointer: boolean;
  mediaOverlay: boolean;
  classNames: boolean;
  enableMediaSession: boolean;
  utteranceStyle: ReadAloudDecorationStyle;
  wordStyle: ReadAloudDecorationStyle;

  constructor(defaults: IReadAloudDefaults = {}) {
    const { autoPause, primaryLanguageOverride, startInViewport, keepCentered, detachable, readFromPointer, mediaOverlay, classNames, enableMediaSession, utteranceStyle, wordStyle, ...speech } = defaults;
    // Sentences are only joined across objects, and so across pages, in sentence segmentation with `reconstruct`.
    this.speech = { segmentation: "sentence", skip: ["pagebreak"], ...speech };
    this.autoPause = ensureEnumValue<ReadAloudAutoPause>(autoPause, ReadAloudAutoPause) || ReadAloudAutoPause.none;
    this.primaryLanguageOverride = ensureString(primaryLanguageOverride) ?? null;
    this.startInViewport = ensureBoolean(startInViewport) ?? false;
    this.keepCentered = ensureBoolean(keepCentered) ?? false;
    this.detachable = ensureBoolean(detachable) ?? true;
    this.readFromPointer = ensureBoolean(readFromPointer) ?? true;
    this.mediaOverlay = ensureBoolean(mediaOverlay) ?? false;
    this.classNames = ensureBoolean(classNames) ?? false;
    this.enableMediaSession = ensureBoolean(enableMediaSession) ?? true;
    this.utteranceStyle = ensureDecorationStyle(utteranceStyle) ?? { type: DecorationStyleType.Highlight };
    this.wordStyle = ensureDecorationStyle(wordStyle) ?? { type: DecorationStyleType.Underline };
  }
}
