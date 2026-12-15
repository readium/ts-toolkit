import { Link, Locator, Publication, ReadingProgression, Timeline } from "@readium/shared";
import { 
    ContentProtectionConfig, 
    PrintProtectionConfig, 
    KeyboardPeripheral,
    KeyboardPeripheralEvent,
    KeyCombo,
    DEV_TOOLS, 
    SELECT_ALL, 
    PRINT, 
    SAVE 
} from "@readium/navigator-html-injectables";

type cbb = (ok: boolean) => void;

export interface KeyboardPeripheralEventData extends Omit<KeyboardPeripheralEvent, 'interactiveElement'> {
    interactiveElement?: Element;
}

export type IKeyboardPeripheralsConfig = Array<Omit<KeyboardPeripheral, 'type'> & {
    type: Exclude<string, 'developer_tools' | 'select_all' | 'print' | 'save'>;
}>;

export interface ProgressionRange {
    start: number;
    end: number;
    fragmentId?: string;  // DOM element ID of the currently active timeline anchor
    visibleFragmentIds?: string[];  // DOM-order IDs of every timeline anchor currently on screen
}

export interface VisualNavigatorViewport {
    readingOrder: string[];  // Array of href strings for visible resources
    progressions: Map<string, ProgressionRange>;  // Map from href to visible scroll progression range
    positions: number[] | null;  // Range of visible positions
}

export interface IContentProtectionConfig extends ContentProtectionConfig { 
    protectPrinting?: PrintProtectionConfig;
    checkAutomation?: boolean;
    checkIFrameEmbedding?: boolean;
}

export abstract class Navigator {
    abstract get publication(): Publication; // Publication rendered by this navigator.
    abstract get currentLocator(): Locator; // Current position (detailed) in the publication. Can be used to save a bookmark to the current position.

    abstract get timeline(): Timeline;

    /**
     * Moves to the position in the publication corresponding to the given {Locator}.
     */
    abstract go(locator: Locator, animated: boolean, cb: cbb): void;

    /**
     * Moves to the position in the publication targeted by the given link.
     */
    abstract goLink(link: Link, animated: boolean, cb: cbb): void;

    /**
     * Moves to the next content portion (eg. page) in the reading progression direction.
     */
    abstract goForward(animated: boolean, cb: cbb): void;

    /**
     * Moves to the previous content portion (eg. page) in the reading progression direction.
     */
    abstract goBackward(animated: boolean, cb: cbb): void;

    // TODO listener

    /**
     * Destroy all resources associated with this navigator. Synonymous with "unmount"
     */
    abstract destroy(): void;

    /**
     * Merges keyboard peripherals from content protection config with user-provided peripherals
     * Content protection peripherals are added first for priority, then user peripherals are added only if they don't conflict
     */
    protected mergeKeyboardPeripherals(
        config: IContentProtectionConfig,
        keyboardPeripherals: IKeyboardPeripheralsConfig = []
    ): IKeyboardPeripheralsConfig {
        const peripherals: IKeyboardPeripheralsConfig = [];
        
        // Filter out any peripherals with reserved content protection types
        const filteredUserPeripherals = keyboardPeripherals.filter(
            peripheral => !['developer_tools', 'select_all', 'print', 'save'].includes(peripheral.type)
        );
        
        // Add content protection peripherals first for priority
        if (config.disableSelectAll) {
            peripherals.push(SELECT_ALL);
        }
        if (config.disableSave) {
            peripherals.push(SAVE);
        }
        if (config.monitorDevTools) {
            peripherals.push(DEV_TOOLS);
        }
        if (config.protectPrinting?.disable) {
            peripherals.push(PRINT);
        }
        
        const protectionPeripherals = [...peripherals];

        // Add user peripherals with conflicting combos removed
        for (const userPeripheral of filteredUserPeripherals) {
            // Filter out combos that conflict with existing peripherals.
            // User combos can share a key under different conditions; the first active one handles it.
            const filteredCombos = userPeripheral.keyCombos.filter((userCombo: KeyCombo) =>
                !peripherals.some(existingPeripheral =>
                    existingPeripheral.keyCombos.some((existingCombo: KeyCombo) =>
                        userCombo.keyCode === existingCombo.keyCode &&
                        userCombo.ctrl === existingCombo.ctrl &&
                        userCombo.shift === existingCombo.shift &&
                        userCombo.alt === existingCombo.alt &&
                        userCombo.meta === existingCombo.meta &&
                        (protectionPeripherals.includes(existingPeripheral) || userCombo.condition === existingCombo.condition)
                    )
                )
            );
            
            // Add the peripheral with filtered combos if any remain
            if (filteredCombos.length > 0) {
                peripherals.push({
                    ...userPeripheral,
                    keyCombos: filteredCombos
                });
            }
        }
        
        return peripherals;
    }
}

