import { Layout, Link, Locator, LocatorLocations, LocatorText, Profile, Publication, ReadingProgression, Timeline, TimelineItem, getCssSelector, getHtmlId } from "@readium/shared";
import { decodeFragmentComponent } from "@readium/helpers";
import { Configurable, ConfigurableSettings, LineLengths, ProgressionRange, VisualNavigator, VisualNavigatorViewport } from "../index.ts";
import { FramePoolManager } from "./frame/FramePoolManager.ts";
import { FXLFramePoolManager } from "./fxl/FXLFramePoolManager.ts";
import { CommsEventKey, ContextMenuEvent, DecorationActivatedEvent, DecorationPointerEnterData, DecorationPointerLeaveData, FXLModules, ModuleLibrary, ModuleName, ReflowableModules, BasicTextSelection, FrameClickEvent, SuspiciousActivityEvent, KeyboardPeripheralEvent, TextLayout, PointedPieceRequest, PointedPieceResponse, PointedPieceRule } from "@readium/navigator-html-injectables";
import { ClassName, ClassNamedNavigator } from "../classnames/index.ts";
import { ClassNameGroups } from "../classnames/ClassNameGroups.ts";
import { Decoration, OnDecorationActivatedEvent, OnDecorationPointerEnterEvent, OnDecorationPointerLeaveEvent, DecorationObserver, DecorableNavigator, DecoratorConfig, decorationsEqual, resolveDecorationForWire, supportsDecorationStyle as canRenderDecorationStyle, DecorationStyleType } from "../decorations/index.ts";
import * as path from "path-browserify";
import { FXLFrameManager } from "./fxl/FXLFrameManager.ts";
import { isTypedOMSupported } from "./fxl/FXLPeripherals.ts";
import { FrameManager } from "./frame/FrameManager.ts";
import { IEpubPreferences, EpubPreferences } from "./preferences/EpubPreferences.ts";
import { IEpubDefaults, EpubDefaults } from "./preferences/EpubDefaults.ts";
import { EpubSettings } from "./preferences/index.ts";
import { EpubPreferencesEditor } from "./preferences/EpubPreferencesEditor.ts";
import { ReadiumCSS } from "./css/ReadiumCSS.ts";
import { RSProperties, UserProperties } from "./css/Properties.ts";
import { getContentWidth } from "../helpers/dimensions.ts";
import { Injector } from "../injection/Injector.ts";
import { createReadiumEpubRules } from "../injection/epubInjectables.ts";
import { IInjectableRule, IInjectablesConfig } from "../injection/Injectable.ts";
import { IContentProtectionConfig, IKeyboardPeripheralsConfig, KeyboardPeripheralEventData } from "../Navigator.ts";
import { NavigatorProtector, NAVIGATOR_SUSPICIOUS_ACTIVITY_EVENT } from "../protection/NavigatorProtector.ts";
import { KeyboardPeripherals, NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT } from "../peripherals/KeyboardPeripherals.ts";
import { getScriptMode } from "../helpers/scriptMode.ts";
import { UpgradeInsecureRequests } from "./frame/FrameBlobBuilder.ts";

export type { UpgradeInsecureRequests };

export type ManagerEventKey = "zoom";

export interface EpubNavigatorConfiguration {
    preferences: IEpubPreferences;
    defaults: IEpubDefaults;
    injectables?: IInjectablesConfig;
    contentProtection?: IContentProtectionConfig;
    keyboardPeripherals?: IKeyboardPeripheralsConfig;
    decoratorConfig?: DecoratorConfig;
    upgradeInsecureRequests?: UpgradeInsecureRequests;
}

export interface EpubNavigatorListeners {
    frameLoaded: (wnd: Window) => void;
    positionChanged: (locator: Locator) => void;
    viewportChanged: (viewport: VisualNavigatorViewport) => void;
    timelineItemChanged: (item: TimelineItem | undefined) => void;
    tap: (e: FrameClickEvent) => boolean; // Return true to prevent handling here
    click: (e: FrameClickEvent) => boolean;  // Return true to prevent handling here
    zoom: (scale: number) => void;
    miscPointer: (amount: number) => void;
    scroll: (delta: number) => void;
    customEvent: (key: string, data: unknown) => void;
    handleLocator: (locator: Locator) => boolean; // Return true to prevent handling here
    textSelected: (selection: BasicTextSelection) => void;
    contentProtection: (type: string, data: SuspiciousActivityEvent) => void;
    contextMenu: (data: ContextMenuEvent) => void;
    peripheral: (data: KeyboardPeripheralEventData) => void;
    // showToc: () => void;
}

// Expired comms callbacks are dropped, never called.
const POINTED_PIECE_TIMEOUT = 1000;
const FIRST_VISIBLE_ELEMENT_TIMEOUT = 1000;
// Placeholder origin so URL can normalize in-document link fragments.
const BASE = "https://navigator.invalid/";

const defaultListeners = (listeners: EpubNavigatorListeners): EpubNavigatorListeners => ({
    frameLoaded: listeners.frameLoaded || (() => {}),
    positionChanged: listeners.positionChanged || (() => {}),
    viewportChanged: listeners.viewportChanged || (() => {}),
    timelineItemChanged: listeners.timelineItemChanged || (() => {}),
    tap: listeners.tap || (() => false),
    click: listeners.click || (() => false),
    zoom: listeners.zoom || (() => {}),
    miscPointer: listeners.miscPointer || (() => {}),
    scroll: listeners.scroll || (() => {}),
    customEvent: listeners.customEvent || (() => {}),
    handleLocator: listeners.handleLocator || (() => false),
    textSelected: listeners.textSelected || (() => {}),
    contentProtection: listeners.contentProtection || (() => {}),
    contextMenu: listeners.contextMenu || (() => {}),
    peripheral: listeners.peripheral || (() => {}),
})

function sameIds(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((id, i) => id === b[i]);
}

export class EpubNavigator extends VisualNavigator implements Configurable<ConfigurableSettings, EpubPreferences>, DecorableNavigator, ClassNamedNavigator {
    private readonly pub: Publication;
    private readonly container: HTMLElement;
    private readonly listeners: EpubNavigatorListeners;
    private framePool!: FramePoolManager | FXLFramePoolManager;
    private _destroyed = false;
    private positions!: Locator[];
    private currentLocation!: Locator;
    private _currentTimelineItem: TimelineItem | undefined;
    private _visibleFragmentIds: string[] = [];
    private _notifiedVisibleFragmentIds: string[] = [];
    private _timelineAugmented = false;
    private _wrappedTimeline: Timeline | undefined;
    private lastLocationInView: Locator | undefined;
    private currentProgression: ReadingProgression;
    private _layout: Layout;

    private _preferences: EpubPreferences;
    private _defaults: EpubDefaults;
    private _settings: EpubSettings;
    private _css: ReadiumCSS;
    private _preferencesEditor: EpubPreferencesEditor | null = null;
    private _injector: Injector | null = null;
    private _isNavigating = false;
    private readonly _readiumRulesPromise: Promise<IInjectableRule[]>;
    private readonly _injectablesConfig: IInjectablesConfig;
    private readonly _contentProtection: IContentProtectionConfig;
    private readonly _keyboardPeripherals: IKeyboardPeripheralsConfig;
    private readonly _upgradeInsecureRequests: UpgradeInsecureRequests;
    private readonly _navigatorProtector: NavigatorProtector | null = null;
    private readonly _keyboardPeripheralsManager: KeyboardPeripherals | null = null;
    private readonly _suspiciousActivityListener: ((event: Event) => void) | null = null;
    private readonly _keyboardPeripheralListener: ((event: Event) => void) | null = null;

    private resizeObserver: ResizeObserver;

    private readonly _decoratorConfig: DecoratorConfig;

