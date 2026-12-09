import type { GndRole } from "./types.ts";

// https://github.com/readium/guided-navigation/blob/main/schema/roles.schema.json
// `sequence` is intentionally omitted: it has no documented HTML/ARIA/epub:type
// mapping anywhere in the spec or its examples.

const headingRoles: GndRole[] = [
  "heading1",
  "heading2",
  "heading3",
  "heading4",
  "heading5",
  "heading6",
];

const ariaRoles: Record<string, GndRole> = {
  "doc-abstract": "abstract",
  "doc-acknowledgments": "acknowledgments",
  "doc-afterword": "afterword",
  "doc-appendix": "appendix",
  article: "article",
  "doc-backlink": "backlink",
  "doc-biblioentry": "listItem", // Deprecated in DPUB-ARIA 1.1
  "doc-bibliography": "bibliography",
  "doc-biblioref": "biblioref",
  blockquote: "blockquote",
  caption: "caption",
  cell: "cell",
  "doc-chapter": "chapter",
  "doc-colophon": "colophon",
  columnheader: "columnheader",
  complementary: "complementary",
  "doc-conclusion": "conclusion",
  "doc-cover": "cover",
  "doc-credit": "credit",
  "doc-credits": "credits",
  "doc-dedication": "dedication",
  definition: "definition",
  "doc-endnote": "footnote", // Deprecated in DPUB-ARIA 1.1
  "doc-endnotes": "endnotes",
  "doc-epigraph": "epigraph",
  "doc-epilogue": "epilogue",
  "doc-errata": "errata",
  "doc-example": "example",
  figure: "figure",
  "doc-footnote": "footnote",
  "doc-foreword": "foreword",
  "doc-glossary": "glossary",
  "doc-glossref": "glossref",
  img: "image",
  image: "image", // ARIA 1.3 synonym of img
  "doc-index": "index",
  "doc-introduction": "introduction",
  list: "list",
  listitem: "listItem",
  main: "main",
  math: "math",
  navigation: "navigation",
  "doc-noteref": "noteref",
  "doc-notice": "notice",
  "doc-pagebreak": "pagebreak",
  "doc-pagelist": "pagelist",
  paragraph: "paragraph",
  "doc-part": "part",
  "doc-preface": "preface",
  "doc-prologue": "prologue",
  "doc-pullquote": "pullquote",
  grid: "table",
  gridcell: "cell",
  presentation: "presentation",
  none: "presentation",
  "doc-qna": "qna",
  qna: "qna",
  region: "region",
  row: "row",
  rowheader: "rowheader",
  separator: "separator",
  "doc-subtitle": "subtitle",
  table: "table",
  term: "term",
  "doc-tip": "tip",
  "doc-toc": "toc",
};

const epubTypeRoles: Record<string, GndRole> = {
  abstract: "abstract",
  acknowledgments: "acknowledgments",
  afterword: "afterword",
  appendix: "appendix",
  aside: "aside",
  backlink: "backlink",
  balloon: "bubble",
  biblioentry: "listItem", // Deprecated in DPUB-ARIA 1.1
  bibliography: "bibliography",
  biblioref: "biblioref",
  "table-cell": "cell",
  chapter: "chapter",
  colophon: "colophon",
  conclusion: "conclusion",
  cover: "cover",
  credit: "credit",
  credits: "credits",
  dedication: "dedication",
  description: "description", // https://github.com/w3c/epub-specs/issues/2936
  glossdef: "definition",
  endnote: "footnote",
  endnotes: "endnotes",
  rearnote: "footnote", // Deprecated alias of endnote
  rearnotes: "endnotes", // Deprecated alias of endnotes
  epigraph: "epigraph",
  epilogue: "epilogue",
  errata: "errata",
  example: "example",
  figure: "figure",
  footnote: "footnote",
  foreword: "foreword",
  glossary: "glossary",
  glossref: "glossref",
  index: "index",
  introduction: "introduction",
  landmarks: "landmarks",
  list: "list",
  "list-item": "listItem",
  loa: "loa",
  loi: "loi",
  lot: "lot",
  lov: "lov",
  noteref: "noteref",
  notice: "notice",
  pagebreak: "pagebreak",
  "page-list": "pagelist",
  panel: "panel",
  "panel-group": "panelGroup",
  pagelist: "pagelist",
  part: "part",
  preface: "preface",
  prologue: "prologue",
  pullquote: "pullquote",
  qna: "qna",
  "sound-area": "sound",
  "table-row": "row",
  subtitle: "subtitle",
  table: "table",
  glossterm: "term",
  tip: "tip",
  toc: "toc",
};

