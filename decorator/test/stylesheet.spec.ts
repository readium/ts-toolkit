import { test, expect } from "@playwright/test";
import { growToDocument, settle } from "./support.ts";

declare global {
    interface Window {
        styleWrites?: Map<Node, number>;
    }
}

// Writing a stylesheet, even with the same rules, makes the browser recalculate the style of the whole document.
for (const type of ["highlight", "textColor"]) {
    test(`${type} stylesheet is written only when its rules change`, async ({ page }) => {
        await page.addInitScript(() => {
            const writes = window.styleWrites = new Map<Node, number>();
            new MutationObserver(records => {
                for (const { target } of records) {
                    // Gecko changes the text in place, Blink replaces it.
                    const style = target.nodeName === "STYLE" ? target : target.parentNode;
                    if (style?.nodeName === "STYLE") writes.set(style, (writes.get(style) ?? 0) + 1);
                }
            }).observe(document, { childList: true, characterData: true, subtree: true });
        });
        await page.goto(`/grid.html?type=${type}`);
        await settle(page);
        // Resizing lays the decorations out again.
        await growToDocument(page);

        const { ranges, highlights, rules, writes } = await page.evaluate(() => {
            const style = Array.from(document.querySelectorAll("style")).find(s => s.textContent!.includes("::highlight("))!;
            return {
                ranges: Array.from(CSS.highlights.values()).reduce((n, h) => n + h.size, 0),
                highlights: Array.from(CSS.highlights.keys()).map(name => `::highlight(${name})`),
                rules: Array.from(style.sheet!.cssRules, r => (r as CSSStyleRule).selectorText),
                writes: window.styleWrites!.get(style),
            };
        });
        expect(ranges).toBeGreaterThan(rules.length);
        expect(rules.toSorted()).toEqual(highlights.toSorted());
        expect(writes).toBe(rules.length);
    });
}
