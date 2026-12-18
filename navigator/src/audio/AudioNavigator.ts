import { Link, Locator, LocatorLocations, Publication, Timeline, TimelineItem, getTime as locatorTime, parseNptTime } from "@readium/shared";
import { MediaNavigator, IContentProtectionConfig, IKeyboardPeripheralsConfig, KeyboardPeripheralEventData } from "../Navigator.ts";
import { Configurable } from "../preferences/Configurable.ts";
import { WebAudioEngine, PlaybackState, AudioMseLoaderFactory } from "./engine/index.ts";
import {
    AudioAutoPause,
    AudioPreferences,
    AudioDefaults,
    AudioSettings,
    AudioPreferencesEditor,
    IAudioPreferences,
    IAudioDefaults
} from "./preferences/index.ts";
import { AudioPoolManager } from "./AudioPoolManager.ts";
import { ContextMenuEvent, SuspiciousActivityEvent } from "@readium/navigator-html-injectables";
import { AudioNavigatorProtector } from "./protection/AudioNavigatorProtector.ts";
import { NAVIGATOR_SUSPICIOUS_ACTIVITY_EVENT } from "../protection/NavigatorProtector.ts";
import { KeyboardPeripherals, NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT } from "../peripherals/KeyboardPeripherals.ts";
import { NavigatorMediaSession } from "../helpers/NavigatorMediaSession.ts";

export interface AudioMetadata {
    duration: number;
    textTracks: TextTrackList;
    readyState: number;
    networkState: number;
}

export interface AudioNavigatorListeners {
    trackLoaded: (media: HTMLMediaElement) => void;
    positionChanged: (locator: Locator) => void;
    timelineItemChanged: (item: TimelineItem | undefined) => void;
    error: (error: any, locator: Locator) => void;
    trackEnded: (locator: Locator) => void;
    play: (locator: Locator) => void;
    pause: (locator: Locator) => void;
    metadataLoaded: (metadata: AudioMetadata) => void;
    stalled: (isStalled: boolean) => void;
    seeking: (isSeeking: boolean) => void;
    seekable: (seekable: TimeRanges) => void;
    contentProtection: (type: string, data: SuspiciousActivityEvent) => void;
    peripheral: (data: KeyboardPeripheralEventData) => void;
    contextMenu: (data: ContextMenuEvent) => void;
    remotePlaybackStateChanged: (state: RemotePlaybackState) => void;
}

const defaultListeners = (listeners: Partial<AudioNavigatorListeners>): AudioNavigatorListeners => ({
    trackLoaded: listeners.trackLoaded ?? (() => {}),
    positionChanged: listeners.positionChanged ?? (() => {}),
    timelineItemChanged: listeners.timelineItemChanged ?? (() => {}),
    error: listeners.error ?? (() => {}),
    trackEnded: listeners.trackEnded ?? (() => {}),
    play: listeners.play ?? (() => {}),
    pause: listeners.pause ?? (() => {}),
    metadataLoaded: listeners.metadataLoaded ?? (() => {}),
    stalled: listeners.stalled ?? (() => {}),
    seeking: listeners.seeking ?? (() => {}),
    seekable: listeners.seekable ?? (() => {}),
    contentProtection: listeners.contentProtection ?? (() => {}),
    peripheral: listeners.peripheral ?? (() => {}),
    contextMenu: listeners.contextMenu ?? (() => {}),
    remotePlaybackStateChanged: listeners.remotePlaybackStateChanged ?? (() => {}),
});

export interface IAudioContentProtectionConfig extends IContentProtectionConfig {
    /** Prevents the media element from being cast to remote devices via the Remote Playback API. */
    disableRemotePlayback?: boolean;
}

export type AudioMediaElementSetup = (element: HTMLMediaElement) => void | Promise<void>;

export interface AudioNavigatorConfiguration {
    preferences: IAudioPreferences;
    defaults: IAudioDefaults;
    contentProtection?: IAudioContentProtectionConfig;
    keyboardPeripherals?: IKeyboardPeripheralsConfig;

    /**
     * Called with the persistent playback element before
     * the first src is assigned, so the host can prepare it. Use for MSE/EME
     * setups. When it returns a promise, loading of
     * the initial track (and prefetching of adjacent ones) is deferred until
     * the promise settles; a rejection is forwarded to the error listener and
     * loading proceeds anyway.
     */
    mediaElementSetup?: AudioMediaElementSetup;

