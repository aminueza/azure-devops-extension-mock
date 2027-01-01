import { PagedList } from "azure-devops-extension-api/WebApi";

export interface Page<T> {
    items: T[];
    continuationToken: string | null;
}

export const NO_MORE_PAGES = null;

const offsetOf = (continuationToken?: string | number | null): number => {
    const offset =
        typeof continuationToken === "string" && /^\d+$/.test(continuationToken)
            ? Number(continuationToken)
            : continuationToken;
    return typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
};

export const takePage = <T>(items: T[], top?: number, continuationToken?: string | number | null): Page<T> => {
    const start = offsetOf(continuationToken);
    const end = top !== undefined && top >= 0 ? start + Math.floor(top) : items.length;
    return {
        items: items.slice(start, end),
        continuationToken: end > start && end < items.length ? String(end) : NO_MORE_PAGES
    };
};

export const pageOf = <T>(items: T[], top?: number, continuationToken?: string | number | null): PagedList<T> => {
    const page = takePage(items, top, continuationToken);
    return Object.assign(page.items, { continuationToken: page.continuationToken });
};

export const makePagedList = <T>(items: T[]): PagedList<T> => pageOf(items);
