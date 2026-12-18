import { Layout, Locator, MediaOverlay, Profile, TimelineItem, getCssSelector, getHtmlId } from "@readium/shared";
import { decodeFragmentComponent } from "@readium/helpers";
import { FrameClickEvent, PointedPieceRule } from "@readium/navigator-html-injectables";
import {
    ContextualizationOverrides,
    ReadiumSpeechPlaybackEngine,
    ReadiumSpeechPlaybackState,
    ReadiumSpeechVoice,
    SegmentationOverrides,
    SpeechPreferencesEditor,
    SpeechSettings,
    SubstitutionTable,
} from "@readium/speech";
import { MediaOverlays } from "../mediaoverlay/MediaOverlays.ts";
import { GuidedNavigationProvider } from "./GuidedNavigationProvider.ts";
import { ReadFromPointerRule, defaultReadFromPointerRules } from "./ReadFromPointerRules.ts";
import { ReadingHighlights } from "./ReadingHighlights.ts";
import { ReadingFollower } from "./ReadingFollower.ts";
import { ReadingTurns } from "./ReadingTurns.ts";
import { NavigatorMediaSession } from "../helpers/NavigatorMediaSession.ts";
import { ResourceDocuments } from "../helpers/ResourceDocuments.ts";
import { ReadAloudManagerHost, ReadAloudManager, ReadAloudTarget } from "./ReadAloudManager.ts";
import { HeadlessNavigator } from "./HeadlessNavigator.ts";
import { ReadAloudSpeechManager } from "./ReadAloudSpeechManager.ts";
import { ReadAloudMediaOverlayManager } from "./ReadAloudMediaOverlayManager.ts";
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
    /** The utterance spoken, or with media overlays the text range read, or the text outside one. */
    utteranceChanged?: (utterance: ReadAloudUtterance) => void;
    /** The timeline item of the text being read changed, whatever the navigator displays. */
    timelineItemChanged?: (item: TimelineItem | undefined) => void;
    /** The reader moved away from the spoken text, or came back to it. */
    detachedChanged?: (detached: boolean) => void;
    /** The word spoken, or with media overlays the text read in a text range. */
    wordChanged?: (locator: Locator, word: string) => void;
    /** The voices `settings.voice` gives each language changed, e.g. once picked. */
    voicesChanged?: () => void;
    /** No voice was found for `language` (BCP 47), so its content is spoken with another; called once per language. */
    languageFallback?: (language: string) => void;
    /** With media overlays, the remote playback of their audio is connecting, connected or disconnected, as with `AudioNavigator`. */
    remotePlaybackStateChanged?: (state: RemotePlaybackState) => void;
    error?: (error: unknown) => void;
}

export interface ReadAloudConfiguration {
    /** Defaults to a `WebSpeechEngine` with the voices of the publication's languages and the reader's. */
    engine?: ReadiumSpeechPlaybackEngine;
    provider?: GuidedNavigationProvider;
    preferences?: IReadAloudPreferences;
    defaults?: IReadAloudDefaults;
    /** Whether the screen is kept awake while playing, where the browser grants a screen wake lock. With `HeadlessNavigator`, only while speech reads. Defaults to true. */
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
    /** The publication's positions, giving the locators read their position and total progression. */
    positions?: Locator[];
    /** The publication's media overlays, read in place of speech with the `mediaOverlay` preference. */
    mediaOverlays?: MediaOverlays;
    /** The class names of the `classNames` preference, when the publication has no `activeClass`. */
    mediaOverlayClassNames?: Pick<MediaOverlay, "activeClass" | "playbackActiveClass">;
}

/**
 * Reads a publication aloud with a speech engine, or plays its media overlays, alongside the navigator displaying it.
 * The text being read is highlighted, and the navigator follows it.
 * With a `HeadlessNavigator`, it reads without displaying anything.
 * The speech engine is only created once speech is used.
 */
