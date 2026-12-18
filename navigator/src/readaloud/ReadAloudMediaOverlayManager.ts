import { Layout, Locator, LocatorLocations, LocatorText, MediaOverlay, getCssSelector, getMediaOverlay } from "@readium/shared";
import { FrameClickEvent } from "@readium/navigator-html-injectables";
import { AudioPreferences } from "../audio/preferences/index.ts";
import { playbackRateRangeConfig } from "../preferences/Types.ts";
import { MediaOverlayNavigator } from "../mediaoverlay/MediaOverlayNavigator.ts";
import { MediaOverlayClip, MediaOverlays } from "../mediaoverlay/MediaOverlays.ts";
import type { ReadAloudListeners, ReadAloudState } from "./ReadAloudNavigator.ts";
import { ReadAloudManagerHost, ReadAloudManager, ReadAloudTarget } from "./ReadAloudManager.ts";
import { GO_TIMEOUT } from "./ReadingUnit.ts";
import { ReadingHighlights } from "./ReadingHighlights.ts";
import { ReadingFollower, ReadingPoint } from "./ReadingFollower.ts";
import { ReadingTurns } from "./ReadingTurns.ts";
import { ReadAloudSettings } from "./preferences/index.ts";

const ACTIVE_GROUP = "readaloud-active";
const PLAYBACK_ACTIVE_GROUP = "readaloud-playback-active";

/**
 * Reads a publication's media overlays: the audio plays through the audio reading order,
 * and the text it is synchronized with is highlighted and followed wherever it is.
 */
export class ReadAloudMediaOverlayManager implements ReadAloudManager {
    private readonly navigator: ReadAloudTarget;
    private readonly listeners: ReadAloudListeners;
    private readonly follower: ReadingFollower;
    private readonly turns: ReadingTurns;
    private readonly player: MediaOverlayNavigator;
    private readonly classNames: Pick<MediaOverlay, "activeClass" | "playbackActiveClass">;
    readonly loadPaused = false;
    private clip?: MediaOverlayClip;
    private text?: Locator;
    private range?: Locator;
    // The text range, or clip outside one, last reported as the utterance, kept through gaps between clips.
    private utterance?: string;
    // The text being read, with its text once read from its resource.
    private reported?: { text: Locator; withText: Locator };
    // The text last read, whose document gets `playbackActiveClass` while playing.
    private lastText?: Locator;
    // Paused before text on another page, outside the displayed spread, in another resource or timeline item, so moving to other text resumes.
    private pausedAtPage = false;
    // Paused before this fixed-layout page, not displayed then: playback resumes once the reader turns to it.
    private awaitedHref?: string;
    // The resource whose clips' layout the navigator reports, and their pieces by text reference.
    private watchedHref?: string;
    private readonly watchedPieces = new Map<string, number>();
    private readonly watchedLocators: Locator[] = [];
    // Whether the watched pieces were reported laid out.
    private laidOut = false;
    // Settles the pending wait for the layout playback starts from, false once given up.
    private settleLayout?: (laidOut: boolean) => void;

    constructor(
        private readonly host: ReadAloudManagerHost,
        readonly mediaOverlays: MediaOverlays,
        fallbackClassNames: Pick<MediaOverlay, "activeClass" | "playbackActiveClass"> = {}
    ) {
        this.navigator = host.navigator;
        const own = getMediaOverlay(this.navigator.publication.metadata);
        this.classNames = own?.activeClass ? own : fallbackClassNames;
        this.listeners = host.listeners;
        this.follower = host.follower;
        this.turns = host.turns;
        this.player = new MediaOverlayNavigator(mediaOverlays, {
            stateChanged: () => this.notifyState(),
            textChanged: (text, range) => this.textChanged(text, range),
            stalled: stalled => this.listeners.waiting?.(stalled),
            remotePlaybackStateChanged: state => this.listeners.remotePlaybackStateChanged?.(state),
            error: error => this.listeners.error?.(error),
        }, undefined, {
            // Read aloud's own media session controls reading, not the audio files.
            audio: { preferences: { enableMediaSession: false }, defaults: {} },
        });
        this.applySettings();
    }

    get remotePlayback(): RemotePlayback | undefined {
        return this.player.audio.remotePlayback;
    }

    get state(): ReadAloudState {
        return this.player.state;
    }

    get loading(): boolean {
        return this.player.state === "loading";
    }

