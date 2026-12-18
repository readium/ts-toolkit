import { Publication } from "@readium/shared";

/**
 * A navigator's integration with the browser's media controls (lock screen, notification, media keys):
 * they show its publication, with `title` for what plays, and call its `actions` handlers.
 */
export class NavigatorMediaSession {
    private enabled = false;

    constructor(
        private readonly publication: Publication,
        private readonly actions: Partial<Record<MediaSessionAction, MediaSessionActionHandler>>,
        private readonly title: () => string
    ) {}

    /** Sets the handlers and metadata, or removes them all. */
    enable(enabled: boolean) {
        if (enabled === this.enabled) return;
        this.enabled = enabled;
        if (!("mediaSession" in navigator)) return;
        for (const [action, handler] of Object.entries(this.actions)) {
            navigator.mediaSession.setActionHandler(action as MediaSessionAction, enabled ? handler : null);
        }
        if (enabled) {
            this.update();
        } else {
            navigator.mediaSession.metadata = null;
            navigator.mediaSession.playbackState = "none";
        }
    }

    /** Shows the current `title`. */
    update() {
        if (!this.enabled || !("mediaSession" in navigator)) return;
        const publication = this.publication;
        const cover = publication.getCover();
        navigator.mediaSession.metadata = new MediaMetadata({
            title: this.title(),
            artist: publication.metadata.authors
                ? publication.metadata.authors.items.map((a) => a.name.getTranslation()).join(", ")
                : undefined,
            album: publication.metadata.title.getTranslation(),
            artwork: cover ? [{ src: cover.toURL(publication.baseURL) ?? cover.href, type: cover.type }] : undefined,
        });
    }

    /** For navigators playing without a media element, which the browser can't tell the state of. */
    setPlaybackState(state: MediaSessionPlaybackState) {
        if (!this.enabled || !("mediaSession" in navigator)) return;
        navigator.mediaSession.playbackState = state;
    }
}