    private _decorations: Map<string, Decoration[]> = new Map();
    private readonly _classNames = new ClassNameGroups();
    private _decorationObservers: Map<string, Set<DecorationObserver>> = new Map();
    private _decorationHoveredDecorations: Map<string, Decoration> = new Map();
    private _decorationActivationState: Map<string, boolean> = new Map();
    private _decorationHoverState: Map<string, boolean> = new Map();
    private _decorationActivationConsumed = false;
    private _decorationResizeSelectors: Set<string>;
    private _textLayoutWatch?: { href: string; pieces: unknown[]; cb: (layout: TextLayout) => void };
    private _textLayoutFrame?: FrameManager;
    private _navigationLocked = false;
    private readonly _pointedPieceRequests = new Map<string, (index: number) => void>();
    private _pointedPieceRequestId = 0;
    private _firstVisibleElementRequest?: Promise<Locator | undefined>;
    private _firstVisibleElementReply?: (data: unknown) => void;

    private reflowViewport: VisualNavigatorViewport = {
        readingOrder: [],
        progressions: new Map(),
        positions: null
    };

    constructor(container: HTMLElement, pub: Publication, listeners: EpubNavigatorListeners, positions: Locator[] = [], initialPosition: Locator | undefined = undefined, configuration: EpubNavigatorConfiguration = { preferences: {}, defaults: {} }) {
        super();
        this.pub = pub;
        this.container = container;
        this.listeners = defaultListeners(listeners);
        this.currentLocation = initialPosition!;
        if (positions.length)
            this.positions = positions;

        this._preferences = new EpubPreferences(configuration.preferences);
        this._defaults = new EpubDefaults(configuration.defaults);
        this._settings = new EpubSettings(this._preferences, this._defaults);
        // For CJK vertical, force --RS__disablePagination for the entire session.
        // ReadiumCSS.update() never sets noVerticalPagination, so this persists.
        const scriptMode = getScriptMode(pub.metadata);
        const isCJKHorizontal = scriptMode === 'cjk-horizontal';
        const isCJKVertical = scriptMode === 'cjk-vertical';
        const isMongolianVertical = scriptMode === 'mongolian-vertical';
        const isVertical = isCJKVertical || isMongolianVertical;
        const isCJK = isCJKHorizontal || isCJKVertical;
        this._css = new ReadiumCSS({
            rsProperties: new RSProperties({ noVerticalPagination: isVertical || undefined }),
            userProperties: new UserProperties({}),
            lineLengths: new LineLengths({
                optimalChars: this._settings.optimalLineLength,
                minChars: this._settings.minimalLineLength,
                maxChars: this._settings.maximalLineLength,
                padding: this._settings.scroll
                    ? (this._settings.scrollPaddingLeft || 0) + (this._settings.scrollPaddingRight || 0)
                    : (this._settings.pageGutter || 0) * 2,
                fontFace: this._settings.fontFamily,
                letterSpacing: this._settings.letterSpacing,
                wordSpacing: this._settings.wordSpacing,
                isCJK: isCJK,
            //    sample: this.pub.metadata.description
            }),
            container: container,
            constraint: this._settings.constraint,
            isCJKVertical: isVertical
        });

        this._layout = EpubNavigator.determineLayout(pub, !!this._settings.scroll);
        this.currentProgression = pub.metadata.effectiveReadingProgression;

        // Store user injectables config; Injector is created in load() once
        // the async CSS rules promise has resolved.
        this._injectablesConfig = configuration.injectables || { rules: [], allowedDomains: [] };
        // Start loading Readium CSS rules asynchronously. The promise is
        // awaited in load() before the Injector is created, ensuring the
        // correct script-mode stylesheets are ready before the first frame.
        this._readiumRulesPromise = createReadiumEpubRules(pub.metadata, pub.readingOrder.items);

        this._contentProtection = configuration.contentProtection || {};
        this._decoratorConfig = configuration.decoratorConfig || {};
        this._decorationResizeSelectors = new Set(this._decoratorConfig.resizeWatchSelectors ?? []);
        this._upgradeInsecureRequests = configuration.upgradeInsecureRequests ?? 'always';

        // Merge keyboard peripherals
        this._keyboardPeripherals = this.mergeKeyboardPeripherals(
            this._contentProtection,
            configuration.keyboardPeripherals || []
        );

        // Initialize navigator protection if any protection is configured
        if (this._contentProtection.disableContextMenu ||
            this._contentProtection.checkAutomation ||
            this._contentProtection.checkIFrameEmbedding ||
            this._contentProtection.monitorDevTools ||
            this._contentProtection.protectPrinting?.disable) {
            this._navigatorProtector = new NavigatorProtector(this._contentProtection);

            // Listen for custom events from NavigatorProtector
            this._suspiciousActivityListener = (event: Event) => {
                const { type, ...activity } = (event as CustomEvent).detail;
                if (type === "context_menu") {
                    this.listeners.contextMenu(activity as ContextMenuEvent);
                } else {
                    this.listeners.contentProtection(type, activity);
                }
            };
            window.addEventListener(NAVIGATOR_SUSPICIOUS_ACTIVITY_EVENT, this._suspiciousActivityListener);
        }

        // Initialize keyboard peripherals separately (works independently of protection)
        if (this._keyboardPeripherals.length > 0) {
            this._keyboardPeripheralsManager = new KeyboardPeripherals({
                keyboardPeripherals: this._keyboardPeripherals
            });

            // Listen for keyboard peripheral events from main window
            this._keyboardPeripheralListener = (event: Event) => {
                const activity = (event as CustomEvent).detail;
                this.listeners.peripheral(activity);
            };
            window.addEventListener(NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT, this._keyboardPeripheralListener);
        }

        // We use a resizeObserver cos’ the container parent may not be the width of
        // the document/window e.g. app using a docking system with left and right panels.
        // If we observe this.container, that won’t obviously work since we set its width.
        this.resizeObserver = new ResizeObserver(() => this.ownerWindow.requestAnimationFrame(async () => await this.resizeHandler()));
        this.resizeObserver.observe(this.container.parentElement || document.documentElement);
    }

    public static determineLayout(pub: Publication, scroll?: boolean): Layout {
        const layout = pub.metadata.effectiveLayout;
        if(layout === Layout.fixed) return Layout.fixed;
        if(pub.metadata.otherMetadata && ("http://openmangaformat.org/schema/1.0#version" in pub.metadata.otherMetadata))
            return Layout.fixed; // It's fixed layout even though it lacks layout, although this should really be a divina
        if(pub.metadata?.conformsTo?.includes(Profile.DIVINA))
            // TODO: this is temporary until there's a divina reader in place
            return Layout.fixed;
        // TODO other logic to detect fixed layout publications

        if (layout === Layout.scrolled)
            return Layout.scrolled;

        // CJK/Mongolian vertical writing: force scroll mode so the
        // CJKVerticalSnapper is used and column-based pagination doesn't interfere.
        const sm = getScriptMode(pub.metadata);
        if (sm === 'cjk-vertical' || sm === 'mongolian-vertical')
            return Layout.scrolled;

        if (layout === Layout.reflowable && scroll)
            return Layout.scrolled;

        return Layout.reflowable;
    }

