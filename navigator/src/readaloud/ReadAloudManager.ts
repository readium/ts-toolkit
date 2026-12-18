import { Layout, Locator } from "@readium/shared";
import { FrameClickEvent, PointedPieceRule, TextLayout } from "@readium/navigator-html-injectables";
import { Navigator, VisualNavigatorViewport } from "../Navigator.ts";
import { DecorableNavigator } from "../decorations/index.ts";
import { ClassNamedNavigator } from "../classnames/index.ts";
import type { EpubSettings } from "../epub/preferences/index.ts";
import type { WebPubSettings } from "../webpub/preferences/index.ts";
import type { DivinaSettings } from "../divina/preferences/index.ts";
import type { ReadAloudListeners, ReadAloudState } from "./ReadAloudNavigator.ts";
import { ReadingFollower, ReadingPoint } from "./ReadingFollower.ts";
import { ReadingTurns } from "./ReadingTurns.ts";
import { ReadAloudPreferences, ReadAloudSettings } from "./preferences/index.ts";

/** The navigator displaying what is read aloud. */
export type ReadAloudTarget = Navigator & Partial<DecorableNavigator> & Partial<ClassNamedNavigator> & {
    readonly viewport?: VisualNavigatorViewport;
    readonly layout?: Layout;
    readonly settings?: Readonly<EpubSettings> | Readonly<WebPubSettings> | Readonly<DivinaSettings>;
    watchTextLayout?(locators: Locator[], cb: (layout: TextLayout) => void): () => void;
    watchViewport?(cb: (viewport: VisualNavigatorViewport) => void): () => void;
    findPointedPiece?(event: FrameClickEvent, pieces: Locator[], rules?: PointedPieceRule[], current?: Locator): Promise<Locator | undefined>;
    lockNavigation?(locked: boolean): void;
};

/** What a manager asks of `ReadAloudNavigator`, which highlights and follows what it reads. */
export interface ReadAloudManagerHost {
    readonly navigator: ReadAloudTarget;
    readonly listeners: ReadAloudListeners;
    readonly follower: ReadingFollower;
    readonly turns: ReadingTurns;
    settings(): ReadAloudSettings;
    /** Fixed for fixed layouts and Divina, scrolled for navigators without a layout of their own. */
    layout(): Layout;
    /** The reading order hrefs the navigator displays. */
    displayed(): string[];
    /** Highlights the text being read, and the word in it. */
    highlight(text: Locator[], word: Locator | undefined): void;
    /** The manager's settings changed, e.g. once speech picked voices. */
    settingsChanged(): void;
    stateChanged(): void;
}

/** Reads aloud for `ReadAloudNavigator`, with speech or media overlays. */
export interface ReadAloudManager {
    readonly state: ReadAloudState;
    /** Whether reading waits for something to load, or for a pause to end before resuming. */
    readonly loading: boolean;
    /** Whether reading stays paused once loaded. */
    readonly loadPaused: boolean;
    /** The RemotePlayback object of the media element reading, if any. */
    readonly remotePlayback?: RemotePlayback;
    play(from?: Locator): Promise<void>;
    go(to: Locator): Promise<boolean>;
    readFromPointer(event: FrameClickEvent, rules: PointedPieceRule[]): Promise<boolean>;
    pause(): void;
    stop(): void;
    next(): Promise<boolean>;
    previous(): Promise<boolean>;
    reattach(): boolean;
    /** The text being read. */
    textLocator(): Locator | undefined;
    submitPreferences(preferences: ReadAloudPreferences): Promise<void>;
    viewportChanged(previous: string[], displayed: string[]): void;
    notifyState(): void;
    destroy(): Promise<void>;
    /** Whether following the text to `href` is held back. */
    holds(href: string): boolean;
    /** Whether a page is being turned to tell whether the next text is on it. */
    isTurning(): boolean;
    /** Where reading is in the watched pieces. */
    readPoint(): ReadingPoint | undefined;
    /** The line to keep centered, or undefined when not centering. */
    centerPoint(): ReadingPoint | undefined;
    /** A locator going to the line or column `point` starts. */
    pointLocator(point: ReadingPoint): Locator | undefined;
}