    /**
     * When provided, media bytes reach the playback element through Media
     * Source Extensions instead of direct `src` assignment: the engine
     * creates one loader per track via this factory and the loader owns all
     * fetching. Supply one for e.g. EME encrypted audio, since browsers have
     * poor support for encrypted audio directly through `src`. The container
     * handling (WebM, fMP4, …) is the loader implementation's concern.
     */
    mseLoaderFactory?: AudioMseLoaderFactory;
}

/** A track load. Its identity tells whether a newer load replaced it. */
interface TrackLoad {
    /** Whether to play once the track has loaded. */
    play: boolean;
}

export class AudioNavigator extends MediaNavigator implements Configurable<AudioSettings, AudioPreferences> {
    private readonly pub: Publication;
    private positionPollInterval: ReturnType<typeof setInterval> | null = null;
    private listeners: AudioNavigatorListeners;
    private currentLocation!: Locator;

    private _preferences: AudioPreferences;
    private _defaults: AudioDefaults;
    private _settings: AudioSettings;
    private _preferencesEditor: AudioPreferencesEditor | null = null;
    private readonly mediaSession: NavigatorMediaSession;
    private pool: AudioPoolManager;
    private readonly _navigatorProtector: AudioNavigatorProtector | null = null;
    private _currentTimelineItem: TimelineItem | undefined;
    private readonly _keyboardPeripheralsManager: KeyboardPeripherals | null = null;
    private readonly _suspiciousActivityListener: ((event: Event) => void) | null = null;
    private readonly _keyboardPeripheralListener: ((event: Event) => void) | null = null;
    private readonly _contentProtection: IAudioContentProtectionConfig;
    /**
     * The track load in progress, if any; media events are ignored meanwhile. Only the newest
     * load finishes, so an older one that resolves late leaves the navigator alone.
     */
    private _load: TrackLoad | null = null;
    private _hasLoadedInitialTrack: boolean = false;
    private _isStalled: boolean = false;
    private _timelineItemPause: ReturnType<typeof setTimeout> | null = null;
    /** Set by destroy(); stops the deferred initial load from touching a dead instance. */
    private _destroyed: boolean = false;
    private _stalledWatchdog: ReturnType<typeof setInterval> | null = null;
    private _stalledCheckTime: number = 0;

