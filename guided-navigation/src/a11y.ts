import { normalizeWhitespace } from "./text.ts";
import type { GndRole } from "./types.ts";
import { isAriaHidden, isInlineTag } from "./dom.ts";
import { nodeLanguage, sharedLanguage } from "./language.ts";
import { remainingRowsInGroup } from "./roles.ts";

function nodeIsHidden(el: Element): boolean {
  if (isAriaHidden(el)) return true;
  if (el.hasAttribute("hidden")) return true;
  return false;
}

export interface NodeText {
  text: string;
  // Shared by all of the text, unknown ("") when parts of it are in different languages.
  language: string;
}

// Raw text of a subtree, adding each non-blank text node's language to `languages`.
// Block-level descendants are set apart by a space, so adjacent blocks don't run together.
function nodeText(root: Node, languages: Set<string>): string {
  let text = "";
  const walk = (n: Node) => {
    if (n.nodeType === 3 /* TEXT_NODE */) {
      const value = n.nodeValue ?? "";
      text += value;
      if (value.trim()) languages.add(nodeLanguage(n.parentElement));
      return;
    }
    const block = n !== root && n.nodeType === 1 /* ELEMENT_NODE */ && !isInlineTag((n as Element).tagName.toLowerCase());
    if (block) text += " ";
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
    if (block) text += " ";
  };
  walk(root);
  return text;
}

/** Normalized (whitespace-coalesced and trimmed) text content of a node's subtree, and its language. */
export function normalizedNodeText(el: Node): NodeText {
  const languages = new Set<string>();
  const text = normalizeWhitespace(nodeText(el, languages), true).trim();
  return { text, language: sharedLanguage(languages) };
}

export interface NodeAria {
  name: string | null;
  description: string | null;
  visible: boolean;
}

// Elements whose `title` names them when nothing else does (HTML-AAM 4.1.9-4.1.11, 4.1.16), a pagebreak's being its label.
// Elsewhere a node's content names it, or `title` has a meaning of its own (abbreviations).
function titleNames(tagName: string, roles: GndRole[]): boolean {
  return ["img", "svg", "audio", "video"].includes(tagName) || roles.some((role) => titleNamedRoles.has(role));
}
const titleNamedRoles = new Set<GndRole>(["image", "math", "figure", "table", "pagebreak"]);

// One level of an IDREF list: each target's `aria-label`, else its text.
function referencedText(el: Element, attribute: string): string | null {
  const ids = [...new Set((el.getAttribute(attribute) ?? "").trim().split(/\s+/).filter(Boolean))];
  return labelText(ids.map((id) => el.ownerDocument.getElementById(id)).filter((n): n is HTMLElement => n !== null));
}

function labelText(nodes: Element[]): string | null {
  // Directly-referenced nodes count even when hidden (AccName "Hidden Not Referenced").
  const text = nodes.map((n) => n.getAttribute("aria-label") || nodeText(n, new Set())).join(" ");
  return normalizeWhitespace(text, true).trim() || null;
}

// The figcaption of a figure holding nothing else but img, which it names (HTML-AAM 4.1.10).
// "Nothing else" is approximated: the figure's text is the figcaption's, and it embeds nothing else.
function loneImageCaption(img: Element): string | null {
  const figure = img.closest("figure");
  const figcaption = figure?.querySelector(":scope > figcaption");
  if (!figure || !figcaption || nodeIsHidden(figcaption)) return null;
  if (normalizedNodeText(figure).text !== normalizedNodeText(figcaption).text) return null;
  const embedded = figure.querySelectorAll("img, svg, audio, video, object, iframe, embed, math");
  if ([...embedded].some((e) => e !== img)) return null;
  return labelText([figcaption]);
}

function attributeText(el: Element, attribute: string): string {
  return normalizeWhitespace(el.getAttribute(attribute) ?? "", true).trim();
}

/**
 * A node's accessible name and description, following a subset of
 * https://www.w3.org/TR/accname-1.2/ and https://www.w3.org/TR/html-aam-1.0/,
 * and whether the node is visible in the first place.
 */
