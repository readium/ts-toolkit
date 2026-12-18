import { Locator, LocatorLocations, getCssSelector } from "@readium/shared";
import { AudioNavigator, AudioNavigatorConfiguration, AudioNavigatorListeners } from "../audio/AudioNavigator.ts";
import { AudioAutoPause } from "../audio/preferences/index.ts";
import { ReadAloudAutoPause } from "../readaloud/preferences/index.ts";
import { MediaOverlayClip, MediaOverlays } from "./MediaOverlays.ts";
import { clipWithText } from "./clipWithText.ts";

// A boundary reached up to this early, e.g. by a timer, counts as reached.
const BOUNDARY_MARGIN = 0.002;

const MEDIA_EVENTS = ["timeupdate", "seeked", "ratechange", "play"];

export type MediaOverlayState = "idle" | "loading" | "playing" | "paused";

export interface MediaOverlaySettings {
    /**
     * `utterance` pauses after each text range, or clip when it isn't in one.
     * The others need the text displayed, and are read aloud's.
     */
    autoPause: ReadAloudAutoPause;
    /** Milliseconds of silence between text ranges, or clips when they aren't in one, as speech pauses between utterances. */
    pauseDuration: number;
}

export interface MediaOverlayNavigatorListeners extends Partial<AudioNavigatorListeners> {
    stateChanged?: (state: MediaOverlayState) => void;
    /**
     * The text synchronized with the audio's current time, and its text range when it's in one.
     * Called with neither while the audio is outside every clip, e.g. during a lead-in.
     */
    textChanged?: (text?: Locator, range?: Locator) => void;
}

export interface MediaOverlayNavigatorConfiguration {
    audio?: AudioNavigatorConfiguration;
    settings?: Partial<MediaOverlaySettings>;
}

/**
 * Plays a publication's media overlays through their audio reading order, and reports the text synchronized with the audio.
 * Playback, rate, volume, media session and content protection are its `AudioNavigator`'s.
 */
export class MediaOverlayNavigator {
    readonly audio: AudioNavigator;
    private _settings: MediaOverlaySettings;
    private media?: HTMLMediaElement;
    private clip?: MediaOverlayClip;
    // The clip of the audio reading order being played, or awaited while the audio before it plays.
    private index = 0;
    private timer?: ReturnType<typeof setTimeout>;
    // Nothing is read until playing starts, or once stopped.
    private stopped = true;
    // An audio file is being loaded to move to a clip in it.
    private loading = false;
    private lastState: MediaOverlayState = "idle";
    // Paused by `autoPause`, so moving to other text resumes.
    private autoPaused = false;
    // The `pauseDuration` silence before the next text range, during which playback is still playing.
    private breakTimer?: ReturnType<typeof setTimeout>;
    // An audio file loaded and plays once its listeners have run, unless one pauses it.
    private playsOnceLoaded = false;
    // The last clip read, through the gaps between clips, to tell when a text range ends.
    private lastClip?: MediaOverlayClip;
    private readonly onMediaEvent = () => this.update();
    private readonly onPause = () => {
        clearTimeout(this.timer);
        this.notifyState();
    };

    /**
     * Starts at the clip of `from`'s text, else the first clip of its resource or of the next one with one,
     * else the first clip of the audio reading order. For any element, pass the `locatorOf()` the clip `clipFor()` resolves.
     */
    constructor(
        readonly mediaOverlays: MediaOverlays,
        private readonly listeners: MediaOverlayNavigatorListeners = {},
        from?: Locator,
        configuration: MediaOverlayNavigatorConfiguration = {}
    ) {
        this._settings = {
            autoPause: ReadAloudAutoPause.none,
            pauseDuration: 0,
            ...configuration.settings,
        };
        const position = from && this.startFrom(from);
        if (position !== undefined) this.index = position;
        this.audio = new AudioNavigator(mediaOverlays.audioPublication(), {
            ...listeners,
            trackLoaded: media => {
                this.attach(media);
                this.playsOnceLoaded = this.audio.isPlaying;
                this.update();
                this.playsOnceLoaded = false;
                listeners.trackLoaded?.(media);
            },
            trackEnded: locator => {
                this.ended();
                listeners.trackEnded?.(locator);
            },
        } as AudioNavigatorListeners, position !== undefined ? this.locatorAt(position, mediaOverlays.startOf(position)) : undefined, {
            ...configuration.audio,
            // The audio reading order, not the audio files', tells what plays after a file ends.
            preferences: { ...configuration.audio?.preferences, autoPause: AudioAutoPause.resource },
            defaults: configuration.audio?.defaults ?? {},
        });
    }

    get settings(): Readonly<MediaOverlaySettings> {
        return this._settings;
    }

