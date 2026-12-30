import { Loader, ModuleName } from "@readium/navigator-html-injectables";
import { Page, ReadingProgression } from "@readium/shared";
import { FrameComms } from "../frame/FrameComms.ts";
import { FXLPeripherals, isTypedOMSupported } from "./FXLPeripherals.ts";
import type { ReadiumWindow } from "@readium/navigator-html-injectables";
import { IContentProtectionConfig, IKeyboardPeripheralsConfig } from "../../Navigator.ts";
import { KeyboardConditionBridge } from "../../peripherals/KeyboardConditionBridge.ts";
import { createSerializer } from "../../helpers/serialize.ts";

export class FXLFrameManager {
    private frame: HTMLIFrameElement;
    private frameIsAppended = false;
    private loader: Loader | undefined;
    public source: string;
    private comms: FrameComms | undefined;
    private readonly peripherals: FXLPeripherals;
    private readonly contentProtectionConfig: IContentProtectionConfig;
    private readonly keyboardPeripheralsConfig: IKeyboardPeripheralsConfig;
    private resizeWatchSelectors: string[];
    private pendingUnwatchSelectors: string[] = [];
    private conditionBridge?: KeyboardConditionBridge;
    private currModules: ModuleName[] = [];

    // NEW
    public wrapper: HTMLDivElement;
    public debugHref: string;
    private loadPromise: Promise<Window> | undefined;
    private showPromise: Promise<void> | undefined;
    private viewportSize: { width: number, height: number } | undefined = undefined;
    // Halting comms drops pending acks, so an operation must not start while another awaits one
    private readonly serialize = createSerializer();

    constructor(
        peripherals: FXLPeripherals,
        direction: ReadingProgression,
        debugHref: string,
        contentProtectionConfig: IContentProtectionConfig = {},
        keyboardPeripheralsConfig: IKeyboardPeripheralsConfig = [],
        resizeWatchSelectors: string[] = []
    ) {
        this.peripherals = peripherals;
        this.debugHref = debugHref;
        // Use the provided content protection config directly without overriding defaults
        this.contentProtectionConfig = { ...contentProtectionConfig };
        this.keyboardPeripheralsConfig = [...keyboardPeripheralsConfig];
        this.resizeWatchSelectors = [...resizeWatchSelectors];
        this.frame = document.createElement("iframe");
        this.frame.sandbox.value = "allow-same-origin allow-scripts";
        this.frame.classList.add("readium-navigator-iframe");
        this.frame.classList.add("blank");
        this.frame.scrolling = "no";
        this.frame.style.visibility = "hidden";
        this.frame.ariaHidden = "true";
        this.frame.inert = true;
        this.frame.style.display = "none";
        this.frame.style.position = "absolute";
        this.frame.style.pointerEvents = "none";
        this.frame.style.transformOrigin = "0 0";
        this.frame.style.transform = "scale(1)";
        this.frame.style.background = "#fff";
        this.frame.style.touchAction = "none";
        this.frame.dataset.originalHref = debugHref;
        this.source = "about:blank";

        this.wrapper = document.createElement("div");
        this.wrapper.style.position = "relative";
        this.wrapper.style.contain = "strict";
        this.wrapper.style.float = this.wrapper.style.cssFloat = direction === ReadingProgression.rtl ? "right" : "left";
    }

    async load(modules: ModuleName[], source: string): Promise<Window> {
        return this.serialize(() => this.loadNow(modules, source));
    }

