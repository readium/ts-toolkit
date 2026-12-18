import { decodeTextref } from "@readium/guided-navigation";
import { type MediaOverlayClip } from "./MediaOverlays.ts";

/** The first clip of `href` whose text, else text range, has `selector`. */
export function clipWithText(clips: readonly MediaOverlayClip[], href: string, selector: string): number | undefined {
    let inRange: number | undefined;
    for (let index = 0; index < clips.length; index++) {
        const clip = clips[index];
        if (clip.href !== href) continue;
        if (decodeTextref(clip)?.cssSelector === selector) return index;
        if (inRange === undefined && clip.range && decodeTextref({ textref: clip.range })?.cssSelector === selector) inRange = index;
    }
    return inRange;
}
