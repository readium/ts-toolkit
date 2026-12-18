import type { ClassNamesRequest } from "@readium/navigator-html-injectables";
import type { ClassName } from "./index.ts";

/** The class names of each group, and the requests bringing a frame showing a resource up to date with them. */
export class ClassNameGroups {
    private readonly groups = new Map<string, ClassName[]>();

    /** Replaces `group`'s class names, returning the requests for a frame showing `href`, given each displayed one. */
    apply(group: string, classNames: ClassName[]): (href: string) => ClassNamesRequest[] {
        const previous = new Map((this.groups.get(group) ?? []).map(entry => [entry.id, entry]));
        const next = new Map(classNames.map(entry => [entry.id, entry]));
        this.groups.set(group, classNames);
        return href => {
            const requests: ClassNamesRequest[] = [];
            for (const [id, entry] of previous) {
                if (entry.locator.href === href && next.get(id)?.locator.href !== href) requests.push({ group, action: "remove", id });
            }
            for (const [id, entry] of next) {
                if (entry.locator.href !== href) continue;
                const old = previous.get(id);
                if (old && old.locator.href === href && ClassNameGroups.equal(old, entry)) continue;
                requests.push(ClassNameGroups.add(group, entry));
            }
            return requests;
        };
    }

    /** The requests setting up a frame showing `href` from scratch, as removals were only sent to frames displayed then. */
    requestsFor(href: string): ClassNamesRequest[] {
        return [...this.groups].flatMap(([group, classNames]) => [
            { group, action: "clear" } as ClassNamesRequest,
            ...classNames.filter(entry => entry.locator.href === href).map(entry => ClassNameGroups.add(group, entry)),
        ]);
    }

    clear() {
        this.groups.clear();
    }

    // Adding an existing id replaces it.
    private static add(group: string, entry: ClassName): ClassNamesRequest {
        return { group, action: "add", id: entry.id, locator: entry.locator.serialize(), className: entry.className };
    }

    private static equal(a: ClassName, b: ClassName): boolean {
        return a.className === b.className && JSON.stringify(a.locator.serialize()) === JSON.stringify(b.locator.serialize());
    }
}
