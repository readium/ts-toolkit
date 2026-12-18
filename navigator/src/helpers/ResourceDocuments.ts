import { Publication } from "@readium/shared";

// Around what is read: the resource, and the ones before and after it.
const KEPT = 3;

const shared = new WeakMap<Publication, ResourceDocuments>();

/** A publication's resources read as documents, shared by everything reading them. */
export class ResourceDocuments {
    private readonly documents = new Map<string, Promise<Document | undefined>>();
    // The kept documents once read.
    private readonly read = new Map<string, Document>();

    private constructor(private readonly publication: Publication) {}

    static of(publication: Publication): ResourceDocuments {
        let documents = shared.get(publication);
        if (!documents) shared.set(publication, documents = new ResourceDocuments(publication));
        return documents;
    }

    documentOf(href: string): Promise<Document | undefined> {
        let document = this.documents.get(href);
        if (document) {
            this.documents.delete(href);
        } else {
            const reading = this.readDocument(href);
            document = reading;
            // Not kept when it couldn't be read, so it is read again next time.
            reading.then(read => {
                if (this.documents.get(href) !== reading) return;
                if (read) this.read.set(href, read);
                else this.documents.delete(href);
            });
        }
        this.documents.set(href, document);
        if (this.documents.size > KEPT) {
            const oldest = this.documents.keys().next().value!;
            this.documents.delete(oldest);
            this.read.delete(oldest);
        }
        return document;
    }

    /** The document of `href` if it was read and is still kept, without reading it. */
    readOf(href: string): Document | undefined {
        return this.read.get(href);
    }

    private async readDocument(href: string): Promise<Document | undefined> {
        const link = this.publication.readingOrder.findWithHref(href);
        if (!link) return undefined;
        const resource = this.publication.get(link);
        try {
            const document = await resource.readAsXML();
            return document && document.getElementsByTagNameNS("*", "parsererror").length === 0 ? document : undefined;
        } catch {
            return undefined;
        } finally {
            resource.close();
        }
    }

    // Selectors generated in a displayed resource can start with `:root > `, which a parsed document doesn't match.
    static select(document: Document, selector: string | undefined): Element | undefined {
        if (!selector) return undefined;
        try {
            return document.querySelector(selector.replace(/^:root > /, "")) ?? undefined;
        } catch {
            return undefined;
        }
    }

    /** Whether reading from `element` reaches `text`: `text` is it, contains it, is in it or follows it. */
    static reaches(element: Element, text: Element): boolean {
        return text === element || text.contains(element) || !!(element.compareDocumentPosition(text) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY));
    }
}