export class ReadAloudNavigator {
    private readonly managerHost: ReadAloudManagerHost;
    private readonly configuration: ReadAloudConfiguration;
    private _speechManager?: ReadAloudSpeechManager;
    private _mediaOverlayManager?: ReadAloudMediaOverlayManager;
    // Speech's editor while speech isn't read, so its staged edits last until submitted.
    private speechEditor?: SpeechPreferencesEditor;
    private displayed: string[];
    private readonly highlights: ReadingHighlights;
    private readonly follower: ReadingFollower;
    private readonly turns: ReadingTurns;
    private readonly mediaSession: NavigatorMediaSession;
    private timelineItem?: TimelineItem;
    private timelineToken = 0;
    private readonly documents: ResourceDocuments;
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
        this.configuration = configuration;
        this.keepAwake = configuration.keepAwake ?? true;
        this.readFromPointerRules = configuration.readFromPointerRules ?? defaultReadFromPointerRules;
        this.highlights = new ReadingHighlights(navigator, { utterance: "readaloud-utterance", word: "readaloud-word" });
        this.follower = new ReadingFollower(navigator, {
            detachable: () => this.detachable,
            keepCentered: () => this._settings.keepCentered,
            layout: () => this.layout(),
            holds: href => this.activeManager?.holds(href) ?? false,
            turning: () => this.activeManager?.isTurning() ?? false,
            readPoint: () => this.activeManager?.readPoint(),
            centerPoint: () => this.activeManager?.centerPoint(),
            pointLocator: point => this.activeManager?.pointLocator(point),
            detachedChanged: detached => this.listeners.detachedChanged?.(detached),
        });
        this.turns = new ReadingTurns(navigator, {
            autoPause: () => this._settings.autoPause,
            layout: () => this.layout(),
            timelineItemOf: locator => this.timelineItemOf(locator),
        });
        this.documents = ResourceDocuments.of(navigator.publication);
        this.mediaSession = new NavigatorMediaSession(navigator.publication, {
            play: () => void this.play(),
            pause: () => this.pause(),
            previoustrack: () => void this.previous(),
            nexttrack: () => void this.next(),
        }, () => this.timelineItem?.title ?? navigator.publication.metadata.title.getTranslation());
        this._preferences = new ReadAloudPreferences(configuration.preferences);
        this._defaults = new ReadAloudDefaults(configuration.defaults);
        this.displayed = navigator.viewport?.readingOrder ?? [];
        this.managerHost = {
            navigator,
            listeners: {
                ...listeners,
                utteranceChanged: utterance => {
                    void this.timelineChanged(utterance.locators[0]);
                    listeners.utteranceChanged?.({ ...utterance, locators: utterance.locators.map(locator => this.positioned(locator)) });
                },
            },
            follower: this.follower,
            turns: this.turns,
            settings: () => this._settings,
            layout: () => this.layout(),
            displayed: () => this.displayed,
            highlight: (text, word) => this.highlight(text, word),
            settingsChanged: () => this.updateSettings(),
            stateChanged: () => this.stateChanged(),
        };
        this._settings = this.resolveSettings();
        this.mediaSession.enable(this._settings.enableMediaSession);
        this.listen();
        this.startInMediaOverlays();
    }

    // Created once reading starts, so only reading with speech creates a speech engine.
    private get manager(): ReadAloudManager {
        if (this.readsMediaOverlays()) {
            return this._mediaOverlayManager ??= new ReadAloudMediaOverlayManager(this.managerHost, this.configuration.mediaOverlays!, this.configuration.mediaOverlayClassNames);
        }
        return this.speechManager;
    }

    // The manager in use, unless it hasn't read yet.
    private get activeManager(): ReadAloudManager | undefined {
        return this.readsMediaOverlays() ? this._mediaOverlayManager : this._speechManager;
    }

    private get speechManager(): ReadAloudSpeechManager {
        return this._speechManager ??= new ReadAloudSpeechManager(this.managerHost, this.configuration, this._preferences, this._defaults);
    }

    // Without media overlays in the configuration, speech reads.
    private readsMediaOverlays(): boolean {
        return !!this.configuration.mediaOverlays && (this._preferences.mediaOverlay ?? this._defaults.mediaOverlay);
    }

    /**
     * With media overlays, the RemotePlayback object of their audio's media element, as `AudioNavigator.remotePlayback`.
     * Stable while media overlays are read; undefined with speech, which has no media element.
     */
    get remotePlayback(): RemotePlayback | undefined {
        return this.readsMediaOverlays() ? this.manager.remotePlayback : undefined;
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
        return this.activeManager?.state ?? "idle";
    }

    /**
     * Starts reading from `from`, or resumes when paused.
     * Without `from`, an idle reader starts from the navigator's current position.
     */
    async play(from?: Locator): Promise<void> {
        return this.manager.play(from && ReadAloudNavigator.withFragmentSelector(from));
    }

    /**
     * Moves reading to `to`, as `play(to)` does, but only reads on from there when playing: paused or not started, it stays paused there.
     * Resolves false when there is nothing to read there.
     */
    async go(to: Locator): Promise<boolean> {
        return this.manager.go(ReadAloudNavigator.withFragmentSelector(to));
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
        this.activeManager?.pause();
    }

    stop(): void {
        this.activeManager?.stop();
    }

    /**
     * Moves to the next utterance, continuing into the next reading unit at the end of this one.
     * After an auto-pause, playback resumes, from the highlighted utterance when it hasn't been spoken yet.
     */
    async next(): Promise<boolean> {
        return this.activeManager?.next() ?? false;
    }

    /**
     * Moves to the previous utterance, continuing into the previous reading unit at the start of this one.
     * After an auto-pause, playback resumes from there.
     */
    async previous(): Promise<boolean> {
        return this.activeManager?.previous() ?? false;
    }

    /**
     * Goes back to the spoken text and follows it again, leaving playback as it is.
     * Returns false when nothing is being read.
     */
    reattach(): boolean {
        return this.activeManager?.reattach() ?? false;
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
        return ReadAloudSpeechManager.publicationLanguagesOf(this.navigator.publication, this._settings.primaryLanguageOverride);
    }

    get settings(): Readonly<ReadAloudSettings> {
        return Object.freeze(this.resolveSettings());
    }

    get preferencesEditor(): ReadAloudPreferencesEditor {
        if (this._preferencesEditor === null) {
            this._preferencesEditor = new ReadAloudPreferencesEditor(this._preferences, this.settings, () => this.speechPreferencesEditor(), this.layout());
        }
        return this._preferencesEditor;
    }

    /** Switching between speech and media overlays while playing goes on reading the same text with the other. */
    async submitPreferences(preferences: ReadAloudPreferences): Promise<void> {
        const readMediaOverlays = this.readsMediaOverlays();
        const previous = this.activeManager;
        const playing = previous?.state === "playing";
        const from = playing ? previous.textLocator() : undefined;
        this._preferences = this._preferences.merging(preferences);
        const switched = this.readsMediaOverlays() !== readMediaOverlays;
        if (switched) previous?.stop();
        this.speechEditor = undefined;
        if (!(this._preferences.detachable ?? this._defaults.detachable) && this.follower.detached) this.follower.attach();
        this.updateSettings();
        // Speech's preferences are submitted once it reads again, as its queue is reloaded for them.
        await this.activeManager?.submitPreferences(this._preferences);
        if (this._preferencesEditor !== null) {
            this._preferencesEditor = new ReadAloudPreferencesEditor(this._preferences, this.settings, () => this.speechPreferencesEditor(), this.layout());
        }
        this.activeManager?.notifyState();
        this.applyHighlights();
        if (switched && playing) await this.manager.play(from);
        else if (switched) this.startInMediaOverlays();
    }

    async destroy(): Promise<void> {
        this.unsubscribers.forEach(unsubscribe => unsubscribe());
        this.unsubscribers.length = 0;
        const destroyed = Promise.all([this._speechManager?.destroy(), this._mediaOverlayManager?.destroy()]);
        this.follower.destroy();
        this.mediaSession.enable(false);
        this.holdWakeLock(false);
        await destroyed;
    }

    // Media overlays read their audio reading order: without a reader, a position in a resource without clips moves to the first clip from there.
    private startInMediaOverlays() {
        if (!(this.navigator instanceof HeadlessNavigator) || !this.readsMediaOverlays()) return;
        const mediaOverlays = this.configuration.mediaOverlays!;
        const href = this.navigator.currentLocator.href.split("#")[0];
        if (mediaOverlays.clips.some(clip => clip.href === href)) return;
        const index = mediaOverlays.clipFrom(href);
        const locator = index === undefined ? undefined : mediaOverlays.locatorOf(mediaOverlays.clips[index]);
        if (locator) this.navigator.go(this.positioned(locator), false, () => {});
    }

    private listen() {
        const unwatchViewport = this.navigator.watchViewport?.(viewport => {
            const previous = this.displayed;
            this.displayed = viewport.readingOrder;
            this.activeManager?.viewportChanged(previous, this.displayed);
        });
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

    // Speech resolves its own settings once it reads, with the voices it picked.
    private resolveSettings(): ReadAloudSettings {
        return new ReadAloudSettings(this.speechSettings(), this._preferences, this._defaults);
    }

    private updateSettings() {
        this._settings = this.resolveSettings();
        this.mediaSession.enable(this._settings.enableMediaSession);
    }

    private speechSettings(): SpeechSettings {
        if (this._speechManager && !this.readsMediaOverlays()) return this._speechManager.speechSettings;
        return ReadAloudSpeechManager.settingsOf(this.navigator.publication, this._preferences, this._defaults);
    }

    private speechPreferencesEditor(): SpeechPreferencesEditor {
        if (this._speechManager && !this.readsMediaOverlays()) return this._speechManager.speechPreferencesEditor;
        return this.speechEditor ??= ReadAloudSpeechManager.preferencesEditorOf(this.navigator.publication, this._preferences, this._defaults);
    }

    private highlight(text: Locator[], word: Locator | undefined) {
        this.highlighted = { text, word };
        this.applyHighlights();
    }

    private applyHighlights() {
        this.highlights.apply(this.highlighted.text, this.highlighted.word, { utterance: this._settings.utteranceStyle, word: this._settings.wordStyle });
    }

    // Without pages, HeadlessNavigator and navigators without a layout of their own (WebPub) scroll.
    private layout(): Layout {
        if (this.navigator instanceof HeadlessNavigator) return Layout.scrolled;
        const metadata = this.navigator.publication.metadata;
        if (metadata.conformsTo?.includes(Profile.DIVINA) || metadata.effectiveLayout === Layout.fixed) return Layout.fixed;
        return this.navigator.layout === Layout.reflowable ? Layout.reflowable : Layout.scrolled;
    }

    // Unsupported or denied (e.g. insecure context, battery saver) leaves the screen as it is.
    // Without a page on screen, only speech needs it: browsers stop speech synthesis once the screen sleeps.
    private holdWakeLock(playing: boolean) {
        const held = playing && !(this.navigator instanceof HeadlessNavigator && this.readsMediaOverlays());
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

    // With the position and total progression of the last position starting by then in its resource, as the EPUB navigator does.
    private positioned(locator: Locator): Locator {
        const progression = locator.locations?.progression;
        const positions = this.configuration.positions;
        if (progression === undefined || !positions?.length) return locator;
        const href = locator.href.split("#")[0];
        const position = positions.filter(p => p.href === href).findLast(p => (p.locations.progression ?? 0) <= progression);
        if (!position) return locator;
        return locator.copyWithLocations({
            position: position.locations.position,
            totalProgression: position.locations.totalProgression
        });
    }

    // A link's locator, e.g. a table of contents entry's, gives its element by the id in its fragments.
    private static withFragmentSelector(from: Locator): Locator {
        const id = getHtmlId(from.locations);
        if (!id || getCssSelector(from.locations)) return from;
        const otherLocations = new Map(from.locations.otherLocations ?? []);
        otherLocations.set("cssSelector", `#${ CSS.escape(id) }`);
        return from.copyWithLocations({ otherLocations });
    }

    private async timelineChanged(locator: Locator | undefined) {
        if (!locator) return;
        const token = ++this.timelineToken;
        const ids = this.fragmentIds(locator);
        const document = ids.length ? await this.documents.documentOf(locator.href.split("#")[0]) : undefined;
        if (token !== this.timelineToken) return;
        const item = this.timelineItemIn(locator, ids, document);
        if (item === this.timelineItem) return;
        this.timelineItem = item;
        this.mediaSession.update();
        this.listeners.timelineItemChanged?.(item);
    }

    // As reported, from a document already read: not known yet when the resource has fragments and its document isn't read.
    private timelineItemOf(locator: Locator): TimelineItem | undefined {
        const ids = this.fragmentIds(locator);
        if (!ids.length) return this.timelineItemIn(locator, ids, undefined);
        const document = this.documents.readOf(locator.href.split("#")[0]);
        return document ? this.timelineItemIn(locator, ids, document) : undefined;
    }

    // The ids of the timeline fragments of `locator`'s resource, when its CSS selector can tell which one it's in.
    private fragmentIds(locator: Locator): string[] {
        if (!getCssSelector(locator.locations)) return [];
        return this.navigator.publication.timeline.segmentsForHref(locator.href.split("#")[0])
            .flatMap(item => item.references)
            .map(ref => { const h = ref.indexOf("#"); return h >= 0 ? decodeFragmentComponent(ref.slice(h + 1)) : ""; })
            .filter(Boolean);
    }

    // Text read is in the last timeline fragment of its resource starting by then, as on screen.
    private timelineItemIn(locator: Locator, ids: string[], document: Document | undefined): TimelineItem | undefined {
        const element = document && ResourceDocuments.select(document, getCssSelector(locator.locations));
        let last: { id: string; start: Element } | undefined;
        if (document && element) for (const id of ids) {
            const start = ResourceDocuments.select(document, `#${ CSS.escape(id) }`);
            if (!start || !ResourceDocuments.reaches(start, element)) continue;
            if (!last || last.start.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING) last = { id, start };
        }
        return this.navigator.publication.timeline.locate(last ? locator.copyWithLocations({ fragments: [encodeURIComponent(last.id)] }) : locator);
    }

    private stateChanged() {
        const manager = this.activeManager;
        const state = this.state;
        const loading = !!manager?.loading;
        // Not speech's own "loading", from which it settles paused without an event.
        // Navigation stays locked through paused loads, as they move the reader once ready.
        this.follower.lockNavigation(!this.detachable && (loading || state === "playing"));
        this.holdWakeLock(loading ? !manager!.loadPaused : state === "playing");
        // Loading keeps the state it settles from.
        if (state !== "loading") this.mediaSession.setPlaybackState(state === "playing" ? "playing" : state === "idle" ? "none" : "paused");
        if (state === this.lastState) return;
        this.lastState = state;
        this.listeners.stateChanged?.(state);
    }
}
