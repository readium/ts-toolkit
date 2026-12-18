import { Layout, Locator, Publication, getCssSelector } from "@readium/shared";
import { FrameClickEvent, PointedPieceRule, TextLayout } from "@readium/navigator-html-injectables";
import {
    createLocator,
    extractLangRegionFromBCP47,
    filterByLanguages,
    LocatorOptions,
    ReadiumSpeechNavigator,
    ReadiumSpeechPlaybackEngine,
    ReadiumSpeechNavigatorEvent,
    ReadiumSpeechUtterance,
    ReadiumSpeechVoice,
    resolveUtteranceLocate,
    resolveUtteranceSourceText,
    sortVoicesByRegions,
    SpeechDefaults,
    SpeechPreferences,
    SpeechPreferencesEditor,
    SpeechSettings,
    WebSpeechEngine,
    WebSpeechVoiceManager,
} from "@readium/speech";
import type { ReadAloudConfiguration, ReadAloudListeners, ReadAloudState, ReadAloudVoicesOptions } from "./ReadAloudNavigator.ts";
import { ReadAloudManagerHost, ReadAloudManager, ReadAloudTarget } from "./ReadAloudManager.ts";
import { PublicationGuidedNavigationProvider } from "./GuidedNavigationProvider.ts";
import { GO_TIMEOUT, GuidedNavigationPool, ReadingUnit, ReadingUnits } from "./ReadingUnit.ts";
import { SpeechProgress } from "./SpeechProgress.ts";
import { ReadingHighlights } from "./ReadingHighlights.ts";
import { LAYOUT_TOLERANCE, ReadingFollower, ReadingPoint } from "./ReadingFollower.ts";
import { ReadingTurns } from "./ReadingTurns.ts";
import { ResourceDocuments } from "../helpers/ResourceDocuments.ts";
import {
    IReadAloudPreferences,
    ReadAloudAutoPause,
    ReadAloudDefaults,
    ReadAloudPreferences,
    ReadAloudSettings,
} from "./preferences/index.ts";

interface TurningPosition {
    unit: ReadingUnit;
    index: number;
}

interface PausedPosition {
    unit: ReadingUnit;
    index: number;
    /** Whether the utterance at `index` is the current one yet, rather than the one before it. */
    current: boolean;
}

/** Reads aloud with a speech engine, from the Guided Navigation of the publication's reading units. */
export class ReadAloudSpeechManager implements ReadAloudManager {
    private readonly navigator: ReadAloudTarget;
    private readonly listeners: ReadAloudListeners;
    private readonly follower: ReadingFollower;
    private readonly turns: ReadingTurns;
    private readonly speech: ReadiumSpeechNavigator;
    private readonly engine: ReadiumSpeechPlaybackEngine;
    private readonly ownsEngine: boolean;
    private readonly pool: GuidedNavigationPool;
    private readonly units: ReadingUnits;
    private readonly documents: ResourceDocuments;
    private readonly unsubscribers: (() => void)[] = [];
    private utteranceLocators: Locator[] = [];
    private wordLocator?: Locator;
    // Unhighlighted while text with nothing on the page is spoken, `wordLocator` still telling where reading is.
    private wordHidden = false;
    // Where playback resumes after pausing at a page or spread, which speech knows nothing about.
    private pausedBefore?: PausedPosition;
    // Auto-paused before this fixed-layout page, not displayed then: playback resumes once the reader turns to it.
    private awaitedHref?: string;
    // Speech stopped while following the next utterance, to tell whether that reaches new columns.
    private turning?: TurningPosition;
    // The spoken utterance was followed onto other columns, so "page" pauses at its end.
    private turnedInUtterance = false;
    // The utterance pieces whose layout the navigator reports.
    private watchedPieces = new Map<LocatorOptions, number>();
    // Voices without word boundaries turn the page when the spoken text is timed to reach the next one.
    private readonly progress = new SpeechProgress();
    private breakTimer?: ReturnType<typeof setTimeout>;
    private unit?: ReadingUnit;
    loading = false;
    // Whether the unit being loaded waits paused once ready, rather than speaking.
    loadPaused = false;
    // When `pauseDuration` counts from before the unit being loaded speaks, as a page turn during the load sets it.
    private loadSince?: number;
    private loadToken = 0;
    // While speech is moved without speaking only to find a position, its "skip" isn't where reading is.
    private positioning = false;
    // The token of a wait before resuming, during which the reader can still move away, unlike during a load.
    private waitToken?: number;
    // Settles the pending wait for speech's "ready", which never comes once stopped or destroyed.
    private settleReady?: () => void;
    // Settles the pending wait for the layout a session starts in view from, false once given up.
    private settleLayout?: (laidOut: boolean) => void;
    private watchedQueue: ReadiumSpeechUtterance[] = [];
    // The voice the current utterance is spoken with, as the engine reports it.
    private spokenVoice: ReadiumSpeechVoice | null = null;
    // Paused with pause(), not auto-paused, so moving to another utterance keeps it paused.
    private pausedByUser = false;
    private isWaiting = false;

    constructor(
        private readonly host: ReadAloudManagerHost,
        configuration: ReadAloudConfiguration,
        preferences: ReadAloudPreferences,
        defaults: ReadAloudDefaults
    ) {
        const navigator = host.navigator;
        this.navigator = navigator;
        this.listeners = host.listeners;
        this.follower = host.follower;
        this.turns = host.turns;
        this.pool = new GuidedNavigationPool(navigator.publication, configuration.provider ?? new PublicationGuidedNavigationProvider(navigator.publication));
        this.units = new ReadingUnits(navigator, host.layout());
        this.documents = ResourceDocuments.of(navigator.publication);
        const contentLanguages = ReadAloudSpeechManager.contentLanguagesOf(navigator.publication);
        this.ownsEngine = !configuration.engine;
        if (configuration.engine) {
            this.engine = configuration.engine;
        } else {
            const engine = new WebSpeechEngine();
            const languages = this.publicationLanguages(preferences.primaryLanguageOverride ?? defaults.primaryLanguageOverride);
            // The speech navigator's own initialize() shares this one
            void engine.initialize({ languages: this.scopedLanguages(languages) }).catch(() => {});
            this.engine = engine;
        }
        this.speech = new ReadiumSpeechNavigator(this.engine, {
            languages: contentLanguages,
            contextualizationOverrides: configuration.contextualizationOverrides,
            segmentationOverrides: configuration.segmentationOverrides,
            substitutions: configuration.substitutions,
            preferences: ReadAloudSpeechManager.speechPreferences(preferences, contentLanguages[0]),
            defaults: ReadAloudSpeechManager.speechDefaults(defaults, contentLanguages[0]),
        });
        this.listen();
    }

    /** Speech's settings for `preferences`, without a speech engine, e.g. while media overlays are read. */
    static settingsOf(publication: Publication, preferences: ReadAloudPreferences, defaults: ReadAloudDefaults): SpeechSettings {
        const language = ReadAloudSpeechManager.contentLanguagesOf(publication)[0];
        return new SpeechSettings(ReadAloudSpeechManager.speechPreferences(preferences, language), new SpeechDefaults(ReadAloudSpeechManager.speechDefaults(defaults, language)));
    }

