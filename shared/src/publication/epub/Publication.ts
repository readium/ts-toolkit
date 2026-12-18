import { Links } from '../Link.ts';
import { Publication } from '../Publication.ts';
import { hasMediaOverlay } from './Link.ts';
import { isMediaOverlayGuide } from './mediaOverlayGuide.ts';

// EPUB extensions for Publication.
// https://readium.org/webpub-manifest/schema/extensions/epub/subcollections.schema.json
// https://idpf.github.io/epub-vocabs/structure/#navigation

export function getPageList(pub: Publication): Links | undefined {
  return pub.linksWithRole('pageList');
}

export function getLandmarks(pub: Publication): Links | undefined {
  return pub.linksWithRole('landmarks');
}

export function getListOfAudioClips(pub: Publication): Links | undefined {
  return pub.linksWithRole('loa');
}

export function getListOfIllustrations(pub: Publication): Links | undefined {
  return pub.linksWithRole('loi');
}

export function getListOfTables(pub: Publication): Links | undefined {
  return pub.linksWithRole('lot');
}

export function getListOfVideoClips(pub: Publication): Links | undefined {
  return pub.linksWithRole('lov');
}

/**
 * Whether the publication has media overlays: a resource of its reading order has one,
 * or its links have one for the whole publication, as a media overlay alternate would be.
 */
export function hasMediaOverlays(pub: Publication): boolean {
  return pub.readingOrder.items.some(hasMediaOverlay) || (pub.manifest.links?.items.some(isMediaOverlayGuide) ?? false);
}