// Elements whose role depends only on their tag name.
const simpleElementTypeRoles: Record<string, GndRole> = {
  abbr: "abbreviation",
  acronym: "abbreviation",
  article: "article",
  aside: "aside",
  audio: "audio",
  blockquote: "blockquote",
  caption: "caption",
  figcaption: "caption",
  td: "cell",
  dd: "definition",
  details: "details",
  figure: "figure",
  header: "header",
  h1: "heading1",
  h2: "heading2",
  h3: "heading3",
  h4: "heading4",
  h5: "heading5",
  h6: "heading6",
  img: "image",
  ul: "list",
  ol: "list",
  li: "listItem",
  main: "main",
  math: "math",
  nav: "navigation",
  p: "paragraph",
  pre: "preformatted",
  tr: "row",
  section: "section",
  hr: "separator",
  summary: "summary",
  table: "table",
  thead: "tableHead",
  tfoot: "tableFooter",
  dfn: "term",
  dt: "term",
  video: "video",
  svg: "image",
};

// Roles that never contain themselves: on both a wrapper and its sole child, they mark one entity.
export const nonSelfNestingRoles: ReadonlySet<GndRole> = new Set([
  "abbreviation",
  "abstract",
  "acknowledgments",
  "afterword",
  "bibliography",
  "body",
  "bubble",
  "caption",
  "cell",
  "chapter",
  "colophon",
  "columnheader",
  "conclusion",
  "cover",
  "credit",
  "credits",
  "dedication",
  "definition",
  "description",
  "endnotes",
  "epigraph",
  "epilogue",
  "errata",
  "footnote",
  "foreword",
  "glossary",
  ...headingRoles,
  "index",
  "introduction",
  "landmarks",
  "listItem",
  "loa",
  "loi",
  "lot",
  "lov",
  "main",
  "pagelist",
  "panel",
  "paragraph",
  "preface",
  "prologue",
  "pullquote",
  "row",
  "rowheader",
  "sound",
  "subtitle",
  "summary",
  "tableBody",
  "tableFooter",
  "tableHead",
  "term",
  "toc",
]);

// ARIA presentational inheritance: only a presentational <table>'s own
// required owned elements without an explicit role inherit it.
const rowGroupTags = new Set(["thead", "tbody", "tfoot"]);
const tableOwnedTags = new Set([...rowGroupTags, "tr", "td", "th"]);
const tableOwnedIntermediateTags = new Set([...rowGroupTags, "tr"]);

// Role tokens compare case-insensitively.
function roleTokens(el: Element): string[] {
  return (el.getAttribute("role") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
}

// Recognized ARIA roles that ariaRoles doesn't map: a heading's level comes from aria-level, and table structure has no role of its own.
const unmappedAriaRoles = new Set(["heading", "rowgroup", "treegrid"]);

// The first recognized role token wins (WAI-ARIA).
function ariaRole(el: Element): string | undefined {
  return roleTokens(el).find((val) => unmappedAriaRoles.has(val) || Object.hasOwn(ariaRoles, val));
}

// "presentation" or its synonym "none".
function isPresentationalRole(role: string | undefined): boolean {
  return role !== undefined && ariaRoles[role] === "presentation";
}

// An ARIA label or description cancels a presentational role ("Presentational Roles Conflict Resolution"),
// with Swift's subset of global attributes.
function isElementPresentational(el: Element): boolean {
  if (!isPresentationalRole(ariaRole(el))) return false;
  return !["aria-label", "aria-labelledby", "aria-describedby", "aria-description", "aria-details"].some((attr) => el.hasAttribute(attr));
}

function hasExplicitAriaRole(el: Element): boolean {
  return roleTokens(el).length > 0;
}

function inheritsTablePresentation(el: Element, tagName: string): boolean {
  if (!tableOwnedTags.has(tagName) || hasExplicitAriaRole(el)) return false;
  for (let p = el.parentElement; p; p = p.parentElement) {
    const tag = p.tagName.toLowerCase();
    if (tag !== "table" && !tableOwnedIntermediateTags.has(tag)) return false;
    if (isElementPresentational(p)) return true;
    if (tag === "table" || hasExplicitAriaRole(p)) return false;
  }
  return false;
}

function hasRole(el: Element, role: string): boolean {
  return ariaRole(el) === role;
}

function isTableContainer(el: Element): boolean {
  return el.tagName.toLowerCase() === "table" || hasRole(el, "table") || hasRole(el, "grid") || hasRole(el, "treegrid");
}

function isRowElement(el: Element): boolean {
  return el.tagName.toLowerCase() === "tr" || hasRole(el, "row");
}

function isRowGroup(el: Element): boolean {
  return rowGroupTags.has(el.tagName.toLowerCase()) || hasRole(el, "rowgroup");
}

// By tag/role rather than `closest()`: an ARIA-only table has no HTML tag to find.
function closestAncestor(el: Element, test: (el: Element) => boolean): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (test(p)) return p;
  return null;
}