    constructor(publication: Publication, listeners: AudioNavigatorListeners, initialPosition?: Locator, configuration: AudioNavigatorConfiguration = {
        preferences: {},
        defaults: {}
    }) {
        super();
        this.pub = publication;
        this.listeners = defaultListeners(listeners);
        this.mediaSession = new NavigatorMediaSession(publication, {
            play: () => this.play(),
            pause: () => this.pause(),
            previoustrack: () => this.goBackward(false, () => {}),
            nexttrack: () => this.goForward(false, () => {}),
            seekbackward: (details) => this.jump(-(details.seekOffset || 10)),
            seekforward: (details) => this.jump(details.seekOffset || 10),
        }, () => {
            const trackIndex = this.currentTrackIndex();
            return this.pub.readingOrder.items[trackIndex]?.title || `Track ${trackIndex + 1}`;
        });

        this._preferences = new AudioPreferences(configuration.preferences);
        this._defaults = new AudioDefaults(configuration.defaults);
        this._settings = new AudioSettings(this._preferences, this._defaults);

        if (publication.readingOrder.items.length === 0) {
            throw new Error("AudioNavigator: publication has an empty reading order");
        }

        if (initialPosition) {
            this.currentLocation = this.ensureLocatorLocations(initialPosition);
        } else {
            const firstLink = this.pub.readingOrder.items[0];
            this.currentLocation = new Locator({
                href: firstLink.href,
                type: firstLink.type || "audio/mpeg",
                title: firstLink.title,
                locations: new LocatorLocations({
                    position: 1,
                    progression: 0,
                    totalProgression: 0,
                    fragments: ["t=0"]
                })
            });
        }

        const initialHref = this.currentLocation.href.split("#")[0];
        let trackIndex = this.hrefToTrackIndex(initialHref);
        if (trackIndex === -1) {
            // Progression-only locators (e.g. restored from an OPDS progression)
            // Resolve totalProgression against the
            // cumulative track durations instead of failing outright.
            const totalProgression = this.currentLocation.locations?.totalProgression;
            if (totalProgression !== undefined) {
                const resolved = this.locatorFromTotalProgression(totalProgression);
                this.currentLocation = resolved.locator;
                trackIndex = resolved.trackIndex;
            } else {
                throw new Error(`AudioNavigator: initial href "${ initialHref }" not found in reading order`);
            }
        }
        const initialTime = locatorTime(this.currentLocation.locations) || 0;

        const audioEngine = new WebAudioEngine({
            playback: {
                state: {
                    currentTime: initialTime,
                    duration: 0,
                } as PlaybackState,
                playWhenReady: false,
                index: trackIndex
            },
            mseLoaderFactory: configuration.mseLoaderFactory,
        });

        this.pool = new AudioPoolManager(audioEngine, publication, configuration.contentProtection);

        // Initialize content protection
        const contentProtection = configuration.contentProtection || {};
        this._contentProtection = contentProtection;
        const keyboardPeripherals = this.mergeKeyboardPeripherals(
            contentProtection,
            configuration.keyboardPeripherals || []
        );

        if (contentProtection.disableContextMenu ||
            contentProtection.checkAutomation ||
            contentProtection.checkIFrameEmbedding ||
            contentProtection.monitorDevTools ||
            contentProtection.protectPrinting?.disable ||
            contentProtection.disableDragAndDrop ||
            contentProtection.protectCopy) {
            this._navigatorProtector = new AudioNavigatorProtector(contentProtection);
            this._suspiciousActivityListener = (event: Event) => {
                const { type, ...detail } = (event as CustomEvent).detail;
                if (type === "context_menu") {
                    this.listeners.contextMenu(detail as ContextMenuEvent);
                } else {
                    this.listeners.contentProtection(type, detail as SuspiciousActivityEvent);
                }
            };
            window.addEventListener(NAVIGATOR_SUSPICIOUS_ACTIVITY_EVENT, this._suspiciousActivityListener);
        }

        if (keyboardPeripherals.length > 0) {
            this._keyboardPeripheralsManager = new KeyboardPeripherals({ keyboardPeripherals });
            this._keyboardPeripheralListener = (event: Event) => {
                this.listeners.peripheral((event as CustomEvent).detail);
            };
            window.addEventListener(NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT, this._keyboardPeripheralListener);
        }

        this.setupEventListeners();

        const load: TrackLoad = { play: false };
        this._load = load;

        const startInitialLoad = () => this.startInitialLoad(trackIndex, initialTime, load);
        if (configuration.mediaElementSetup) {
            // Defer the initial load until the host has prepared the element
            // (e.g. attached MediaKeys for EME) so no media data is fetched or
            // decoded before protection is in place.
            if (this._destroyed) return;
            Promise.resolve()
                .then(() => configuration.mediaElementSetup!(this.pool.audioEngine.getMediaElement()))
                .catch((error) => { this.listeners.error(error, this.currentLocator); })
                .then(startInitialLoad);
        } else {
            startInitialLoad();
        }
    }

    /** Sets the initial track on the primary element and seeks to the starting position. */
    private startInitialLoad(trackIndex: number, initialTime: number, load: TrackLoad): void {
        // The navigator may have been destroyed while an async
        // mediaElementSetup was pending (React StrictMode does this in dev) —
        // don't start loading media on the orphaned element.
        if (this._destroyed) return;

        this.pool.setCurrentAudio(trackIndex, "forward");

        // applyPreferences() must come after setCurrentAudio() so that the src
        // is already set on the media element when setPlaybackRate() tries to
        // activate the Web Audio graph for the preservePitch polyfill path.
        this.applyPreferences();

        // Load and seek to initial position, then notify consumer. A go() before this
        // finishes replaces the load; it then neither seeks nor plays.
        this.waitForLoadedAndSeeked(initialTime, load)
            .then(() => {
                if (!this._destroyed) this._setupRemotePlayback();
                this.finishLoad(load, { trackLoaded: true });
            })
            .catch(() => {
                // Error already forwarded via the error event listener.
                this.failLoad(load);
            });
    }

    /**
     * Completes `load` if it is still current: notifies listeners while `_load` stays active so
     * a listener's `pause()` or `go()` updates or replaces it, then starts playback if `load.play`
     * is still set.
     */
    private finishLoad(load: TrackLoad, options: { trackLoaded: boolean; mediaSession?: boolean }): boolean {
        if (load !== this._load) return false;

        if (options.trackLoaded || !this._hasLoadedInitialTrack) {
            this._hasLoadedInitialTrack = true;
            this.listeners.trackLoaded(this.pool.audioEngine.getMediaElement());
            if (load !== this._load) return false;
        }

        this._notifyTimelineChange(this.currentLocator);
        if (load !== this._load) return false;

        this.listeners.positionChanged(this.currentLocator);
        if (load !== this._load) return false;

        if (options.mediaSession) this.mediaSession.update();

        this._load = null;
        if (load.play) this.play();
        return true;
    }