    async play(from?: Locator): Promise<void> {
        this.awaitedHref = undefined;
        this.pausedAtPage = false;
        if (!from && this.state !== "idle") {
            // A reader looking elsewhere in a fixed layout is taken back to the spread being read.
            if (this.follower.detached && this.layout() === Layout.fixed) this.reattach();
            await this.player.play();
            return;
        }
        this.follower.attach();
        // Without a locator, reading starts at the start of the resource shown, not at the page shown.
        const start = from ?? (this.settings.startInViewport && this.layout() !== Layout.fixed
            ? await this.shownLocator()
            : this.navigator.currentLocator.copyWithLocations({ progression: undefined }));
        await this.player.play(start);
    }

    async readFromPointer(event: FrameClickEvent): Promise<boolean> {
        const displayed = this.navigator.viewport?.readingOrder ?? [this.navigator.currentLocator.href.split("#")[0]];
        const pieces: Locator[] = [];
        for (const clip of this.mediaOverlays.clips) {
            if (!displayed.includes(clip.href)) continue;
            const locator = this.mediaOverlays.locatorOf(clip);
            if (locator) pieces.push(locator);
        }
        const pointed = await this.navigator.findPointedPiece?.(event, pieces, undefined, this.text);
        if (!pointed) return false;
        this.awaitedHref = undefined;
        this.pausedAtPage = false;
        this.follower.attach();
        return this.player.play(pointed);
    }

    pause(): void {
        this.awaitedHref = undefined;
        this.pausedAtPage = false;
        this.player.pause();
    }

    stop(): void {
        this.awaitedHref = undefined;
        this.pausedAtPage = false;
        this.settleLayout?.(false);
        this.player.stop();
        this.utterance = undefined;
        this.reported = undefined;
        this.lastText = undefined;
        this.unwatch();
        this.follower.attach();
    }

    go(to: Locator): Promise<boolean> {
        return this.move(() => this.player.go(to));
    }

    next(): Promise<boolean> {
        return this.move(() => this.player.next());
    }

    previous(): Promise<boolean> {
        return this.move(() => this.player.previous());
    }

    reattach(): boolean {
        if (!this.text) return false;
        this.follower.attach();
        this.awaitedHref = undefined;
        this.follower.followedHref = undefined;
        const href = this.navigator.currentLocator.href.split("#")[0];
        // The layout last reported is the text's resource, not the one the reader moved to.
        if (this.layout() !== Layout.fixed && this.text.href !== href) this.follower.follow(this.text);
        else this.follow();
        return true;
    }

    textLocator(): Locator | undefined {
        return this.reported && this.reported.text === this.text ? this.reported.withText : this.text;
    }

    async submitPreferences(): Promise<void> {
        this.applySettings();
        this.highlight();
        this.applyPlaybackActiveClass();
    }

    // Moving from the pages next to the awaited one resumes playback, unlike resizing to show it or coming back to it after moving away.
    viewportChanged(previous: string[], displayed: string[]) {
        const wasDetached = this.follower.detached;
        const awaited = this.awaitedHref;
        const turn = this.turns.turnOf(previous, displayed, awaited);
        if (turn === "through") return;
        if (this.settings.detachable && !this.follower.isFollowing) {
            this.follower.moved(previous, displayed, [this.range, this.text].filter((locator): locator is Locator => !!locator));
        }
        if (!awaited || !turn) return;
        this.awaitedHref = undefined;
        if (turn === "elsewhere" || wasDetached) return;
        this.follower.attach();
        this.pausedAtPage = false;
        void this.player.play();
    }

    notifyState() {
        this.applyPlaybackActiveClass();
        this.host.stateChanged();
    }

    async destroy(): Promise<void> {
        this.settleLayout?.(false);
        this.unwatch();
        this.player.destroy();
        this.host.highlight([], undefined);
        this.navigator.applyClassNames?.([], ACTIVE_GROUP);
        this.navigator.applyClassNames?.([], PLAYBACK_ACTIVE_GROUP);
    }

    // A fixed-layout page doesn't scroll, and going to one of the displayed spread can display another.
    holds(href: string): boolean {
        return (this.layout() === Layout.fixed && this.host.displayed().includes(href.split("#")[0])) || !!this.awaitedHref;
    }

    isTurning(): boolean {
        return false;
    }

    readPoint(): ReadingPoint | undefined {
        const piece = this.clip && this.watchedPieces.get(this.clip.textref);
        return piece === undefined ? undefined : { piece, offset: 0 };
    }

    // The middle line of the clip's text range, or of the clip, when kept centered.
    centerPoint(): ReadingPoint | undefined {
        const clip = this.clip;
        const piece = clip && this.watchedPieces.get(clip.range ?? clip.textref);
        return piece === undefined ? undefined : this.follower.centerPoint([piece]);
    }