    /** Speech's editor for `preferences`, without a speech engine. */
    static preferencesEditorOf(publication: Publication, preferences: ReadAloudPreferences, defaults: ReadAloudDefaults): SpeechPreferencesEditor {
        const language = ReadAloudSpeechManager.contentLanguagesOf(publication)[0];
        return new SpeechPreferencesEditor(ReadAloudSpeechManager.speechPreferences(preferences, language), ReadAloudSpeechManager.settingsOf(publication, preferences, defaults));
    }

    get speechSettings(): SpeechSettings {
        return this.speech.settings;
    }

    get speechPreferencesEditor(): SpeechPreferencesEditor {
        return this.speech.preferencesEditor;
    }

    get state(): ReadAloudState {
        if (this.loading) return "loading";
        if (this.turning) return "playing";
        return this.pausedBefore ? "paused" : this.speech.getState();
    }

    async play(from?: Locator): Promise<void> {
        this.awaitedHref = undefined;
        if (!from && this.loading) {
            this.loadPaused = false;
            this.notifyState();
            return;
        }
        if (!from && this.turning) return;
        // A reader looking elsewhere in a fixed layout is taken back to the spread being read.
        const backToSpread = this.follower.detached && this.layout() === Layout.fixed;
        if (!from && this.pausedBefore) {
            if (backToSpread) {
                const paused = this.pausedBefore;
                const utterance = this.speech.getContentQueue()[paused.index];
                const href = (utterance && this.hrefsOf(utterance)[0]) || paused.unit.links[0].href;
                this.follower.attach();
                await this.resumeInSpread(paused, href);
            } else await this.resumePaused(this.pausedBefore);
            return;
        }
        const state = this.state;
        if (!from && (state === "paused" || state === "ready")) {
            if (backToSpread) this.reattach();
            this.speech.play();
            return;
        }
        if (!from && state === "playing") return;
        this.follower.attach();
        await this.start(from ?? this.resourceStart(), !from && this.settings.startInViewport);
    }

    async readFromPointer(event: FrameClickEvent, rules: PointedPieceRule[]): Promise<boolean> {
        this.awaitedHref = undefined;
        const playing = this.state === "playing";
        const current = playing ? this.speech.getCurrentContent() : undefined;
        const currentPiece = current && this.piecesOf(current)[0];
        const currentLocator = currentPiece ? this.locatorFor(currentPiece) : undefined;
        const unit = this.unit;
        const index = unit ? await this.pointedIndex(event, this.speech.getContentQueue(), rules, currentLocator) : -1;
        if (unit && index >= 0) {
            this.follower.attach();
            return this.loadUnit(() => unit, () => index);
        }
        const href = this.navigator.currentLocator.href.split("#")[0];
        // Content of the loaded unit that no utterance covers isn't read aloud.
        if (unit?.links.some(link => link.href.split("#")[0] === href)) return false;
        this.follower.attach();
        return this.loadUnit(() => this.units.around(href), async queue => {
            const index = await this.pointedIndex(event, queue, rules);
            return index >= 0 ? index : this.startIndex(queue, this.resourceStart());
        });
    }

    pause(): void {
        this.awaitedHref = undefined;
        this.pausedByUser = true;
        if (this.loading) {
            this.loadPaused = true;
            this.notifyState();
        } else if (this.turning) this.pauseTurning();
        else if (!this.pausedBefore) this.speech.pause();
    }

    stop(): void {
        this.loadToken++;
        this.settleReady?.();
        this.settleLayout?.(false);
        this.follower.attach();
        this.pausedBefore = undefined;
        this.awaitedHref = undefined;
        this.turning = undefined;
        this.speech.stop();
        this.setLoading(false);
        this.clearHighlights();
    }

    // Paused or not started, it loads there paused, as moving to the next utterance does.
    async go(to: Locator): Promise<boolean> {
        const plays = this.loading ? !this.loadPaused : this.state === "playing" || this.resumesOnMove();
        // Left paused, it stays so on the next move, as after pausing.
        if (!plays) this.pausedByUser = true;
        this.awaitedHref = undefined;
        this.follower.attach();
        return this.loadUnit(
            () => this.units.around(to.href.split("#")[0]),
            queue => this.elementIndex(queue, to),
            !plays
        );
    }

    async next(): Promise<boolean> {
        const resumes = this.resumesOnMove();
        this.follower.attach();
        this.awaitedHref = undefined;
        if (this.turning) this.pauseTurning();
        if (this.pausedBefore) {
            if (!resumes || !this.pausedBefore.current) return this.movePaused(this.pausedBefore, 1);
            await this.resumePaused(this.pausedBefore);
            return true;
        }
        if (this.speech.next()) {
            if (resumes) this.speech.play();
            return true;
        }
        if (!this.unit || !this.units.linkAfter(this.unit)) return false;
        return this.loadUnit(() => this.units.after(this.unit!), () => 0, !resumes && this.staysPaused());
    }
    async previous(): Promise<boolean> {
        const resumes = this.resumesOnMove();
        this.follower.attach();
        this.awaitedHref = undefined;
        if (this.turning) this.pauseTurning();
        if (this.pausedBefore) {
            const moved = await this.movePaused(this.pausedBefore, -1);
            // Pausing while the previous unit loads keeps it paused.
            if (moved && resumes && !this.pausedByUser && this.pausedBefore) await this.resumePaused(this.pausedBefore);
            return moved;
        }
        if (this.speech.previous()) {
            if (resumes) this.speech.play();
            return true;
        }
        if (!this.unit || !this.units.linkBefore(this.unit)) return false;
        return this.loadUnit(() => this.units.before(this.unit!), queue => this.enteredFromEnd(queue), !resumes && this.staysPaused());
    }
    reattach(): boolean {
        const state = this.state;
        const queue = this.speech.getContentQueue();
        const utterance = this.pausedBefore?.current ? queue[this.pausedBefore.index] : this.speech.getCurrentContent();
        if (state === "idle" || state === "loading" || !utterance) return false;
        this.follower.attach();
        // Turning to the awaited page from here isn't the reader's, so it doesn't resume.
        this.awaitedHref = undefined;
        this.follower.followedHref = undefined;
        const locators = this.locatorsOf(utterance);
        const href = this.navigator.currentLocator.href.split("#")[0];
        // The layout last reported is the spoken resource's, not the one the reader moved to.
        if (locators[0] && this.layout() !== Layout.fixed && locators[0].href !== href) this.follower.follow(locators[0]);
        else this.followUtterance(utterance, locators);
        return true;
    }

