import { Layout, Locator } from "@readium/shared";
import { TextLayout, TextLineStarts } from "@readium/navigator-html-injectables";
import { Navigator, VisualNavigatorViewport } from "../Navigator.ts";
import type { EpubSettings } from "../epub/preferences/index.ts";
import type { WebPubSettings } from "../webpub/preferences/index.ts";
import type { DivinaSettings } from "../divina/preferences/index.ts";
import { GO_TIMEOUT } from "./ReadingUnit.ts";

// Subpixel scrolling and rounding of the reported line starts.
export const LAYOUT_TOLERANCE = 1;

export interface ReadingPoint {
    /** Index of the piece among the watched ones. */
    piece: number;
    /** Offset in the piece's text, counting each run of whitespace as one character. */
    offset: number;
}

export type FollowedNavigator = Navigator & {
    readonly viewport?: VisualNavigatorViewport;
    readonly layout?: Layout;
    readonly settings?: Readonly<EpubSettings> | Readonly<WebPubSettings> | Readonly<DivinaSettings>;
    watchTextLayout?(locators: Locator[], cb: (layout: TextLayout) => void): () => void;
    lockNavigation?(locked: boolean): void;
};

/** What the follower asks of the reader whose text it follows. */
export interface ReadingFollowerHost {
    detachable(): boolean;
    keepCentered(): boolean;
    /** Fixed for fixed layouts and Divina, scrolled for navigators without a layout of their own. */
    layout(): Layout;
    /** Whether moving to `href` is held back. */
    holds(href: string): boolean;
    /** Whether a page is being turned here, so text out of view isn't the reader moving away. */
    turning(): boolean;
    /** Where reading is in the watched pieces. */
    readPoint(): ReadingPoint | undefined;
    /** The line to keep centered, or undefined when not centering. */
    centerPoint(): ReadingPoint | undefined;
    /** A locator going to the line or column `point` starts. */
    pointLocator(point: ReadingPoint): Locator | undefined;
    detachedChanged(detached: boolean): void;
}

/**
 * Follows the text being read with the navigator, watching where it's laid out,
 * and tells when the reader moves away from it.
 */
export class ReadingFollower {
    // A move is under way, so layout reports until its acknowledgement show it, not the reader's.
    private following?: ReturnType<typeof setTimeout>;
    // The reader moved away from the text being read, which isn't followed until back in view.
    private _detached = false;
    private navigationLocked = false;
    // The resource the text being read was last shown in, to tell when the reader moves to another.
    private shownHref?: string;
    private unwatchLayout?: () => void;
    private lines: (TextLineStarts | null)[] = [];
    private viewport?: TextLayout["viewport"];
    followedHref?: string;

    constructor(
        private readonly navigator: FollowedNavigator,
        private readonly host: ReadingFollowerHost
    ) {}

    get detached(): boolean {
        return this._detached;
    }

    /** Whether a move made here is under way. */
    get isFollowing(): boolean {
        return this.following !== undefined;
    }

    get watching(): boolean {
        return this.unwatchLayout !== undefined;
    }

    // Whether the navigator is moved to `locator`.
    follow(locator: Locator): boolean {
        if (this.host.holds(locator.href) || this.following !== undefined || this.isDetached()) return false;
        this.followedHref = locator.href;
        const done = () => {
            if (this.following !== timeout) return;
            clearTimeout(timeout);
            this.following = undefined;
        };
        // Expired comms callbacks are dropped, never called.
        const timeout = setTimeout(done, GO_TIMEOUT);
        this.following = timeout;
        this.navigator.go(locator, false, ok => {
            if (ok && this.following === timeout) this.shownHref = locator.href.split("#")[0];
            done();
        });
        return true;
    }

    setDetached(detached: boolean) {
        if (this._detached === detached) return;
        this._detached = detached;
        this.host.detachedChanged(detached);
    }

    attach() {
        this.setDetached(false);
        this.shownHref = undefined;
    }

    // Layout reports stop once the reader moves to another resource, so that is told from the navigator.
    isDetached(): boolean {
        const href = this.navigator.currentLocator.href.split("#")[0];
        if (this.host.detachable() && this.shownHref && this.shownHref !== href && this.host.layout() !== Layout.fixed) this.setDetached(true);
        return this._detached;
    }

    // Tells from a viewport change, not made here, whether the reader moved away from `read`, the text being read, or back to it.
    moved(previous: string[], displayed: string[], read: Locator[]) {
        if (this.host.layout() !== Layout.fixed) {
            this.isDetached();
            return;
        }
        const readingOrder = this.navigator.publication.readingOrder;
        const hrefs = read.map(locator => readingOrder.findWithHref(locator.href.split("#")[0])?.href);
        if (hrefs.length === 0) return;
        if (hrefs.some(href => href && displayed.includes(href))) this.setDetached(false);
        // Unless scrolled, pages still displayed after the change were resized, not turned away from.
        else if (this.navigator.layout === Layout.scrolled || !previous.some(href => displayed.includes(href))) this.setDetached(true);
    }

    // Watches where `locators`, the pieces, are laid out, when the navigator reports it. `laidOut` is called after each report is kept.
    watch(locators: Locator[], laidOut: (layout: TextLayout) => void) {
        this.unwatch();
        if (!this.navigator.watchTextLayout || this.host.layout() === Layout.fixed || locators.length === 0) return;
        this.unwatchLayout = this.navigator.watchTextLayout(locators, layout => {
            this.shownHref = this.navigator.currentLocator.href.split("#")[0];
            this.viewport = layout.viewport;
            if (layout.pieces) this.lines = layout.pieces;
            laidOut(layout);
        });
    }