    public async load() {
        if (!this.positions?.length)
            this.positions = await this.pub.positionsFromManifest();

        // Build Injector now that async CSS loading has had time to resolve.
        // (Started in the constructor, so this typically resolves immediately.)
        if (!this._injector) {
            const readiumRules = await this._readiumRulesPromise;
            this._injector = new Injector({
                rules: [...readiumRules, ...this._injectablesConfig.rules],
                allowedDomains: this._injectablesConfig.allowedDomains
            });
        }

        if (this._destroyed) return;

        if(this._layout === Layout.fixed) {
            this.framePool = new FXLFramePoolManager(
                this.container,
                this.positions,
                this.pub,
                this._layout,
                this._injector,
                this._contentProtection,
                this._keyboardPeripherals,
                [...this._decorationResizeSelectors],
                this._upgradeInsecureRequests
            );
            this.framePool.listener = (key: CommsEventKey | ManagerEventKey, data: unknown) => {
                this.eventListener(key, data);
            }
        } else {
            await this.updateCSS(false);
            if (this._destroyed) return;
            const cssProperties = this.compileCSSProperties(this._css);
            this.framePool = new FramePoolManager(
                this.container,
                this.positions,
                cssProperties,
                this._injector,
                this._contentProtection,
                this._keyboardPeripherals,
                (href) => this.pub.timeline.segmentsForHref(href)
                    .flatMap(item => item.references)
                    .map(ref => { const h = ref.indexOf('#'); return h >= 0 ? decodeFragmentComponent(ref.slice(h + 1)) : ''; })
                    .filter(Boolean),
                [...this._decorationResizeSelectors],
                this._upgradeInsecureRequests
            );
        }

        if(this.currentLocation === undefined)
            this.currentLocation = this.positions[0];
        else
            this.currentLocation = this.completeLocator(this.currentLocation);

        await this.resizeHandler();
        if (this._destroyed) return;
        return new Promise(res => {
            if (this._destroyed) return res(false);
            this.go(this.currentLocation, false, res);
        });
    }

    public get settings(): Readonly<EpubSettings> {
        if (this._layout === Layout.fixed) {
            return Object.freeze({ ...this._settings });
        } else {
            // Given all the nasty issues moving auto-pagination to EpubSettings creates
            // Especially as it’s tied to ReadiumCSS in the first place and could be
            // problematic if you intend to use something else,
            // we return the properties with columnCount overridden
            const columnCount = this._css.userProperties.colCount || this._css.rsProperties.colCount || this._settings.columnCount;
            return Object.freeze({ ...this._settings, columnCount: columnCount });
        }
    }

    public get preferencesEditor() {
        if (this._preferencesEditor === null) {
            // Note: we pass this.settings instead of this._settings to ensure the columnCount is correct
            this._preferencesEditor = new EpubPreferencesEditor(this._preferences, this.settings, this.pub.metadata);
        }
        return this._preferencesEditor;
    }

    public async submitPreferences(preferences: EpubPreferences) {
        this._preferences = this._preferences.merging(preferences) as EpubPreferences;
        await this.applyPreferences();
    }

    private async applyPreferences() {
        const oldSettings = this._settings;
        this._settings = new EpubSettings(this._preferences, this._defaults);

        if (this._preferencesEditor !== null) {
            // Note: we pass this.settings instead of this._settings to ensure the columnCount is correct
            this._preferencesEditor = new EpubPreferencesEditor(this._preferences, this.settings, this.pub.metadata);
        }

        if (this._layout === Layout.fixed) {
            this.handleFXLPrefs(oldSettings, this._settings);
        } else {
            await this.updateCSS(true);
        }
    }

    // TODO: fit, etc.
    private handleFXLPrefs(from: EpubSettings, to: EpubSettings) {
        if (from.columnCount !== to.columnCount) {
            (this.framePool as FXLFramePoolManager).setPerPage(to.columnCount);
            // The frame pool lays the new spread out on the next frame.
            this.ownerWindow.requestAnimationFrame(() => this.notifyViewportChange(this.listeners.viewportChanged));
        }
    }

    private async updateCSS(commit: boolean) {
        this._css.update(this._settings);

        if (commit) await this.commitCSS(this._css);
    };

    private compileCSSProperties(css: ReadiumCSS) {
        const properties: { [key: string]: string } = {};

        for (const [key, value] of Object.entries(css.rsProperties.toCSSProperties())) {
            properties[key] = value;
        }

        for (const [key, value] of Object.entries(css.userProperties.toCSSProperties())) {
            properties[key] = value;
        }

        return properties;
    }

    private async commitCSS(css: ReadiumCSS) {
        // framePool is only available after load() — guard against early calls
        // from the ResizeObserver which is registered in the constructor.
        if (!this.framePool) return;

        // Since we’re updating the CSS properties in injectables by removing
        // the existing properties that are not inside this object first,
        // then adding all from it, we don’t compare the previous properties here
        const properties = this.compileCSSProperties(css);

        (this.framePool as FramePoolManager).setCSSProperties(properties);

        if (
            this._css.userProperties.view === "paged" &&
            this._layout === Layout.scrolled
        ) {
            await this.setLayout(Layout.reflowable);
        } else if (
            this._css.userProperties.view === "scroll" &&
            (this._layout === Layout.reflowable)
        ) {
            await this.setLayout(Layout.scrolled);
        }

        this._css.setContainerWidth();
    }

    async resizeHandler() {
        // We check the parentElement cos we want to remove constraint from the container
        // and the container may not be the entire width of the document/window
        const parentEl = this.container.parentElement || document.documentElement;

        if (this._layout === Layout.fixed) {
            const width = getContentWidth(parentEl) - this._settings.constraint;
            if (isTypedOMSupported()) {
                this.container.attributeStyleMap.set("width", CSS.px(width));
            } else {
                this.container.style.width = `${ width }px`;
            }
            if (!this.framePool) return;
            (this.framePool as FXLFramePoolManager).resizeHandler();
            this.notifyViewportChange(this.listeners.viewportChanged);
        } else {
            // for reflow ReadiumCSS gets the width from columns + line-lengths
            // but we need to check whether colCount has changed to commit new CSS
            const oldColCount = this._css.userProperties.colCount;
            const oldLineLength = this._css.userProperties.lineLength;
            this._css.resizeHandler();
            if (
                this._css.userProperties.view !== "scroll" &&
                oldColCount !== this._css.userProperties.colCount ||
                oldLineLength !== this._css.userProperties.lineLength
            ) {
                await this.commitCSS(this._css);
            }
        }
    }

    get layout() {
        return this._layout;
    }

    get ownerWindow() {
        return this.container.ownerDocument.defaultView || window;
    }

    /**
     * Exposed to the public to compensate for lack of implemented readium conveniences
     * TODO remove when settings management is incorporated
     */
    public get _cframes(): (FXLFrameManager | FrameManager | undefined)[] {
        return (this.framePool?.currentFrames ?? []).filter(f => !(f instanceof FrameManager && f.isDestroyed));
    }

    /**
     * Exposed to the public to compensate for lack of implemented readium conveniences
     * TODO remove when settings management is incorporated
     */
    public get pool() {
        return this.framePool;
    }

