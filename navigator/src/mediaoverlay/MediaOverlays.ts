import { type Fetcher, GuidedNavigationDocument, GuidedNavigationObject, Link, Links, Locator, LocatorText, Manifest, Metadata, Profile, Publication, getCssSelector, getTime } from "@readium/shared";
import { decodeTextref } from "@readium/guided-navigation";
import { createLocator } from "@readium/speech";
import { clipWithText } from "./clipWithText.ts";

const TEXT_RANGE_ROLES = ["textRangeSmall", "textRangeLarge"];

/** A clip of an audio file, synchronized with text. */
export interface MediaOverlayClip {
    /** Href of the audio file. */
    readonly audio: string;
    /** Start, in seconds from the beginning of the audio file. */
    readonly start: number;
    /** End, in seconds from the beginning of the audio file. Without one, see `MediaOverlays.endOf()`. */
    readonly end?: number;
    /** Reading order href of the text. */
    readonly href: string;
    /** The text, qualified by `href`. */
    readonly textref: string;
    /** The text range the clip is in, e.g. a sentence for a word. */
    readonly range?: string;
}

/**
 * The audio reading order of a publication's media overlays: the clips of each media overlay,
 * in the order the reading order first reaches it, each in the order of its media overlay.
 */
export class MediaOverlays {
    private document?: { href: string; document: Promise<Document | undefined> };

    private constructor(
        private readonly publication: Publication,
        /** The audio reading order. A clip can repeat another, go back in its audio file, or be in another audio file than the previous one. */
        readonly clips: readonly MediaOverlayClip[],
        /** The audio files, in the order the audio reading order first reaches them. */
        readonly audioFiles: readonly Link[]
    ) {}