    async getVoices(options: ReadAloudVoicesOptions = {}): Promise<ReadiumSpeechVoice[]> {
        const voices = await this.speech.getVoices();
        const languages = options.languages?.length ? options.languages : undefined;
        const filtered = languages ? filterByLanguages(voices, languages) : voices;
        const publicationLanguages = this.publicationLanguages(this.settings.primaryLanguageOverride);
        const preferred = languages
            ?? (publicationLanguages.length ? publicationLanguages : [...(navigator.languages ?? ["en"])]);
        return sortVoicesByRegions(preferred, filtered);
    }

    async getLanguages(): Promise<string[]> {
        // Initializes the engine first, so the voice manager is scoped to the publication's languages
        const voices = await this.speech.getVoices();
        if (!this.ownsEngine) return [...new Set(voices.map(voice => extractLangRegionFromBCP47(voice.language)[0]))];
        const manager = await WebSpeechVoiceManager.initialize();
        return manager.getBrowserLanguages().map(language => language.code);
    }

    async submitPreferences(preferences: ReadAloudPreferences): Promise<void> {
        const old = this.speech.getContentQueue();
        await this.speech.submitPreferences(ReadAloudSpeechManager.speechPreferences(preferences, this.contentLanguages()[0]));
        this.host.settingsChanged();
        // Speech keeps its place in a rebuilt queue only while playing or paused itself, not while stopped here.
        const held = this.pausedBefore ?? this.turning;
        if (held) {
            held.index = this.indexAfterRebuild(old, held.index);
            if (this.pausedBefore?.current) this.notifyUtterance(this.speech.getContentQueue()[held.index]);
        }
        // Segmentation may have split the queue into other pieces.
        if (this.unit) this.watchLayout(this.speech.getContentQueue());
    }

    async destroy(): Promise<void> {
        this.loadToken++;
        this.settleReady?.();
        this.settleLayout?.(false);
        this.pausedBefore = undefined;
        this.turning = undefined;
        this.unsubscribers.forEach(unsubscribe => unsubscribe());
        this.unsubscribers.length = 0;
        this.clearBreak();
        this.clearHighlights();
        await this.speech.destroy();
    }

    // A fixed-layout page doesn't scroll, and going to one of the displayed spread can display another.
    holds(href: string): boolean {
        return this.units.displays(href) || !!this.awaitedHref;
    }

    isTurning(): boolean {
        return !!this.turning;
    }

    textLocator(): Locator | undefined {
        return this.utteranceLocators[0];
    }

    private listen() {
        const on = <T extends ReadiumSpeechNavigatorEvent["type"]>(type: T, handler: (event: ReadiumSpeechNavigatorEvent<T>) => void) => {
            this.unsubscribers.push(this.speech.on(type, event => {
                handler(event);
                this.notifyState();
            }));
        };
        on("voiceschanged", () => {
            // Speech fires it before its submitPreferences() resolves
            this.host.settingsChanged();
            this.listeners.voicesChanged?.();
        });
        on("languagefallback", event => this.listeners.languageFallback?.(event.detail.language));
        on("waiting", () => this.setWaiting(true));
        on("start", event => {
            this.setWaiting(false);
            // Engines that don't report the voice speaking are taken to use theirs.
            this.spokenVoice = event.detail?.voice ?? this.engine.getCurrentVoice();
            const utterance = this.speech.getCurrentContent();
            if (utterance) this.progress.start(utterance);
            this.turnedInUtterance = false;
            this.notifyUtterance();
            this.armBreak();
        });
        on("skip", () => {
            if (this.positioning) return;
            this.clearBreak();
            this.progress.reset();
            this.notifyUtterance();
        });
        on("boundary", event => {
            // Voices listed without boundaries may still send them, but unreliably (e.g. out of order after a pause).
            if (!this.sendsBoundaries()) return;
            if (event.detail?.name !== "word") return;
            // A word with nothing on the page, e.g. an inline page number, ends the previous word's highlight.
            if (!event.detail.locate) {
                if (event.detail.charLength > 0) {
                    this.wordHidden = true;
                    this.decorate();
                }
                return;
            }
            // Some voices report zero-length boundaries, which would highlight the whole element.
            if (!event.detail.word?.trim()) return;
            const locate = event.detail.locate as LocatorOptions;
            const locator = this.locatorFor(locate);
            if (!locator) return;
            this.wordLocator = locator;
            this.wordHidden = false;
            this.decorate();
            const word = this.wordPoint(locate);
            const short = ReadingHighlights.withShortContext(locator);
            if (word && this.follower.isHidden(word)) {
                const center = this.centerPoint();
                const target = center ? this.pointLocator(center) : short;
                if (target && this.follower.follow(target)) this.turnedInUtterance = true;
            }
            this.listeners.wordChanged?.(short, event.detail.word ?? "");
        });
        on("pause", () => {
            this.setWaiting(false);
            this.clearBreak();
            this.progress.pause();
        });
        on("resume", () => {
            this.progress.resume();
            this.armBreak();
        });
        on("end", () => {
            this.clearBreak();
            this.progress.end(this.speech.getCurrentContent(), this.voiceName(), this.speech.settings.rate);
            const state = this.speech.getState();
            // Speech goes idle once the last utterance of the queue has been spoken.
            if (state === "idle") {
                const unit = this.unit!;
                const link = this.units.linkAfter(unit);
                if (!link) {
                    this.clearHighlights();
                    this.follower.attach();
                } else if (this.turns.awaitsTurn(link.href)) void this.awaitTurn(unit);
                else void this.loadUnit(() => this.unitAfter(unit), () => 0, this.turns.pausesBefore(link.href), performance.now());
                return;
            }
            const queue = this.speech.getContentQueue();
            const index = queue.indexOf(this.speech.getCurrentContent()!);
            if (index < 0 || index + 1 >= queue.length) return;
            const nextHref = this.hrefsOf(queue[index + 1])[0];
            // Paused by speech's own auto-pause otherwise.
            if (state !== "playing") {
                if (state === "paused" && nextHref && this.turns.awaitsTurn(nextHref)) this.awaitedHref = nextHref;
                return;
            }
            const turnedIn = this.turnedInUtterance && this.layout() === Layout.reflowable && this.turns.pausesAtPages();
            if (turnedIn || this.pausesBetween(queue[index], queue[index + 1])) {
                if (this.turns.awaitsTurn(nextHref)) this.awaitedHref = nextHref;
                // Stopping, not pausing, cancels the next utterance without a paused engine to resume.
                this.pausedBefore = { unit: this.unit!, index: index + 1, current: true };
                this.speech.stop();
                this.notifyUtterance(queue[index + 1]);
            } else if (this.layout() === Layout.reflowable && this.turns.pausesAtPages()) {
                this.turnTo(index + 1);
            }
        });
        on("error", event => {
            this.setWaiting(false);
            this.clearBreak();
            this.progress.reset();
            this.clearHighlights();
            this.listeners.error?.(event.detail);
        });
        on("stop", () => {
            this.setWaiting(false);
            this.clearBreak();
            this.progress.reset();
            // A unit being loaded replaces the highlights once ready, so they're kept meanwhile.
            if (!this.pausedBefore && !this.turning && !this.loading) this.clearHighlights();
        });
        for (const type of ["idle", "loading", "ready"] as const) on(type, () => {});
    }