    /**
     * Left intentionally public so you can pass in your own events here
     * to trigger the navigator when user's mouse/keyboard focus is
     * outside the readium-controller navigator. Be careful!
     */
    public eventListener(key: CommsEventKey | ManagerEventKey, data: unknown, sourceFrame?: FrameManager | FXLFrameManager) {
        switch (key) {
            case "_pong":
                this.listeners.frameLoaded(this._cframes[0]!.iframe.contentWindow!);
                this.listeners.positionChanged(this.currentLocation);
                this._notifyTimelineChange(this.currentLocation);
                if (sourceFrame) {
                    const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
                    const i = frames.indexOf(sourceFrame);
                    const href = i >= 0 ? this.viewport.readingOrder[i] : undefined;
                    if (href) this._reapplyDecorationsToFrame(sourceFrame, href);
                } else {
                    this._reapplyDecorationsToCurrentFrames();
                }
                this._watchTextLayoutInCurrentFrame(true);
                this._sendNavigationLock();
                break;
            case "text_layout":
                // A frame being hidden after moving to another resource lays out again, collapsed.
                if (sourceFrame && sourceFrame === this._textLayoutFrame && this.currentLocation.href.split("#")[0] === this._textLayoutWatch?.href) this._textLayoutWatch.cb(data as TextLayout);
                break;
            case "pointed_piece": {
                const { id, index } = data as PointedPieceResponse;
                this._pointedPieceRequests.get(id)?.(index);
                break;
            }
            case "first_visible_locator":
                this._firstVisibleElementReply?.(data);
                break;
            case "text_selected": {
                const selection = data as BasicTextSelection;
                if (sourceFrame) {
                    const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
                    const i = frames.indexOf(sourceFrame);
                    const href = i >= 0 ? this.viewport.readingOrder[i] : undefined;
                    if (href) {
                        const link = this.pub.readingOrder.findWithHref(href);
                        selection.locator = new Locator({ href, type: link!.type || "application/xhtml+xml", text: new LocatorText({ highlight: selection.text }) });
                    }
                }
                this.listeners.textSelected(selection);
                break;
            }
            case "decoration_activated": {
                const handled = this._handleDecorationActivated(data as DecorationActivatedEvent);
                if (handled) this._decorationActivationConsumed = true;
                break;
            }
            case "decoration_pointer_enter":
                this._handleDecorationPointerEnter(data as DecorationPointerEnterData);
                break;
            case "decoration_pointer_leave":
                this._handleDecorationPointerLeave(data as DecorationPointerLeaveData);
                break;
            case "click":
            case "tap":
                if (this._decorationActivationConsumed) {
                    this._decorationActivationConsumed = false;
                    break;
                }
                const edata = data as FrameClickEvent;
                if (edata.interactiveElement) {
                    const element = new DOMParser().parseFromString(
                        edata.interactiveElement,
                        "text/html"
                    ).body.children[0];
                    if (
                        element.nodeType === element.ELEMENT_NODE &&
                        element.nodeName === "A" &&
                        element.hasAttribute("href")
                    ) {
                        const origHref = element.attributes.getNamedItem("href")?.value!;
                        if (origHref.startsWith("#")) {
                            if (!this._navigationLocked) this.go(this.currentLocation.copyWithLocations({
                                fragments: [new URL(origHref, BASE).hash.slice(1)]
                            }), false, () => { });
                        } else if(
                            origHref.startsWith("http://") ||
                            origHref.startsWith("https://") ||
                            origHref.startsWith("mailto:") ||
                            origHref.startsWith("tel:")
                        ) {
                            this.listeners.handleLocator(new Link({
                                href: origHref,
                            }).locator);
                        } else if (!this._navigationLocked) {
                            try {
                                this.goLink(new Link({
                                    href: path.join(path.dirname(this.currentLocation.href), origHref)
                                }), false, () => { });
                            } catch (error) {
                                console.warn(`Couldn't go to link for ${origHref}: ${error}`);
                                this.listeners.handleLocator(new Link({
                                    href: origHref,
                                }).locator);
                            }
                        }
                    } else console.log("Clicked on", element);
                } else {
                    if(this._layout === Layout.fixed && (this.framePool as FXLFramePoolManager).doNotDisturb)
                        edata.doNotDisturb = true;

                    edata.x += this._spreadOffsetX(edata.targetFrameSrc);

                    const handled = key === "click" ? this.listeners.click(edata) : this.listeners.tap(edata);
                    if(handled) break;

                    const oneQuarter = ((this._cframes.length === 2 ? this._cframes[0]!.window.innerWidth + this._cframes[1]!.window.innerWidth : this._cframes[0]!.window.innerWidth) * window.devicePixelRatio) / 4;
                    // open UI if middle screen is clicked/tapped
                    if (edata.x >= oneQuarter && edata.x <= oneQuarter * 3) this.listeners.miscPointer(1);
                    if (this._navigationLocked) break;
                    if (edata.x < oneQuarter) this.goLeft(false, () => { }); // Go left if left quarter clicked
                    else if (edata.x > oneQuarter * 3) this.goRight(false, () => { }); // Go right if right quarter clicked
                }
                break;
            case "tap_more":
                this.listeners.miscPointer(data as number);
                break;
            case "no_more":
                if (!this._navigationLocked) this.changeResource(1);
                break;
            case "no_less":
                if (!this._navigationLocked) this.changeResource(-1);
                break;
            case "swipe":
                // Swipe event
                break;
            case "scroll":
                this.listeners.scroll(data as number);
                break;
            case "zoom":
                this.listeners.zoom(data as number);
                break;
            case "progress": {
                // The previous resource's frame can still report once moving to another, which would take its progress.
                const frame = sourceFrame instanceof FrameManager ? (this.framePool as FramePoolManager)._frameFor(this.currentLocation.href.split("#")[0]) : undefined;
                if (sourceFrame instanceof FrameManager && sourceFrame !== frame) break;
                this.syncLocation(data as ProgressionRange);
                break;
            }
            case "content_protection":
                const activity = data as SuspiciousActivityEvent;
                this.listeners.contentProtection(activity.type, activity);
                break;
            case "context_menu":
                this.listeners.contextMenu(data as ContextMenuEvent);
                break;
            case "keyboard_peripherals":
                const event = data as KeyboardPeripheralEvent;
                const parsedEvent: KeyboardPeripheralEventData = { ...event, interactiveElement: undefined };
                if (event.interactiveElement) {
                    parsedEvent.interactiveElement = new DOMParser().parseFromString(
                        event.interactiveElement,
                        "text/html"
                    ).body.children[0] as Element;
                }
                this.listeners.peripheral(parsedEvent);
                break;
            case "log":
                console.log(this._cframes[0]?.source?.split("/")[3], ...(data as any[]));
                break;
            default:
                this.listeners.customEvent(key, data);
                break;
        }
    }

    private determineModules() {
        let modules = Array.from(ModuleLibrary.keys()) as ModuleName[];

        if(this._layout === Layout.fixed) {
            return modules.filter((m) => FXLModules.includes(m));
        } else modules = modules.filter((m) => ReflowableModules.includes(m));

        // CJK/Mongolian vertical: uses the X-axis snapper, never column or scroll snappers
        const mode = getScriptMode(this.pub.metadata);
        if (mode === 'cjk-vertical' || mode === 'mongolian-vertical') {
            return modules.filter((m) => m !== "column_snapper" && m !== "scroll_snapper");
        }

        // Horizontal vs. Vertical reading
        const all = modules as ModuleName[];
        if (this._layout === Layout.scrolled)
            modules = all.filter((m) => m !== "column_snapper" && m !== "cjk_vertical_snapper");
        else
            modules = all.filter((m) => m !== "scroll_snapper" && m !== "cjk_vertical_snapper");

        return modules;
    }

    // Start listening to messages from the current iframe
    private attachListener() {
        const vframes = this._cframes.filter(f => !!f) as (FXLFrameManager | FrameManager)[];
        if(vframes.length === 0) throw Error("no cframe to attach listener to");
        vframes.forEach(f => {
            if(f.msg) f.msg.listener = (key: CommsEventKey | ManagerEventKey, value: unknown) => {
                this.eventListener(key, value, f);
            }
        })
        this._reapplyDecorationsToCurrentFrames();
        this._watchTextLayoutInCurrentFrame();
        this._sendNavigationLock();
    }

    private async apply() {
        await this.framePool.update(this.pub, this.currentLocator, this.determineModules());

        this.attachListener();

        const idx = this.pub.readingOrder.findIndexWithHref(this.currentLocation.href);
        if (idx < 0)
            throw Error("Link for " + this.currentLocation.href + " not found!");
        this.notifyViewportChange(this.listeners.viewportChanged);
    }

    // DecorableNavigator

    public supportsDecorationStyle(styleTypeId: DecorationStyleType | string): boolean {
        return canRenderDecorationStyle(styleTypeId, this._decoratorConfig.decorationTemplates);
    }

    public registerDecorationObserver(group: string, observer: DecorationObserver): void {
        if (!this._decorationObservers.has(group))
            this._decorationObservers.set(group, new Set());
        this._decorationObservers.get(group)!.add(observer);

        // Enable activation if the observer handles it
        if (observer.onDecorationActivated) {
            this._decorationActivationState.set(group, true);
            this._sendDecorationActivationToFrames(group, true);
        }

        // Enable hover if the observer declares hover callbacks
        if (observer.onDecorationPointerEnter || observer.onDecorationPointerLeave) {
            this._decorationHoverState.set(group, true);
            this._sendDecorationHoverToFrames(group, true);
        }
    }

