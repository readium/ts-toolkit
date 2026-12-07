import { Layout, Locator, Profile } from "@readium/shared";
import { FrameClickEvent, PointedPieceRule } from "@readium/navigator-html-injectables";
import {
    ContextualizationOverrides,
    ReadiumSpeechPlaybackEngine,
    ReadiumSpeechPlaybackState,
    ReadiumSpeechVoice,
    SegmentationOverrides,
    SubstitutionTable,
} from "@readium/speech";
import { GuidedNavigationProvider } from "./GuidedNavigationProvider.ts";
import { ReadFromPointerRule, defaultReadFromPointerRules } from "./ReadFromPointerRules.ts";
import { ReadingHighlights } from "./ReadingHighlights.ts";
import { ReadingFollower } from "./ReadingFollower.ts";
import { ReadingTurns } from "./ReadingTurns.ts";
import { ReadAloudManager, ReadAloudTarget } from "./ReadAloudManager.ts";
import { ReadAloudSpeechManager } from "./ReadAloudSpeechManager.ts";
import {
    IReadAloudDefaults,
    IReadAloudPreferences,
    ReadAloudDefaults,
    ReadAloudPreferences,
    ReadAloudPreferencesEditor,
    ReadAloudSettings,
} from "./preferences/index.ts";

export type ReadAloudState = ReadiumSpeechPlaybackState;

export interface ReadAloudVoicesOptions {
    /** BCP 47 tags, matched by base language. */
    languages?: string[];
}

export interface ReadAloudUtterance {
    text: string;
    /** One locator per piece of the utterance, each in its own resource. */
    locators: Locator[];
}

export interface ReadAloudListeners {
    stateChanged?: (state: ReadAloudState) => void;
    /** Playback is asked for, but the utterance's audio isn't there yet, e.g. while a speech server synthesizes it. Called with `false` once its start, a pause, a stop or an error ends the wait. */
    waiting?: (isWaiting: boolean) => void;
    utteranceChanged?: (utterance: ReadAloudUtterance) => void;
    /** The reader moved away from the spoken text, or came back to it. */
    detachedChanged?: (detached: boolean) => void;
    wordChanged?: (locator: Locator, word: string) => void;
    /** The voices `settings.voice` gives each language changed, e.g. once picked. */
    voicesChanged?: () => void;
    /** No voice was found for `language` (BCP 47), so its content is spoken with another; called once per language. */
    languageFallback?: (language: string) => void;
    error?: (error: unknown) => void;
}

export interface ReadAloudConfiguration {
    /** Defaults to a `WebSpeechEngine` with the voices of the publication's languages and the reader's. */
    engine?: ReadiumSpeechPlaybackEngine;
    provider?: GuidedNavigationProvider;
    preferences?: IReadAloudPreferences;
    defaults?: IReadAloudDefaults;
    /** Whether the screen is kept awake while playing, where the browser grants a screen wake lock. Defaults to true. */
    keepAwake?: boolean;
    /**
     * From the pressed element outwards, the first rule matching an element decides; `exact` stops there.
     * The outermost `container` is read from its start. Defaults to `defaultReadFromPointerRules`.
     */
    readFromPointerRules?: ReadFromPointerRule[];
    /** Wording, shapes and placeholders of announcements, as `@readium/speech`'s `ReadiumSpeechNavigator` takes them. */
    contextualizationOverrides?: ContextualizationOverrides;
    /** Sentence suppressions and segmenter, as `@readium/speech`'s `ReadiumSpeechNavigator` takes them. */
    segmentationOverrides?: SegmentationOverrides;
    /** Rewrites of ASCII imitations of symbols, merged by key over `builtInSubstitutions`, a `null` rule removing one, as `@readium/speech`'s `ReadiumSpeechNavigator` takes them. */
    substitutions?: SubstitutionTable;
}

/**
 * Reads a publication aloud with a speech engine, alongside the navigator displaying it.
 * The spoken utterance and word are highlighted, and the navigator follows them.
 */
export class ReadAloudNavigator {
    private readonly speechManager: ReadAloudSpeechManager;
    private readonly highlights: ReadingHighlights;
    private readonly follower: ReadingFollower;
    private readonly turns: ReadingTurns;
    private readonly unsubscribers: (() => void)[] = [];
    private readonly _defaults: ReadAloudDefaults;
    private _preferences: ReadAloudPreferences;
    private _settings: ReadAloudSettings;
    private _preferencesEditor: ReadAloudPreferencesEditor | null = null;
    private highlighted: { text: Locator[]; word?: Locator } = { text: [] };
    private readonly keepAwake: boolean;
    private readonly readFromPointerRules: ReadFromPointerRule[];
    private wakeLockWanted = false;
    private wakeLock?: Promise<WakeLockSentinel | undefined>;
    private lastState: ReadAloudState = "idle";

