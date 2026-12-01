import { normalizeWhitespace } from "./text.ts";
import { hasExplicitRole } from "./roles.ts";
import type { GndRole } from "./types.ts";
import { nodeLanguage, sharedLanguage } from "./language.ts";

function nodeIsHidden(el: Element): boolean {
  if (el.getAttribute("aria-hidden") === "true") return true;
  if (el.hasAttribute("hidden")) return true;
  return false;
}

export interface NodeText {
  text: string;
  // Shared by all of the text, unknown ("") when parts of it are in different languages.
  language: string;
}

// Raw text of a subtree, adding each non-blank text node's language to `languages`. Explicit-role
// descendants can be skipped: they're spoken separately, so their text would be doubled up.
function nodeText(root: Node, excludeExplicitRoles: boolean, languages: Set<string>): string {
  let text = "";
  const walk = (n: Node, isRoot: boolean) => {
    if (n.nodeType === 3 /* TEXT_NODE */) {
      const value = n.nodeValue ?? "";
      text += value;
      if (value.trim()) languages.add(nodeLanguage(n.parentElement));
      return;
    }
    if (excludeExplicitRoles && n.nodeType === 1 /* ELEMENT_NODE */ && !isRoot && hasExplicitRole(n as Element)) return;
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c, false);
  };
  walk(root, true);
  return text;
}

/** Normalized (whitespace-coalesced and trimmed) text content of a node's subtree, and its language. */
export function normalizedNodeText(el: Node): NodeText {
  const languages = new Set<string>();
  const text = normalizeWhitespace(nodeText(el, false, languages), true).trim();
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
  const nodes = ids.map((id) => el.ownerDocument.getElementById(id)).filter((n): n is HTMLElement => n !== null);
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
      text += nodeText(n, true, languages);
    }
    if (i < nodes.length - 1) text += " ";
  });
  const normalized = normalizeWhitespace(text, true).trim();
  return normalized ? { text: normalized, language: sharedLanguage(languages) } : null;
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

  const tagName = el.tagName.toLowerCase();
  let name: string | null = null;
  let nameLanguage = "";
  let titleIsName = false;

  const labelledBy = referencedText(el, "aria-labelledby");
  const label = attributeText(el, "aria-label");
  if (labelledBy) {
    name = labelledBy.text;
    nameLanguage = labelledBy.language;
  } else if (label) {
    name = label;
    nameLanguage = nodeLanguage(el);
  } else {
    let host = "";
    // An empty alt marks a decorative image, which no title names (HTML-AAM 4.1.10).
    let decorative = false;
    if (tagName === "img" && el.hasAttribute("alt")) {
      host = attributeText(el, "alt");
      decorative = !host;
    } else if (tagName === "svg") {
      const title = el.querySelector(":scope > title");
      if (title) host = normalizedNodeText(title).text;
    } else if (tagName === "math") {
      // MathML Core's spoken form, not part of AccName.
      host = attributeText(el, "alttext");
    }
    const title = attributeText(el, "title");
    if (host) {
      name = host;
    } else if (!decorative && title && titleNames(tagName, roles)) {
      name = title;
      titleIsName = true;
    }
    if (name) nameLanguage = nodeLanguage(el);
  }

  // The first source present is the description, even when it resolves to nothing.
  let description: string | null = null;
  if (el.hasAttribute("aria-describedby")) {
    description = referencedText(el, "aria-describedby")?.text ?? null;
  } else if (el.hasAttribute("aria-description")) {
    description = attributeText(el, "aria-description") || null;
  } else if (tagName === "svg" && el.querySelector(":scope > desc")) {
    description = normalizedNodeText(el.querySelector(":scope > desc")!).text || null;
  } else if (!titleIsName && titleNames(tagName, roles)) {
    description = attributeText(el, "title") || null;
  }

  return { name, nameLanguage, description, visible: true };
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