    /** Ends a load that failed. A play that was pending is reported as a pause. */
    private failLoad(load: TrackLoad): void {
        if (this._load !== load) return;
        this._load = null;
        if (load.play) this.listeners.pause(this.currentLocator);
    }

    get settings(): AudioSettings {
        return this._settings;
    }

    get preferencesEditor(): AudioPreferencesEditor {
        if (this._preferencesEditor === null) {
            this._preferencesEditor = new AudioPreferencesEditor(this._preferences, this.settings);
        }
        return this._preferencesEditor;
    }

    async submitPreferences(preferences: AudioPreferences) {
        this._preferences = this._preferences.merging(preferences) as AudioPreferences;
        this.applyPreferences();
    }

    private applyPreferences(): void {
        this._settings = new AudioSettings(this._preferences, this._defaults);

        if (this._preferencesEditor !== null) {
            this._preferencesEditor = new AudioPreferencesEditor(this._preferences, this.settings);
        }

        this.pool.audioEngine.setVolume(this._settings.volume);
        this.pool.audioEngine.setPlaybackRate(this._settings.playbackRate, this._settings.preservePitch);

        if (this.positionPollInterval !== null) {
            this.startPositionPolling();
            this.scheduleTimelineItemPause();
        }

        this.mediaSession.enable(this._settings.enableMediaSession);
    }

    get publication(): Publication {
        return this.pub;
    }

    get timeline(): Timeline {
        return this.pub.timeline;
    }

    private _notifyTimelineChange(locator: Locator): void {
        const item = this.pub.timeline.locate(locator);
        if (item !== this._currentTimelineItem) {
            this._currentTimelineItem = item;
            this.listeners.timelineItemChanged(item);
            this.mediaSession.update();
        }
    }

    private ensureLocatorLocations(locator: Locator): Locator {
        return new Locator({
            ...locator,
            locations: locator.locations instanceof LocatorLocations
                ? locator.locations
                : locator.locations
                    ? new LocatorLocations(locator.locations)
                    : undefined
        });
    }

    /** Resolves a bare href (no fragment) to its index in the reading order. Returns -1 if not found. */
    private hrefToTrackIndex(href: string): number {
        const bare = href.split("#")[0];
        return this.pub.readingOrder.items.findIndex(item => item.href === bare);
    }

    /** Current track index derived from the current location's href. */
    private currentTrackIndex(): number {
        return this.hrefToTrackIndex(this.currentLocation.href);
    }

    /**
     * Builds a locator for an overall publication progression (0–1) by walking
     * the cumulative track durations. Falls back to the start of the first
     * track when the reading order carries no duration metadata.
     */
    private locatorFromTotalProgression(totalProgression: number): { locator: Locator, trackIndex: number } {
        const items = this.pub.readingOrder.items;
        const durations = items.map(link => link.duration ?? 0);
        const totalDuration = durations.reduce((sum, d) => sum + d, 0);

        let trackIndex = 0;
        let time = 0;
        if (totalDuration > 0) {
            let remaining = Math.min(Math.max(totalProgression, 0), 1) * totalDuration;
            for (let i = 0; i < durations.length; i++) {
                trackIndex = i;
                if (remaining <= durations[i] || i === durations.length - 1) {
                    time = remaining;
                    break;
                }
                remaining -= durations[i];
            }
        }

        const link = items[trackIndex];
        return {
            trackIndex,
            locator: new Locator({
                href: link.href,
                type: link.type || "", // Should have a mimetype
                title: link.title,
                locations: new LocatorLocations({
                    position: trackIndex + 1,
                    progression: durations[trackIndex] > 0 ? time / durations[trackIndex] : 0,
                    totalProgression: Math.min(Math.max(totalProgression, 0), 1),
                    fragments: [`t=${ time }`]
                })
            })
        };
    }

    get currentLocator(): Locator {
        return this.currentLocation;
    }

    /** While a track loads, whether it will play once loaded. */
    get isPlaying(): boolean {
        return this._load ? this._load.play : this.pool.audioEngine.isPlaying();
    }

    get isPaused(): boolean {
        // A pending play isn't paused, even if pause() was called earlier during the same load.
        return this._load?.play ? false : this.pool.audioEngine.isPaused();
    }