    submitSettings(settings: Partial<MediaOverlaySettings>) {
        this._settings = { ...this._settings, ...settings };
    }

    /** The clip the audio is in, if any. */
    get currentClip(): MediaOverlayClip | undefined {
        return this.clip;
    }

    get state(): MediaOverlayState {
        if (this.stopped) return "idle";
        if (this.loading) return "loading";
        return this.playing() ? "playing" : "paused";
    }

    /**
     * Starts playing from `from`'s clip, or resumes.
     * The audio before the clip starting earliest in its audio file is played too.
     * A resource without clips starts at the next reading order item with some.
     * Resolves false when there is no clip to start from.
     */
    async play(from?: Locator): Promise<boolean> {
        this.autoPaused = false;
        this.endBreak();
        if (from && !await this.go(from)) return false;
        this.stopped = false;
        this.audio.play();
        this.update();
        return true;
    }

    pause(): void {
        this.autoPaused = false;
        this.endBreak();
        this.audio.pause();
        this.notifyState();
    }

    stop(): void {
        this.stopped = true;
        this.autoPaused = false;
        this.endBreak();
        this.lastClip = undefined;
        clearTimeout(this.timer);
        this.audio.stop();
        this.setClip(undefined);
        this.notifyState();
    }

    /**
     * Moves to `to`'s clip, playing on from there only when playing, as `next()` and `previous()` do.
     * Resolves false when there is no clip to move to.
     */
    async go(to: Locator): Promise<boolean> {
        const position = await this.mediaOverlays.clipFor(to);
        if (position === undefined) return false;
        // Moving to other text doesn't end the one read.
        this.lastClip = undefined;
        this.moving();
        return this.goTo(position, this.mediaOverlays.startOf(position));
    }

    /** Moves to the next text range, or clip when it isn't in one, in the audio reading order. After an auto-pause, playback resumes. */
    async next(): Promise<boolean> {
        const clips = this.mediaOverlays.clips;
        let index = this.index;
        if (this.clip) {
            const range = clips[index].range;
            index++;
            if (range) while (index < clips.length && clips[index].range === range) index++;
        } else if (!this.before()) {
            index++;
        }
        if (index >= clips.length) return false;
        this.lastClip = undefined;
        this.moving();
        return this.goTo(index, clips[index].start);
    }

    /** Moves to the previous text range, or clip when it isn't in one, in the audio reading order. After an auto-pause, playback resumes. */
    async previous(): Promise<boolean> {
        let index = this.clip ? this.rangeStart(this.index) - 1 : this.before() ? this.index - 1 : this.index;
        if (index < 0) return false;
        index = this.rangeStart(index);
        this.lastClip = undefined;
        this.moving();
        return this.goTo(index, this.mediaOverlays.clips[index].start);
    }

    destroy(): void {
        clearTimeout(this.timer);
        this.endBreak();
        this.detach();
        this.audio.destroy();
    }

    // Constructing can't wait for `clipFor` to read a resource, so only a clip's own text is matched.
    private startFrom(locator: Locator): number | undefined {
        const href = locator.href.split("#")[0];
        const selector = locator.locations ? getCssSelector(locator.locations) : undefined;
        return (selector ? clipWithText(this.mediaOverlays.clips, href, selector) : undefined) ?? this.mediaOverlays.clipFrom(href);
    }

    private locatorAt(index: number, time: number): Locator {
        const link = this.mediaOverlays.audioFile(this.mediaOverlays.clips[index].audio);
        return new Locator({
            href: link.href,
            type: link.type ?? "audio/mpeg",
            title: link.title,
            locations: new LocatorLocations({ fragments: [`t=${time}`] }),
        });
    }

    private async goTo(index: number, time: number): Promise<boolean> {
        this.stopped = false;
        this.index = index;
        // Seeking before the first track has loaded is lost, while going replaces that load.
        if (this.media && this.mediaOverlays.clips[index].audio === this.audioHref()) {
            this.audio.seek(time);
            return true;
        }
        this.loading = true;
        this.notifyState();
        const ok = await new Promise<boolean>(resolve => this.audio.go(this.locatorAt(index, time), false, resolve));
        this.loading = false;
        this.update();
        return ok;
    }

    // An audio file ended, after its last clip in the audio reading order: playing goes on from the next clip.
    private ended() {
        if (this.stopped || this.index + 1 >= this.mediaOverlays.clips.length) {
            this.setClip(undefined);
            return;
        }
        const next = this.index + 1;
        // After the audio navigator has moved on to its own next file, which this replaces.
        setTimeout(() => {
            void this.goTo(next, this.mediaOverlays.startOf(next)).then(ok => {
                if (ok) this.audio.play();
            });
        });
    }

