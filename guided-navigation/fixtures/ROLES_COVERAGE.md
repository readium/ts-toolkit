# Fixture Coverage

Every role currently covered by a fixture in this directory, generated from
`fixtures/*/meta.json` by `scripts/build-fixtures-manifest.js` — do not
hand-edit this file. Run `npm run generate-fixtures-manifest` after adding,
renaming, or removing a fixture.

| Role | Fixtures |
| --- | --- |
| `abbreviation` | `abbreviation-acronym-html-native`, `abbreviation-before-formatting`, `abbreviation-before-image`, `abbreviation-html-native`, `abbreviation-language`, `abbreviation-line-break`, `abbreviation-nested`, `abbreviation-nested-emphasis`, `abbreviation-nested-term`, `abbreviation-nested-term-punctuation`, `abbreviation-no-title`, `abbreviation-period-mid-sentence`, `abbreviation-period-sentence-end`, `abbreviation-spanning-terms`, `abbreviation-with-image`, `abbreviation-with-svg-and-math` |
| `abstract` | `abstract-epub-type`, `abstract-role-aria` |
| `accessible-description` | `description-roleless-lone-child`, `description-roleless-wrapper` |
| `accessible-name` | `accessible-name-labelledby-aria-hidden`, `accessible-name-labelledby-hidden-attribute` |
| `acknowledgments` | `acknowledgments-epub-type`, `acknowledgments-role-aria` |
| `afterword` | `afterword-epub-type`, `afterword-role-aria` |
| `appendix` | `appendix-epub-type`, `appendix-role-aria` |
| `article` | `article-html-native`, `article-role-aria` |
| `aside` | `aside-epub-type`, `aside-html-native` |
| `audio` | `audio-aria-hidden-suppresses`, `audio-described-by-describedby`, `audio-has-no-host-language-source`, `audio-html-native`, `audio-in-a-figure-gets-the-caption`, `audio-named-by-title`, `audio-no-description`, `audio-with-source-children` |
| `backlink` | `backlink-epub-type`, `backlink-role-aria` |
| `bibliography` | `bibliography-epub-type`, `bibliography-role-aria` |
| `biblioref` | `biblioref-epub-type`, `biblioref-role-aria`, `biblioref-target-descendant-ids`, `biblioref-target-in-bibliography-role-aria`, `biblioref-target-mixed-content` |
| `blockquote` | `blockquote-html-native`, `blockquote-role-aria`, `nested-blockquote` |
| `body` | `body-html-native` |
| `bubble` | `bubble-epub-type` |
| `chapter` | `chapter-epub-type`, `chapter-role-aria`, `redundant-role-body-chapter`, `redundant-role-nested-chapter` |
| `colophon` | `colophon-epub-type`, `colophon-role-aria` |
| `complementary` | `complementary-role-aria` |
| `conclusion` | `conclusion-epub-type`, `conclusion-role-aria` |
| `cover` | `cover-epub-type`, `cover-role-aria` |
| `credit` | `credit-epub-type`, `credit-role-aria` |
| `credits` | `credits-epub-type`, `credits-role-aria` |
| `dedication` | `dedication-epub-type`, `dedication-role-aria` |
| `definition` | `definition-epub-type`, `definition-html-native`, `definition-role-aria` |
| `description` | `description-epub-type` |
| `details` | `details-html-native`, `details-summary-html-native` |
| `endnotes` | `endnotes-epub-type`, `endnotes-role-aria` |
| `epigraph` | `epigraph-epub-type`, `epigraph-role-aria` |
| `epilogue` | `epilogue-epub-type`, `epilogue-role-aria` |
| `errata` | `errata-epub-type`, `errata-role-aria` |
| `example` | `example-epub-type`, `example-role-aria` |
| `figure` | `figure-aria-label-caption`, `figure-basic-html-native`, `figure-basic-role-aria`, `figure-caption-block-content`, `figure-caption-element-html-native`, `figure-caption-element-role-aria`, `figure-caption-glossref`, `figure-caption-html-native`, `figure-caption-noteref`, `figure-caption-role-aria`, `figure-credit-nested-in-aria-labelledby-caption`, `figure-credit-nested-in-caption`, `figure-credit-role-aria`, `figure-describedby`, `figure-describedby-with-content`, `figure-epub-type`, `figure-labelledby-caption-noteref`, `figure-no-description`, `language-figcaption`, `language-figcaption-credit`, `language-figcaption-switches`, `language-figcaption-switches-throughout` |
| `footnote` | `footnote-epub-type`, `footnote-role-aria`, `noteref-target-in-endnotes-epub-type`, `noteref-target-in-endnotes-role-aria` |
| `foreword` | `foreword-epub-type`, `foreword-role-aria` |
| `glossary` | `glossary-epub-type`, `glossary-role-aria` |
| `glossref` | `glossref-epub-type`, `glossref-role-aria`, `glossref-role-aria-mid-sentence`, `glossref-sole-content`, `glossref-target-in-glossary-role-aria`, `glossref-target-percent-encoded` |
| `header` | `header-html-native` |
| `heading` | `heading-html-native`, `heading-role-aria` |
| `image` | `figure-caption-image-with-sibling-content`, `figure-caption-names-lone-image`, `image-alt-and-title`, `image-alt-html-native`, `image-aria-description`, `image-aria-description-cancels-presentational-role`, `image-aria-hidden-false-does-not-suppress`, `image-aria-hidden-is-case-insensitive`, `image-aria-hidden-suppresses`, `image-aria-label-beats-alt`, `image-aria-label-cancels-presentational-role`, `image-decorative-alt-rescued-by-aria-label`, `image-describedby-beats-aria-description`, `image-describedby-cancels-presentational-role`, `image-describedby-dangling`, `image-describedby-empty-target`, `image-description-from-describedby`, `image-empty-alt-with-title`, `image-figcaption-blocked-by-a-second-image`, `image-figcaption-blocked-by-alt`, `image-figcaption-blocked-by-title`, `image-figcaption-captions-a-named-image`, `image-figcaption-holding-an-image-still-captions`, `image-figcaption-not-first-child-still-captions`, `image-inside-the-figcaption-has-no-caption`, `image-labelledby-all-dangling-falls-through`, `image-labelledby-cancels-presentational-role`, `image-labelledby-resolves-multiple-ids`, `image-labelledby-target-with-aria-label`, `image-labelledby-text-is-whitespace-normalised`, `image-nested-figure-uses-the-nearest-figcaption`, `image-no-description`, `image-role-aria`, `image-role-is-case-insensitive`, `image-role-none-suppresses`, `image-role-token-list-first-token-wins`, `image-role-token-list-first-token-wins-the-other-way`, `image-svg-title-and-desc`, `image-title-only`, `image-two-images-share-the-caption-first`, `image-two-images-share-the-caption-second`, `image-unvalidated-role-token`, `image-whitespace-only-alt-is-decorative`, `image-wrapping-figcaption-names-but-does-not-caption`, `svg-aria-hidden-suppresses-svg`, `svg-aria-label-beats-svg-title`, `svg-desc-without-title`, `svg-describedby-beats-svg-desc`, `svg-nested-desc-is-ignored`, `svg-nested-title-is-ignored`, `svg-role-presentation-suppresses-svg`, `svg-title-attribute-names-without-a-title-child`, `svg-title-child-beats-title-attribute`, `svg-title-names` |
| `index` | `index-epub-type`, `index-role-aria` |
| `introduction` | `introduction-epub-type`, `introduction-role-aria` |
| `landmarks` | `landmarks-epub-type` |
| `language` | `language-block`, `language-block-empty-lang`, `language-document`, `language-inline-case-insensitive`, `language-inline-case-insensitive-ssml`, `language-inline-empty-lang`, `language-inline-empty-lang-formatted`, `language-inline-empty-lang-only`, `language-inline-empty-lang-undeclared`, `language-inline-lang-attribute`, `language-inline-nested`, `language-inline-repeated`, `language-inline-two-languages`, `language-xml-lang-empty-html-inherits`, `language-xml-lang-empty-html-lang-applies`, `language-xml-lang-empty-xhtml`, `language-xml-lang-over-lang` |
| `link` | `language-link-switches`, `link-containing-image`, `link-containing-pagebreak`, `link-content-conversion`, `link-content-identity`, `link-content-words`, `table-cell-link` |
| `list` | `list-aria-posinset-setsize`, `list-epub-type`, `list-html-native`, `list-item-posinset-override`, `list-item-value-override`, `list-ordered-html-native`, `list-ordered-reversed`, `list-ordered-start`, `list-role-aria` |
| `loa` | `loa-epub-type` |
| `loi` | `loi-epub-type` |
| `lot` | `lot-epub-type` |
| `lov` | `lov-epub-type` |
| `main` | `main-html-native`, `main-role-aria` |
| `math` | `math-html-native`, `math-inline`, `math-no-description`, `math-role-aria` |
| `navigation` | `navigation-html-native`, `navigation-role-aria` |
| `noteref` | `noteref-after-closing-straight-quote`, `noteref-after-closing-straight-quote-split`, `noteref-aria-label`, `noteref-enclosed-across-formatting`, `noteref-enclosed-adjacent-pairs`, `noteref-enclosed-adjacent-text`, `noteref-enclosed-before-formatting`, `noteref-enclosed-guillemets-french`, `noteref-enclosed-quotes-chinese`, `noteref-enclosed-quotes-german`, `noteref-enclosed-quotes-swedish`, `noteref-enclosed-straight-quotes`, `noteref-in-lone-block`, `noteref-role-aria`, `noteref-target-malformed-escape`, `noteref-target-percent-encoded` |
| `notice` | `notice-epub-type`, `notice-role-aria` |
| `pagebreak` | `pagebreak-epub-type`, `pagebreak-role-aria` |
| `pagelist` | `pagelist-epub-type`, `pagelist-role-aria` |
| `panel` | `panel-epub-type`, `panel-object-role-img`, `panel-role-img-labelled`, `panel-svg-epub-type` |
| `panelGroup` | `panel-group-epub-type` |
| `paragraph` | `paragraph-basic`, `role-cancelled-presentation-no-fallback` |
| `part` | `part-epub-type`, `part-role-aria` |
| `preface` | `preface-epub-type`, `preface-role-aria` |
| `preformatted` | `preformatted-html-native` |
| `presentation` | `heading-role-presentation`, `hidden-aria-hidden-html-native`, `hidden-attribute-html-native`, `image-decorative-empty-alt`, `image-decorative-role-presentation`, `image-decorative-whitespace-alt`, `listitem-role-presentation`, `presentation-role-aria`, `table-nested-in-presentation-table`, `table-role-presentation-explicit-cell`, `table-role-presentation-html-native`, `table-role-presentation-role-aria`, `table-role-presentation-sectioning` |
| `prologue` | `prologue-epub-type`, `prologue-role-aria` |
| `pullquote` | `pullquote-epub-type`, `pullquote-role-aria` |
| `qna` | `qna-epub-type`, `qna-role-aria` |
| `region` | `region-role-aria` |
| `section` | `nested-section`, `section-html-native` |
| `separator` | `separator-html-native`, `separator-role-aria`, `separator-with-glyphs` |
| `sound` | `sound-epub-type` |
| `subtitle` | `subtitle-epub-type`, `subtitle-role-aria` |
| `summary` | `summary-html-native` |
| `table` | `table-aria-hidden-suppresses-the-table`, `table-aria-label-caption`, `table-body-alone`, `table-caption`, `table-caption-abbreviation`, `table-caption-aria-describedby`, `table-caption-aria-labelledby`, `table-caption-biblioref`, `table-caption-block-content`, `table-caption-element-html-native`, `table-caption-glossref`, `table-caption-hidden`, `table-caption-language-switch`, `table-caption-link`, `table-caption-noteref`, `table-caption-role-aria`, `table-cell-abbreviation`, `table-cell-noteref`, `table-colspan-html-native`, `table-colspan-role-aria`, `table-describedby-describes-the-table`, `table-epub-type`, `table-html-native`, `table-in-role-none-wrapper`, `table-labelledby-beats-caption`, `table-nested-html-native`, `table-nested-role-aria`, `table-no-headers`, `table-role-aria`, `table-role-presentation-suppresses-the-table`, `table-rowgroup-role-aria`, `table-rowspan-html-native`, `table-rowspan-role-aria`, `table-rowspan-zero-html-native`, `table-rowspan-zero-role-aria`, `table-sectioning`, `table-th-no-scope`, `table-title-describes-a-captioned-table`, `table-title-no-caption` |
| `term` | `term-epub-type`, `term-html-native`, `term-role-aria`, `term-span-in-dt` |
| `tip` | `tip-epub-type`, `tip-role-aria` |
| `toc` | `toc-epub-type`, `toc-role-aria` |
| `video` | `video-aria-hidden-suppresses`, `video-html-native`, `video-in-a-figure-gets-the-caption`, `video-no-description`, `video-title-describes-when-aria-label-names` |

345 fixtures across 78 roles.
