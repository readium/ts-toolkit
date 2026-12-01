# @readium/guided-navigation

Generates [Guided Navigation](https://github.com/readium/guided-navigation) (GND) documents from HTML and XHTML, as [`@readium/shared`](https://www.npmjs.com/package/@readium/shared) `GuidedNavigationDocument`/`GuidedNavigationObject` instances.

> [!WARNING]
> Breaking changes can ship in minor versions. Patch versions never contain breaking changes. Use a tilde range (`~x.y.z`) rather than a caret range, and check the changelog before upgrading to a new minor version.

## Installation

```sh
npm install @readium/guided-navigation
```

Needs DOM globals (`DOMParser`, `XMLSerializer`, `Range`, `CSS.escape`…): a browser, or a DOM implementation such as jsdom installed on `globalThis`. No HTML/XML parser is bundled.

## Building a GND document

```typescript
import { makeGnd } from "@readium/guided-navigation";

const gnd = makeGnd(`
  <section epub:type="chapter">
    <h1>Chapter One</h1>
    <p>It was a dark and stormy night.</p>
  </section>
`);
// gnd?.guided: GuidedNavigationObject[]
```

```typescript
function makeGnd(input: string | Element, mediaType?: GndMediaType, options?: GndGenerationOptions): GuidedNavigationDocument | undefined;
function parseMarkup(input: string | Element, mediaType?: GndMediaType, options?: GndGenerationOptions): GuidedNavigationObject[];
```

`input` is either raw markup, or a live, already-rendered element to convert in place — see `domRange` below for why that distinction matters. `mediaType` is `"text/html" | "application/xhtml+xml"`. Omit it to sniff from `input` (a string: XML declaration, `xmlns:epub`, XHTML doctype → XHTML, else HTML; an element: its own document's content type).

Malformed XHTML (an undeclared `epub:` prefix, an HTML entity like `&nbsp;`…) throws. Pass `{ htmlFallback: true }` in `options` to re-parse it as HTML instead.

`makeGnd` returns `undefined` when the input has no navigable content, since a document's `guided` can't be empty. `parseMarkup` returns the objects without the document wrapper, and an empty array in that case.

Pass the input's own href as `{ href }` to resolve every ref (`textref`, `imgref`, `audioref`, `videoref`) against it: with `OEBPS/text/chapter.xhtml`, `#p1` becomes `OEBPS/text/chapter.xhtml#p1` and `../images/a.png` becomes `OEBPS/images/a.png`. Refs come out URL-encoded (`my chapter.xhtml` becomes `my%20chapter.xhtml`), so pass an encoded href to get it back unchanged.

Use `serialize()` on the result to get the JSON.

## Text references (`textrefs`)

Off by default — it costs extra compute to generate. When on, every node with a role gets a `textref`: a link back to the element it came from, either `#id` (if it has one) or `#css(<selector>)`. It's a URI reference, not a Readium `Locator`.

```typescript
interface GndGenerationOptions {
  textrefs?: boolean | GndRole[] | TextrefOptions;
}

interface TextrefOptions {
  roles?: boolean | GndRole[]; // which roles get a reference; true = every role
  domRange?: boolean;          // also compute exact textNodeIndex/charOffset
  textFragment?: boolean;      // also append a WICG Text Fragment directive
}
```

```typescript
makeGnd(html, undefined, { textrefs: true });                       // every role
makeGnd(html, undefined, { textrefs: ["heading1", "paragraph"] });  // just these roles
```

Whatever the option, a node with no text, children or other ref of its own (e.g. `<hr>`, or `<span role="img" aria-label="…">`) always gets a `textref` to its element, since the schema requires one of them. So does every `math` node, to locate it.

`roles` also accepts `"leaf-text"`, not a real GND role — it matches a roleless block that owns its own text directly (e.g. a `<div>` standing in for `<p>`, no role, no semantic tag). `true` already includes it; in an array, add it explicitly:

```typescript
makeGnd(html, undefined, { textrefs: ["leaf-text"] });               // only roleless leaf-text blocks
makeGnd(html, undefined, { textrefs: ["leaf-text", "heading1"] });   // that, plus real headings
```

`domRange` makes the reference more precise: `#domrange(...)`, pointing at the exact text node and character offset, not just the element. This only works if you pass a live DOM element as `input` (not an HTML string) — pass a string and `domRange` is silently skipped, because a string gets parsed into a detached copy you can't point back to:

```typescript
makeGnd(document.querySelector("article")!, undefined, {
  textrefs: { roles: true, domRange: true },
});
```

`cssSelector` and `domRange` prefer an id, then a unique class or tag, falling back to `tag:nth-child(n)` only when none of those disambiguate a node from its siblings. That fallback (and `domRange`'s text-node index/offset, which is positional regardless) is only accurate against the DOM as it existed at generation time.

`textFragment` adds a [WICG Text Fragment](https://wicg.github.io/scroll-to-text-fragment/) directive on top of whatever reference you already have, e.g. `#css(p.foo):~:text=It%20was...`. It only needs the text, so — unlike `domRange` — it works fine with a plain HTML string:

```typescript
makeGnd(html, undefined, { textrefs: { roles: true, textFragment: true } });
```

The directive is generated by Google's [text-fragments-polyfill](https://github.com/GoogleChromeLabs/text-fragments-polyfill) (via `@readium/helpers`). If the node's text is unique in the document, that text is the whole directive. If it's repeated (e.g. the same heading twice), the polyfill adds a bit of surrounding text so it matches only one spot. If it still can't make it unique, no directive is generated.

If the node's text is too long, the polyfill only keeps the first few words and the last few words (`textStart` and `textEnd`), instead of the whole thing.

Use `decodeTextref({ textref })` to read a `textref` back. It returns:

```typescript
{ href?, cssSelector?, domRange?, text?, fragment? }
```

- `href` → the resource named before the fragment, when there is one (`chapter.xhtml#css(...)`)

- Exact match (one quote) → `text: { highlight, before?, after? }`
- Range (the `textStart`/`textEnd` case above) → `fragment` (the raw `:~:text=...` string)

A `textref` always references the node's own content, so `#id`, `#css(...)` and `#domrange(...)` all locate it. It returns `undefined` when there's nothing to locate, e.g. a `textref` naming a whole resource. `combineDomRangeTextrefs(first, last)` joins two decoded `domRange` references into one spanning both, as long as they're in the same resource.

The lower-level pieces are exported too: `encodeCssSelectorFragment(selector)`/`decodeCssSelectorFragment(textref)` for `#css(...)`, and `encodeDomRangeFragment(domRange)`/`decodeDomRangeFragment(textref)` for `#domrange(...)` (a `DomRangeJSON`: `{ start: { cssSelector, textNodeIndex, charOffset? }, end?: {...} }`, the RWPM shape behind `@readium/shared`'s `DomRange`).

## Objects

- **`role`** can have multiple entries: tag name, ARIA `role`, `epub:type` all contribute, in that order (e.g. `<section epub:type="chapter">` → `["section", "chapter"]`). `role="presentation"`/`"none"` overrides everything to `["presentation"]`.
- **`text`** carries `ssml` when the text needs it (inline formatting, a language shift, an abbreviation, or an embedded footnote/pagebreak/image mid-sentence). `ssml` marks embedded objects with a `<readium:noteref id="..." />`-style placeholder whose `id` matches a sibling in `children`. `plain` alongside it is the text as written, link words included, with footnotes, pagebreaks and images left out. It doesn't say where embedded objects sit: use `ssml` for that.
- **`math`** nodes carry MathML as-is in `text.ssml` (`<math xmlns="http://www.w3.org/1998/Math/MathML">…</math>`), or other `role="math"` markup's content in `text.plain`, with `alttext`/`aria-label` as `name`.
- **`imgref`/`audioref`/`videoref`** are a media element's `src`. **`textref`** locates the node's own content (see [Text references](#text-references-textrefs)). A link's destination isn't kept: links, `backlink`, `biblioref` and `glossref` carry their text, and `biblioref`/`glossref` embed their target as `children`.
- **`name`** and **`description`** are a node's accessible name (`aria-labelledby`, `aria-label`, `alt`...) and description (`aria-describedby`, `aria-description`...), per [AccName 1.2](https://www.w3.org/TR/accname-1.2/). They never replace a node's content, except an image's (`img`, `role="img"`, `<svg>`), whose children [WAI-ARIA](https://www.w3.org/TR/wai-aria-1.2/#childrenArePresentational) makes presentational. A table's `<caption>` is its name, or its description when ARIA names the table. A `<figcaption>` names only an image with no `alt` or `title` that is alone in its figure. Both stay `caption` objects, their blocks keeping their own text.
- Empty/presentational/`aria-hidden`/`hidden` content and role-less wrapper `<div>`s are dropped from the tree, not kept as empty nodes.
- A block whose only child has no role/id/ref of its own gets that child's text hoisted into it: `<p><em>Cover</em></p>` → `{ role: ["paragraph"], text: { plain: "Cover" } }`, not a nested anonymous child. A child carrying its own ref, or text substituted from `aria-label`, is never hoisted: `<p><a href="..." aria-label="Go">Cover</a></p>` → `{ role: ["paragraph"], children: [{ text: { plain: "Go" } }] }`.

When `text` comes from `aria-label`/`aria-labelledby` instead of the element's content, it isn't on the page. `isAriaSubstituted(object)` tells such objects apart, and `substitutedOwnSelector(object)` returns a substituted link's own CSS selector, its box when no `textref` locates it. Both only know about objects returned by `parseMarkup`/`makeGnd`, not deserialized ones.

## Footnotes and pagebreaks

Both are read out of narrative order, so the converter handles them specially:

- **`noteref`** (`<a role="doc-noteref" href="#note1">`) resolves its `href` and embeds the target's whole subtree as `children` — no second lookup needed. Unresolvable hrefs get a plain `textref` child instead. The footnote is suppressed from also appearing at its original location — except when that location is inside an `endnotes` section, where it's kept so the section's own list isn't left silent. The kept footnote keeps its id, and the noteref gets a generated one (`noteref1`…) instead.
- **`pagebreak`** (`<span epub:type="pagebreak" title="42">`) carries its label as `text`. Mid-sentence, it's a `<readium:pagebreak id="..." />` placeholder in that sentence's `ssml`, with the pagebreak node as a sibling `children` entry.

## Roles

Three independent sources, mapped in [`src/roles.ts`](src/roles.ts):

1. **Element type** — `<h1>` → `heading1`, `<nav>` → `navigation`, `<blockquote>` → `blockquote`, etc.
2. **ARIA role** — `role="doc-chapter"` → `chapter`, `role="figure"` → `figure`, etc. `role="heading"` reads its level from `aria-level` (default `2`).
3. **`epub:type`** — `epub:type="chapter"` → `chapter`, `epub:type="pagebreak"` → `pagebreak`, etc. (XHTML only, see below).

## `epub:type` requires XHTML

`epub:type` only means anything in namespace-aware XHTML. Pass a complete XHTML document (`xmlns:epub` on the root):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><meta charset="utf-8"/><title>...</title></head>
<body>
  <section epub:type="chapter">...</section>
</body>
</html>
```

ARIA roles and native elements work as plain HTML fragments.

## Fixtures

[`fixtures/`](fixtures/README.md) is a language-agnostic conformance suite for HTML → GND, shipped with the package.

## Development

```sh
pnpm run test    # Jest
pnpm run build   # outputs dist/ and types/
pnpm run generate-fixtures-manifest
```
