---
name: navigator-changes
description: Change or fix navigator and navigator-html-injectables code - keep EPUB and WebPub in step, talk to frames only through comms, put document-derived work in the blob builders, rebuild injectables before relying on them, and trace frame/comms paths before fixing. Use for any change under navigator/src or navigator-html-injectables/src.
---

# Navigator changes

## EPUB and WebPub stay in step

Every change to EPUB frame or navigator code is checked against its WebPub counterpart and applied there too, in the same change:

| EPUB | WebPub |
|---|---|
| `epub/EpubNavigator.ts` | `webpub/WebPubNavigator.ts` |
| `epub/frame/FrameManager.ts`, `epub/fxl/FXLFrameManager.ts` | `webpub/WebPubFrameManager.ts` |
| `epub/frame/FramePoolManager.ts` | `webpub/WebPubFramePoolManager.ts` |
| `epub/frame/FrameBlobBuilder.ts` | `webpub/WebPubBlobBuilder.ts` |
| `injection/epubInjectables.ts` | `injection/webpubInjectables.ts` |

Exception: WebPub has no security layer (CSP, frame sandboxing). Security features stay EPUB-only and their absence on WebPub isn't a gap.

## Frames

- The host never reads or changes a frame's DOM (`contentWindow`, `frame.window.document`). It talks to frames through comms, handled by modules in navigator-html-injectables.
- Work derived from a resource's document reads the resource through the publication, as `PublicationGuidedNavigationProvider` does for `makeGnd`, or happens in `FrameBlobBuilder`/`WebPubBlobBuilder`, which parse each resource before injection. Never from a frame's DOM, and not through a new injectables module.
- Don't add dependencies to navigator-html-injectables that would create a cycle (e.g. on `@readium/speech`).

## Rebuild injectables

Apps load navigator-html-injectables' built `dist`. After changing `navigator-html-injectables/src`, stop and have it rebuilt (`pnpm -F @readium/navigator-html-injectables build`) before continuing with navigator code that depends on it. Don't work around stale types with casts or changed imports.

## Frame, comms and scroll bugs

- Trace every caller and path first, including what each caller does with each returned value. Then make one minimal change.
- Never invent values callers act on (e.g. a `false` acknowledgement), and never change public contracts (`CommsAck`, `send()`, the registry and its garbage collection) without asking.
- Timing and scroll fixes can't be verified by reading code: say what was and wasn't checked in a real app before calling one done.

## Changelog and docs

Changes go under `## [Unreleased]` in `navigator/CHANGELOG.MD`, and anything a consumer sees goes in the matching guide in `navigator/docs/`. Changes to navigator-html-injectables get their own entry in its changelog.