    public unregisterDecorationObserver(observer: DecorationObserver): void {
        this._decorationObservers.forEach((set, group) => {
            if (!set.has(observer)) return;
            set.delete(observer);

            const stillActivatable = [...set].some(o => o.onDecorationActivated);
            if (this._decorationActivationState.has(group) && !stillActivatable) {
                this._decorationActivationState.delete(group);
                this._sendDecorationActivationToFrames(group, false);
            }

            const stillHoverable = [...set].some(o => o.onDecorationPointerEnter || o.onDecorationPointerLeave);
            if (this._decorationHoverState.has(group) && !stillHoverable) {
                this._decorationHoverState.delete(group);
                this._sendDecorationHoverToFrames(group, false);
            }
        });
    }

    private _sendDecorationActivationToFrames(group: string, activatable: boolean): void {
        const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
        frames.forEach(f => {
            if (f.msg) f.msg.send("decoration_activatable", { group, activatable });
        });
    }

    private _sendDecorationHoverToFrames(group: string, hoverable: boolean): void {
        const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
        frames.forEach(f => {
            if (f.msg) f.msg.send("decoration_hoverable", { group, hoverable });
        });
    }

    // Watches an element within the current content document(s) for resize, so decoration
    // overlays relay out when it resizes even if the resource's own document size doesn't
    // change. Not resource-scoped: forwarded to every frame, current and future, via
    // framePool the same way contentProtectionConfig/keyboardPeripheralsConfig are — applied
    // on every frame show(), not just replayed reactively off decoration state.
    public addDecorationResizeTarget(selector: string): void {
        this._decorationResizeSelectors.add(selector);
        this.framePool?.addResizeTarget(selector);
    }

    public removeDecorationResizeTarget(selector: string): void {
        this._decorationResizeSelectors.delete(selector);
        this.framePool?.removeResizeTarget(selector);
    }

    public applyDecorations(decorations: Decoration[], group: string): void {
        const previous = this._decorations.get(group) ?? [];
        const prevById = new Map(previous.map(d => [d.id, d]));
        const nextById = new Map(decorations.map(d => [d.id, d]));

        const toRemove: string[] = [];
        const toAdd: Decoration[] = [];
        const toUpdate: Decoration[] = [];

        for (const [id, prev] of prevById) {
            if (!nextById.has(id)) toRemove.push(id);
            else if (!decorationsEqual(prev, nextById.get(id)!)) toUpdate.push(nextById.get(id)!);
        }
        for (const [id, next] of nextById) {
            if (!prevById.has(id)) toAdd.push(next);
        }

        this._decorations.set(group, decorations);
        this._sendDecorationOps(group, toRemove, toAdd, toUpdate, previous);
        // Resend activation state after ops: FIFO postMessage guarantees the group
        // exists in the injectable by the time this arrives, so it won't be dropped.
        // Fixes the case where registerDecorationObserver was called before the group
        // was created (activation sent before first decorate:add → silently dropped).
        const activatable = this._decorationActivationState.get(group);
        if (activatable !== undefined) {
            this._sendDecorationActivationToFrames(group, activatable);
        }
        const hoverable = this._decorationHoverState.get(group);
        if (hoverable !== undefined) {
            this._sendDecorationHoverToFrames(group, hoverable);
        }
    }

    public applyClassNames(classNames: ClassName[], group: string): void {
        const requestsFor = this._classNames.apply(group, classNames);
        const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
        const visibleHrefs = this.viewport.readingOrder;
        frames.forEach((frame, i) => {
            const href = visibleHrefs[i];
            if (!frame.msg || !href) return;
            for (const request of requestsFor(href)) frame.msg.send("class_names", request);
        });
    }

    private _sendDecorationOps(
        group: string,
        toRemove: string[],
        toAdd: Decoration[],
        toUpdate: Decoration[],
        previous: Decoration[]
    ): void {
        const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
        const prevById = new Map(previous.map(d => [d.id, d]));
        const visibleHrefs = this.viewport.readingOrder;

        frames.forEach((frame, i) => {
            if (!frame.msg) return;
            const href = visibleHrefs[i];
            if (!href) return;
            for (const id of toRemove) {
                const d = prevById.get(id);
                if (!d || d.locator.href !== href) continue;
                frame.msg.send("decorate", { group, action: "remove", decoration: { id } });
            }
            for (const d of toAdd) {
                if (d.locator.href !== href) continue;
                frame.msg.send("decorate", { group, action: "add", decoration: resolveDecorationForWire(d, this._decoratorConfig.decorationTemplates) });
            }
            for (const d of toUpdate) {
                // Moved to another resource, so this frame drops it rather than updating it.
                if (prevById.get(d.id)?.locator.href === href && d.locator.href !== href) {
                    frame.msg.send("decorate", { group, action: "remove", decoration: { id: d.id } });
                }
                if (d.locator.href !== href) continue;
                frame.msg.send("decorate", { group, action: "update", decoration: resolveDecorationForWire(d, this._decoratorConfig.decorationTemplates) });
            }
        });
    }

    private _reapplyDecorationsToFrame(frame: FrameManager | FXLFrameManager, href: string): void {
        if (!frame.msg) return;
        for (const [group, decorations] of this._decorations) {
            const matching = decorations.filter(d => d.locator.href === href);
            // Removals are only sent to visible frames, so a frame shown again may hold stale decorations.
            frame.msg.send("decorate", { group, action: "clear" });
            for (const d of matching)
                frame.msg.send("decorate", { group, action: "add", decoration: resolveDecorationForWire(d, this._decoratorConfig.decorationTemplates) });
        }
        for (const [group, activatable] of this._decorationActivationState) {
            frame.msg.send("decoration_activatable", { group, activatable });
        }
        for (const [group, hoverable] of this._decorationHoverState) {
            frame.msg.send("decoration_hoverable", { group, hoverable });
        }
        for (const request of this._classNames.requestsFor(href)) frame.msg.send("class_names", request);
    }

    private _reapplyDecorationsToCurrentFrames(): void {
        const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
        const visibleHrefs = this.viewport.readingOrder;
        frames.forEach((frame, i) => {
            const href = visibleHrefs[i];
            if (href) this._reapplyDecorationsToFrame(frame, href);
        });
    }

    /**
     * Reports where the text of `locators`, all in one reflowable resource, starts each line or column
     * along the scroll axis, with the viewport. Reported again whenever that resource is scrolled or laid out again.
     * Replaces any previous watch, and returns a function that stops this one.
     */
    public watchTextLayout(locators: Locator[], cb: (layout: TextLayout) => void): () => void {
        const watch = {
            href: locators[0]?.href.split("#")[0] ?? "",
            pieces: locators.map(locator => [locator.text?.serialize(), getCssSelector(locator.locations)]),
            cb,
        };
        this._textLayoutWatch = watch;
        this._watchTextLayoutInCurrentFrame(true);
        return () => {
            if (this._textLayoutWatch !== watch) return;
            this._textLayoutWatch = undefined;
            this._watchTextLayoutInCurrentFrame();
        };
    }

    /**
     * Locks or unlocks navigating in the content: scrolling, swiping, tapping its edges and following its links.
     * Calls to the navigator still move it.
     */
    public lockNavigation(locked: boolean): void {
        this._navigationLocked = locked;
        this._sendNavigationLock();
    }

    // Fixed-layout frames don't scroll, and their swipes are reported as no_more and no_less.
    private _sendNavigationLock(): void {
        this._cframes.forEach(frame => {
            if (frame instanceof FrameManager) frame.msg?.send("lock_navigation", this._navigationLocked);
        });
    }

    /** The left page's width when `targetFrameSrc` is the right page (screen-wise) of a fixed-layout spread, else 0. */
    private _spreadOffsetX(targetFrameSrc: string): number {
        if (this._layout !== Layout.fixed || (
            this.currentProgression !== ReadingProgression.rtl &&
            this.currentProgression !== ReadingProgression.ltr
        )) return 0;
        const cfs = this.framePool.currentFrames;
        if (cfs.length < 2) return 0;
        const rtl = this.currentProgression === ReadingProgression.rtl;
        if (targetFrameSrc !== cfs[rtl ? 0 : 1]?.source) return 0;
        return (cfs[rtl ? 1 : 0]?.iframe.contentWindow?.innerWidth ?? 0) * window.devicePixelRatio;
    }

