import {
    ExtensionDataCollection,
    IDocumentOptions,
    IExtensionDataManager,
    IExtensionDataService
} from "azure-devops-extension-api/Common";
import { fake } from "./fixtures";
import { recordHostCall } from "./hostCalls";
import { onReset } from "./state";

export interface ExtensionDocument {
    id?: string;
    __etag?: number;
    [key: string]: unknown;
}

type StoredDocument = ExtensionDocument & { id: string; __etag: number };

interface Scope {
    scopeType?: string;
    scopeValue?: string;
}

const SETTINGS_COLLECTION = "$settings";
const DEFAULT_SCOPE_TYPE = "Default";
const DEFAULT_SCOPE_VALUE = "Current";
const MANAGER = "ExtensionDataManager";

const store = new Map<string, Map<string, StoredDocument>>();
const managers = new Map<string, IExtensionDataManager>();

const failure = (status: number, message: string): Error => Object.assign(new Error(message), { status });

const collectionKey = (extensionId: string, collectionName: string, scope?: Scope): string =>
    JSON.stringify([
        extensionId,
        scope?.scopeType ?? DEFAULT_SCOPE_TYPE,
        scope?.scopeValue ?? DEFAULT_SCOPE_VALUE,
        collectionName
    ]);

const openCollection = (key: string): Map<string, StoredDocument> => {
    const documents = store.get(key) ?? new Map<string, StoredDocument>();
    store.set(key, documents);
    return documents;
};

const find = (documents: Map<string, StoredDocument>, id: string | undefined): StoredDocument | undefined =>
    id === undefined ? undefined : documents.get(id);

const write = (
    documents: Map<string, StoredDocument>,
    doc: ExtensionDocument,
    existing: StoredDocument | undefined
): StoredDocument => {
    if (existing !== undefined && doc.__etag !== undefined && doc.__etag !== -1 && doc.__etag !== existing.__etag) {
        throw failure(400, `The document ${existing.id} has version ${existing.__etag}, not ${doc.__etag}`);
    }
    const saved = { ...doc, id: doc.id ?? fake.string.uuid(), __etag: (existing?.__etag ?? 0) + 1 };
    documents.set(saved.id, saved);
    return { ...saved };
};

const makeManager = (extensionId: string): IExtensionDataManager => ({
    getValue: async <T>(key: string, documentOptions?: IDocumentOptions): Promise<T> => {
        recordHostCall(MANAGER, "getValue", key, documentOptions);
        const setting = store.get(collectionKey(extensionId, SETTINGS_COLLECTION, documentOptions))?.get(key);
        return setting === undefined ? documentOptions?.defaultValue : (setting.value as T);
    },
    setValue: async <T>(key: string, value: T, documentOptions?: IDocumentOptions): Promise<T> => {
        recordHostCall(MANAGER, "setValue", key, value, documentOptions);
        const settings = openCollection(collectionKey(extensionId, SETTINGS_COLLECTION, documentOptions));
        write(settings, { id: key, __etag: -1, value }, settings.get(key));
        return value;
    },
    getDocument: async (collectionName: string, id: string, documentOptions?: IDocumentOptions) => {
        recordHostCall(MANAGER, "getDocument", collectionName, id, documentOptions);
        const found = store.get(collectionKey(extensionId, collectionName, documentOptions))?.get(id);
        if (found === undefined) {
            throw failure(404, `The document ${id} does not exist in the collection ${collectionName}`);
        }
        return { ...found };
    },
    getDocuments: async (collectionName: string, documentOptions?: IDocumentOptions) => {
        recordHostCall(MANAGER, "getDocuments", collectionName, documentOptions);
        const documents = store.get(collectionKey(extensionId, collectionName, documentOptions));
        return [...(documents?.values() ?? [])].map(found => ({ ...found }));
    },
    createDocument: async (collectionName: string, doc: ExtensionDocument, documentOptions?: IDocumentOptions) => {
        recordHostCall(MANAGER, "createDocument", collectionName, doc, documentOptions);
        const documents = openCollection(collectionKey(extensionId, collectionName, documentOptions));
        if (find(documents, doc.id) !== undefined) {
            throw failure(400, `The document ${doc.id} already exists in the collection ${collectionName}`);
        }
        return write(documents, doc, undefined);
    },
    setDocument: async (collectionName: string, doc: ExtensionDocument, documentOptions?: IDocumentOptions) => {
        recordHostCall(MANAGER, "setDocument", collectionName, doc, documentOptions);
        const documents = openCollection(collectionKey(extensionId, collectionName, documentOptions));
        return write(documents, doc, find(documents, doc.id));
    },
    updateDocument: async (collectionName: string, doc: ExtensionDocument, documentOptions?: IDocumentOptions) => {
        recordHostCall(MANAGER, "updateDocument", collectionName, doc, documentOptions);
        const documents = openCollection(collectionKey(extensionId, collectionName, documentOptions));
        const existing = find(documents, doc.id);
        if (existing === undefined) {
            throw failure(404, `The document ${doc.id} does not exist in the collection ${collectionName}`);
        }
        return write(documents, doc, existing);
    },
    deleteDocument: async (collectionName: string, id: string, documentOptions?: IDocumentOptions) => {
        recordHostCall(MANAGER, "deleteDocument", collectionName, id, documentOptions);
        store.get(collectionKey(extensionId, collectionName, documentOptions))?.delete(id);
    },
    queryCollectionsByName: async (collectionNames: string[]) => {
        recordHostCall(MANAGER, "queryCollectionsByName", collectionNames);
        return collectionNames.map(collectionName => ({
            collectionName,
            scopeType: DEFAULT_SCOPE_TYPE,
            scopeValue: DEFAULT_SCOPE_VALUE,
            documents: [...(store.get(collectionKey(extensionId, collectionName))?.values() ?? [])].map(found => ({
                ...found
            }))
        }));
    },
    queryCollections: async (collections: ExtensionDataCollection[]) => {
        recordHostCall(MANAGER, "queryCollections", collections);
        return collections.map(collection => ({
            ...collection,
            documents: [
                ...(store.get(collectionKey(extensionId, collection.collectionName, collection))?.values() ?? [])
            ].map(found => ({ ...found }))
        }));
    }
});

const managerFor = (extensionId: string): IExtensionDataManager => {
    const manager = managers.get(extensionId) ?? makeManager(extensionId);
    managers.set(extensionId, manager);
    return manager;
};

export const resetExtensionData = (): void => {
    store.clear();
};

export const MockExtensionDataManager: IExtensionDataManager = managerFor("");

export const MockExtensionDataService: IExtensionDataService = {
    getExtensionDataManager(extensionId: string, _accessToken: string) {
        recordHostCall("ExtensionDataService", "getExtensionDataManager", extensionId);
        return Promise.resolve(managerFor(extensionId));
    }
};

onReset(resetExtensionData);