    // Without a locator, reading starts at the start of the resource shown, not at the page shown.
    private resourceStart(): Locator {
        return this.navigator.currentLocator.copyWithLocations({ progression: undefined });
    }

    private async start(from: Locator, inViewport = false): Promise<void> {
        await this.loadUnit(
            () => this.units.around(from.href.split("#")[0]),
            queue => inViewport ? this.viewportIndex(queue, from) : this.elementIndex(queue, from)
        );
    }

    // Resuming on its own since `since` first waits `pauseDuration` from then, as speech does between utterances.
    private async resumePaused(paused: PausedPosition, since?: number): Promise<void> {
        if (paused.unit !== this.unit) {
            await this.loadUnit(() => paused.unit, () => paused.index, false, since);
            return;
        }
        // A queue rebuilt by submitted preferences may still be loading, and speech can't play its first utterance until ready.
        if (this.speech.getState() === "loading" && !await this.waitAsLoad(() => this.untilReady())) return;
        const left = this.pauseLeft(since);
        if (left > 0) {
            const waited = this.waitAsLoad(() => new Promise(resolve => setTimeout(resolve, left)));
            this.waitToken = this.loadToken;
            if (!await waited) return;
        }
        const resumed = this.pausedBefore ?? paused;
        this.pausedBefore = undefined;
        this.speakFrom(resumed.index);
        this.notifyState();
    }

    // Waits as a load would, so pausing, playing or stopping meanwhile applies. Resolves whether to speak then.
    private async waitAsLoad(until: () => Promise<void>): Promise<boolean> {
        const token = ++this.loadToken;
        this.loadPaused = false;
        this.setLoading(true);
        await until();
        if (token !== this.loadToken) return false;
        this.setLoading(false);
        return !this.loadPaused;
    }

    // What's left of `pauseDuration` since `since`, so moving or loading meanwhile counts toward it.
    private pauseLeft(since?: number): number {
        return since === undefined ? 0 : this.speech.settings.pauseDuration - (performance.now() - since);
    }

    // Speech's next "ready", or stopping or destroying, which also settles a previous wait.
    private untilReady(): Promise<void> {
        this.settleReady?.();
        return new Promise<void>(resolve => {
            const settle = () => {
                off();
                if (this.settleReady === settle) this.settleReady = undefined;
                resolve();
            };
            const off = this.speech.on("ready", settle);
            this.settleReady = settle;
        });
    }

    // Moves the position playback resumes at by `offset` utterances, staying paused.
    // Moves as speech's next() or previous() would from the paused position, which speech doesn't hold.
    private async movePaused(paused: PausedPosition, offset: 1 | -1): Promise<boolean> {
        const from = paused.current ? paused.index : paused.index - 1;
        if (paused.unit !== this.unit) {
            // Speech holds another unit, e.g. the page after an awaited turn.
            if (!await this.loadUnit(() => paused.unit, () => from, true)) return false;
            return this.pausedBefore ? this.movePaused(this.pausedBefore, offset) : true;
        }
        if (this.speech.getState() === "loading") {
            await this.untilReady();
            if (this.pausedBefore !== paused) return false;
        }
        const target = this.positionedBy(() => this.speech.jumpTo(from) && (offset > 0 ? this.speech.next() : this.speech.previous()));
        if (target !== undefined) {
            this.pausedBefore = { unit: paused.unit, index: target, current: true };
            this.notifyUtterance(this.speech.getContentQueue()[target]);
            return true;
        }
        if (offset > 0) {
            if (!this.units.linkAfter(paused.unit)) return false;
            return this.loadUnit(() => this.units.after(paused.unit), () => 0, true);
        }
        if (!this.units.linkBefore(paused.unit)) return false;
        return this.loadUnit(() => this.units.before(paused.unit), queue => this.enteredFromEnd(queue), true);
    }

    // Where moving back into a loaded unit from after it lands, as speech's previous() decides.
    private enteredFromEnd(queue: ReadiumSpeechUtterance[]): number {
        return this.positionedBy(() => this.speech.jumpTo(queue.length) && this.speech.previous()) ?? queue.length - 1;
    }

    // Speech's position after `move`, which moves it without speaking, or undefined when it couldn't.
    private positionedBy(move: () => boolean): number | undefined {
        this.positioning = true;
        try {
            if (!move()) return undefined;
        } finally {
            this.positioning = false;
        }
        const index = this.speech.getContentQueue().indexOf(this.speech.getCurrentContent()!);
        return index < 0 ? undefined : index;
    }

    // `find` gives the unit once speech is stopped, as finding it may move the navigator.
    // Continuing on its own since `since`, it speaks once `pauseDuration` has passed from then.
    private async loadUnit(find: () => ReadingUnit | undefined, indexIn: (queue: ReadiumSpeechUtterance[]) => number | Promise<number>, paused = false, since?: number): Promise<boolean> {
        const token = ++this.loadToken;
        this.settleLayout?.(false);
        this.loadPaused = paused;
        this.loadSince = since;
        this.setLoading(true);
        this.pausedBefore = undefined;
        this.turning = undefined;
        this.speech.stop();
        try {
            const unit = find();
            if (!unit) {
                this.setLoading(false);
                this.clearHighlights();
                return false;
            }
            const { guided, failures } = await this.pool.stitch(unit);
            if (token !== this.loadToken) return false;
            failures.forEach(failure => this.listeners.error?.(failure.error));

            const ready = this.untilReady();
            await this.speech.loadGndContent(guided, { language: this.contentLanguages()[0] });
            if (token !== this.loadToken) return false;
            this.unit = unit;

            const queue = this.speech.getContentQueue();
            if (queue.length === 0) {
                this.setLoading(false);
                // Nothing to read in this unit (e.g. only images): continue with the next one.
                const link = this.units.linkAfter(unit);
                if (link) {
                    if (this.awaitedHref || this.turns.awaitsTurn(link.href)) return this.awaitTurn(unit);
                    return this.loadUnit(() => this.unitAfter(unit), () => 0, this.loadPaused, this.loadSince);
                }
                this.clearHighlights();
                this.follower.attach();
                return false;
            }
            await ready;
            if (token !== this.loadToken) return false;

            const start = await indexIn(queue);
            if (token !== this.loadToken) return false;
            const left = this.loadPaused ? 0 : this.pauseLeft(this.loadSince);
            if (left > 0) {
                await new Promise(resolve => setTimeout(resolve, left));
                if (token !== this.loadToken) return false;
            }
            this.setLoading(false);
            const loaded = this.speech.getContentQueue();
            if (!ReadAloudSpeechManager.sameQueue(loaded, this.watchedQueue)) this.watchLayout(loaded);
            const index = Math.max(Math.min(this.indexAfterRebuild(queue, Math.max(start, 0)), loaded.length - 1), 0);
            if (this.loadPaused) {
                this.pausedBefore = { unit, index, current: true };
                this.notifyUtterance(loaded[index]);
                this.notifyState();
            } else {
                this.speakFrom(index);
            }
            return true;
        } catch (error) {
            if (token === this.loadToken) {
                this.setLoading(false);
                this.clearHighlights();
            }
            this.listeners.error?.(error);
            return false;
        }
    }

