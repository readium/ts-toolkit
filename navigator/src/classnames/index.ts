import type { Locator } from "@readium/shared";

/**
 * A class name added to what a locator targets: the element of its CSS selector or fragment ids, `:root` being the document element,
 * or the exact text of a DOM range, text fragment or quote, which is wrapped in elements getting the class name meanwhile.
 */
export interface ClassName {
    /** Unique in its group. */
    id: string;
    locator: Locator;
    /** One or more class names, separated by whitespace. */
    className: string;
}

export interface ClassNamedNavigator {
    /** Replaces the class names of `group` with `classNames`, adding and removing only what changed. */
    applyClassNames(classNames: ClassName[], group: string): void;
}