export abstract class VisualNavigator extends Navigator {
    private readonly viewportWatchers = new Set<(viewport: VisualNavigatorViewport) => void>();
    private notifiedViewport?: VisualNavigatorViewport;

    /**
     * Current reading progression direction.
     */
     abstract get readingProgression(): ReadingProgression;

    /**
     * Information about the visible portion of the publication.
     */
    abstract get viewport(): VisualNavigatorViewport;

    /**
     * Returns the locator of the first content element that begins on the current screen.
     */
    async firstVisibleElementLocator(): Promise<Locator | undefined> {
        return this.currentLocator;
    }

    /**
     * Reports the viewport whenever it changes, as the `viewportChanged` listener does, to observers other than the app.
     * Returns a function that stops this watch.
     */
    watchViewport(cb: (viewport: VisualNavigatorViewport) => void): () => void {
        this.viewportWatchers.add(cb);
        return () => { this.viewportWatchers.delete(cb); };
    }

    /**
     * Reports the viewport to `listener` and the watchers when it differs from the one last reported.
     */
    protected notifyViewportChange(listener: (viewport: VisualNavigatorViewport) => void) {
        const current = this.viewport;
        // Navigators may update their viewport in place, so a copy is kept and reported.
        const viewport: VisualNavigatorViewport = {
            readingOrder: [...current.readingOrder],
            progressions: new Map([...current.progressions].map(([href, range]) => [href, { ...range }])),
            positions: current.positions ? [...current.positions] : null,
        };
        if (this.notifiedViewport && VisualNavigator.sameViewport(this.notifiedViewport, viewport)) return;
        this.notifiedViewport = viewport;
        listener(viewport);
        this.viewportWatchers.forEach(cb => cb(viewport));
    }

    private static sameViewport(a: VisualNavigatorViewport, b: VisualNavigatorViewport): boolean {
        const same = <T>(x: T[] | null, y: T[] | null) => x === y || (!!x && !!y && x.length === y.length && x.every((v, i) => v === y[i]));
        return same(a.readingOrder, b.readingOrder) && same(a.positions, b.positions) &&
            a.readingOrder.every(href => a.progressions.get(href)?.start === b.progressions.get(href)?.start && a.progressions.get(href)?.end === b.progressions.get(href)?.end);
    }


     /**
      * Moves to the left content portion (eg. page) relative to the reading progression direction.
      */
     goLeft(animated = false, completion: cbb) {
        if(this.readingProgression === ReadingProgression.ltr)
            this.goBackward(animated, completion);
        else if(this.readingProgression === ReadingProgression.rtl)
            this.goForward(animated, completion);
     }

     /**
      * Moves to the right content portion (eg. page) relative to the reading progression direction.
      */
     goRight(animated = false, completion: cbb) {
        if(this.readingProgression === ReadingProgression.ltr)
            this.goForward(animated, completion);
        else if(this.readingProgression === ReadingProgression.rtl)
            this.goBackward(animated, completion);
     }
}

export abstract class MediaNavigator extends Navigator {
    /**
     * Current playback state - is media currently playing?
     */
    abstract get isPlaying(): boolean;

    /**
     * Current playback state - is media currently paused?
     */
    abstract get isPaused(): boolean;

    /**
     * Duration of current media resource in seconds
     */
    abstract get duration(): number;

    /**
     * Current time in seconds within the media resource
     */
    abstract get currentTime(): number;

    /**
     * Play the current media resource
     */
    abstract play(): void;

    /**
     * Pause the currently playing media
     */
    abstract pause(): void;

    /**
     * Stop playback and reset to beginning
     */
    abstract stop(): void;

    /**
     * Seek to specific time in seconds
     */
    abstract seek(time: number): void;

    /**
     * Jump forward or backward by specified seconds
     */
    abstract jump(seconds: number): void;

    /**
     * Skip forward by the configured interval
     */
    abstract skipForward(): void;

    /**
     * Skip backward by the configured interval
     */
    abstract skipBackward(): void;
}