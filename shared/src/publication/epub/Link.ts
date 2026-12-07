import { Link } from '../Link.ts';

// EPUB extensions for Link.

/**
 * Whether the reading order [link] has a media overlay: a Guided Navigation alternate with a
 * `duration`, as the Guided Navigation specification asks of documents with `audioref`,
 * or served as the Readium streamer's `~readium/media-overlay.json`.
 */
export function hasMediaOverlay(link: Link): boolean {
  return link.alternates?.items.some(alternate =>
    alternate.type === 'application/guided-navigation+json' &&
    (alternate.duration !== undefined || /(^|\/)~readium\/media-overlay\.json([?#{]|$)/.test(alternate.href))
  ) ?? false;
}