    get duration(): number {
        return this.pool.audioEngine.duration();
    }

    get currentTime(): number {
        return this.pool.audioEngine.currentTime();
    }

    private createLocator(trackIndex: number, timestamp: number): Locator {
        const link = this.pub.readingOrder.items[trackIndex];
        if (!link) throw new Error(`Invalid track index: ${trackIndex}`);

        const duration = this.pool.audioEngine.duration();
        return new Locator({
            href: link.href,
            type: link.type || "audio/mpeg",
            title: link.title,
            locations: new LocatorLocations({
                progression: duration > 0 ? timestamp / duration : 0,
                position: trackIndex + 1,
                fragments: [`t=${timestamp}`]
            })
        });
    }

    /**
     * Waits for the current audio to be ready to play, then seeks to seekTime
     * unless the audio is already there or cannot be sought.
     * Rejects if an error event fires while loading or seeking.
     * Skips the seek if a newer load has replaced `load`.
     */
    private waitForLoadedAndSeeked(seekTime: number, load: TrackLoad): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const cleanup = () => {
                this.pool.audioEngine.off("canplaythrough", onReady);
                this.pool.audioEngine.off("seeked", done);
                this.pool.audioEngine.off("error", onError);
            };
            const done = () => { cleanup(); resolve(); };
            const onError = (err: any) => { cleanup(); reject(err); };

            const proceed = () => {
                const duration = this.duration;
                // seek() is a no-op without a finite duration (e.g. live or unfinalized MSE streams)
                // and clamps to [0, duration]; skip any no-op seek so we don't stall waiting for seeked.
                const target = Math.max(0, Math.min(seekTime, duration));
                if (load !== this._load || target === this.currentTime) {
                    done();
                    return;
                }
                if (!isFinite(duration)) {
                    // The element stays where it is, so report that instead of the requested time.
                    const currentTime = this.currentTime;
                    if (seekTime !== currentTime) {
                        this.currentLocation = this.currentLocation.copyWithLocations(new LocatorLocations({
                            position: this.currentTrackIndex() + 1,
                            progression: duration > 0 ? currentTime / duration : 0,
                            fragments: [`t=${currentTime}`]
                        }));
                    }
                    done();
                    return;
                }
                this.pool.audioEngine.on("seeked", done);
                this.seek(target);
            };

            const onReady = () => {
                this.pool.audioEngine.off("canplaythrough", onReady);
                proceed();
            };

            this.pool.audioEngine.on("error", onError);