    private async loadNow(modules: ModuleName[], source: string): Promise<Window> {
        if(!this.frameIsAppended) {
            this.wrapper.appendChild(this.frame);
            this.frameIsAppended = true;
        }
        if(this.source === source && this.loadPromise/* && this.loaded*/) {
            if([...this.currModules].sort().join("|") === [...modules].sort().join("|")) {
                return this.loadPromise;
            }
        }
        if(this.loaded && this.source !== source) {
            this.window.stop();
        }
        this.source = source;
        this.loadPromise = new Promise((res, rej) => {
            if(this.loader && this.loaded) {
                const wnd = this.frame.contentWindow!;
                // Check if currently loaded modules are equal
                if([...this.currModules].sort().join("|") === [...modules].sort().join("|")) {
                    try { res(wnd); this.loadPromise = undefined; } catch (error) { };
                    return;
                }
                // TODO
                this.comms?.halt();
                this.loader.destroy();
                this.loader = new Loader(wnd as ReadiumWindow, modules);
                this.currModules = modules;
                this.comms = undefined;
                this.conditionBridge?.destroy();
                try { res(wnd); this.loadPromise = undefined; } catch (error) {}
                return;
            }
            this.frame.addEventListener("load", () => {
                const wnd = this.frame.contentWindow!;
                this.loader = new Loader(wnd as ReadiumWindow, modules);
                this.currModules = modules;
                this.peripherals.observe(this.wrapper);
                this.peripherals.observe(wnd);
                try { res(wnd); } catch (error) {};
            }, { once: true });
            this.frame.addEventListener("error", (e) => {
                try { rej(e.error); this.loadPromise = undefined; } catch (error) {};
            }, { once: true });
            this.frame.style.removeProperty("display");
            this.frame.contentWindow!.location.replace(this.source);
        });
        return this.loadPromise;
    }

    // Parses the page size from the viewport meta tag of the loaded resource.
    loadPageSize(): { width: number, height: number } {
        if(this.viewportSize) return this.viewportSize;
        const wnd = this.frame.contentWindow!;

        // Try to get the page size from the viewport meta tag
        const viewport = wnd.document.head.querySelector(
            "meta[name=viewport]"
        ) as HTMLMetaElement;
        if (viewport) {
            const regex = /(\w+) *= *([^\s,]+)/g;
            let match;
            let width = 0, height = 0;
            while ((match = regex.exec(viewport.content))) {
                if(match[1] === "width")
                    width = Number.parseFloat(match[2]);
                else if(match[1] === "height")
                    height = Number.parseFloat(match[2]);
            }
            if(width > 0 && height > 0) {
                this.viewportSize = { width, height };
                return this.viewportSize;
            }
        }

        // Otherwise get it from the size of the loaded content
        return {
            width: wnd.document.body.scrollWidth,
            height: wnd.document.body.scrollHeight
        }
    }

    update(page?: Page) {
        if(!this.loaded) return;
        const dimensions = this.loadPageSize();
        const ratio = Math.min(this.wrapper.clientWidth / dimensions.width, this.wrapper.clientHeight / dimensions.height);
        if(isTypedOMSupported()) {
            this.frame.attributeStyleMap.set("width", CSS.px(dimensions.width));
            this.frame.attributeStyleMap.set("height", CSS.px(dimensions.height));
            this.frame.attributeStyleMap.set("transform", new CSSTransformValue([
                new CSSScale(ratio, ratio),
            ]));
        } else {
            this.frame.style.height = `${dimensions.height}px`;
            this.frame.style.width = `${dimensions.width}px`;
            this.frame.style.transform = `scale(${ratio})`;
        }
        const bcr = this.frame.getBoundingClientRect();
        const hdiff = this.wrapper.clientHeight - bcr.height;

        if(isTypedOMSupported()) {
            this.frame.attributeStyleMap.set("top", CSS.px(hdiff / 2));
            if(page === Page.left) {
                const wdiff = this.wrapper.clientWidth - bcr.width;
                this.frame.attributeStyleMap.set("left", CSS.px(wdiff));
            } else if(page === Page.center) {
                const wdiff = this.wrapper.clientWidth - bcr.width;
                this.frame.attributeStyleMap.set("left", CSS.px(wdiff / 2));
            } else {
                this.frame.attributeStyleMap.set("left", CSS.px(0));
            }
        } else {
            this.frame.style.top = `${hdiff / 2}px`;
            if(page === Page.left) {
                const wdiff = this.wrapper.clientWidth - bcr.width;
                this.frame.style.left = `${wdiff}px`;
            } else if(page === Page.center) {
                const wdiff = this.wrapper.clientWidth - bcr.width;
                this.frame.style.left = `${wdiff / 2}px`;
            } else {
                this.frame.style.left = "0px";
            }
        }

        this.frame.style.removeProperty("visibility");
        this.frame.ariaHidden = null;
        this.frame.style.removeProperty("pointer-events");
        this.frame.classList.remove("blank");
        this.frame.classList.add("loaded");
    }

