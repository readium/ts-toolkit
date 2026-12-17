import { Link, Locator, Publication, Timeline, TimelineItem } from "@readium/shared";
import { IKeyboardPeripheralsConfig, KeyboardPeripheralEventData, Navigator } from "../Navigator.ts";
import { KeyboardPeripherals, NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT } from "../peripherals/KeyboardPeripherals.ts";

export interface HeadlessNavigatorListeners {
    positionChanged: (locator: Locator) => void;
    timelineItemChanged: (item: TimelineItem | undefined) => void;
    peripheral: (data: KeyboardPeripheralEventData) => void;
}

export interface HeadlessNavigatorConfiguration {
    keyboardPeripherals?: IKeyboardPeripheralsConfig;
}

const defaultListeners = (listeners: Partial<HeadlessNavigatorListeners>): HeadlessNavigatorListeners => ({
    positionChanged: listeners.positionChanged ?? (() => {}),
    timelineItemChanged: listeners.timelineItemChanged ?? (() => {}),
    peripheral: listeners.peripheral ?? (() => {}),
});

/**
 * Navigates a publication without displaying it, for `ReadAloudNavigator` to read it aloud without a reader.
 * Going to a locator only moves the current position there.
 */
export class HeadlessNavigator extends Navigator {
    private readonly listeners: HeadlessNavigatorListeners;
    private locator: Locator;
    private timelineItem?: TimelineItem;
    private readonly keyboardPeripheralsManager: KeyboardPeripherals | null = null;
    private readonly keyboardPeripheralListener: ((event: Event) => void) | null = null;

    constructor(private readonly pub: Publication, listeners: Partial<HeadlessNavigatorListeners>, initialPosition?: Locator, configuration: HeadlessNavigatorConfiguration = {}) {
        super();
        this.listeners = defaultListeners(listeners);
        this.locator = initialPosition ?? pub.readingOrder.items[0].locator;
        // As the audio navigator, with no publication on screen to listen to keys.
        const keyboardPeripherals = this.mergeKeyboardPeripherals({}, configuration.keyboardPeripherals);
        if (keyboardPeripherals.length > 0) {
            this.keyboardPeripheralsManager = new KeyboardPeripherals({ keyboardPeripherals });
            this.keyboardPeripheralListener = (event: Event) => {
                this.listeners.peripheral((event as CustomEvent).detail);
            };
            window.addEventListener(NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT, this.keyboardPeripheralListener);
        }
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

    destroy(): void {
        if (this.keyboardPeripheralListener) {
            window.removeEventListener(NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT, this.keyboardPeripheralListener);
        }
        this.keyboardPeripheralsManager?.destroy();
    }

    private notify() {
        this.listeners.positionChanged(this.locator);
        const item = this.pub.timeline.locate(this.locator);
        if (item === this.timelineItem) return;
        this.timelineItem = item;
        this.listeners.timelineItemChanged(item);
    }
}