    // A locator for the character at `point`, which going to shows the line or column it starts.
    pointLocator(point: ReadingPoint): Locator | undefined {
        const piece = this.watchedLocators[point.piece];
        if (!piece || point.offset === 0) return piece;
        const text = this.follower.linesOf(point.piece)?.text;
        const cssSelector = piece.locations && getCssSelector(piece.locations);
        // Only a whole element's text is known, so its CSS selector locates the character in it.
        if (!text || !cssSelector || piece.text?.highlight) return undefined;
        const at = ReadingFollower.rawOffset(text, point.offset);
        return ReadingHighlights.withShortContext(new Locator({
            href: piece.href,
            type: piece.type,
            locations: new LocatorLocations({ otherLocations: new Map([["cssSelector", cssSelector]]) }),
            text: new LocatorText({ before: text.slice(0, at), highlight: text.slice(at, at + 1), after: text.slice(at + 1) }),
        }));
    }

    // Rate and volume are read aloud's, within what the audio element supports.
    private applySettings() {
        const settings = this.settings;
        this.player.submitSettings({ autoPause: settings.autoPause, pauseDuration: settings.pauseDuration });
        const [min, max] = playbackRateRangeConfig.range;
        void this.player.audio.submitPreferences(new AudioPreferences({
            playbackRate: Math.min(Math.max(settings.rate, min), max),
            volume: settings.volume,
        }));
    }

    // Moving to other text takes the reader there, and resumes after pausing at a page.
    private async move(by: () => Promise<boolean>): Promise<boolean> {
        const resumes = this.pausedAtPage;
        this.follower.attach();
        this.awaitedHref = undefined;
        this.pausedAtPage = false;
        const moved = await by();
        if (moved && resumes) await this.player.play();
        return moved;
    }

    private textChanged(text: Locator | undefined, range: Locator | undefined) {
        const previous = this.clip;
        const clip = this.player.currentClip;
        this.clip = clip;
        this.text = text;
        this.range = range;
        this.highlight();
        if (text && text.href !== this.lastText?.href) {
            this.lastText = text;
            this.applyPlaybackActiveClass();
        }
        if (clip && text) void this.report(clip, text, range);
        this.show(previous);
    }

    // Reported with their text once read from their resource, unless other text is read by then.
    private async report(clip: MediaOverlayClip, text: Locator, range: Locator | undefined) {
        const utterance = clip.range ?? clip.textref;
        const [withText, rangeWithText] = await Promise.all([this.mediaOverlays.withText(text), range && this.mediaOverlays.withText(range)]);
        if (this.text !== text) return;
        this.reported = { text, withText };
        if (utterance !== this.utterance) {
            const read = rangeWithText ?? withText;
            const progression = this.progressionOf(clip);
            this.listeners.utteranceChanged?.({
                text: read.text?.highlight ?? "",
                locators: [progression === undefined ? read : read.copyWithLocations({ progression })]
            });
        }
        this.utterance = utterance;
        if (range) this.listeners.wordChanged?.(withText, withText.text?.highlight ?? "");
    }

    // Where the clip's text range, or the clip outside one, starts, as `utteranceChanged` reports it, so it's in the timeline item reported for it.
    private startOf(clip: MediaOverlayClip): Locator | undefined {
        const locator = this.mediaOverlays.locatorOf(clip, !!clip.range);
        const progression = this.progressionOf(clip);
        return locator && progression !== undefined ? locator.copyWithLocations({ progression }) : locator;
    }

    // How far into its resource the clip is, by the clips before it.
    private progressionOf(clip: MediaOverlayClip): number | undefined {
        const clips = this.mediaOverlays.clips.filter(other => other.href === clip.href);
        const index = clips.indexOf(clip);
        return index >= 0 ? index / clips.length : undefined;
    }

    // The text gets `activeClass` in place of the highlights.
    private highlight() {
        const text = this.text;
        const active = this.settings.classNames && this.navigator.applyClassNames ? this.classNames.activeClass : undefined;
        if (active) this.host.highlight([], undefined);
        else this.host.highlight(this.range ? [this.range] : text ? [text] : [], this.range ? text : undefined);
        this.navigator.applyClassNames?.(active && text ? [{ id: "active", locator: text, className: active }] : [], ACTIVE_GROUP);
    }

    private applyPlaybackActiveClass() {
        const text = this.lastText;
        const playbackActive = this.settings.classNames ? this.classNames.playbackActiveClass : undefined;
        this.navigator.applyClassNames?.(playbackActive && text && this.player.state === "playing" ? [{
            id: "playback-active",
            locator: new Locator({
                href: text.href,
                type: text.type,
                locations: new LocatorLocations({ otherLocations: new Map([["cssSelector", ":root"]]) }),
            }),
            className: playbackActive,
        }] : [], PLAYBACK_ACTIVE_GROUP);
    }

