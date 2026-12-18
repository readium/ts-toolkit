import { Manifest, Publication, getPageList, getLandmarks, getListOfAudioClips, getListOfIllustrations, getListOfTables, getListOfVideoClips, hasMediaOverlays } from '../../src';

const manifestJSON = {
  '@context': 'https://readium.org/webpub-manifest/context.jsonld',
  metadata: {
    author: 'Various',
    conformsTo: 'https://readium.org/webpub-manifest/profiles/epub',
    identifier: 'code.google.com.epub-samples.georgia-pls-ssml',
    language: 'en-US',
    modified: '2012-02-07T16:38:35Z',
    title: 'Georgia',
  },
  readingOrder: [{ href: 'EPUB/georgia.xhtml', type: 'application/xhtml+xml' }],
  resources: [
    { href: 'EPUB/cover.xhtml', type: 'application/xhtml+xml' },
    { href: 'EPUB/nav.xhtml', rel: 'contents', type: 'application/xhtml+xml' },
    { href: 'EPUB/css/epub.css', type: 'text/css' },
    { href: 'EPUB/images/cover.png', rel: 'cover', type: 'image/png' },
    { href: 'EPUB/toc.ncx', type: 'application/x-dtbncx+xml' },
  ],
  toc: [{ href: 'EPUB/georgia.xhtml#d10e42', title: 'GEORGIA' }],
  landmarks: [{ href: 'EPUB/cover.xhtml', title: 'cover' }],
  pageList: [
    { href: 'EPUB/georgia.xhtml#page752', title: '752' },
    { href: 'EPUB/georgia.xhtml#page753', title: '753' },
    { href: 'EPUB/georgia.xhtml#page754', title: '754' },
    { href: 'EPUB/georgia.xhtml#page755', title: '755' },
    { href: 'EPUB/georgia.xhtml#page756', title: '756' },
    { href: 'EPUB/georgia.xhtml#page757', title: '757' },
    { href: 'EPUB/georgia.xhtml#page758', title: '758' },
  ],
  loa: [{ href: 'EPUB/audio.mp3', title: 'Audio clip' }],
  loi: [{ href: 'EPUB/images/figure1.png', title: 'Figure 1' }],
  lot: [{ href: 'EPUB/table1.xhtml', title: 'Table 1' }],
  lov: [{ href: 'EPUB/video.mp4', title: 'Video clip' }],
};

describe('Epub Publication Tests', () => {
  let publication: Publication;

  beforeEach(() => {
    const manifest = Manifest.deserialize(manifestJSON);
    expect(manifest).toBeDefined();
    publication = new Publication({ manifest: manifest! });
  });

  it('get {pageList}', () => {
    const pageList = getPageList(publication);
    expect(pageList?.items).toHaveLength(7);
    expect(pageList?.items[0].href).toBe('EPUB/georgia.xhtml#page752');
    expect(pageList?.items[6].href).toBe('EPUB/georgia.xhtml#page758');
  });

  it('get {landmarks}', () => {
    const landmarks = getLandmarks(publication);
    expect(landmarks?.items).toHaveLength(1);
    expect(landmarks?.items[0].href).toBe('EPUB/cover.xhtml');
    expect(landmarks?.items[0].title).toBe('cover');
  });

  it('get {listOfAudioClips}', () => {
    const loa = getListOfAudioClips(publication);
    expect(loa?.items).toHaveLength(1);
    expect(loa?.items[0].href).toBe('EPUB/audio.mp3');
  });

  it('get {listOfIllustrations}', () => {
    const loi = getListOfIllustrations(publication);
    expect(loi?.items).toHaveLength(1);
    expect(loi?.items[0].href).toBe('EPUB/images/figure1.png');
  });

  it('get {listOfTables}', () => {
    const lot = getListOfTables(publication);
    expect(lot?.items).toHaveLength(1);
    expect(lot?.items[0].href).toBe('EPUB/table1.xhtml');
  });

  it('get {listOfVideoClips}', () => {
    const lov = getListOfVideoClips(publication);
    expect(lov?.items).toHaveLength(1);
    expect(lov?.items[0].href).toBe('EPUB/video.mp4');
  });

  it('subcollections contains only the expected roles', () => {
    expect(Array.from(publication.subcollections?.keys() ?? [])).toEqual(
      expect.arrayContaining(['pageList', 'landmarks', 'loa', 'loi', 'lot', 'lov'])
    );
    expect(publication.subcollections?.size).toBe(6);
  });

  const withAlternate = (alternate: object) => new Publication({ manifest: Manifest.deserialize({
    ...manifestJSON,
    readingOrder: [{ href: 'EPUB/georgia.xhtml', type: 'application/xhtml+xml', alternate: [alternate] }],
  })! });

  it('has no media overlays with only a publication-wide text-only guide', () => {
    const manifest = Manifest.deserialize({
      ...manifestJSON,
      links: [{ href: '~readium/guided-navigation.json{?ref}', templated: true, type: 'application/guided-navigation+json' }],
    });
    expect(hasMediaOverlays(new Publication({ manifest: manifest! }))).toBe(false);
  });

  it('has media overlays with the streamer\'s publication-wide media overlay', () => {
    const manifest = Manifest.deserialize({
      ...manifestJSON,
      links: [{ href: '~readium/media-overlay.json{?ref}', templated: true, type: 'application/guided-navigation+json' }],
    });
    expect(hasMediaOverlays(new Publication({ manifest: manifest! }))).toBe(true);
  });

  it('has media overlays with a publication-wide guide that has a duration', () => {
    const manifest = Manifest.deserialize({
      ...manifestJSON,
      links: [{ href: 'guided/publication.json', type: 'application/guided-navigation+json', duration: 3600 }],
    });
    expect(hasMediaOverlays(new Publication({ manifest: manifest! }))).toBe(true);
  });

  it('has no media overlays with a text-only guide as alternate', () => {
    expect(hasMediaOverlays(withAlternate({ href: '~readium/guided-navigation.json?ref=EPUB%2Fgeorgia.xhtml', type: 'application/guided-navigation+json' }))).toBe(false);
  });

  it('has media overlays with the streamer\'s media overlay alternate', () => {
    expect(hasMediaOverlays(withAlternate({ href: '~readium/media-overlay.json?ref=EPUB%2Fgeorgia.xhtml', type: 'application/guided-navigation+json' }))).toBe(true);
  });

  it('has media overlays with a Guided Navigation alternate that has a duration', () => {
    expect(hasMediaOverlays(withAlternate({ href: 'guided/georgia.json', type: 'application/guided-navigation+json', duration: 120 }))).toBe(true);
  });
});