    /**
     * Returns the first of `pieces` starting in the container `rules` resolve the element `event` targets to, if any,
     * else the innermost under its point, else the innermost containing that element,
     * in the resource of the frame it comes from. Undefined when none does.
     */
    public async findPointedPiece(event: FrameClickEvent, pieces: Locator[], rules?: PointedPieceRule[], current?: Locator): Promise<Locator | undefined> {
        const frames = this._cframes.filter(f => !!f) as (FrameManager | FXLFrameManager)[];
        const i = frames.findIndex(frame => frame.source === event.targetFrameSrc);
        const href = i >= 0 ? this.viewport.readingOrder[i] : undefined;
        if (!href || !event.cssSelector) return undefined;
        const candidates = pieces.filter(piece => piece.href.split("#")[0] === href);
        if (candidates.length === 0) return undefined;

        const id = `${++this._pointedPieceRequestId}`;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const index = await new Promise<number>(resolve => {
            this._pointedPieceRequests.set(id, resolve);
            timeout = setTimeout(() => resolve(-1), POINTED_PIECE_TIMEOUT);
            const request: PointedPieceRequest = {
                id,
                cssSelector: event.cssSelector!,
                x: event.x - this._spreadOffsetX(event.targetFrameSrc),
                y: event.y,
                pieces: candidates.map(piece => [piece.text?.serialize(), getCssSelector(piece.locations)]),
                rules,
                current: current?.href.split("#")[0] === href ? [current.text?.serialize(), getCssSelector(current.locations)] : undefined
            };
            // The reply is posted before the ack, so a pending request on ack got no reply.
            const sent = frames[i].msg?.send("pointed_piece", request, () => resolve(-1));
            if (!sent) resolve(-1);
        });
        clearTimeout(timeout);
        this._pointedPieceRequests.delete(id);
        return candidates[index];
    }

    /**
     * Returns the locator of the first block element visible on the current screen, even if it begins on a previous one.
     * Fixed layout returns the current locator.
     */
    public override async firstVisibleElementLocator(): Promise<Locator | undefined> {
        if (this._layout === Layout.fixed) return this.currentLocator;
        if (this._firstVisibleElementRequest) return this._firstVisibleElementRequest;
        const frame = this._cframes[0];
        if (!frame?.msg) return undefined;
        const current = this.currentLocation;

        this._firstVisibleElementRequest = new Promise<Locator | undefined>(resolve => {
            let timeout: ReturnType<typeof setTimeout> | undefined;
            const finish = (locator?: Locator) => {
                clearTimeout(timeout);
                this._firstVisibleElementReply = undefined;
                this._firstVisibleElementRequest = undefined;
                resolve(locator);
            };
            timeout = setTimeout(() => finish(undefined), FIRST_VISIBLE_ELEMENT_TIMEOUT);
            // The frame doesn't know its resource's href, so only its locations and text are read.
            this._firstVisibleElementReply = (data) => {
                const locations = LocatorLocations.deserialize((data as { locations?: unknown } | undefined)?.locations);
                finish(locations && new Locator({
                    href: current.href,
                    type: current.type,
                    title: current.title,
                    locations,
                    text: LocatorText.deserialize((data as { text?: unknown }).text)
                }));
            };
            // The reply is posted before the ack, so a pending request on ack got no reply.
            frame.msg!.send("first_visible_locator", undefined, () => finish(undefined));
        });
        return this._firstVisibleElementRequest;
    }

    // The previous frame stops watching, so only the displayed resource reports its layout.
    private _watchTextLayoutInCurrentFrame(resend = false): void {
        const frame = this._cframes[0];
        const watch = this._textLayoutWatch;
        const target = watch && frame instanceof FrameManager && this.currentLocation?.href.split("#")[0] === watch.href ? frame : undefined;
        if (target === this._textLayoutFrame && !resend) return;
        const previous = this._textLayoutFrame;
        if (previous && previous !== target && !previous.isDestroyed) previous.msg?.send("watch_text_layout", []);
        this._textLayoutFrame = target;
        if (target && watch) target.msg?.send("watch_text_layout", watch.pieces);
    }

    private _handleDecorationActivated(data: DecorationActivatedEvent): boolean {
        const observers = this._decorationObservers.get(data.group);
        if (!observers || observers.size === 0) return false;

        const decoration = (this._decorations.get(data.group) ?? []).find(d => d.id === data.decorationId);
        if (!decoration) return false;

        const event: OnDecorationActivatedEvent = { decoration, group: data.group, rect: data.rect, point: data.point };
        let anyHandled = false;
        for (const obs of observers)
            if (obs.onDecorationActivated?.(event)) anyHandled = true;
        return anyHandled;
    }

    private _handleDecorationPointerEnter(data: DecorationPointerEnterData): void {
        const observers = this._decorationObservers.get(data.group);
        if (!observers || observers.size === 0) return;
        const decoration = (this._decorations.get(data.group) ?? []).find(d => d.id === data.decorationId);
        if (!decoration) return;
        this._decorationHoveredDecorations.set(data.group, decoration);
        const event: OnDecorationPointerEnterEvent = { decoration, group: data.group, rect: data.rect, point: data.point };
        for (const obs of observers)
            obs.onDecorationPointerEnter?.(event);
    }

    private _handleDecorationPointerLeave(data: DecorationPointerLeaveData): void {
        const observers = this._decorationObservers.get(data.group);
        if (!observers || observers.size === 0) return;
        const decoration = (this._decorations.get(data.group) ?? []).find(d => d.id === data.decorationId)
            ?? this._decorationHoveredDecorations.get(data.group);
        this._decorationHoveredDecorations.delete(data.group);
        if (!decoration) return;
        const event: OnDecorationPointerLeaveEvent = { decoration, group: data.group, rect: data.rect, point: data.point };
        for (const obs of observers)
            obs.onDecorationPointerLeave?.(event);
    }

    // End of Decoration

    public async destroy() {
        // Flag synchronously so an in-flight load() bails before attaching frames.
        this._destroyed = true;
        if (this._suspiciousActivityListener) {
            window.removeEventListener(NAVIGATOR_SUSPICIOUS_ACTIVITY_EVENT, this._suspiciousActivityListener);
        }
        if (this._keyboardPeripheralListener) {
            window.removeEventListener(NAVIGATOR_KEYBOARD_PERIPHERAL_EVENT, this._keyboardPeripheralListener);
        }
        this._navigatorProtector?.destroy();
        this._keyboardPeripheralsManager?.destroy();
        await this.framePool?.destroy();
        this._decorations.clear();
        this._classNames.clear();
        this._decorationObservers.clear();
        this._decorationHoveredDecorations.clear();
        this._decorationActivationState.clear();
        this._decorationHoverState.clear();
        this._decorationResizeSelectors.clear();
    }