    private show(previous: MediaOverlayClip | undefined) {
        const clip = this.clip;
        if (!clip) {
            this.follower.followedHref = undefined;
            return;
        }
        this.watch(clip.href);
        if (previous && this.player.state === "playing" && this.pausesBefore(previous, clip)) {
            this.pausedAtPage = true;
            this.player.pause();
            this.player.audio.seek(clip.start);
            if (this.turns.awaitsTurn(clip.href)) {
                this.awaitedHref = clip.href;
                return;
            }
        }
        // Reading on reaches the page the reader turned to.
        if (this.layout() === Layout.fixed && this.host.displayed().includes(clip.href)) this.follower.setDetached(false);
        this.follow();
    }

    // Whether the clip's text is on a page that isn't shown, in another resource or timeline item, as `autoPause` pauses there.
    private pausesBefore(previous: MediaOverlayClip, clip: MediaOverlayClip): boolean {
        const end = this.startOf(previous);
        const start = this.startOf(clip);
        if (end && start && this.turns.pausesBetweenTexts(end, start)) return true;
        switch (this.layout()) {
            case Layout.fixed:
                return this.turns.pausesBetween(previous.href, clip.href, this.navigator.viewport?.readingOrder ?? []);
            case Layout.reflowable: {
                const point = this.readPoint();
                return this.turns.pausesAtPages() && (previous.href !== clip.href || (!!point && this.follower.isHidden(point) === true));
            }
            default:
                return false;
        }
    }

    // Follows the text being read out of view or off center.
    private follow() {
        const locator = this.text;
        if (!locator) return;
        const center = this.centerPoint();
        if (center) {
            const target = this.follower.isOffCenter(center) ? this.pointLocator(center) : undefined;
            if (target) this.follower.follow(target);
            return;
        }
        const point = this.readPoint();
        if (!point || this.follower.isHidden(point) !== false) this.follower.follow(locator);
    }

    // The text of the first clip starting in view, or else of the one going on at its top, once laid out.
    private async shownLocator(): Promise<Locator> {
        const current = this.navigator.currentLocator;
        const href = current.href.split("#")[0];
        if (!this.navigator.watchTextLayout) return current;
        const laidOut = this.untilLaidOut();
        this.watch(href);
        // Nothing watched reports no layout.
        if (!this.follower.watching) this.settleLayout?.(false);
        const viewport = await laidOut && this.follower.visibleViewport();
        if (!viewport) return current;
        let above: MediaOverlayClip | undefined;
        let shown: MediaOverlayClip | undefined;
        for (const clip of this.mediaOverlays.clips) {
            if (clip.href !== href) continue;
            const piece = this.watchedPieces.get(clip.textref);
            if (piece === undefined) continue;
            const point = { piece, offset: 0 };
            const hidden = this.follower.isHidden(point);
            if (hidden === false) {
                shown = clip;
                break;
            }
            if (hidden && this.follower.lineStart(point)! < viewport.pos) above = clip;
        }
        const clip = shown ?? above;
        return (clip && this.mediaOverlays.locatorOf(clip)) ?? current;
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
            if (this.laidOut) settle(true);
        });
    }

    // Watches where the clips of `href` and their text ranges are laid out, when the navigator reports it.
    private watch(href: string) {
        if (href === this.watchedHref) return;
        this.watchedHref = href;
        this.laidOut = false;
        this.watchedPieces.clear();
        this.watchedLocators.length = 0;
        if (this.layout() !== Layout.fixed) {
            for (const clip of this.mediaOverlays.clips) {
                if (clip.href !== href) continue;
                if (clip.range) this.addPiece(clip.range, clip, true);
                this.addPiece(clip.textref, clip, false);
            }
        }
        this.follower.watch(this.watchedLocators, layout => {
            if (!layout.pieces) return this.follower.realign(layout);
            this.laidOut = true;
            // Nothing is read yet while playback waits for the layout it starts from.
            if (this.settleLayout) return this.settleLayout(true);
            this.follower.realign(layout);
        });
    }

    private unwatch() {
        this.follower.unwatch();
        this.watchedHref = undefined;
        this.laidOut = false;
    }

    private addPiece(textref: string, clip: MediaOverlayClip, range: boolean) {
        if (this.watchedPieces.has(textref)) return;
        const locator = this.mediaOverlays.locatorOf(clip, range);
        if (!locator) return;
        this.watchedPieces.set(textref, this.watchedLocators.length);
        this.watchedLocators.push(locator);
    }

    private get settings(): ReadAloudSettings {
        return this.host.settings();
    }

    private layout(): Layout {
        return this.host.layout();
    }
}
