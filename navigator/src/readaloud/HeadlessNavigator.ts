import { Link, Locator, Publication, Timeline } from "@readium/shared";
import { Navigator } from "../Navigator.ts";

/**
 * Navigates a publication without displaying it, for `ReadAloudNavigator` to read it aloud without a reader.
 * Going to a locator only moves the current position there.
 */
export class HeadlessNavigator extends Navigator {
    private locator: Locator;

    constructor(private readonly pub: Publication, initialPosition?: Locator) {
        super();
        this.locator = initialPosition ?? pub.readingOrder.items[0].locator;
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
}