    private async changeResource(relative: number): Promise<boolean> {
        if (relative === 0) return false;

        if(this._layout === Layout.fixed) {
            const p = this.framePool as FXLFramePoolManager;
            const old = p.viewport.positions![0];
            if(relative === 1) {
                if(!p.next(p.perPage)) return false;
            } else if(relative === -1) {
                if(!p.prev(p.perPage)) return false;
            } else
                throw Error("Invalid relative value for FXL");

            // Apply change
            const neW = p.viewport.positions![0]
            if(old > neW)
                for (let j = this.positions.length - 1; j >= 0; j--) {
                    if(this.positions[j].href === this.pub.readingOrder.items[neW-1].href) {
                        this.currentLocation = this.positions[j].copyWithLocations({
                            progression: 0.999999999999
                        });
                        break;
                    }
                }
            else if(old < neW)
                for (let j = 0; j < this.positions.length; j++) {
                    if(this.positions[j].href === this.pub.readingOrder.items[neW-1].href) {
                        this.currentLocation = this.positions[j];
                        break;
                    }
                }
            await this.apply();
            // On the initial forward walk each fresh iframe load fires
            // positionChanged via _pong; on back-then-forward to an
            // already-loaded frame no _pong fires, so dispatch explicitly here.
            this.listeners.positionChanged(this.currentLocation);
            this._notifyTimelineChange(this.currentLocation);
            return true;
        }

        const curr = this.pub.readingOrder.findIndexWithHref(this.currentLocation.href);
        const i = Math.max(
            0,
            Math.min(this.pub.readingOrder.items.length - 1, curr + relative)
        );
        if (i === curr) {
            this._cframes[0]?.msg?.send("shake", undefined, async (_) => {});
            return false;
        }

        // Apply change
        if(curr > i)
            for (let j = this.positions.length - 1; j >= 0; j--) {
                if(this.positions[j].href === this.pub.readingOrder.items[i].href) {
                    this.currentLocation = this.positions[j].copyWithLocations({
                        progression: 0.999999999999
                    });
                    break;
                }
            }
        else
            for (let j = 0; j < this.positions.length; j++) {
                if(this.positions[j].href === this.pub.readingOrder.items[i].href) {
                    this.currentLocation = this.positions[j];
                    break;
                }
            }

        await this.apply();
        return true;
    }

    private findLastPositionInProgressionRange(positions: Locator[], range: ProgressionRange): Locator | undefined {
        const match = positions.findLastIndex((p) => {
            const pr = p.locations.progression;
            if (pr && pr > range.start && pr <= range.end) {
                return true;
            } else {
                return false;
            }
        });
        return match !== -1 ? positions[match] : undefined;
    }

    private findNearestPositions(fromProgression: ProgressionRange):  { first: Locator, last: Locator | undefined } {
        // TODO replace with locator service
        const potentialPositions = this.positions.filter(
            (p) => p.href === this.currentLocation.href
        );
        let first = this.currentLocation;
        let last = undefined;

        // Find the last locator whose progression is <= fromProgression.start.
        // potentialPositions is ordered by progression ascending (0 → 1).
        const idx = potentialPositions.findLastIndex((p) => {
            const pr = p.locations.progression ?? 0;
            return pr <= fromProgression.start;
        });

        if (idx !== -1) {
            first = potentialPositions[idx];
            const nextPositions = potentialPositions.slice(idx + 1);
            last = this.findLastPositionInProgressionRange(nextPositions, fromProgression);
        }

        return { first: first, last: last }
    }

    private updateViewport(progression: ProgressionRange) {
        this.reflowViewport.readingOrder = [];
        this.reflowViewport.progressions.clear();
        this.reflowViewport.positions = null;

        // Use the current position's href
        if (this.currentLocation) {
            this.reflowViewport.readingOrder.push(this.currentLocation.href);
            this.reflowViewport.progressions.set(this.currentLocation.href, progression);

            if (this.currentLocation.locations?.position !== undefined) {
                this.reflowViewport.positions = [this.currentLocation.locations.position];
                if (this.lastLocationInView?.locations?.position !== undefined) {
                    this.reflowViewport.positions.push(this.lastLocationInView.locations.position);
                }
            }
        }
    }

    private async syncLocation(iframeProgress: ProgressionRange) {
        const progression = iframeProgress;

        const nearestPositions = this.findNearestPositions(progression);

        this.currentLocation = nearestPositions.first.copyWithLocations({
            progression: progression.start
        });

        this.lastLocationInView = nearestPositions.last;
        this.updateViewport(progression);
        this.notifyViewportChange(this.listeners.viewportChanged);
        this.listeners.positionChanged(this.currentLocation);
        const locatorForTimeline = progression.fragmentId
            ? this.currentLocation.copyWithLocations({ fragments: [encodeURIComponent(progression.fragmentId)] })
            : this.currentLocation;
        this._visibleFragmentIds = progression.visibleFragmentIds ?? [];
        this._notifyTimelineChange(locatorForTimeline);
        const previousFrames = this._cframes;
        await this.framePool.update(this.pub, this.currentLocation, this.determineModules());
        // The pool can rebuild the shown frame, e.g. when CSS changed while it was loading
        if (this._cframes.some((f, i) => f && f !== previousFrames[i])) this.attachListener();
    }

    public goBackward(_: boolean, cb: (ok: boolean) => void): void {
        if(this._isNavigating) { cb(false); return; }
        this._isNavigating = true;
        if(this._layout === Layout.fixed) {
            this.changeResource(-1).then((ok) => {
                this._isNavigating = false;
                cb(ok);
            }).catch((error) => {
                console.error(error);
                this._isNavigating = false;
                cb(false);
            });
        } else {
            this._cframes[0]?.msg?.send("go_prev", undefined, async (ack) => {
                if(ack) {
                    this._isNavigating = false;
                    cb(true);
                } else {
                    const ok = await this.changeResource(-1);
                    this._isNavigating = false;
                    cb(ok);
                }
            });
        }
    }

    public goForward(_: boolean, cb: (ok: boolean) => void): void {
        if(this._isNavigating) { cb(false); return; }
        this._isNavigating = true;
        if(this._layout === Layout.fixed) {
            this.changeResource(1).then((ok) => {
                this._isNavigating = false;
                cb(ok);
            }).catch((error) => {
                console.error(error);
                this._isNavigating = false;
                cb(false);
            });
        } else {
            this._cframes[0]?.msg?.send("go_next", undefined, async (ack) => {
                if(ack) {
                    this._isNavigating = false;
                    cb(true);
                } else {
                    const ok = await this.changeResource(1);
                    this._isNavigating = false;
                    cb(ok);
                }
            });
        }
    }

    get currentLocator(): Locator {
        // TODO seed locator with detailed info if this property is accessed
        /*return (async () => { // Wrapped because JS doesn't support async getters
            return this.currentLocation;
        })();*/

        return this.currentLocation;
    }

    get viewport(): VisualNavigatorViewport {
        if (this._layout === Layout.fixed) {
            if (!this.framePool) return { readingOrder: [], progressions: new Map(), positions: null };
            return (this.framePool as FXLFramePoolManager).viewport;
        }
        return this.reflowViewport;
    }

    get isScrollStart(): boolean {
        const firstHref = this.viewport.readingOrder[0];
        const progression = this.viewport.progressions.get(firstHref);
        return progression?.start === 0;
    }

    get isScrollEnd(): boolean {
        const lastHref = this.viewport.readingOrder[this.viewport.readingOrder.length - 1];
        const progression = this.viewport.progressions.get(lastHref);
        return progression?.end === 1;
    }

    get canGoBackward(): boolean {
        const firstResource = this.pub.readingOrder.items[0]?.href;
        return !(this.viewport.progressions.has(firstResource) && this.viewport.progressions.get(firstResource)?.start === 0);
    }

    get canGoForward(): boolean {
        const lastResource = this.pub.readingOrder.items[this.pub.readingOrder.items.length - 1]?.href;
        return !(this.viewport.progressions.has(lastResource) && this.viewport.progressions.get(lastResource)?.end === 1);
    }

    // TODO: This is temporary until user settings are implemented.
    get readingProgression(): ReadingProgression {
        return this.currentProgression;
    }

    private async setLayout(layout: Layout) {
        if (this._layout === layout) return;
        this._layout = layout;
        await this.framePool.update(this.pub, this.currentLocator, this.determineModules(), true);
        this.attachListener();
    }

    get publication(): Publication {
        return this.pub;
    }