    constructor(
        private readonly navigator: ReadAloudTarget,
        private readonly listeners: ReadAloudListeners = {},
        configuration: ReadAloudConfiguration = {}
    ) {
        this.keepAwake = configuration.keepAwake ?? true;
        this.readFromPointerRules = configuration.readFromPointerRules ?? defaultReadFromPointerRules;
        this.highlights = new ReadingHighlights(navigator, { utterance: "readaloud-utterance", word: "readaloud-word" });
        this.follower = new ReadingFollower(navigator, {
            detachable: () => this.detachable,
            keepCentered: () => this._settings.keepCentered,
            layout: () => this.layout(),
            holds: href => this.manager.holds(href),
            turning: () => this.manager.isTurning(),
            readPoint: () => this.manager.readPoint(),
            centerPoint: () => this.manager.centerPoint(),
            pointLocator: point => this.manager.pointLocator(point),
            detachedChanged: detached => this.listeners.detachedChanged?.(detached),
        });
        this.turns = new ReadingTurns(navigator, {
            autoPause: () => this._settings.autoPause,
            layout: () => this.layout(),
        });
        this._preferences = new ReadAloudPreferences(configuration.preferences);
        this._defaults = new ReadAloudDefaults(configuration.defaults);
        this.speechManager = new ReadAloudSpeechManager({
            navigator,
            listeners,
            follower: this.follower,
            turns: this.turns,
            settings: () => this._settings,
            layout: () => this.layout(),
            highlight: (text, word) => this.highlight(text, word),
            settingsChanged: () => {
                this._settings = new ReadAloudSettings(this.speechManager.speechSettings, this._preferences, this._defaults);
            },
            stateChanged: () => this.stateChanged(),
        }, configuration, this._preferences, this._defaults);
        this._settings = new ReadAloudSettings(this.speechManager.speechSettings, this._preferences, this._defaults);
        this.listen();
    }

    private get manager(): ReadAloudManager {
        return this.speechManager;
    }

    /** Whether the reader can move away while reading aloud. Otherwise the app keeps its own navigation from moving while playing. */
    get detachable(): boolean {
        return this._settings.detachable;
    }

    /** Whether the reader moved away from the spoken text, which isn't followed until `reattach()` or the reader is back on it. */
    get detached(): boolean {
        return this.follower.detached;
    }

    get state(): ReadAloudState {
        return this.manager.state;
    }

    /**
     * Starts reading from `from`, or resumes when paused.
     * Without `from`, an idle reader starts from the navigator's current position.
     */
    async play(from?: Locator): Promise<void> {
        return this.manager.play(from);
    }

    /**
     * Starts reading from the utterance under a click or tap in a displayed resource, loading that resource when needed.
     * Some content is read from its start, following the `readFromPointerRules` configuration.
     * Resolves false when the `readFromPointer` preference is off, or the press isn't on content read aloud, or is on an interactive element, so the caller handles it.
     */
    async readFromPointer(event: FrameClickEvent): Promise<boolean> {
        if (!this._settings.readFromPointer || event.interactiveElement || !event.onContent || !this.navigator.findPointedPiece) return false;
        const playing = this.state === "playing";
        const rules: PointedPieceRule[] = this.readFromPointerRules.map(({ role, selector, startAt, idle, playing: whilePlaying, active }) => ({
            role,
            selector,
            startAt,
            container: (playing ? whilePlaying : idle) === "container",
            currentContainer: playing ? (active ?? whilePlaying) === "container" : undefined
        }));
        return this.manager.readFromPointer(event, rules);
    }

    pause(): void {
        this.manager.pause();
    }

    stop(): void {
        this.manager.stop();
    }

    /**
     * Moves to the next utterance, continuing into the next reading unit at the end of this one.
     * After an auto-pause, playback resumes, from the highlighted utterance when it hasn't been spoken yet.
     */
    async next(): Promise<boolean> {
        return this.manager.next();
    }

    /**
     * Moves to the previous utterance, continuing into the previous reading unit at the start of this one.
     * After an auto-pause, playback resumes from there.
     */
    async previous(): Promise<boolean> {
        return this.manager.previous();
    }

    /**
     * Goes back to the spoken text and follows it again, leaving playback as it is.
     * Returns false when nothing is being read.
     */
    reattach(): boolean {
        return this.manager.reattach();
    }

    /**
     * The available voices, only those of `languages` when given,
     * ranked the way the default voice is picked: preferred region first, then quality.
     */
    async getVoices(options: ReadAloudVoicesOptions = {}): Promise<ReadiumSpeechVoice[]> {
        return this.speechManager.getVoices(options);
    }