            if (this.pool.audioEngine.isLoaded()) {
                proceed();
                return;
            }
            this.pool.audioEngine.on("canplaythrough", onReady);
        });
    }

    private setupEventListeners(): void {
        this.pool.audioEngine.on("error", (error: any) => {
            this.listeners.error(error, this.currentLocator);
        });

        this.pool.audioEngine.on("ended", async () => {
            this.stopPositionPolling();
            this.clearTimelineItemPause();
            this.currentLocation = this.currentLocation.copyWithLocations(new LocatorLocations({
                position: this.currentTrackIndex() + 1,
                progression: 1,
                fragments: [`t=${this.duration}`]
            }));
            if (!this.canGoForward) {
                this.listeners.trackEnded(this.currentLocator);
                // Set final progress in audiobook
                this.listeners.positionChanged(this.currentLocator);
                return;
            }
            // The load of the next track starts here, so the trackEnded listener can stop it from
            // playing with pause() or by changing autoPause or autoPlay, or replace it with go().
            const wasAutoPlay = this.playsOnAtTrackEnd();
            const load: TrackLoad = { play: wasAutoPlay };
            this._load = load;
            try {
                this.listeners.trackEnded(this.currentLocator);
            } catch (error) {
                if (this._load === load) {
                    this._load = null;
                    if (load.play || !wasAutoPlay) this.listeners.pause(this.currentLocator);
                }
                throw error;
            }
            if (this._destroyed) return;
            const autoPlay = this.playsOnAtTrackEnd();
            if (wasAutoPlay && !autoPlay) {
                // The listener made playback stop at track ends; stop whichever load is current.
                this.pause();
            } else if (!wasAutoPlay && autoPlay && this._load) {
                // The listener made playback go on at track ends; play whichever load is current.
                this._load.play = true;
            } else if (!wasAutoPlay && !this._load?.play) {
                // Playback stops here as it stops at track ends (unless the listener called play()).
                this.listeners.pause(this.currentLocator);
            }
            if (this._load !== load) return; // The listener navigated elsewhere.
            await this.loadTrack(this.createLocator(this.currentTrackIndex() + 1, 0), load);
        });

        this.pool.audioEngine.on("play", () => {
            if (this._load || this.pool.audioEngine.getMediaElement().paused) return;
            this.startPositionPolling();
            this.scheduleTimelineItemPause();
            this.listeners.play(this.currentLocator);
        });

        this.pool.audioEngine.on("playing", () => {
            if (this._load) return;
            this._setStalled(false);
        });

        this.pool.audioEngine.on("pause", () => {
            const mediaElement = this.pool.audioEngine.getMediaElement();
            if (this._load || !mediaElement.paused) return;
            // The element pauses itself just before a track ends. When a next track follows, the
            // ended handler reports a pause if playback stops there.
            if (mediaElement.ended && this.canGoForward) return;
            this.stopPositionPolling();
            this.clearTimelineItemPause();
            this.listeners.pause(this.currentLocator);
        });

        this.pool.audioEngine.on("seeked", () => {
            if (this._load) return;
            this.listeners.seeking(false);
            const currentTime = this.currentTime;
            const duration = this.duration;
            const progression = duration > 0 ? currentTime / duration : 0;
            this.currentLocation = this.currentLocation.copyWithLocations(new LocatorLocations({
                position: this.currentTrackIndex() + 1,
                progression,
                fragments: [`t=${currentTime}`]
            }));
            // Always notify on seeked — don't defer to polling — so that a skip
            // crossing a timeline item boundary fires timelineItemChanged immediately
            // regardless of play state. _notifyTimelineChange deduplicates internally.
            this._notifyTimelineChange(this.currentLocation);
            this.listeners.positionChanged(this.currentLocation);
            if (this.positionPollInterval !== null) this.scheduleTimelineItemPause();
        });

        this.pool.audioEngine.on("seeking", () => { if (!this._load) this.listeners.seeking(true); });
        this.pool.audioEngine.on("waiting", () => { if (!this._load) this.listeners.seeking(true); });
        this.pool.audioEngine.on("stalled", () => { if (!this._load) this._setStalled(true); });
        this.pool.audioEngine.on("canplaythrough", () => { if (!this._load) this._setStalled(false); });
        this.pool.audioEngine.on("progress", (seekable: TimeRanges) => { if (!this._load) this.listeners.seekable(seekable); });

        this.pool.audioEngine.on("loadedmetadata", () => {
            const mediaElement = this.pool.audioEngine.getMediaElement();
            const metadata: AudioMetadata = {
                duration: this.pool.audioEngine.duration(),
                textTracks: mediaElement.textTracks,
                readyState: mediaElement.readyState,
                networkState: mediaElement.networkState
            };
            this.listeners.metadataLoaded(metadata);
        });
    }

    private _setStalled(isStalled: boolean): void {
        if (this._isStalled === isStalled) return;
        this._isStalled = isStalled;
        this.listeners.stalled(isStalled);
        if (isStalled) {
            this._stalledCheckTime = this.currentTime;
            this._startStalledWatchdog();
        } else {
            this._stopStalledWatchdog();
        }
    }

    private _startStalledWatchdog(): void {
        this._stalledWatchdog = setInterval(() => {
            if (!this.isPlaying) {
                this._setStalled(false);
                return;
            }
            const t = this.currentTime;
            if (t !== this._stalledCheckTime) {
                this._setStalled(false);
            }
            this._stalledCheckTime = t;
        }, 500);
    }

    private _stopStalledWatchdog(): void {
        if (this._stalledWatchdog !== null) {
            clearInterval(this._stalledWatchdog);
            this._stalledWatchdog = null;
        }
    }

    private startPositionPolling(): void {
        this.stopPositionPolling();
        this.positionPollInterval = setInterval(() => {
            const currentTime = this.currentTime;
            const duration = this.duration;
            const progression = duration > 0 ? currentTime / duration : 0;
            this.currentLocation = this.currentLocation.copyWithLocations(new LocatorLocations({
                position: this.currentTrackIndex() + 1,
                progression,
                fragments: [`t=${currentTime}`]
            }));
            this._notifyTimelineChange(this.currentLocation);
            this.listeners.positionChanged(this.currentLocation);
        }, this._settings.pollInterval);
    }

    private stopPositionPolling(): void {
        if (this.positionPollInterval !== null) {
            clearInterval(this.positionPollInterval);
            this.positionPollInterval = null;
        }
    }

    /** Whether playback goes on into the next track when one ends. */
    private playsOnAtTrackEnd(): boolean {
        return this._settings.autoPause === AudioAutoPause.none && this._settings.autoPlay;
    }

    /**
     * While playing with `autoPause` set to `timelineItem`, pauses at the start of the next
     * timeline item in this track, and goes there, as polling would only report it later.
     */
    private scheduleTimelineItemPause(): void {
        this.clearTimelineItemPause();
        if (this._settings.autoPause !== AudioAutoPause.timelineItem) return;
        const start = this.nextTimelineItemStart();
        if (start === undefined) return;
        const delay = (start - this.currentTime) / this._settings.playbackRate * 1000;
        this._timelineItemPause = setTimeout(() => {
            this._timelineItemPause = null;
            // Timers drift from the media clock, e.g. while it stalls.
            if (this.currentTime < start) return this.scheduleTimelineItemPause();
            this.pause();
            this.seek(start);
        }, Math.max(0, delay));
    }

    /** The earliest start, after the current time, of a timeline item in this track: where `locate()` reaches another item. */
    private nextTimelineItemStart(): number | undefined {
        const href = this.currentLocation.href.split("#")[0];
        const time = this.currentTime;
        let next: number | undefined;
        const visit = (items: TimelineItem[]) => {
            for (const item of items) {
                const start = this.timelineItemStart(item, href);
                if (start !== undefined && start > time && (next === undefined || start < next)) next = start;
                if (item.children) visit(item.children);
            }
        };
        visit(this.pub.timeline.items);
        return next;
    }

    // A reference without a resource, e.g. "#t=60" in a single-track publication, is in the current track.
    private timelineItemStart(item: TimelineItem, href: string): number | undefined {
        for (const reference of item.references) {
            const hashIndex = reference.indexOf("#");
            const referenceHref = hashIndex >= 0 ? reference.slice(0, hashIndex) : reference;
            if ((referenceHref || href) !== href) continue;
            const fragment = hashIndex >= 0 ? reference.slice(hashIndex + 1) : undefined;
            if (!fragment) return 0;
            const match = fragment.match(/(?:^|&)t=([^&]+)/);
            return match ? parseNptTime(match[1]) : undefined;
        }
        return undefined;
    }

    private clearTimelineItemPause(): void {
        if (this._timelineItemPause !== null) {
            clearTimeout(this._timelineItemPause);
            this._timelineItemPause = null;
        }
    }

    async go(locator: Locator, _animated: boolean, cb: (ok: boolean) => void): Promise<void> {
        // A play() or pause() during a load that this one replaces carries over.
        cb(await this.loadTrack(locator, { play: this.isPlaying }));
    }

    /**
     * Loads the track at `locator` and plays it afterwards if `load.play` is still set. Returns
     * false if the load failed or a newer one replaced it.
     */
    private async loadTrack(locator: Locator, load: TrackLoad): Promise<boolean> {
        try {
            locator = this.ensureLocatorLocations(locator);
            const href = locator.href.split("#")[0];
            const trackIndex = this.hrefToTrackIndex(href);
            const startTime = locatorTime(locator.locations) || 0;

            if (trackIndex === -1) return false;

            const previousTrackIndex = this.currentTrackIndex();
            const direction: "forward" | "backward" = trackIndex >= previousTrackIndex ? "forward" : "backward";

            this._load = load;
            this.stopPositionPolling();
            this.clearTimelineItemPause();
            this.pool.setCurrentAudio(trackIndex, direction);
            this.currentLocation = locator.copyWithLocations(locator.locations);

            await this.waitForLoadedAndSeeked(startTime, load);
            return this.finishLoad(load, { trackLoaded: trackIndex !== previousTrackIndex, mediaSession: true });
        } catch (error) {
            this.failLoad(load);
            console.error("Failed to go to locator:", error);
            return false;
        }
    }

    async goLink(link: Link, _animated: boolean, cb: (ok: boolean) => void): Promise<void> {
        const trackIndex = this.hrefToTrackIndex(link.href);
        if (trackIndex === -1) {
            cb(false);
            return;
        }
        const startTime = locatorTime(link.locator.locations) ?? 0;
        const locator = this.createLocator(trackIndex, startTime);
        await this.go(locator, _animated, cb);
    }

    async goForward(_animated: boolean, cb: (ok: boolean) => void): Promise<void> {
        if (!this.canGoForward) { cb(false); return; }
        await this.nextTrack();
        cb(true);
    }

    async goBackward(_animated: boolean, cb: (ok: boolean) => void): Promise<void> {
        if (!this.canGoBackward) { cb(false); return; }
        await this.previousTrack();
        cb(true);
    }

    play(): void {
        if (this._destroyed) return;
        // Playback starts once the track has loaded; play events are ignored until then, so
        // report the pending play here.
        if (this._load) {
            if (!this._load.play) {
                this._load.play = true;
                this.listeners.play(this.currentLocator);
            }
            // Unlock the media element inside the user gesture so Safari allows the
            // deferred play() after slow loads, and iOS Safari starts fetching.
            this.pool.audioEngine.unlock();
            return;
        }
        this.pool.audioEngine.play();
    }

    pause(): void {
        // Pause events are ignored while a track loads, so report the cancelled play here.
        if (this._load?.play) {
            this._load.play = false;
            this.listeners.pause(this.currentLocator);
        }
        this.pool.audioEngine.pause();
    }

    stop(): void {
        this.pause();
        this.pool.audioEngine.stop();
    }

    private async nextTrack(): Promise<void> {
        if (!this.canGoForward) return;
        const locator = this.createLocator(this.currentTrackIndex() + 1, 0);
        await this.go(locator, false, () => {});
    }

    private async previousTrack(): Promise<void> {
        if (!this.canGoBackward) return;
        const locator = this.createLocator(this.currentTrackIndex() - 1, 0);
        await this.go(locator, false, () => {});
    }

    seek(time: number): void {
        this.pool.audioEngine.skip(time - this.currentTime);
    }

    jump(seconds: number): void {
        this.pool.audioEngine.skip(seconds);
    }

    skipForward(): void {
        this.pool.audioEngine.skip(this._settings.skipForwardInterval);
    }

    skipBackward(): void {
        this.pool.audioEngine.skip(-this._settings.skipBackwardInterval);
    }

    get isTrackStart(): boolean {
        return this.currentTrackIndex() === 0
            && (locatorTime(this.currentLocation.locations) || 0) === 0;
    }

    get isTrackEnd(): boolean {
        const trackIndex = this.currentTrackIndex();
        if (trackIndex !== this.pub.readingOrder.items.length - 1) return false;
        const progression = this.currentLocation.locations?.progression;
        if (progression !== undefined) return progression >= 1;
        const link = this.pub.readingOrder.items[trackIndex];
        const duration = this.duration || link?.duration || 0;
        return duration > 0 && (locatorTime(this.currentLocation.locations) ?? 0) >= duration;
    }

    get canGoBackward(): boolean {
        return this.currentTrackIndex() > 0;
    }

    get canGoForward(): boolean {
        return this.currentTrackIndex() < this.pub.readingOrder.items.length - 1;
    }

    /**
     * The RemotePlayback object for the primary media element.
     * Because the element is never swapped, this reference is stable for the
     * lifetime of the navigator — host apps can store it and call `.prompt()`,
     * `.watchAvailability()`, etc. directly.
     */
    get remotePlayback(): RemotePlayback | undefined {
        const el = this.pool.audioEngine.getMediaElement();
        return "remote" in el ? el.remote : undefined;
    }

    /** Wires up the optional remotePlaybackStateChanged listener. Called once after initial load. */
    private _setupRemotePlayback(): void {
        if (this._contentProtection.disableRemotePlayback) {
            return;
        }
        const remote = this.remotePlayback;
        if (!remote) return;
        remote.onconnecting = () => this.listeners.remotePlaybackStateChanged("connecting");
        remote.onconnect    = () => this.listeners.remotePlaybackStateChanged("connected");
        remote.ondisconnect = () => this.listeners.remotePlaybackStateChanged("disconnected");
    }

    destroy(): void {
        this._destroyed = true;
        this._load = null;
        this.stopPositionPolling();
        this.clearTimelineItemPause();
        this._stopStalledWatchdog();
        this.mediaSession.enable(false);
        if (this._suspiciousActivityListener) {
            window.removeEventListener(NAVIGATOR_SUSPICIOUS_ACTIVITY_EVENT, this._suspiciousActivityListener);
        }
        if (this._keyboardPeripheralListener) {
            window.removeEventListener(NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT, this._keyboardPeripheralListener);
        }
        this._navigatorProtector?.destroy();
        this._keyboardPeripheralsManager?.destroy();
        this.pool.destroy();
    }
}