    async destroy() {
        return this.serialize(async () => {
            this.conditionBridge?.destroy();
            await this.unfocusNow();
            this.loader?.destroy();
            this.wrapper.remove();
        });
    }

    async unload() {
        return this.serialize(() => this.unloadNow());
    }

    private async unloadNow() {
        if(!this.loaded) return;
        this.deselect();
        this.frame.style.visibility = "hidden";
        this.frame.ariaHidden = "true";
        this.frame.inert = true;
        this.frame.style.pointerEvents = "none";
        this.frame.classList.add("blank");
        this.frame.classList.remove("loaded");
        this.comms?.halt();
        this.loader?.destroy();
        this.comms = undefined;
        this.conditionBridge?.destroy();
        this.frame.blur();
        return new Promise<void>((res, rej) => {
            this.frame.addEventListener("load", () => {
                try { this.showPromise = undefined; res(); } catch (error) {};
            }, { once: true });
            this.frame.addEventListener("error", (e) => {
                try { this.showPromise = undefined; rej(e.error); } catch (error) {};
            }, { once: true });
            this.source = "about:blank";
            this.frame.contentWindow!.location.replace("about:blank");
            this.frame.style.display = "none";
            this.frame.style.width = "0px";
            this.frame.style.height = "0px";
        });
    }

    deselect() {
        this.frame.contentWindow?.getSelection()?.removeAllRanges();
    }

    async unfocus(): Promise<void> {
        return this.serialize(() => this.unfocusNow());
    }

    private async unfocusNow(): Promise<void> {
        this.frame.inert = true;
        if(this.frame.parentElement) {
            // A halted channel no longer receives acks
            if(this.comms === undefined || !this.comms.ready) return;
            // Return focus to the parent document so keyboard events aren't silently
            // swallowed by an off-screen iframe whose comms channel has been halted.
            this.frame.blur();
            return new Promise((res, _) => {
                this.comms?.send("unfocus", undefined, (_: boolean) => {
                    this.comms?.halt();
                    this.showPromise = undefined;
                    res();
                });
            });
        } else
            this.comms?.halt();
    }

    private applyContentProtection() {
        if (!this.comms) this.comms!.resume();

        // Send content protection config
        this.comms!.send("peripherals_protection", this.contentProtectionConfig);

        // Send keyboard peripherals, filtered through condition bridge
        if (this.keyboardPeripheralsConfig && this.keyboardPeripheralsConfig.length > 0) {
            this.conditionBridge?.destroy();
            this.conditionBridge = new KeyboardConditionBridge(
                this.keyboardPeripheralsConfig,
                (serializable) => {
                    if (serializable.length > 0)
                        this.comms!.send("keyboard_peripherals", serializable);
                }
            );
            this.conditionBridge.setup();
        }

        // Apply print protection if configured
        if (this.contentProtectionConfig.protectPrinting?.disable) {
            this.comms!.send("print_protection", this.contentProtectionConfig.protectPrinting);
        }

        // Send resize-watch targets
        this.resizeWatchSelectors.forEach(selector => {
            this.comms!.send("decoration_resize", { action: "watch", selector });
        });

        // Flush unwatches that couldn't be sent while comms was halted
        this.pendingUnwatchSelectors.forEach(selector => {
            this.comms!.send("decoration_resize", { action: "unwatch", selector });
        });
        this.pendingUnwatchSelectors = [];
    }

