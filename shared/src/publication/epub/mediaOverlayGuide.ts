import { Link } from '../Link.ts';

/**
 * Whether [link] is a media overlay: a Guided Navigation document with a `duration`,
 * as the Guided Navigation specification asks of documents with `audioref`,
 * or served as the Readium streamer's `~readium/media-overlay.json`.
 */
export function isMediaOverlayGuide(link: Link): boolean {
  return link.mediaType.matches('application/guided-navigation+json') &&
    (link.duration !== undefined || /(^|\/)~readium\/media-overlay\.json([?#{]|$)/.test(link.href));
}