    get timeline(): Timeline {
        const t = this.pub.timeline;
        if (!this._timelineAugmented && this.positions?.length) {
            const positions = this.positions;
            // We have no way to tell which position within an href corresponds to which
            // toc entry (fragment ids aren't resolvable against the positions list). So
            // only the first *leaf* entry for a given href without a fragment match gets
            // the resource's start position; every other leaf entry sharing that href is
            // left without a position rather than being given one we can't actually derive.
            // Container items (chapters with their own toc children) are skipped entirely
            // here — otherwise the chapter itself would claim the one derivable slot before
            // any of its displayed children get a turn.
            const assignedHrefs = new Set<string>();
            t.augment((item, link) => {
                if (item.children?.length) return {};
                const hashIndex = link.href.indexOf('#');
                const bare = hashIndex >= 0 ? link.href.slice(0, hashIndex) : link.href;
                const fragment = hashIndex >= 0 ? link.href.slice(hashIndex + 1) : undefined;
                const entries = positions.filter(p => p.href === bare);
                if (!entries.length) return {};
                const atFragment = fragment
                    ? entries.find(p => p.locations.fragments?.[0] === fragment)
                    : undefined;
                let candidate: Locator | undefined;
                if (atFragment) {
                    candidate = atFragment;
                } else if (!assignedHrefs.has(bare)) {
                    assignedHrefs.add(bare);
                    candidate = entries.reduce((min, p) =>
                        (p.locations.position ?? Infinity) < (min.locations.position ?? Infinity) ? p : min
                    );
                } else {
                    candidate = undefined;
                }
                if (!candidate) return {};
                return {
                    position: candidate.locations.position,
                    scroll: atFragment?.locations.progression,
                };
            });

            this._timelineAugmented = true;
        }

        if (!this._wrappedTimeline) {
            // Wraps the real, shared Timeline rather than mutating it — publication.timeline
            // stays plain for every consumer; only navigator.timeline answers navigableFrom()
            // with visible-range-aware previous/next. Every other member (locate, ancestors,
            // augment, etc.) passes straight through to the real instance untouched.
            this._wrappedTimeline = new Proxy(t, {
                get: (target, prop) => {
                    if (prop !== 'navigableFrom') {
                        // Resolve strictly against `target`, never the proxy: Timeline's own
                        // getters (flat, items) lazily cache onto `this` on first access, and
                        // forwarding the proxy as receiver would make that caching target the
                        // wrong object instead of the real Timeline.
                        const value = Reflect.get(target, prop, target);
                        return typeof value === 'function' ? value.bind(target) : value;
                    }
                    return (item: TimelineItem) => {
                        // Fragments on screen are always contiguous in the flattened timeline,
                        // so anchor previous/next on the two ends of the visible run instead of
                        // on `item` itself.
                        const ids = this._visibleFragmentIds;
                        let first = (ids.length ? target.locate(this.currentLocation.copyWithLocations({ fragments: [encodeURIComponent(ids[0])] })) : undefined) ?? item;
                        const last = (ids.length ? target.locate(this.currentLocation.copyWithLocations({ fragments: [encodeURIComponent(ids[ids.length - 1])] })) : undefined) ?? item;
                        // The current resource's own bare-href container(s) have no DOM anchor,
                        // so they never appear among visible fragment ids. Only when scrollTop is
                        // actually 0 (untracked content can precede the first fragment, and
                        // scrolling past it must leave "back to resource start" reachable) walk
                        // out to the outermost ancestor still within this resource, so previous
                        // is anchored past all of them at once rather than one guessed step back.
                        if (this.isScrollStart) {
                            const outermost = target.ancestors(first).find(a => a.references.includes(this.currentLocation.href));
                            if (outermost) first = outermost;
                        }
                        const previous = target.navigableFrom(first).previous;
                        const next = target.navigableFrom(last).next;
                        return { previous, next };
                    };
                }
            });
        }
        return this._wrappedTimeline;
    }

    private async loadLocator(locator: Locator, cb: (ok: boolean) => void) {
        let done = false;
        let cssSelector = getCssSelector(locator.locations);
        if(locator.text?.highlight) {
            done = await new Promise<boolean>((res, _) => {
                // Attempt to go to a highlighted piece of text in the resource
                this._cframes[0]!.msg!.send(
                    "go_text",
                    cssSelector ? [
                        locator.text?.serialize(),
                        cssSelector // Include CSS selector if it exists
                    ] : locator.text?.serialize(),
                    (ok) => res(ok)
                );
            });
        } else if(cssSelector) {
            done = await new Promise<boolean>((res, _) => {
                this._cframes[0]!.msg!.send(
                    "go_text",
                    [
                        "", // No text!
                        cssSelector // Just CSS selector
                    ],
                    (ok) => res(ok)
                );
            });
        }
        if(done) {
            cb(done);
            return;
        }
        // This sanity check has to be performed because we're still passing non-locator class
        // locator objects to this function. This is not good and should eventually be forbidden
        // or the locator should be deserialized sometime before this function.
        const hid = getHtmlId(locator.locations);
        if(hid)
            done = await new Promise<boolean>((res, _) => {
                // Attempt to go to an HTML ID in the resource
                this._cframes[0]!.msg!.send("go_id", hid, (ok) => res(ok));
            });
        if(done) {
            cb(done);
            return;
        }

        const progression = locator.locations?.progression;
        const hasProgression = progression && progression > 0;
        if(hasProgression)
            done = await new Promise<boolean>((res, _) => {
                // Attempt to go to a progression in the resource
                this._cframes[0]!.msg!.send("go_progression", progression, (ok) => res(ok));
            });
        else done = true;
        cb(done);
    }

    private completeLocator(locator: Locator): Locator {
        if(!locator.href) {
            let fellback = false;
            if(typeof locator.locations.position === "number") {
                const match = this.positions.find(p => p.locations.position === locator.locations.position);
                if (match) {
                    locator = match.copyWithLocations(locator.locations);
                    fellback = true;
                }
            }
            if(!fellback && typeof locator.locations?.totalProgression === "number") {
                // If locator has no href, but it does have a totalProgression,
                // we can attempt to find the right resource from the positions list.
                // This is here to help with conversion from OPDS locators which only
                // require the total progression in the publication.
                const targetProgression = locator.locations.totalProgression;
                let closestIdx = 0;
                let closestDist = Infinity;
                for (let i = 0; i < this.positions.length; i++) {
                    const pos = this.positions[i];
                    // Use totalProgression if available, otherwise estimate from index
                    const posProg = pos.locations.totalProgression ?? (i / this.positions.length);
                    const dist = Math.abs(posProg - targetProgression);
                    if (dist < closestDist) {
                        closestDist = dist;
                        closestIdx = i;
                    }
                }
                locator = this.positions[closestIdx].copyWithLocations(locator.locations);
            }
        }
        return locator;
    }

    public go(locator: Locator, _: boolean, cb: (ok: boolean) => void): void {
        locator = this.completeLocator(locator);
        const href = locator.href.split("#")[0];
        let link = this.pub.readingOrder.findWithHref(href);
        if(!link) {
            return cb(this.listeners.handleLocator(locator));
        }

        if(this._isNavigating) { cb(false); return; }
        this._isNavigating = true;

        this.currentLocation = this.positions.find(p => p.href === link!.href)!;
        this.apply().then(() => this.loadLocator(locator, (ok) => {
            this._isNavigating = false;
            cb(ok);
        })).then(() => {
            // Now that we've gone to the right locator, we can attach the listeners.
            // Doing this only at this stage reduces janky UI with multiple locator updates.
            this.attachListener();
        }).catch((error) => {
            console.error(error);
            this._isNavigating = false;
            cb(false);
        });
    }

    public goLink(link: Link, animated: boolean, cb: (ok: boolean) => void): void {
        return this.go(link.locator, animated, cb);
    }

    private _notifyTimelineChange(locator: Locator): void {
        const item = this.timeline.locate(locator);
        const visibleChanged = !sameIds(this._visibleFragmentIds, this._notifiedVisibleFragmentIds);
        if (item !== this._currentTimelineItem || visibleChanged) {
            this._currentTimelineItem = item;
            this._notifiedVisibleFragmentIds = this._visibleFragmentIds;
            this.listeners.timelineItemChanged(item);
        }
    }
}
