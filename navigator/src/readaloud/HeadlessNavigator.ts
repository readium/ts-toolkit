import { Link, Locator, Publication, Timeline, TimelineItem } from "@readium/shared";
import { Navigator } from "../Navigator.ts";

export interface HeadlessNavigatorListeners {
    positionChanged: (locator: Locator) => void;
    timelineItemChanged: (item: TimelineItem | undefined) => void;
}

const defaultListeners = (listeners: Partial<HeadlessNavigatorListeners>): HeadlessNavigatorListeners => ({
    positionChanged: listeners.positionChanged ?? (() => {}),
    timelineItemChanged: listeners.timelineItemChanged ?? (() => {}),
});

/**
 * Navigates a publication without displaying it, for `ReadAloudNavigator` to read it aloud without a reader.
 * Going to a locator only moves the current position there.
 */
export class HeadlessNavigator extends Navigator {
    private readonly listeners: HeadlessNavigatorListeners;
    private locator: Locator;
    private timelineItem?: TimelineItem;

    constructor(private readonly pub: Publication, listeners: HeadlessNavigatorListeners, initialPosition?: Locator) {
        super();
        this.listeners = defaultListeners(listeners);
        this.locator = initialPosition ?? pub.readingOrder.items[0].locator;
    }

    /** Reports the initial position, as the other navigators do once loaded. */
    async load(): Promise<void> {
        this.notify();
    }

    get publication(): Publication {
        return this.pub;
    }

    get currentLocator(): Locator {
        return this.locator;
    }

    get timeline(): Timeline {
        return this.pub.timeline;
    }

    go(locator: Locator, _animated: boolean, cb: (ok: boolean) => void): void {
        this.locator = locator;
        this.notify();
        cb(true);
    }

    goLink(link: Link, animated: boolean, cb: (ok: boolean) => void): void {
        this.go(link.locator, animated, cb);
    }

    // Without pages, there's nothing to turn.
    goForward(_animated: boolean, cb: (ok: boolean) => void): void {
        cb(false);
    }

    goBackward(_animated: boolean, cb: (ok: boolean) => void): void {
        cb(false);
    }

    destroy(): void {}

    private notify() {
        this.listeners.positionChanged(this.locator);
        const item = this.pub.timeline.locate(this.locator);
        if (item === this.timelineItem) return;
        this.timelineItem = item;
        this.listeners.timelineItemChanged(item);
    }
}