    /**
     * The base languages voices can be had in, e.g. for `primaryLanguageOverride`, without loading their voices.
     * With an engine given in the configuration, those of its voices.
     */
    async getLanguages(): Promise<string[]> {
        return this.speechManager.getLanguages();
    }

    /** The publication's languages, `primaryLanguageOverride` in place of the primary one when set. */
    getPublicationLanguages(): string[] {
        return this.speechManager.getPublicationLanguages();
    }

    get settings(): Readonly<ReadAloudSettings> {
        return Object.freeze(new ReadAloudSettings(this.speechManager.speechSettings, this._preferences, this._defaults));
    }

    get preferencesEditor(): ReadAloudPreferencesEditor {
        if (this._preferencesEditor === null) {
            this._preferencesEditor = new ReadAloudPreferencesEditor(this._preferences, this.settings, () => this.speechManager.speechPreferencesEditor, this.layout());
        }
        return this._preferencesEditor;
    }

    async submitPreferences(preferences: ReadAloudPreferences): Promise<void> {
        this._preferences = this._preferences.merging(preferences);
        await this.speechManager.submitPreferences(this._preferences);
        if (this._preferencesEditor !== null) {
            this._preferencesEditor = new ReadAloudPreferencesEditor(this._preferences, this.settings, () => this.speechManager.speechPreferencesEditor, this.layout());
        }
        this.manager.notifyState();
        this.applyHighlights();
    }

    async destroy(): Promise<void> {
        this.unsubscribers.forEach(unsubscribe => unsubscribe());
        this.unsubscribers.length = 0;
        const destroyed = this.manager.destroy();
        this.follower.destroy();
        this.holdWakeLock(false);
        await destroyed;
    }

    private listen() {
        const unwatchViewport = this.navigator.watchViewport?.(viewport => this.manager.viewportChanged(viewport.readingOrder));
        if (unwatchViewport) this.unsubscribers.push(unwatchViewport);
        if (this.keepAwake) {
            // Browsers release screen wake locks while the document is hidden.
            const reacquire = () => {
                if (document.visibilityState === "visible" && this.wakeLockWanted) this.requestWakeLock();
            };
            document.addEventListener("visibilitychange", reacquire);
            this.unsubscribers.push(() => document.removeEventListener("visibilitychange", reacquire));
        }
    }

    private highlight(text: Locator[], word: Locator | undefined) {
        this.highlighted = { text, word };
        this.applyHighlights();
    }

    private applyHighlights() {
        this.highlights.apply(this.highlighted.text, this.highlighted.word, { utterance: this._settings.utteranceStyle, word: this._settings.wordStyle });
    }

    // Navigators without a layout of their own (WebPub) scroll.
    private layout(): Layout {
        const metadata = this.navigator.publication.metadata;
        if (metadata.conformsTo?.includes(Profile.DIVINA) || metadata.effectiveLayout === Layout.fixed) return Layout.fixed;
        return this.navigator.layout === Layout.reflowable ? Layout.reflowable : Layout.scrolled;
    }

    // Unsupported or denied (e.g. insecure context, battery saver) leaves the screen as it is.
    private holdWakeLock(held: boolean) {
        if (!this.keepAwake || held === this.wakeLockWanted) return;
        this.wakeLockWanted = held;
        if (held) this.requestWakeLock();
        else this.releaseWakeLock();
    }

    private requestWakeLock() {
        this.releaseWakeLock();
        const request: Promise<WakeLockSentinel | undefined> | undefined = navigator.wakeLock?.request("screen").then(sentinel => {
            // Browsers may also release it while visible (e.g. battery saver).
            sentinel.addEventListener("release", () => {
                if (this.wakeLock === request && document.visibilityState === "visible") this.requestWakeLock();
            });
            return sentinel;
        }).catch(() => undefined);
        this.wakeLock = request;
    }

    // Chained on the request, as a pending one can't be cancelled.
    private releaseWakeLock() {
        void this.wakeLock?.then(sentinel => sentinel?.release()).catch(() => {});
        this.wakeLock = undefined;
    }

    private stateChanged() {
        const manager = this.manager;
        const state = manager.state;
        // Not speech's own "loading", from which it settles paused without an event.
        // Navigation stays locked through paused loads, as they move the reader once ready.
        this.follower.lockNavigation(!this.detachable && (manager.loading || state === "playing"));
        this.holdWakeLock(manager.loading ? !manager.loadPaused : state === "playing");
        if (state === this.lastState) return;
        this.lastState = state;
        this.listeners.stateChanged?.(state);
    }
}
