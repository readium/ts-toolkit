import { normalizeWhitespace } from "./text.ts";
import type { GndRole } from "./types.ts";
import { isAriaHidden, isInlineTag } from "./dom.ts";
import { nodeLanguage, sharedLanguage } from "./language.ts";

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
  // The name's language, for when it stands in for the node's text.
  nameLanguage: string;
  description: string | null;
  visible: boolean;
}

// Elements whose `title` names them when nothing else does (HTML-AAM 4.1.9-4.1.11, 4.1.16).
// Elsewhere a node's content names it, or `title` has a meaning of its own (abbreviations, pagebreaks).
function titleNames(tagName: string, roles: GndRole[]): boolean {
  return ["img", "svg", "audio", "video"].includes(tagName) || roles.some((role) => titleNamedRoles.has(role));
}
const titleNamedRoles = new Set<GndRole>(["image", "math", "figure", "table"]);

// One level of an IDREF list: each target's `aria-label`, else its text.
function referencedText(el: Element, attribute: string): { text: string; language: string } | null {
  const ids = [...new Set((el.getAttribute(attribute) ?? "").trim().split(/\s+/).filter(Boolean))];
  return labelText(ids.map((id) => el.ownerDocument.getElementById(id)).filter((n): n is HTMLElement => n !== null));
}

function labelText(nodes: Element[]): { text: string; language: string } | null {
  if (nodes.length === 0) return null;
  let text = "";
  const languages = new Set<string>();
  // Directly-referenced nodes count even when hidden (AccName "Hidden Not Referenced").
  nodes.forEach((n, i) => {
    const label = n.getAttribute("aria-label");
    if (label) {
      text += label;
      languages.add(nodeLanguage(n));
    } else {
      text += nodeText(n, languages);
    }
    if (i < nodes.length - 1) text += " ";
  });
  const normalized = normalizeWhitespace(text, true).trim();
  return normalized ? { text: normalized, language: sharedLanguage(languages) } : null;
}

// The figcaption of a figure holding nothing else but img, which it names (HTML-AAM 4.1.10).
// "Nothing else" is approximated: the figure's text is the figcaption's, and it embeds nothing else.
function loneImageCaption(img: Element): { text: string; language: string } | null {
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
  if (nodeIsHidden(el)) return { name: null, nameLanguage: "", description: null, visible: false };

  // A presentational element has neither (WAI-ARIA), its content staying as content.
  if (roles.includes("presentation")) return { name: null, nameLanguage: "", description: null, visible: true };

  const tagName = el.tagName.toLowerCase();
  // Roles which cannot be named (WAI-ARIA 5.2.8.6): paragraphs, captions, and elements with no role of
  // their own, which are generic, except a link.
  const namable = !roles.some((role) => role === "paragraph" || role === "caption") && (roles.length > 0 || (tagName === "a" && el.hasAttribute("href")));
  let name: string | null = null;
  let nameLanguage = "";
  let titleIsName = false;
  // A table's first child caption names it, else describes it (HTML-AAM 4.1.11, 4.2); a hidden one does neither.
  const firstCaption = tagName === "table" ? el.querySelector(":scope > caption") : null;
  const caption = firstCaption && !nodeIsHidden(firstCaption) ? firstCaption : null;
  let captionIsName = false;

  const labelledBy = referencedText(el, "aria-labelledby");
  const label = attributeText(el, "aria-label");
  if (labelledBy) {
    name = labelledBy.text;
    nameLanguage = labelledBy.language;
    captionIsName = !!caption?.id && (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).includes(caption.id);
  } else if (label) {
    name = label;
    nameLanguage = nodeLanguage(el);
  } else {
    let host = "";
    let hostLanguage = nodeLanguage(el);
    // An empty alt marks a decorative image, which no title names (HTML-AAM 4.1.10).
    let decorative = false;
    if (tagName === "img" && el.hasAttribute("alt")) {
      host = attributeText(el, "alt");
      decorative = !host;
    } else if (tagName === "img" && !el.hasAttribute("title")) {
      const captionText = loneImageCaption(el);
      if (captionText) {
        host = captionText.text;
        hostLanguage = captionText.language;
      }
    } else if (tagName === "svg") {
      const title = el.querySelector(":scope > title");
      if (title) host = normalizedNodeText(title).text;
    } else if (tagName === "math") {
      // MathML Core's spoken form, not part of AccName.
      host = attributeText(el, "alttext");
    } else if (caption) {
      const captionText = labelText([caption]);
      if (captionText) {
        host = captionText.text;
        hostLanguage = captionText.language;
        captionIsName = true;
      }
    }
    const title = attributeText(el, "title");
    if (host) {
      name = host;
      nameLanguage = hostLanguage;
    } else if (!decorative && title && titleNames(tagName, roles)) {
      name = title;
      nameLanguage = nodeLanguage(el);
      titleIsName = true;
    }
  }

  // The first source present is the description, even when it resolves to nothing.
  let description: string | null = null;
  if (el.hasAttribute("aria-describedby")) {
    description = referencedText(el, "aria-describedby")?.text ?? null;
  } else if (el.hasAttribute("aria-description")) {
    description = attributeText(el, "aria-description") || null;
  } else if (tagName === "svg" && el.querySelector(":scope > desc")) {
    description = normalizedNodeText(el.querySelector(":scope > desc")!).text || null;
  } else if (caption && !captionIsName) {
    description = labelText([caption])?.text ?? null;
  } else if (!titleIsName && titleNames(tagName, roles)) {
    description = attributeText(el, "title") || null;
  }

  return namable ? { name, nameLanguage, description, visible: true } : { name: null, nameLanguage: "", description, visible: true };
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