    /**
     * Fetches the Guided Navigation documents of the reading order, at most `concurrency` at once.
     * Resolves to undefined when none has audio.
     */
    static async load(publication: Publication, concurrency = 6): Promise<MediaOverlays | undefined> {
        const items = publication.readingOrder.items;
        const documents: (GuidedNavigationDocument | undefined)[] = new Array(items.length);
        let next = 0;
        const worker = async () => {
            while (next < items.length) {
                const index = next++;
                documents[index] = await publication.guideForLink(items[index], { overlay: true }).catch(() => undefined);
            }
        };
        await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));

        const clips: MediaOverlayClip[] = [];
        // A media overlay shared by several resources is read once, where the reading order first reaches it.
        const read = new Set<GuidedNavigationDocument>();
        documents.forEach((document, index) => {
            if (!document || read.has(document)) return;
            read.add(document);
            MediaOverlays.collect(document.guided, items[index].href.split("#")[0], undefined, clip => clips.push(clip));
        });
        if (clips.length === 0) return undefined;

        const audioFiles = [...new Set(clips.map(clip => clip.audio))]
            .map(href => publication.linkWithHref(href) ?? new Link({ href }));
        return new MediaOverlays(publication, clips, audioFiles);
    }

    // Objects without a text resource of their own are in their parent's, as a resource's own document may leave it out.
    private static collect(objects: GuidedNavigationObject[], href: string, range: string | undefined, add: (clip: MediaOverlayClip) => void) {
        for (const object of objects) {
            const textref = object.textref?.startsWith("#") ? href + object.textref : object.textref;
            const textHref = textref?.split("#")[0] || href;
            const clip = object.clip;
            if (clip && textref) {
                const start = MediaOverlays.round(clip.start ?? 0);
                const end = clip.end === undefined ? undefined : MediaOverlays.round(clip.end);
                if (end === undefined || end > start) add({ audio: clip.audioResource, start, end, href: textHref, textref, range });
            }
            if (object.children) {
                const isRange = textref !== undefined && TEXT_RANGE_ROLES.some(role => object.role?.has(role));
                MediaOverlays.collect(object.children, textHref, isRange ? textref : range, add);
            }
        }
    }

    // Clip times are often authored with rounding errors.
    private static round(time: number): number {
        return Math.round(time * 1000) / 1000;
    }

    /** The first clip of `href`, or of the next reading order item with one. */
    clipFrom(href: string): number | undefined {
        const items = this.publication.readingOrder.items;
        const start = this.publication.readingOrder.findIndexWithHref(href);
        if (start < 0) return undefined;
        for (let i = start; i < items.length; i++) {
            const itemHref = items[i].href.split("#")[0];
            const index = this.clips.findIndex(clip => clip.href === itemHref);
            if (index >= 0) return index;
        }
        return undefined;
    }

    /**
     * The clip of `locator`'s text: the first whose text, else text range, has its CSS selector.
     * Else, when that selector selects another element of its resource, e.g. the first visible one, the first clip
     * in that element, containing it or following it, reading the resource to find it, else the first clip of the next resource with one.
     * Else, with a progression, the clip reached by then in its resource, counting clips.
     * Else the first clip of its resource, or of the next one with one.
     * For a locator in one of the audio files, the clip heard at its time: the last starting by then, else the first in that file.
     */
    async clipFor(locator: Locator): Promise<number | undefined> {
        const href = locator.href.split("#")[0];
        if (this.clips.some(clip => clip.audio === href)) return this.clipAt(href, (locator.locations && getTime(locator.locations)) ?? 0);
        const selector = locator.locations ? getCssSelector(locator.locations) : undefined;
        if (selector) {
            const index = clipWithText(this.clips, href, selector);
            if (index !== undefined) return index;
            const document = await this.documentOf(href);
            const element = document && MediaOverlays.select(document, selector);
            if (document && element) {
                for (let index = 0; index < this.clips.length; index++) {
                    const clip = this.clips[index];
                    if (clip.href !== href) continue;
                    const text = MediaOverlays.select(document, decodeTextref(clip)?.cssSelector ?? decodeTextref({ textref: clip.range })?.cssSelector);
                    if (!text) continue;
                    if (text === element || text.contains(element) || element.compareDocumentPosition(text) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)) return index;
                }
                const items = this.publication.readingOrder.items;
                const next = items[this.publication.readingOrder.findIndexWithHref(href) + 1];
                return next ? this.clipFrom(next.href) : undefined;
            }
        }
        // A locator with only a progression, such as a position, starts at the clip reached by then, by the clips before it.
        const progression = locator.locations?.progression;
        const indexes = this.clips.flatMap((clip, index) => clip.href === href ? [index] : []);
        if (progression !== undefined && indexes.length) {
            return indexes[Math.min(Math.max(Math.floor(progression * indexes.length + 1e-9), 0), indexes.length - 1)];
        }
        return this.clipFrom(href);
    }

    // The clip heard at `time` in `audio`: the last one starting by then, as the audio after a clip until the next one is still its own,
    // else the first one, as the audio before it leads into it. Clips repeating a start are found in their order.
    private clipAt(audio: string, time: number): number | undefined {
        let found: number | undefined;
        let first: number | undefined;
        for (let index = 0; index < this.clips.length; index++) {
            const clip = this.clips[index];
            if (clip.audio !== audio) continue;
            if (first === undefined || clip.start < this.clips[first].start) first = index;
            if (clip.start <= time && (found === undefined || clip.start > this.clips[found].start)) found = index;
        }
        return found ?? first;
    }

    /**
     * `locator` with the text of the element its CSS selector selects, read from its resource,
     * as a clip may only reference its text by element. Unchanged when it has text, or none is found.
     */
    async withText(locator: Locator): Promise<Locator> {
        if (locator.text?.highlight) return locator;
        const selector = locator.locations ? getCssSelector(locator.locations) : undefined;
        if (!selector) return locator;
        const document = await this.documentOf(locator.href.split("#")[0]);
        const text = document && MediaOverlays.select(document, selector)?.textContent?.replace(/\s+/g, " ").trim();
        if (!text) return locator;
        return new Locator({ href: locator.href, type: locator.type, title: locator.title, locations: locator.locations, text: new LocatorText({ highlight: text }) });
    }

    // The last resource read is kept, as positions are often looked up again in the same one.
    private documentOf(href: string): Promise<Document | undefined> {
        if (this.document?.href !== href) this.document = { href, document: this.read(href) };
        return this.document.document;
    }

    private async read(href: string): Promise<Document | undefined> {
        const link = this.publication.readingOrder.findWithHref(href);
        if (!link) return undefined;
        const resource = this.publication.get(link);
        try {
            const document = await resource.readAsXML();
            return document && document.getElementsByTagNameNS("*", "parsererror").length === 0 ? document : undefined;
        } catch {
            return undefined;
        } finally {
            resource.close();
        }
    }

    // Selectors generated in a displayed resource can start with `:root > `, which a parsed document doesn't match.
    private static select(document: Document, selector: string | undefined): Element | undefined {
        if (!selector) return undefined;
        try {
            return document.querySelector(selector.replace(/^:root > /, "")) ?? undefined;
        } catch {
            return undefined;
        }
    }

    /** Where playing the clip at `index` starts: 0 for the first clip of the audio reading order starting earliest in its audio file, as the audio before it is played. */
    startOf(index: number): number {
        const clip = this.clips[index];
        const earliest = Math.min(...this.clips.filter(other => other.audio === clip.audio).map(other => other.start));
        const first = this.clips.findIndex(other => other.audio === clip.audio && other.start === earliest);
        return first === index ? 0 : clip.start;
    }

    /** Where the clip at `index` ends: its end, else where the next clip starts when it's later in the same audio file, else undefined for the file's end. */
    endOf(index: number): number | undefined {
        const clip = this.clips[index];
        if (clip.end !== undefined) return clip.end;
        const next = this.clips[index + 1];
        return next && next.audio === clip.audio && next.start > clip.start ? next.start : undefined;
    }

    /** Whether playing on after the clip at `index` reaches the next one in its audio file, without going back or through another clip's audio. */
    continuesInto(index: number): boolean {
        const end = this.endOf(index);
        const next = this.clips[index + 1];
        if (!next || end === undefined || next.audio !== this.clips[index].audio || next.start < end) return false;
        return !this.clips.some(clip => clip.audio === next.audio && clip.start >= end && clip.start < next.start);
    }

    /** Whether the audio file plays on to its end after the clip at `index`: the last clip of the audio reading order ending latest in its audio file. */
    playsToEnd(index: number): boolean {
        const audio = this.clips[index].audio;
        const ends = this.clips.map((clip, other) => clip.audio === audio ? this.endOf(other) ?? Infinity : -Infinity);
        const latest = Math.max(...ends);
        return latest !== Infinity && ends.lastIndexOf(latest) === index;
    }

    /** The locator of the clip's text, or of its text range with `range`. */
    locatorOf(clip: MediaOverlayClip, range = false): Locator | undefined {
        const textref = range ? clip.range : clip.textref;
        const link = this.publication.readingOrder.findWithHref(clip.href);
        const ref = textref ? decodeTextref({ textref }) : undefined;
        if (!link || !ref) return undefined;
        // A text fragment only has to be unique in its text range, so it's searched for there.
        if (!range && ref.text && !ref.cssSelector && !ref.domRange && clip.range) {
            const rangeSelector = decodeTextref({ textref: clip.range })?.cssSelector;
            if (rangeSelector) ref.cssSelector = rangeSelector;
        }
        const { text, locations } = createLocator(ref, { location: { href: link.href } } as Window);
        return new Locator({ href: link.href, type: link.type ?? "text/html", text, locations });
    }

    /**
     * An audiobook of the audio files, with the table of contents pointing to them,
     * e.g. to play the publication as audio with an `AudioNavigator`.
     */
    audioPublication(): Publication {
        const source = this.publication;
        const metadata = Metadata.deserialize({ ...source.metadata.serialize(), conformsTo: [Profile.AUDIOBOOK] })!;
        const manifest = new Manifest({
            metadata,
            links: source.manifest.links,
            readingOrder: new Links([...this.audioFiles]),
            resources: source.resources,
            toc: source.toc ? new Links(this.audioLinks(source.toc.items)) : undefined,
        });
        const fetcher: Fetcher = { links: () => [], get: link => source.get(link), close: () => {} };
        return new Publication({ manifest, fetcher });
    }

    // An entry pointing to text without audio is left out, its children taking its place.
    private audioLinks(links: Link[]): Link[] {
        return links.flatMap(link => {
            const children = link.children ? this.audioLinks(link.children.items) : [];
            const [href] = link.href.split("#");
            const cssSelector = decodeTextref({ textref: link.href })?.cssSelector;
            const matched = cssSelector ? clipWithText(this.clips, href, cssSelector) : undefined;
            const index = matched ?? this.clips.findIndex(clip => clip.href === href);
            if (index < 0) return children;
            const audio = this.audioFile(this.clips[index].audio);
            return [new Link({
                href: `${audio.href}#t=${this.startOf(index)}`,
                type: audio.type,
                title: link.title,
                children: children.length > 0 ? new Links(children) : undefined,
            })];
        });
    }

    /** The link of the audio file at `href`. */
    audioFile(href: string): Link {
        return this.audioFiles.find(link => link.href === href)!;
    }
}