    unwatch() {
        this.unwatchLayout?.();
        this.unwatchLayout = undefined;
        this.lines = [];
        this.viewport = undefined;
    }

    // Laid out again, the text being read is followed when it moved from where it's followed, or the reader moved away from it.
    realign(layout: TextLayout) {
        const read = this.host.readPoint();
        const hidden = read && this.isHidden(read);
        if (hidden === false) this.setDetached(false);
        const center = this.host.centerPoint();
        const target = center ? (this.isOffCenter(center) ? center : undefined) : (hidden ? read : undefined);
        if (target && layout.pieces) {
            const locator = this.host.pointLocator(target);
            if (locator) this.follow(locator);
        } else if (hidden && this.host.detachable() && this.following === undefined && !this.host.turning()) {
            // Only scrolling reports the viewport alone, and this one isn't a move made here.
            this.setDetached(true);
        }
    }

    // The lines of the piece at `index`, as last laid out.
    linesOf(index: number): TextLineStarts | null | undefined {
        return this.lines[index];
    }

    // Whether `point` is out of view, or undefined when its layout isn't known.
    isHidden(point: ReadingPoint): boolean | undefined {
        const start = this.lineStart(point);
        const viewport = this.visibleViewport();
        if (start === undefined || !viewport) return undefined;
        const { pos, size } = viewport;
        return start < pos - LAYOUT_TOLERANCE || start >= pos + size - LAYOUT_TOLERANCE;
    }

    // The middle line of `pieces` when kept centered, unless their layout is unknown or centering it leaves a line out of view.
    centerPoint(pieces: number[]): ReadingPoint | undefined {
        const viewport = this.visibleViewport();
        if (!viewport || this.middle() === undefined) return undefined;
        const lines = pieces.flatMap(index => {
            const layout = this.lines[index];
            return layout ? layout.starts.map((start, i) => ({ start, point: { piece: index, offset: layout.offsets[i] } })) : [];
        });
        if (lines.length === 0) return undefined;
        const top = lines[0].start;
        const bottom = lines[lines.length - 1].start;
        const middle = (top + bottom) / 2;
        const line = lines.reduce((a, b) => Math.abs(b.start - middle) < Math.abs(a.start - middle) ? b : a);
        // Going to the line scrolls its start to the middle of the frame.
        const pos = viewport.pos + line.start - this.viewport!.pos - this.viewport!.size / 2;
        if (top < pos - LAYOUT_TOLERANCE || bottom >= pos + viewport.size - LAYOUT_TOLERANCE) return undefined;
        return line.point;
    }

    // Whether the line at `point` is out of view, or off the middle while the frame can still scroll toward it.
    isOffCenter(point: ReadingPoint): boolean | undefined {
        const hidden = this.isHidden(point);
        const middle = this.middle();
        if (hidden !== false || middle === undefined) return hidden;
        const start = this.lineStart(point)!;
        // Text off the middle is only centered while the frame can still scroll toward it.
        return (start >= middle && !this.scrolledToEnd()) || (start < middle - 2 * LAYOUT_TOLERANCE && this.viewport!.pos > LAYOUT_TOLERANCE);
    }

    // Scroll padding keeps room for the UI overlaying the top and bottom of the content.
    visibleViewport(): TextLayout["viewport"] | undefined {
        if (!this.viewport || this.host.layout() !== Layout.scrolled) return this.viewport;
        const settings = this.navigator.settings;
        if (!settings || !("scrollPaddingTop" in settings)) return this.viewport;
        const top = settings.scrollPaddingTop ?? 0;
        const bottom = settings.scrollPaddingBottom ?? 0;
        return { pos: this.viewport.pos + top, size: Math.max(0, this.viewport.size - top - bottom) };
    }

    lineStart(point: ReadingPoint): number | undefined {
        const lines = this.lines[point.piece];
        if (!lines || lines.offsets.length === 0) return undefined;
        let i = 0;
        while (i + 1 < lines.offsets.length && lines.offsets[i + 1] <= point.offset) i++;
        return lines.starts[i];
    }

    // The offset in `text` of the character `collapsed` characters in, once whitespace runs are collapsed.
    static rawOffset(text: string, collapsed: number): number {
        let count = 0;
        for (let i = 0; i < text.length; i++) {
            if (/\s/.test(text[i]) && i > 0 && /\s/.test(text[i - 1])) continue;
            if (count === collapsed) return i;
            count++;
        }
        return text.length;
    }

    lockNavigation(locked: boolean) {
        if (locked === this.navigationLocked) return;
        this.navigationLocked = locked;
        this.navigator.lockNavigation?.(locked);
    }

    destroy() {
        clearTimeout(this.following);
        this.following = undefined;
        this.unwatchLayout?.();
        this.unwatchLayout = undefined;
        this.lockNavigation(false);
    }

    private scrolledToEnd(): boolean {
        const href = this.navigator.currentLocator.href.split("#")[0];
        return (this.navigator.viewport?.progressions.get(href)?.end ?? 0) >= 1;
    }

    // The line going to text centers when scrolled, where the text being read is kept when centered.
    private middle(): number | undefined {
        if (!this.viewport || !this.host.keepCentered() || this.host.layout() !== Layout.scrolled) return undefined;
        return this.viewport.pos + this.viewport.size / 2 + LAYOUT_TOLERANCE;
    }
}
