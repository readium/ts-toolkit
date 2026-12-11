import { type Fetcher, GuidedNavigationDocument, GuidedNavigationObject, Link, Links, Locator, LocatorLocations, Manifest, Metadata, Profile, Publication, getCssSelector } from "@readium/shared";
import { decodeTextref } from "@readium/guided-navigation";
import { createLocator } from "@readium/speech";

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
                documents[index] = await publication.guideForLink(items[index]).catch(() => undefined);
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
     * The clip of `locator`'s text: the first whose text or text range has its CSS selector, else the first in its resource.
     * A text range is matched by its first clip.
     */
    clipFor(locator: Locator): number | undefined {
        const href = locator.href.split("#")[0];
        const selector = locator.locations ? getCssSelector(locator.locations) : undefined;
        let first: number | undefined;
        let inRange: number | undefined;
        for (let index = 0; index < this.clips.length; index++) {
            const clip = this.clips[index];
            if (clip.href !== href) continue;
            first ??= index;
            if (!selector) return first;
            if (decodeTextref(clip)?.cssSelector === selector) return index;
            if (inRange === undefined && clip.range && decodeTextref({ textref: clip.range })?.cssSelector === selector) inRange = index;
        }
        return inRange ?? first;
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
            const index = this.clipFor(new Locator({
                href,
                type: "text/html",
                locations: new LocatorLocations({ otherLocations: cssSelector ? new Map([["cssSelector", cssSelector]]) : undefined }),
            }));
            if (index === undefined) return children;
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