    // The first utterance in `from`'s resource, refined by its CSS selector and text, then by either, when they match one.
    // The text may run over several utterances, e.g. after a short first sentence.
    private startIndex(queue: ReadiumSpeechUtterance[], from: Locator): number {
        const href = from.href.split("#")[0];
        const selector = from.locations ? getCssSelector(from.locations) : undefined;
        const quote = from.text?.highlight?.trim().slice(0, 40);
        const unspacedQuote = quote && ReadAloudSpeechManager.unspaced(quote);
        let first = -1;
        let bySelector = -1;
        // Utterance boundaries can add or drop whitespace, so the text is found without it.
        let read = "";
        const starts: { index: number; at: number }[] = [];
        for (let i = 0; i < queue.length; i++) {
            const pieces = this.piecesOf(queue[i]).filter(piece => piece.href?.split("#")[0] === href);
            if (pieces.length === 0) continue;
            if (first === -1) first = i;
            // Sentences of one element share its selector.
            const selected = selector ? pieces.filter(piece => piece.cssSelector === selector) : [];
            if (selected.some(piece => !quote || piece.text?.highlight?.includes(quote))) return i;
            if (bySelector === -1 && selected.length > 0) bySelector = i;
            starts.push({ index: i, at: read.length });
            read += ReadAloudSpeechManager.unspaced(resolveUtteranceSourceText(queue[i]) ?? queue[i].plain ?? "");
        }
        if (bySelector !== -1) return bySelector;
        const at = unspacedQuote ? read.indexOf(unspacedQuote) : -1;
        // A locator with only a progression, such as a position, starts at the first utterance from there,
        // so it reads in what it locates. `utteranceChanged` reports an utterance's start, which finds it again.
        const progression = from.locations?.progression;
        if (at === -1 && progression !== undefined && starts.length) {
            const reached = Math.round(progression * read.length);
            return (starts.find(start => start.at >= reached) ?? starts[starts.length - 1]).index;
        }
        if (at === -1) return Math.max(first, 0);
        // The last one starting by then, as one without text starts where the next one does.
        return starts[Math.max(starts.findLastIndex(start => start.at <= at), 0)].index;
    }

    // A CSS selector no utterance has, such as a section's, starts at the first utterance in or after its element.
    private async elementIndex(queue: ReadiumSpeechUtterance[], from: Locator): Promise<number> {
        const href = from.href.split("#")[0];
        const selector = from.locations ? getCssSelector(from.locations) : undefined;
        const pieces = queue.map(utterance => this.piecesOf(utterance).filter(piece => piece.href?.split("#")[0] === href));
        if (!selector || pieces.some(inResource => inResource.some(piece => piece.cssSelector === selector))) return this.startIndex(queue, from);
        const document = await this.documents.documentOf(href);
        const element = document && ResourceDocuments.select(document, selector);
        if (!document || !element) return this.startIndex(queue, from);
        const index = pieces.findIndex(inResource => inResource.some(piece => {
            const text = ResourceDocuments.select(document, piece.cssSelector);
            return !!text && ResourceDocuments.reaches(element, text);
        }));
        return index >= 0 ? index : this.startIndex(queue, from);
    }

    // The first utterance starting in view, or else the one going on at its top, once `queue` is laid out.
    private async viewportIndex(queue: ReadiumSpeechUtterance[], from: Locator): Promise<number> {
        if (!this.navigator.watchTextLayout || this.layout() === Layout.fixed) return this.startIndex(queue, from);
        const laidOut = this.untilLaidOut();
        this.watchLayout(queue);
        // Nothing watched reports no layout.
        if (!this.follower.watching) this.settleLayout?.(false);
        const viewport = await laidOut && this.follower.visibleViewport();
        if (!viewport) return this.startIndex(queue, from);
        let above = -1;
        for (let i = 0; i < queue.length; i++) {
            const start = this.utteranceStart(queue[i]);
            if (!start) continue;
            const hidden = this.follower.isHidden(start);
            if (hidden === false) return i;
            if (hidden && this.follower.lineStart(start)! < viewport.pos) above = i;
        }
        return above >= 0 ? above : this.startIndex(queue, from);
    }

    // The next layout report with pieces, or false when none comes in time or the wait is given up.
    private untilLaidOut(): Promise<boolean> {
        this.settleLayout?.(false);
        return new Promise<boolean>(resolve => {
            const settle = (laidOut: boolean) => {
                clearTimeout(timeout);
                if (this.settleLayout === settle) this.settleLayout = undefined;
                resolve(laidOut);
            };
            const timeout = setTimeout(() => settle(false), GO_TIMEOUT);
            this.settleLayout = settle;
        });
    }

    // The index of `old[index]` in speech's queue, which submitted preferences may have rebuilt since `old`.
    private indexAfterRebuild(old: ReadiumSpeechUtterance[], index: number): number {
        const queue = this.speech.getContentQueue();
        if (ReadAloudSpeechManager.sameQueue(queue, old)) return index;
        const piece = old[index] && this.piecesOf(old[index])[0];
        const locator = piece && this.locatorFor(piece);
        return locator ? this.startIndex(queue, locator) : 0;
    }

    // The index in `queue` of the utterance under the press, or -1.
    private async pointedIndex(event: FrameClickEvent, queue: ReadiumSpeechUtterance[], rules: PointedPieceRule[], current?: Locator): Promise<number> {
        const pieces = queue.flatMap((utterance, index) => this.piecesOf(utterance).map(piece => ({ index, locator: this.locatorFor(piece) })))
            .filter((piece): piece is { index: number; locator: Locator } => piece.locator !== undefined);
        const found = await this.navigator.findPointedPiece?.(event, pieces.map(piece => piece.locator), rules, current);
        return pieces.find(piece => piece.locator === found)?.index ?? -1;
    }

    private piecesOf(utterance: ReadiumSpeechUtterance): LocatorOptions[] {
        return resolveUtteranceLocate(utterance, this.speech.settings.segmentation);
    }

    // Speech can't speak the utterance it's already at, so the first one is played instead.
    // Speech isn't playing here, so it moves without speaking, then plays from there.
    private speakFrom(index: number) {
        this.positionedBy(() => this.speech.jumpTo(index));
        this.speech.play();
    }

