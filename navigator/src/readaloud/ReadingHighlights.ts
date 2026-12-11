import { Locator, LocatorText } from "@readium/shared";
import { Decoration, DecorableNavigator } from "../decorations/index.ts";
import { ReadAloudDecorationStyle } from "./preferences/index.ts";

const WORD_CONTEXT_LENGTH = 32;

export interface ReadingHighlightGroups {
    utterance: string;
    word: string;
}

export interface ReadingHighlightStyles {
    utterance: ReadAloudDecorationStyle;
    word: ReadAloudDecorationStyle;
}

/** Highlights the text being read, and the word inside it, in their own decoration groups. */
export class ReadingHighlights {
    constructor(
        private readonly navigator: Partial<DecorableNavigator>,
        private readonly groups: ReadingHighlightGroups
    ) {}

    apply(utterance: Locator[], word: Locator | undefined, styles: ReadingHighlightStyles) {
        this.applyGroup(this.groups.utterance, utterance, styles.utterance);
        this.applyGroup(this.groups.word, word ? [word] : [], styles.word);
    }

    // A word's context can run over its whole element, and anchoring scores every match of the word against it.
    // Cut to the 32 characters the injectables' vendored text quote anchoring gives its own quotes.
    static withShortContext(locator: Locator): Locator {
        const text = locator.text;
        if (!text) return locator;
        return new Locator({
            href: locator.href,
            type: locator.type,
            title: locator.title,
            locations: locator.locations,
            text: new LocatorText({
                before: text.before?.slice(-WORD_CONTEXT_LENGTH),
                highlight: text.highlight,
                after: text.after?.slice(0, WORD_CONTEXT_LENGTH),
            }),
        });
    }

    private applyGroup(group: string, locators: Locator[], style: ReadAloudDecorationStyle) {
        const decorations: Decoration[] = style
            ? locators.map((locator, i) => ({ id: `${group}-${i}`, locator, style }))
            : [];
        this.navigator.applyDecorations?.(decorations, group);
    }
}
