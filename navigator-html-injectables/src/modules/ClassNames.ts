import { Locator, getCssSelector, getDomRange, getTextFragment } from "@readium/shared";
import { decodeFragmentComponent } from "@readium/helpers";
import { Comms } from "../comms/comms.ts";
import { ReadiumWindow } from "../helpers/dom.ts";
import { rangeFromLocator } from "../helpers/locator.ts";
import { Module } from "./Module.ts";
import { ModuleName } from "./ModuleLibrary.ts";

/**
 * Adds class names to what a locator targets.
 * A text target (DOM range, text fragment or quote) has its exact text wrapped in `span`
 * (`tspan` in SVG) elements that get the class names, and unwrapped when they are removed.
 * Otherwise the element targeted by the CSS selector or else the fragment ids gets them;
 * `:root` targets the document element, `html` or `svg`.
 * Each class name entry has an id unique in its group; adding an existing one replaces it.
 */
export type ClassNamesRequest =
    | { group: string; action: "add"; id: string; locator: Locator; className: string }
    | { group: string; action: "remove"; id: string }
    | { group: string; action: "clear" };

interface ClassNamesEntry {
    elements: Element[];
    names: string[];
    wrapped: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_TEXT_CONTAINERS = ["text", "tspan", "textPath"];
const NON_WRAPPABLE = ["SCRIPT", "STYLE", "TITLE", "TEXTAREA", "OPTION", "NOSCRIPT"];

export class ClassNames extends Module {
    static readonly moduleName: ModuleName = "class_names";
    private wnd!: ReadiumWindow;
    private readonly groups = new Map<string, Map<string, ClassNamesEntry>>();

    mount(wnd: ReadiumWindow, comms: Comms): boolean {
        this.wnd = wnd;
        comms.register("class_names", ClassNames.moduleName, (data, ack) => {
            const req = data as ClassNamesRequest;
            switch (req.action) {
                case "add": {
                    this.remove(req.group, req.id);
                    const locator = Locator.deserialize(req.locator);
                    const names = req.className.split(/\s+/).filter(name => name.length > 0);
                    const entry = locator && names.length > 0 ? this.apply(locator, names) : undefined;
                    if (!entry) {
                        comms.log("Can't locate target for class names", req.locator);
                        break;
                    }
                    if (!this.groups.has(req.group)) this.groups.set(req.group, new Map());
                    this.groups.get(req.group)!.set(req.id, entry);
                    break;
                }
                case "remove":
                    this.remove(req.group, req.id);
                    break;
                case "clear":
                    [...this.groups.get(req.group)?.keys() ?? []].forEach(id => this.remove(req.group, id));
                    break;
            }
            ack(true);
        });
        comms.log("ClassNames Mounted");
        return true;
    }

    unmount(_wnd: ReadiumWindow, comms: Comms): boolean {
        comms.unregisterAll(ClassNames.moduleName);
        for (const [group, entries] of this.groups) {
            [...entries.keys()].forEach(id => this.remove(group, id));
        }
        this.groups.clear();
        comms.log("ClassNames Unmounted");
        return true;
    }

    private apply(locator: Locator, names: string[]): ClassNamesEntry | undefined {
        const locations = locator.locations;
        const targetsText = !!locator.text?.highlight
            || (!!locations && (!!getDomRange(locations) || !!getTextFragment(locations)));
        if (targetsText) {
            const range = rangeFromLocator(this.wnd.document, locator);
            const elements = range ? this.wrap(range, names) : [];
            return elements.length > 0 ? { elements, names, wrapped: true } : undefined;
        }
        const element = this.elementOf(locator);
        if (!element) return undefined;
        element.classList.add(...names);
        return { elements: [element], names, wrapped: false };
    }

    private elementOf(locator: Locator): Element | null {
        const locations = locator.locations;
        if (!locations) return null;
        const selector = getCssSelector(locations);
        if (selector) {
            try {
                const element = this.wnd.document.querySelector(selector);
                if (element) return element;
            } catch {
                // An invalid selector targets nothing.
            }
        }
        for (const id of locations.fragments ?? []) {
            const element = this.wnd.document.getElementById(decodeFragmentComponent(id));
            if (element) return element;
        }
        return null;
    }

    private wrap(range: Range, names: string[]): Element[] {
        const doc = this.wnd.document;
        const root = range.commonAncestorContainer;
        const nodes: Text[] = [];
        if (root.nodeType === Node.TEXT_NODE) {
            nodes.push(root as Text);
        } else {
            const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                if (range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode as Text);
            }
        }
        // Read before any split, which moves the range's boundaries.
        const pieces = nodes.map(node => ({
            node,
            start: node === range.startContainer ? range.startOffset : 0,
            end: node === range.endContainer ? range.endOffset : node.length,
        }));

        const wrappers: Element[] = [];
        for (const piece of pieces) {
            const parent = piece.node.parentElement;
            if (!parent || piece.start >= piece.end) continue;
            let wrapper: Element;
            if (parent.namespaceURI === SVG_NS) {
                if (!SVG_TEXT_CONTAINERS.includes(parent.localName)) continue;
                wrapper = doc.createElementNS(SVG_NS, "tspan");
            } else {
                if (NON_WRAPPABLE.includes(parent.tagName.toUpperCase())) continue;
                wrapper = doc.createElementNS(parent.namespaceURI, "span");
            }
            let text = piece.node;
            if (piece.end < text.length) text.splitText(piece.end);
            if (piece.start > 0) text = text.splitText(piece.start);
            wrapper.classList.add(...names);
            parent.insertBefore(wrapper, text);
            wrapper.appendChild(text);
            wrappers.push(wrapper);
        }
        return wrappers;
    }

    private unwrap(wrapper: Element) {
        const parent = wrapper.parentNode;
        if (!parent) return;
        while (wrapper.firstChild) parent.insertBefore(wrapper.firstChild, wrapper);
        wrapper.remove();
        parent.normalize();
    }

    // Names another entry gives the same element stay.
    private remove(group: string, id: string) {
        const entries = this.groups.get(group);
        const entry = entries?.get(id);
        if (!entry) return;
        entries!.delete(id);
        if (entry.wrapped) {
            entry.elements.forEach(wrapper => this.unwrap(wrapper));
            return;
        }
        const element = entry.elements[0]!;
        const kept = [...this.groups.values()].flatMap(entries => [...entries.values()])
            .filter(other => other.elements.includes(element))
            .flatMap(other => other.names);
        element.classList.remove(...entry.names.filter(name => !kept.includes(name)));
    }
}