    // The next utterance is followed to tell whether it starts on another page.
    private turnTo(index: number) {
        const next = this.speech.getContentQueue()[index];
        const locator = this.piecesOf(next).map(piece => this.locatorFor(piece)).find(locator => locator !== undefined);
        // A hidden document doesn't turn pages until shown again, nor does a reader looking elsewhere.
        if (!locator || document.hidden || this.follower.isDetached()) return;
        const turning = { unit: this.unit!, index };
        this.turning = turning;
        const stopped = performance.now();
        this.speech.stop();
        this.follower.followedHref = locator.href;
        this.turns.turn(locator, turned => {
            if (this.turning !== turning) return;
            this.turning = undefined;
            if (turned) {
                this.pausedBefore = { ...turning, current: true };
                this.notifyUtterance(this.speech.getContentQueue()[turning.index]);
            } else {
                this.pausedBefore = { ...turning, current: true };
                // Stopping speech cancelled its own pause before the next utterance.
                void this.resumePaused(this.pausedBefore, stopped);
            }
            this.notifyState();
        });
    }

    // Loads the page after `unit` paused, without turning to it.
    private awaitTurn(unit: ReadingUnit): Promise<boolean> {
        this.awaitedHref = this.units.linkAfter(unit)!.href;
        return this.loadUnit(() => this.units.pageAfter(unit), () => 0, true);
    }

    // Moving on from the pages next to the awaited one resumes playback, however the reader gets there,
    // unlike resizing to show it or coming back to it after moving away.
    viewportChanged(previous: string[], displayed: string[]) {
        const wasDetached = this.follower.detached;
        const awaited = this.awaitedHref;
        const turn = this.turns.turnOf(previous, displayed, awaited);
        if (turn === "through") return;
        this.userMoved(previous, displayed);
        if (!awaited || !turn) return;
        if (turn === "elsewhere" || wasDetached) {
            this.awaitedHref = undefined;
            return;
        }
        // Pages are turned with an animation, so the paused utterance is spoken once `pauseDuration` has passed.
        const turned = performance.now();
        const paused = this.pausedBefore;
        const unit = this.unit;
        this.awaitedHref = undefined;
        // Turning on to the awaited page isn't moving away, though the text last spoken is on the page before.
        this.follower.attach();
        // The awaited page was loaded on its own, so the spread it's displayed in is loaded to resume from the paused utterance.
        if (paused && unit && displayed.some(href => !unit.links.some(link => link.href === href))) {
            void this.resumeInSpread(paused, awaited, turned);
        } else if (paused) void this.resumePaused(paused, turned);
        else if (this.loading) {
            this.loadSince = turned;
            void this.play();
        } else void this.resumeSpeech(turned);
    }

    // Resumes speech paused by its own auto-pause once `pauseDuration` has passed since `since`.
    private async resumeSpeech(since: number): Promise<void> {
        const left = this.pauseLeft(since);
        if (left > 0 && !await this.waitAsLoad(() => new Promise(resolve => setTimeout(resolve, left)))) return;
        await this.play();
    }

    // Loads the spread `href` is a page of, moving the reader to it, and resumes there from the paused utterance.
    private resumeInSpread(paused: PausedPosition, href: string, since?: number): Promise<boolean> {
        const utterance = this.speech.getContentQueue()[paused.index];
        const piece = utterance && this.piecesOf(utterance)[0];
        const from = (piece && this.locatorFor(piece)) || this.navigator.publication.readingOrder.findWithHref(href)?.locator;
        return this.loadUnit(() => this.units.around(href), queue => from ? this.startIndex(queue, from) : 0, false, since);
    }

    // Tells from a viewport change, not made here, whether the reader moved away from the spoken text or back to it.
    private userMoved(previous: string[], displayed: string[]) {
        const loading = this.loading && this.loadToken !== this.waitToken;
        if (!this.settings.detachable || loading || this.turning || this.follower.isFollowing || this.units.moving) return;
        this.follower.moved(previous, displayed, this.utteranceLocators);
    }

    // A reader looking elsewhere isn't moved to find the next spread, so its next page is read on its own.
    private unitAfter(unit: ReadingUnit): ReadingUnit | undefined {
        return this.follower.detached && this.layout() === Layout.fixed ? this.units.pageAfter(unit) : this.units.after(unit);
    }

    private resumesOnMove(): boolean {
        return this.state === "paused" && !this.pausedByUser;
    }

    // Moving into another unit keeps playback paused, as moving within one does.
    private staysPaused(): boolean {
        return this.loading ? this.loadPaused : this.speech.getState() === "paused";
    }

    private pauseTurning() {
        this.pausedBefore = { ...this.turning!, current: false };
        this.turning = undefined;
        this.notifyState();
    }

    // Whether `next` starts on another page than `ended` ends on, outside the displayed spread, in another resource or timeline item.
    private pausesBetween(ended: ReadiumSpeechUtterance, next: ReadiumSpeechUtterance | undefined): boolean {
        if (!next) return false;
        const endLocator = this.startOf(ended);
        const startLocator = this.startOf(next);
        if (endLocator && startLocator && this.turns.pausesBetweenTexts(endLocator, startLocator)) return true;
        // Detached, the viewport is where the reader moved to, and the loaded unit is the spread being read.
        const displayed = this.follower.detached && this.layout() === Layout.fixed
            ? this.unit?.links.map(link => link.href) ?? []
            : this.navigator.viewport?.readingOrder ?? [];
        return this.turns.pausesBetween(this.hrefsOf(ended).at(-1), this.hrefsOf(next)[0], displayed);
    }

    // Where `utterance` starts, as `utteranceChanged` reports it, so it's in the timeline item reported for it.
    // Announcements too, located on what they announce.
    private startOf(utterance: ReadiumSpeechUtterance): Locator | undefined {
        const piece = this.piecesOf(utterance)[0];
        const locator = piece && this.locatorFor(piece);
        const progression = this.progressionOf(utterance);
        return locator && progression !== undefined ? locator.copyWithLocations({ progression }) : locator;
    }

    private hrefsOf(utterance: ReadiumSpeechUtterance): string[] {
        return this.piecesOf(utterance)
            .map(piece => piece.href && this.navigator.publication.readingOrder.findWithHref(piece.href.split("#")[0])?.href)
            .filter((href): href is string => !!href);
    }

    private setWaiting(isWaiting: boolean) {
        if (isWaiting === this.isWaiting) return;
        this.isWaiting = isWaiting;
        this.listeners.waiting?.(isWaiting);
    }

    private notifyUtterance(utterance = this.speech.getCurrentContent()) {
        if (!utterance) return;
        const locators = this.locatorsOf(utterance);
        this.utteranceLocators = locators;
        this.wordLocator = undefined;
        this.decorate();
        // Reading on reaches the page the reader turned to.
        const reached = locators.length > 0 ? locators : [this.pageLocator()];
        if (this.layout() === Layout.fixed && reached.some(locator => locator && this.host.displayed().includes(locator.href))) this.follower.setDetached(false);
        const page = this.followUtterance(utterance, locators);
        if (page) locators.push(page);
        const progression = this.progressionOf(utterance);
        this.listeners.utteranceChanged?.({
            text: utterance.plain ?? "",
            locators: progression === undefined ? locators : locators.map(locator => locator.copyWithLocations({ progression }))
        });
    }