    // Moving to other text resumes after an auto-pause.
    private moving() {
        if (this.autoPaused || this.breakTimer) {
            this.autoPaused = false;
            this.endBreak();
            this.audio.play();
        }
    }

    private playing(): boolean {
        return this.playsOnceLoaded || !!this.breakTimer || !!this.media && !this.media.paused;
    }

    private endBreak() {
        clearTimeout(this.breakTimer);
        this.breakTimer = undefined;
    }

    // Pauses before a new text range, or clip when it isn't in one, with `autoPause` set to `utterance` or a `pauseDuration`.
    private pausesBetweenUtterances(clip: MediaOverlayClip) {
        const last = this.lastClip;
        this.lastClip = clip;
        if (this.autoPaused || !last || !this.media || this.media.paused) return;
        if (clip.range ? clip.range === last.range : clip === last) return;
        if (this._settings.autoPause === ReadAloudAutoPause.utterance) {
            this.autoPaused = true;
            this.audio.pause();
            this.audio.seek(clip.start);
        } else if (this._settings.pauseDuration > 0) {
            this.breakTimer = setTimeout(() => {
                this.breakTimer = undefined;
                this.audio.play();
            }, this._settings.pauseDuration);
            this.audio.pause();
            this.audio.seek(clip.start);
        }
    }

    private audioHref(): string {
        return this.audio.currentLocator.href.split("#")[0];
    }

    private time(): number {
        return (this.media?.currentTime ?? this.audio.currentTime) + BOUNDARY_MARGIN;
    }

    // Whether the audio before the current clip is playing, rather than the clip or the rest of its file.
    private before(): boolean {
        return this.time() < this.mediaOverlays.clips[this.index].start;
    }

    private rangeStart(index: number): number {
        const clips = this.mediaOverlays.clips;
        const range = clips[index].range;
        if (range) while (index > 0 && clips[index - 1].range === range) index--;
        return index;
    }

    // The media element stays the same across audio files.
    private attach(media: HTMLMediaElement) {
        if (this.media === media) return;
        this.detach();
        this.media = media;
        MEDIA_EVENTS.forEach(type => media.addEventListener(type, this.onMediaEvent));
        media.addEventListener("pause", this.onPause);
    }

    private detach() {
        MEDIA_EVENTS.forEach(type => this.media?.removeEventListener(type, this.onMediaEvent));
        this.media?.removeEventListener("pause", this.onPause);
        this.media = undefined;
    }

    // Clips change on the media element's time, with a timer for the next boundary rather than position polling.
    private update() {
        clearTimeout(this.timer);
        this.notifyState();
        const media = this.media;
        // Until an audio file's metadata loads, its time is still the previous file's.
        if (this.stopped || this.loading || !media || media.readyState < HTMLMediaElement.HAVE_METADATA || media.seeking) return;
        const overlays = this.mediaOverlays;
        const clips = overlays.clips;
        if (clips[this.index].audio !== this.audioHref()) return;
        const time = media.currentTime + BOUNDARY_MARGIN;
        let index = this.index;
        // Seeking back in the audio file returns to the clips played on from.
        while (index > 0 && time < clips[index].start && overlays.continuesInto(index - 1)) index--;
        let end = overlays.endOf(index);
        while (end !== undefined && time >= end && overlays.continuesInto(index)) end = overlays.endOf(++index);
        this.index = index;
        if (end !== undefined && time >= end && !overlays.playsToEnd(index)) {
            if (index + 1 >= clips.length) {
                // The end of the audio reading order.
                this.audio.pause();
                this.setClip(undefined);
                return;
            }
            // The next clip is elsewhere: in another audio file, back in this one, or a repeat.
            void this.goTo(index + 1, overlays.startOf(index + 1));
            return;
        }
        const clip = clips[index];
        const inClip = time >= clip.start && (end === undefined || time < end);
        this.setClip(inClip ? clip : undefined);
        if (media.paused) return;
        const boundary = time < clip.start ? clip.start : inClip ? end : undefined;
        if (boundary === undefined) return;
        this.timer = setTimeout(() => this.update(), (boundary - media.currentTime) / media.playbackRate * 1000);
    }

    private setClip(clip: MediaOverlayClip | undefined) {
        if (clip === this.clip) return;
        this.clip = clip;
        if (clip) this.pausesBetweenUtterances(clip);
        this.listeners.textChanged?.(
            clip && this.mediaOverlays.locatorOf(clip),
            clip?.range ? this.mediaOverlays.locatorOf(clip, true) : undefined
        );
    }

    private notifyState() {
        const state = this.state;
        if (state === this.lastState) return;
        this.lastState = state;
        this.listeners.stateChanged?.(state);
    }
}