export function extractNodeAria(el: Element, roles: GndRole[]): NodeAria {
  if (nodeIsHidden(el)) return { name: null, description: null, visible: false };

  // A presentational element has neither (WAI-ARIA), its content staying as content.
  if (roles.includes("presentation")) return { name: null, description: null, visible: true };

  const tagName = el.tagName.toLowerCase();
  // Roles which cannot be named (WAI-ARIA 5.2.8.6): paragraphs, captions, and elements with no role of
  // their own, which are generic, except a link.
  const namable = !roles.some((role) => role === "paragraph" || role === "caption") && (roles.length > 0 || (tagName === "a" && el.hasAttribute("href")));
  let name: string | null = null;
  let titleIsName = false;
  // A table's first child caption names it, else describes it (HTML-AAM 4.1.11, 4.2); a hidden one does neither.
  const firstCaption = tagName === "table" ? el.querySelector(":scope > caption") : null;
  const caption = firstCaption && !nodeIsHidden(firstCaption) ? firstCaption : null;
  let captionIsName = false;

  const labelledBy = referencedText(el, "aria-labelledby");
  const label = attributeText(el, "aria-label");
  if (labelledBy) {
    name = labelledBy;
    captionIsName = !!caption?.id && (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).includes(caption.id);
  } else if (label) {
    name = label;
  } else {
    let host: string | null = null;
    // An empty alt marks a decorative image, which no title names (HTML-AAM 4.1.10).
    let decorative = false;
    if (tagName === "img" && el.hasAttribute("alt")) {
      host = attributeText(el, "alt");
      decorative = !host;
    } else if (tagName === "img" && !el.hasAttribute("title")) {
      host = loneImageCaption(el);
    } else if (tagName === "svg") {
      const title = el.querySelector(":scope > title");
      if (title) host = normalizedNodeText(title).text;
    } else if (tagName === "math") {
      // MathML Core's spoken form, not part of AccName.
      host = attributeText(el, "alttext");
    } else if (caption) {
      host = labelText([caption]);
      captionIsName = !!host;
    }
    const title = attributeText(el, "title");
    if (host) {
      name = host;
    } else if (!decorative && title && titleNames(tagName, roles)) {
      name = title;
      titleIsName = true;
    }
  }

  // The first source present is the description, even when it resolves to nothing.
  let description: string | null = null;
  if (el.hasAttribute("aria-describedby")) {
    description = referencedText(el, "aria-describedby");
  } else if (el.hasAttribute("aria-description")) {
    description = attributeText(el, "aria-description") || null;
  } else if (tagName === "svg" && el.querySelector(":scope > desc")) {
    description = normalizedNodeText(el.querySelector(":scope > desc")!).text || null;
  } else if (caption && !captionIsName) {
    description = labelText([caption]);
  } else if (!titleIsName && titleNames(tagName, roles)) {
    description = attributeText(el, "title") || null;
  }

  return { name: namable ? name : null, description, visible: true };
}

const ssmlTags: Record<string, [string, Record<string, string>?]> = {
  em: ["emphasis"],
  b: ["emphasis"],
  i: ["emphasis", { level: "reduced" }],
  strong: ["emphasis", { level: "strong" }],
  br: ["break"],
};

/**
 * Maps an HTML element to the SSML tag its text should be wrapped in.
 * https://www.w3.org/TR/speech-synthesis11/#S3.2.2
 */
export function convertElementToSSMLTag(
  tagName: string,
): [string, Record<string, string>?] {
  return ssmlTags[tagName] ?? ["", undefined];
}

/** Elements whose entire subtree carries no user-facing content. */
export const skippedElements = new Set([
  "script",
  "style",
  "template",
  "noscript",
  "textarea",
  "select",
  "datalist",
  "iframe",
  // Ruby annotations would duplicate the base text when read aloud
  "rt",
  "rp",
  "rtc",
]);

const spanningRoles = new Set<GndRole>(["cell", "columnheader", "rowheader"]);

// HTML's rules for parsing non-negative integers, which allow a leading "+" and trailing garbage.
function parseNonNegativeInteger(value: string | null): number | undefined {
  const match = /^[\t\n\f\r ]*([+-]?)(\d+)/.exec(value ?? "");
  if (!match) return undefined;
  const n = parseInt(match[2], 10);
  return match[1] === "-" && n > 0 ? undefined : n;
}

/**
 * HTML's colspan/rowspan on <td>/<th>, else aria-colspan/aria-rowspan. A span of 1 is left out.
 * HTML clamps colspan to 1000 and rowspan to 65534, a colspan of 0 is 1, and a rowspan of 0 spans the rest of the row group.
 */
export function extractNodeSpans(el: Element, roles: GndRole[]): { colspan?: number; rowspan?: number } {
  if (!roles.some((role) => spanningRoles.has(role))) return {};
  const html = ["td", "th"].includes(el.tagName.toLowerCase());
  const read = (attribute: string) => parseNonNegativeInteger(el.getAttribute(html ? attribute : `aria-${attribute}`));
  const colspan = Math.min(read("colspan") || 1, html ? 1000 : Infinity);
  let rowspan = Math.min(read("rowspan") ?? 1, html ? 65534 : Infinity);
  if (rowspan === 0) rowspan = remainingRowsInGroup(el);
  return { colspan: colspan > 1 ? colspan : undefined, rowspan: rowspan > 1 ? rowspan : undefined };
}