    // How far into its resource the utterance starts, by the text read before it.
    private progressionOf(utterance: ReadiumSpeechUtterance): number | undefined {
        const href = this.hrefsOf(utterance)[0];
        if (!href) return undefined;
        let before = 0;
        let total = 0;
        let found = false;
        for (const other of this.speech.getContentQueue()) {
            if (!this.hrefsOf(other).includes(href)) continue;
            if (other === utterance) found = true;
            const length = ReadAloudSpeechManager.unspaced(resolveUtteranceSourceText(other) ?? other.plain ?? "").length;
            if (!found) before += length;
            total += length;
        }
        return found && total > 0 ? before / total : undefined;
    }

    private locatorsOf(utterance: ReadiumSpeechUtterance): Locator[] {
        // Speech locates an announcement on what it announces, but it has nothing on the page to highlight or follow.
        if (resolveUtteranceSourceText(utterance) === undefined) return [];
        return this.piecesOf(utterance)
            .map(piece => this.locatorFor(piece))
            .filter((locator): locator is Locator => locator !== undefined);
    }

    // Follows `utterance` out of view or off center, returning the page it's on when `locators` is empty.
    private followUtterance(utterance: ReadiumSpeechUtterance, locators: Locator[]): Locator | undefined {
        const center = this.centerPoint(utterance);
        if (center) {
            const locator = this.follower.isOffCenter(center) ? this.pointLocator(center) : undefined;
            if (locator) this.follower.follow(locator);
        } else if (locators.length > 0) {
            const start = this.utteranceStart(utterance);
            if (!start || this.follower.isHidden(start) !== false) this.follower.follow(locators[0]);
        } else {
            // Following a whole page again would reset its scroll position.
            const page = this.pageLocator();
            if (page && page.href !== this.follower.followedHref) this.follower.follow(page);
            return page;
        }
        return undefined;
    }

    // Image pages (Divina) are read one at a time, and their utterances carry no location of their own.
    private pageLocator(): Locator | undefined {
        const links = this.unit?.links;
        return links?.length === 1 && links[0].mediaType.isBitmap ? links[0].locator : undefined;
    }

    private decorate() {
        this.host.highlight(this.utteranceLocators, this.wordLocator && !this.wordHidden ? ReadingHighlights.withShortContext(this.wordLocator) : undefined);
    }

    private clearHighlights() {
        this.utteranceLocators = [];
        this.wordLocator = undefined;
        this.decorate();
        this.follower.followedHref = undefined;
    }

    // Watches where the pieces of `queue` are laid out, when the navigator reports it.
    private watchLayout(queue: ReadiumSpeechUtterance[]) {
        this.watchedPieces.clear();
        this.watchedQueue = queue;
        const locators: Locator[] = [];
        if (this.navigator.watchTextLayout && this.layout() !== Layout.fixed) {
            for (const piece of queue.flatMap(utterance => this.piecesOf(utterance))) {
                const locator = this.locatorFor(piece);
                if (!locator || this.watchedPieces.has(piece)) continue;
                this.watchedPieces.set(piece, locators.length);
                locators.push(locator);
            }
        }
        this.follower.watch(locators, layout => this.laidOut(layout));
    }

    private laidOut(layout: TextLayout) {
        // Nothing is spoken yet while a session waits for the layout it starts from.
        if (this.settleLayout) {
            if (layout.pieces) this.settleLayout(true);
            return;
        }
        this.follower.realign(layout);
        if (this.breakTimer !== undefined || this.progress.speaking) this.armBreak();
    }

    // The middle line of the utterance when kept centered, unless its layout is unknown or centering it leaves a line out of view.
    centerPoint(utterance = this.speech.getCurrentContent()): ReadingPoint | undefined {
        if (!utterance) return undefined;
        const pieces = this.piecesOf(utterance)
            .map(piece => this.watchedPieces.get(piece))
            .filter((index): index is number => index !== undefined);
        return this.follower.centerPoint(pieces);
    }

    // The spoken word, or the timed position for voices without word boundaries, or the start of the utterance.
    readPoint(): ReadingPoint | undefined {
        const utterance = this.speech.getCurrentContent();
        if (!utterance) return undefined;
        if (this.wordLocator?.text && this.sendsBoundaries()) {
            const word = this.wordPoint({ cssSelector: getCssSelector(this.wordLocator.locations), text: this.wordLocator.text });
            if (word) return word;
        }
        if (!this.sendsBoundaries() && this.progress.speaking) {
            const timed = this.pointAt(utterance, this.progress.elapsed() * this.speed());
            if (timed) return timed;
        }
        return this.utteranceStart(utterance);
    }

    private utteranceStart(utterance: ReadiumSpeechUtterance): ReadingPoint | undefined {
        const index = this.watchedPieces.get(this.piecesOf(utterance)[0]);
        return index === undefined ? undefined : { piece: index, offset: 0 };
    }

    // A word comes as its offset's locate, quoted with the offset's `before` and the text up to it, and the text after it and the offset's `after`.
    private wordPoint(locate: LocatorOptions): ReadingPoint | undefined {
        const utterance = this.speech.getCurrentContent();
        const text = locate.text;
        if (!utterance || !text) return undefined;
        const before = text.before ?? "";
        const after = text.after ?? "";
        const holds = (quote?: LocatorOptions["text"]) => !!quote?.highlight && before.startsWith(quote.before ?? "") && after.endsWith(quote.after ?? "")
            && before.slice(quote.before?.length ?? 0) + (text.highlight ?? "") + after.slice(0, after.length - (quote.after?.length ?? 0)) === quote.highlight;
        const pieces = this.piecesOf(utterance).filter(piece => piece.cssSelector === locate.cssSelector);
        const piece = pieces.find(piece => holds(piece.text)) ?? pieces.find(piece => !piece.text?.highlight);
        const index = piece && this.watchedPieces.get(piece);
        if (index === undefined) return undefined;
        // Speech trims a whole element's text, where the document's may start with whitespace.
        const lead = piece!.text?.highlight ? 0 : Number(/^\s/.test(this.follower.linesOf(index)?.text ?? ""));
        // In a whole element, the word's quote counts from its run (e.g. after an abbreviation), found in the document's text nearest
        // where `offsets` starts it, as that leaves out text of other nodes, like a footnote reference.
        const run = piece!.text?.highlight ? undefined : utterance.offsets?.find(offset => offset.locate.cssSelector === locate.cssSelector && holds(offset.locate.text));
        let start = lead;
        if (run) {
            const line = ReadAloudSpeechManager.collapsed(this.follower.linesOf(index)?.text ?? "");
            const quote = ReadAloudSpeechManager.collapsed(run.locate.text!.highlight!);
            let found = -1;
            for (let i = line.indexOf(quote); i >= 0; i = line.indexOf(quote, i + 1)) {
                if (found < 0 || Math.abs(i - run.start) < Math.abs(found - run.start)) found = i;
            }
            start = found >= 0 ? found : lead + run.start;
        }
        const within = (run?.locate.text ?? piece!.text)?.before?.length ?? 0;
        return { piece: index, offset: start + ReadAloudSpeechManager.collapsed(before.slice(within)).length };
    }