// The rows of `container` in document order; with `ownGroup`, only those not in a nested row group or table.
function rowWalker(container: Element, ownGroup: boolean): TreeWalker {
  return container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => {
      const el = n as Element;
      if (ownGroup && (isTableContainer(el) || isRowGroup(el))) return NodeFilter.FILTER_REJECT;
      return isRowElement(el) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
}

/** The rows from a cell's own row to the end of its row group, for a rowspan of 0. */
export function remainingRowsInGroup(cell: Element): number {
  const row = closestAncestor(cell, (el) => isRowElement(el) || isTableContainer(el));
  const group = row && isRowElement(row) ? closestAncestor(row, (el) => isRowGroup(el) || isTableContainer(el)) : null;
  if (!row || !group) return 1;
  const walker = rowWalker(group, true);
  walker.currentNode = row;
  let count = 1;
  while (walker.nextNode()) count++;
  return count;
}

// Unscoped <th> fallback: first row -> columnheader, else -> rowheader.
function isFirstRowOfTable(tr: Element): boolean {
  const container = closestAncestor(tr, isTableContainer);
  return !!container && rowWalker(container, false).nextNode() === tr;
}

/**
 * Determines the Guided Navigation roles of an element, combining the roles
 * derived from the element type itself with the ones from its ARIA `role` and
 * `epub:type` attributes, e.g. `<section epub:type="chapter">` -> `[section, chapter]`.
 * An ARIA role of "presentation"/"none" strips the element of its native semantics.
 */
// Roles from an explicit `role=`/`epub:type` attribute, as opposed to the
// tag-name mapping below that every element gets for free.
function computeAttrRoles(el: Element): { attrRoles: GndRole[]; presentational: boolean } {
  const attrRoles: GndRole[] = [];
  const presentational = isElementPresentational(el);

  // Only the first recognized ARIA role applies, even a cancelled presentational one.
  const role = ariaRole(el);
  if (role === "heading") {
    // The heading level comes from aria-level. It defaults to 2:
    // https://www.w3.org/TR/wai-aria/#heading
    let level = 2;
    const ariaLevel = parseInt(el.getAttribute("aria-level") ?? "", 10);
    if (Number.isFinite(ariaLevel) && ariaLevel >= 1) {
      level = Math.min(ariaLevel, 6);
    }
    attrRoles.push(headingRoles[level - 1]);
  } else if (role && Object.hasOwn(ariaRoles, role) && !isPresentationalRole(role)) {
    attrRoles.push(ariaRoles[role]);
  }

  // epub:type is only meaningful (and only ever set) in XHTML documents with
  // the epub namespace declared; read the literal attribute name rather than
  // resolving the namespace, since XHTML documents always use the "epub"
  // prefix in practice.
  const epubType = el.getAttribute("epub:type");
  if (epubType) {
    for (const val of epubType.split(/\s+/).filter(Boolean)) {
      const mapped = epubTypeRoles[val];
      if (mapped) attrRoles.push(mapped);
    }
  }

  return { attrRoles, presentational };
}


export function extractNodeRoles(el: Element): GndRole[] {
  const roles: GndRole[] = [];
  const add = (role: GndRole) => {
    if (!roles.includes(role)) roles.push(role);
  };

  const { attrRoles, presentational } = computeAttrRoles(el);

  const tagName = el.tagName.toLowerCase();

  if (presentational) {
    // The element only retains the presentation role
    return ["presentation"];
  }

  if (inheritsTablePresentation(el, tagName)) {
    // A presentational row group carries nothing over its rows.
    return rowGroupTags.has(tagName) ? [] : ["presentation"];
  }

  // Based on element type. The element's own role comes first, followed by the
  // more specific attribute-based roles, matching the ordering of the examples
  // in the Guided Navigation specification.
  if (tagName === "body") {
    add("body");
  } else if (tagName === "th") {
    switch (el.getAttribute("scope")) {
      case "col":
        add("columnheader");
        break;
      case "row":
        add("rowheader");
        break;
      default: {
        const tr = el.parentElement;
        if (tr && isFirstRowOfTable(tr)) {
          add("columnheader");
        } else if (el.previousElementSibling === null) {
          add("rowheader");
        } else {
          add("cell");
        }
      }
    }
  } else if (tagName === "tbody") {
    // HTML parsing adds a <tbody> to every table, so only one beside a <thead> or <tfoot> is known to be in the markup.
    if (el.parentElement?.querySelector(":scope > thead, :scope > tfoot")) add("tableBody");
  } else {
    const mapped = simpleElementTypeRoles[tagName];
    if (mapped) add(mapped);
  }

  for (const r of attrRoles) add(r);

  return roles;
}