    addResizeTarget(selector: string): void {
        if (!this.resizeWatchSelectors.includes(selector)) this.resizeWatchSelectors.push(selector);
        this.pendingUnwatchSelectors = this.pendingUnwatchSelectors.filter(s => s !== selector);
        if (this.comms?.ready) this.comms.send("decoration_resize", { action: "watch", selector });
    }

    removeResizeTarget(selector: string): void {
        this.resizeWatchSelectors = this.resizeWatchSelectors.filter(s => s !== selector);
        if (this.comms?.ready) {
            this.comms.send("decoration_resize", { action: "unwatch", selector });
        } else if (!this.pendingUnwatchSelectors.includes(selector)) {
            this.pendingUnwatchSelectors.push(selector);
        }
    }

    private cachedPage: Page | undefined = undefined;
    async show(page: Page): Promise<void> {
        return this.serialize(() => this.showNow(page));
    }

    private async showNow(page: Page): Promise<void> {
        if(!this.frame.parentElement) {
            console.warn("Trying to show frame that is not attached to the DOM");
            return;
        }
        if(!this.loaded) {
            this.showPromise = undefined;
            return;
        }
        if(this.showPromise) {
            if(this.cachedPage !== page) {
                this.update(page); // TODO fix that this can theoretically happen before the page is fully loaded
                this.cachedPage = page;
            }
            return this.showPromise;
        };
        // this.update(page);
        this.cachedPage = page;
        if(this.comms) this.comms.resume();
        else this.comms = new FrameComms(this.frame.contentWindow!, this.source);
        this.showPromise = new Promise<void>((res, _) => {
            this.comms!.send("focus", undefined, (_: boolean) => {
                // this.showPromise = undefined; Don't do this
                this.update(this.cachedPage);
                this.applyContentProtection();
                res();
            });
        });
        return this.showPromise;
    }

    async activate(): Promise<void> {
        return this.serialize(() => new Promise<void>((res, _) => {
            // Preloaded pages are shown for layout, but only the active spread is interactive.
            this.frame.inert = false;
            if(!this.comms?.ready) return res(); // TODO: investigate when this is the case
            this.comms?.send("activate", undefined, () => {
                res();
            });
        }));
    }

    get element() {
        return this.wrapper;
    }

    get iframe() {
        return this.frame;
    }

    get realSize() {
        return this.frame.getBoundingClientRect();
    }

    get loaded() {
        return this.frame.contentWindow && this.frame.contentWindow.location.href !== "about:blank";
    }

    set width(width: number) {
        if(isTypedOMSupported()) {
            const current = this.wrapper.attributeStyleMap.get("width");
            if(current instanceof CSSUnitValue && current.unit === "percent" && current.value === width) return;
            this.wrapper.attributeStyleMap.set("width", CSS.percent(width));
        } else {
            const newWidth = `${width}%`;
            if(this.wrapper.style.width === newWidth) return;
            this.wrapper.style.width = newWidth;
        }
    }

    set height(height: number) {
        if(isTypedOMSupported()) {
            const current = this.wrapper.attributeStyleMap.get("height");
            if(current instanceof CSSUnitValue && current.unit === "px" && current.value === height) return;
            this.wrapper.attributeStyleMap.set("height", CSS.px(height));
        } else {
            const newHeight = `${height}px`;
            if(this.wrapper.style.height === newHeight) return;
            this.wrapper.style.height = newHeight;
        }
    }

    get window() {
        if(!this.frame.contentWindow) throw Error("Trying to use frame window when it doesn't exist");
        return this.frame.contentWindow;
    }

    get atLeft() {
        return this.window.scrollX < 5;
    }

    get atRight() {
        return this.window.scrollX > this.window.document.scrollingElement!.scrollWidth - this.window.innerWidth - 5
    }

    get msg() {
        return this.comms;
    }

    get ldr() {
        return this.loader;
    }
}