    // A piece's text, taken from the document when the piece is a whole element given without it.
    private pieceText(piece: LocatorOptions, index: number | undefined): string | undefined {
        return piece.text?.highlight ?? (index === undefined ? undefined : this.follower.linesOf(index)?.text);
    }

    // The point `chars` characters into `utterance`.
    private pointAt(utterance: ReadiumSpeechUtterance, chars: number): ReadingPoint | undefined {
        let rest = chars;
        for (const piece of this.piecesOf(utterance)) {
            const index = this.watchedPieces.get(piece);
            const length = ReadAloudSpeechManager.collapsed(this.pieceText(piece, index) ?? "").length;
            if (index !== undefined && rest < length) return { piece: index, offset: Math.max(0, Math.floor(rest)) };
            rest -= length;
        }
        return undefined;
    }

    // A locator for the character at `point`, which going to shows the line or column it starts.
    pointLocator(point: ReadingPoint): Locator | undefined {
        const piece = [...this.watchedPieces].find(([, index]) => index === point.piece)?.[0];
        const highlight = piece && this.pieceText(piece, point.piece);
        if (!piece || !highlight) return undefined;
        const at = ReadingFollower.rawOffset(highlight, point.offset);
        const locator = this.locatorFor({
            ...piece,
            domRange: undefined,
            text: { before: highlight.slice(0, at), highlight: highlight.slice(at, at + 1), after: highlight.slice(at + 1) },
        });
        return locator && ReadingHighlights.withShortContext(locator);
    }

    // Times the turn to the next line or column to follow, for voices without word boundaries.
    private armBreak() {
        this.clearBreak();
        const utterance = this.speech.getCurrentContent();
        const viewport = this.follower.visibleViewport();
        if (!utterance || this.follower.detached || this.sendsBoundaries() || !this.progress.speaking || !viewport || this.centerPoint(utterance)) return;
        const end = viewport.pos + viewport.size - LAYOUT_TOLERANCE;
        let before = 0;
        for (const piece of this.piecesOf(utterance)) {
            const index = this.watchedPieces.get(piece);
            const lines = index === undefined ? null : this.follower.linesOf(index);
            const ahead = lines?.starts.findIndex(start => start >= end) ?? -1;
            if (index !== undefined && lines && ahead >= 0) {
                const point = { piece: index, offset: lines.offsets[ahead] };
                const delay = (before + point.offset) / this.speed() - this.progress.elapsed();
                this.breakTimer = setTimeout(() => {
                    this.breakTimer = undefined;
                    const locator = this.pointLocator(point);
                    if (locator && this.follower.follow(locator)) this.turnedInUtterance = true;
                }, Math.max(0, delay * 1000));
                return;
            }
            before += ReadAloudSpeechManager.collapsed(this.pieceText(piece, index) ?? "").length;
        }
    }

    private clearBreak() {
        clearTimeout(this.breakTimer);
        this.breakTimer = undefined;
    }

    private sendsBoundaries(): boolean {
        return this.spokenVoice?.controls?.boundary !== false;
    }

    private voiceName(): string {
        return this.spokenVoice?.name ?? "";
    }

    private speed(): number {
        return this.progress.speed(this.voiceName(), this.speech.settings.rate);
    }

    private static sameQueue(a: ReadiumSpeechUtterance[], b: ReadiumSpeechUtterance[]): boolean {
        return a.length === b.length && a.every((utterance, i) => utterance === b[i]);
    }

    // The frame counts offsets with each run of whitespace as one character.
    private static collapsed(text: string): string {
        return text.replace(/\s+/g, " ");
    }

    private static unspaced(text: string): string {
        return text.replace(/\s+/g, "");
    }

    private locatorFor(locate: LocatorOptions): Locator | undefined {
        if (!locate.href) return undefined;
        const link = this.navigator.publication.readingOrder.findWithHref(locate.href.split("#")[0]);
        if (!link) return undefined;
        const { text, locations } = createLocator(locate, { location: { href: link.href } } as Window);
        return new Locator({ href: link.href, type: link.type ?? "text/html", text, locations });
    }

    private get settings(): ReadAloudSettings {
        return this.host.settings();
    }

    private layout(): Layout {
        return this.host.layout();
    }

    private contentLanguages(): string[] {
        return ReadAloudSpeechManager.contentLanguagesOf(this.navigator.publication);
    }

    // The metadata's languages, else the reader's, as voices fall back to it.
    private static contentLanguagesOf(publication: Publication): string[] {
        const languages = publication.metadata.languages ?? [];
        return languages.length ? languages : [navigator.languages?.[0] ?? "en"];
    }

    // The reader's too, so speech can tell when none of the publication's has a voice.
    private scopedLanguages(languages: string[]): string[] | undefined {
        return languages.length ? [...new Set([...languages, ...(navigator.languages ?? [])])] : undefined;
    }

    private publicationLanguages(primaryLanguageOverride: string | null): string[] {
        return ReadAloudSpeechManager.publicationLanguagesOf(this.navigator.publication, primaryLanguageOverride);
    }

    // The override comes first, in place of the metadata's primary language it corrects.
    static publicationLanguagesOf(publication: Publication, primaryLanguageOverride: string | null): string[] {
        const languages = publication.metadata.languages ?? [];
        return primaryLanguageOverride ? [primaryLanguageOverride, ...languages.slice(1)] : languages;
    }

    // Speech knows nothing of pages, spreads, resources and timeline items, so it never auto-pauses at them itself.
    private static speechPreferences(preferences: IReadAloudPreferences, contentLanguage: string): SpeechPreferences {
        const { autoPause, primaryLanguageOverride, startInViewport, keepCentered, detachable, readFromPointer, mediaOverlay, classNames, utteranceStyle, wordStyle, ...speech } = preferences;
        const ownScope = autoPause === ReadAloudAutoPause.page || autoPause === ReadAloudAutoPause.spread ||
            autoPause === ReadAloudAutoPause.resource || autoPause === ReadAloudAutoPause.timelineItem;
        return new SpeechPreferences({
            ...speech,
            autoPause: ownScope ? ReadAloudAutoPause.none : autoPause,
            languageOverrides: primaryLanguageOverride ? { [contentLanguage]: primaryLanguageOverride } : null
        });
    }

    private static speechDefaults(defaults: ReadAloudDefaults, contentLanguage: string): SpeechPreferences {
        return ReadAloudSpeechManager.speechPreferences({
            ...defaults.speech,
            autoPause: defaults.autoPause,
            primaryLanguageOverride: defaults.primaryLanguageOverride
        }, contentLanguage);
    }

    private setLoading(loading: boolean) {
        this.loading = loading;
        this.notifyState();
    }

    notifyState() {
        const state = this.state;
        if (state === "playing" || state === "idle") this.pausedByUser = false;
        this.host.stateChanged();
    }
}
