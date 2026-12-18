import { Layout, Locator, TimelineItem } from "@readium/shared";
import { Navigator, VisualNavigatorViewport } from "../Navigator.ts";
import { ReadAloudAutoPause } from "./preferences/index.ts";
import { GO_TIMEOUT } from "./ReadingUnit.ts";

export type TurnedNavigator = Navigator & {
    readonly viewport?: VisualNavigatorViewport;
    readonly layout?: Layout;
};

/** What the turns ask of `ReadAloudNavigator`. */
export interface ReadingTurnsHost {
    autoPause(): ReadAloudAutoPause;
    /** Fixed for fixed layouts and Divina, scrolled for navigators without a layout of their own. */
    layout(): Layout;
    /** The timeline item text at `locator` is in, undefined while that isn't known yet. */
    timelineItemOf(locator: Locator): TimelineItem | undefined;
}

/**
 * How a viewport change relates to the page awaited:
 * - `through`: turning through pages with nothing to read up to it;
 * - `onto`: turning on to it from the pages just before or just after;
 * - `elsewhere`: displaying it some other way, e.g. resizing or jumping.
 */
export type ReadingTurn = "through" | "onto" | "elsewhere";

/** Pauses reading at pages, spreads, resources and timeline items, and tells when the reader turns to the page reading waits for. */
export class ReadingTurns {
    constructor(
        private readonly navigator: TurnedNavigator,
        private readonly host: ReadingTurnsHost
    ) {}

    pausesAtPages(): boolean {
        const autoPause = this.host.autoPause();
        switch (this.host.layout()) {
            case Layout.fixed: return autoPause === ReadAloudAutoPause.page || autoPause === ReadAloudAutoPause.spread;
            case Layout.reflowable: return autoPause === ReadAloudAutoPause.page;
            default: return false;
        }
    }

    // Auto-pausing never turns a fixed-layout page, so the reader turns to `href` when it isn't displayed.
    awaitsTurn(href: string): boolean {
        return this.host.autoPause() !== ReadAloudAutoPause.none && this.host.layout() === Layout.fixed &&
            this.navigator.layout !== Layout.scrolled && !(this.navigator.viewport?.readingOrder ?? []).includes(href);
    }

    // `timelineItem` too, as every resource is a timeline item of its own.
    pausesAtResources(): boolean {
        const autoPause = this.host.autoPause();
        return autoPause === ReadAloudAutoPause.resource || autoPause === ReadAloudAutoPause.timelineItem;
    }

    // Reading goes on to another resource at `href`, which may still be in the displayed spread.
    pausesBefore(href: string): boolean {
        if (this.pausesAtResources()) return true;
        if (!this.pausesAtPages()) return false;
        const displayed = this.navigator.viewport?.readingOrder ?? [];
        if (this.host.autoPause() !== ReadAloudAutoPause.spread || displayed.length === 0) return true;
        return !displayed.includes(href);
    }

    // Whether text starting in `start` is on another page than text ending in `end`, or outside `displayed`, the spread being read.
    pausesBetween(end: string | undefined, start: string | undefined, displayed: string[]): boolean {
        if (!start || !this.pausesAtPages()) return false;
        if (this.host.autoPause() === ReadAloudAutoPause.spread && displayed.length > 0) {
            return !displayed.includes(start);
        }
        return start !== end;
    }

    // Whether text starting at `start` is in another resource than text ending at `end`, or for `timelineItem`, in another timeline item.
    // A timeline item not known yet doesn't pause.
    pausesBetweenTexts(end: Locator, start: Locator): boolean {
        if (!this.pausesAtResources()) return false;
        if (end.href.split("#")[0] !== start.href.split("#")[0]) return true;
        if (this.host.autoPause() !== ReadAloudAutoPause.timelineItem) return false;
        const ending = this.host.timelineItemOf(end);
        const starting = this.host.timelineItemOf(start);
        return !!ending && !!starting && ending !== starting;
    }

    // How going from `previous` to `displayed` relates to `awaited`, or undefined when it isn't displayed.
    turnOf(previous: string[], displayed: string[], awaited: string | undefined): ReadingTurn | undefined {
        if (!awaited) return undefined;
        const readingOrder = this.navigator.publication.readingOrder;
        const indices = displayed.map(href => readingOrder.findIndexWithHref(href));
        const previousIndices = previous.map(href => readingOrder.findIndexWithHref(href));
        const first = Math.min(...indices);
        const last = Math.max(...previousIndices);
        // Pages with nothing to read are skipped up to the awaited one, so turning through them isn't moving away.
        if (first === last + 1 && Math.max(...indices) < readingOrder.findIndexWithHref(awaited)) return "through";
        if (!displayed.includes(awaited)) return undefined;
        const turnedBack = Math.max(...indices) === Math.min(...previousIndices) - 1;
        return first === last + 1 || turnedBack ? "onto" : "elsewhere";
    }

    // Columns aren't told apart by hrefs, so `locator` is gone to and the viewport compared. `settle` tells whether that turned the page, and may be called again after timing out.
    turn(locator: Locator, settle: (turned: boolean) => void) {
        const before = this.navigator.viewport?.progressions.get(locator.href);
        const start = before?.start;
        const end = before?.end;
        const done = (turned: boolean) => {
            clearTimeout(timeout);
            settle(turned);
        };
        // Expired comms callbacks are dropped, never called.
        const timeout = setTimeout(() => done(false), GO_TIMEOUT);
        this.navigator.go(locator, false, ok => {
            const after = this.navigator.viewport?.progressions.get(locator.href);
            done(ok && after !== undefined && (after.start !== start || after.end !== end));
        });
    }
}
