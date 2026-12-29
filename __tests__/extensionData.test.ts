import { CommonServiceIds, IExtensionDataManager, IExtensionDataService } from "azure-devops-extension-api/Common";
import { getService, resetExtensionData, stateful } from "../azure-devops-extension-api";
import { MockExtensionDataManager } from "../azure-devops-extension-api/common/CommonServices";

describe("extension data service mock", () => {
    const service = getService<IExtensionDataService>(CommonServiceIds.ExtensionDataService);
    let manager: IExtensionDataManager;
    let logSpy: jest.SpyInstance;

    beforeEach(async () => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
        manager = await service.getExtensionDataManager("publisher.extension", "token");
    });
    afterEach(() => {
        expect(logSpy).not.toHaveBeenCalled();
        logSpy.mockRestore();
        resetExtensionData();
    });

    describe("managers", () => {
        it("returns the same manager for the same extension", async () => {
            await expect(service.getExtensionDataManager("publisher.extension", "other-token")).resolves.toBe(manager);
        });

        it("keeps the data of two extensions apart", async () => {
            const other = await service.getExtensionDataManager("publisher.other", "token");
            expect(other).not.toBe(manager);
            await manager.setValue("theme", "dark");
            await manager.createDocument("notes", { id: "n1" });
            await expect(other.getValue("theme")).resolves.toBeUndefined();
            await expect(other.getDocuments("notes")).resolves.toEqual([]);
        });

        it("exports a manager that stores data too", async () => {
            await MockExtensionDataManager.setValue("theme", "light");
            await expect(MockExtensionDataManager.getValue("theme")).resolves.toBe("light");
            await expect(manager.getValue("theme")).resolves.toBeUndefined();
        });
    });

    describe("values", () => {
        it("returns the value a test set", async () => {
            await expect(manager.setValue("theme", "dark")).resolves.toBe("dark");
            await expect(manager.getValue("theme")).resolves.toBe("dark");
        });

        it("returns the last value after a second set", async () => {
            await manager.setValue("layout", { columns: 2 });
            await manager.setValue("layout", { columns: 3 });
            await expect(manager.getValue("layout")).resolves.toEqual({ columns: 3 });
        });

        it("returns the default value for an unknown key, or undefined without one", async () => {
            await expect(manager.getValue("missing", { defaultValue: "fallback" })).resolves.toBe("fallback");
            await expect(manager.getValue("missing")).resolves.toBeUndefined();
        });

        it("ignores the default value when the key has a value, a falsy one included", async () => {
            await manager.setValue("enabled", false);
            await expect(manager.getValue("enabled", { defaultValue: true })).resolves.toBe(false);
        });

        it("keeps a value for each scope", async () => {
            await manager.setValue("theme", "dark", { scopeType: "User" });
            await manager.setValue("theme", "light");
            await expect(manager.getValue("theme", { scopeType: "User" })).resolves.toBe("dark");
            await expect(manager.getValue("theme", { scopeType: "User", scopeValue: "Me" })).resolves.toBeUndefined();
            await expect(manager.getValue("theme", { scopeType: "Default", scopeValue: "Current" })).resolves.toBe(
                "light"
            );
        });

        it("stores the values as documents of the $settings collection", async () => {
            await manager.setValue("theme", "dark");
            await expect(manager.getDocument("$settings", "theme")).resolves.toEqual({
                id: "theme",
                __etag: 1,
                value: "dark"
            });
        });
    });

    describe("documents", () => {
        it("creates a document with an id and an etag and returns it from the reads", async () => {
            const created = await manager.createDocument("notes", { text: "first" });
            expect(created).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), __etag: 1, text: "first" });
            await expect(manager.getDocument("notes", created.id)).resolves.toEqual(created);
            await expect(manager.getDocuments("notes")).resolves.toEqual([created]);
        });

        it("keeps the id a document carries", async () => {
            const created = await manager.createDocument("notes", { id: "n1", text: "first" });
            expect(created).toEqual({ id: "n1", __etag: 1, text: "first" });
        });

        it("rejects the creation of a document whose id exists", async () => {
            await manager.createDocument("notes", { id: "n1" });
            await expect(manager.createDocument("notes", { id: "n1" })).rejects.toMatchObject({
                status: 400,
                message: "The document n1 already exists in the collection notes"
            });
        });

        it("creates a document with setDocument and replaces it with the next setDocument", async () => {
            const first = await manager.setDocument("notes", { id: "n1", text: "first", pinned: true });
            expect(first).toEqual({ id: "n1", __etag: 1, text: "first", pinned: true });
            const second = await manager.setDocument("notes", { id: "n1", text: "second" });
            expect(second).toEqual({ id: "n1", __etag: 2, text: "second" });
            await expect(manager.getDocuments("notes")).resolves.toEqual([second]);
        });

        it("gives an id to a document that setDocument stores without one", async () => {
            const stored = await manager.setDocument("notes", { text: "no id" });
            expect(stored.id).toEqual(expect.any(String));
            expect(stored.__etag).toBe(1);
        });

        it("updates an existing document and raises its etag", async () => {
            const created = await manager.createDocument("notes", { id: "n1", text: "first" });
            const updated = await manager.updateDocument("notes", { ...created, text: "second" });
            expect(updated).toEqual({ id: "n1", __etag: 2, text: "second" });
            await expect(manager.getDocument("notes", "n1")).resolves.toEqual(updated);
        });

        it("rejects the update of a document that does not exist or has no id", async () => {
            await expect(manager.updateDocument("notes", { id: "missing" })).rejects.toMatchObject({
                status: 404,
                message: "The document missing does not exist in the collection notes"
            });
            await expect(manager.updateDocument("notes", { text: "no id" })).rejects.toMatchObject({ status: 404 });
        });

        it("rejects a write with a stale etag and accepts the current etag or -1", async () => {
            const created = await manager.createDocument("notes", { id: "n1", text: "first" });
            const current = await manager.updateDocument("notes", { ...created, text: "second" });
            await expect(manager.updateDocument("notes", { ...created, text: "stale" })).rejects.toMatchObject({
                status: 400,
                message: "The document n1 has version 2, not 1"
            });
            await expect(manager.setDocument("notes", { ...created, text: "stale" })).rejects.toMatchObject({
                status: 400
            });
            await expect(manager.getDocument("notes", "n1")).resolves.toEqual(current);
            const forced = await manager.setDocument("notes", { id: "n1", __etag: -1, text: "forced" });
            expect(forced).toEqual({ id: "n1", __etag: 3, text: "forced" });
        });

        it("rejects the read of an unknown document or collection with status 404", async () => {
            await manager.createDocument("notes", { id: "n1" });
            await expect(manager.getDocument("notes", "missing")).rejects.toMatchObject({
                status: 404,
                message: "The document missing does not exist in the collection notes"
            });
            await expect(manager.getDocument("unknown", "n1")).rejects.toBeInstanceOf(Error);
        });

        it("returns no documents for an unknown collection", async () => {
            await expect(manager.getDocuments("unknown")).resolves.toEqual([]);
        });

        it("deletes a document and ignores an unknown id or collection", async () => {
            await manager.createDocument("notes", { id: "n1" });
            await manager.createDocument("notes", { id: "n2" });
            await expect(manager.deleteDocument("notes", "n1")).resolves.toBeUndefined();
            await expect(manager.deleteDocument("notes", "missing")).resolves.toBeUndefined();
            await expect(manager.deleteDocument("unknown", "n2")).resolves.toBeUndefined();
            await expect(manager.getDocuments("notes")).resolves.toEqual([{ id: "n2", __etag: 1 }]);
        });

        it("keeps the documents of each scope and collection apart", async () => {
            await manager.createDocument("notes", { id: "n1", owner: "all" });
            await manager.createDocument("notes", { id: "n1", owner: "me" }, { scopeType: "User", scopeValue: "Me" });
            await manager.createDocument("drafts", { id: "n1", owner: "draft" });
            await expect(manager.getDocument("notes", "n1")).resolves.toMatchObject({ owner: "all" });
            await expect(
                manager.getDocument("notes", "n1", { scopeType: "User", scopeValue: "Me" })
            ).resolves.toMatchObject({ owner: "me" });
            await expect(manager.getDocument("drafts", "n1")).resolves.toMatchObject({ owner: "draft" });
            await manager.deleteDocument("notes", "n1", { scopeType: "User", scopeValue: "Me" });
            await expect(manager.getDocuments("notes", { scopeType: "User", scopeValue: "Me" })).resolves.toEqual([]);
            await expect(manager.getDocuments("notes")).resolves.toHaveLength(1);
        });

        it("does not let a caller change a stored document through a returned one", async () => {
            const input = { id: "n1", text: "first" };
            const created = await manager.createDocument("notes", input);
            created.text = "changed";
            input.text = "changed";
            (await manager.getDocument("notes", "n1")).text = "changed";
            (await manager.getDocuments("notes"))[0].text = "changed";
            await expect(manager.getDocument("notes", "n1")).resolves.toEqual({ id: "n1", __etag: 1, text: "first" });
        });
    });

    describe("collections", () => {
        beforeEach(async () => {
            await manager.createDocument("notes", { id: "n1" });
            await manager.createDocument("notes", { id: "u1" }, { scopeType: "User", scopeValue: "Me" });
            await manager.createDocument("drafts", { id: "d1" });
        });

        it("queries collections by name in the default scope", async () => {
            await expect(manager.queryCollectionsByName(["notes", "drafts", "unknown"])).resolves.toEqual([
                {
                    collectionName: "notes",
                    scopeType: "Default",
                    scopeValue: "Current",
                    documents: [{ id: "n1", __etag: 1 }]
                },
                {
                    collectionName: "drafts",
                    scopeType: "Default",
                    scopeValue: "Current",
                    documents: [{ id: "d1", __etag: 1 }]
                },
                { collectionName: "unknown", scopeType: "Default", scopeValue: "Current", documents: [] }
            ]);
        });

        it("queries collections in the scope each one names", async () => {
            const result = await manager.queryCollections([
                { collectionName: "notes", scopeType: "User", scopeValue: "Me", documents: [] },
                { collectionName: "notes", scopeType: "Default", scopeValue: "Current", documents: [] },
                { collectionName: "unknown", scopeType: "User", scopeValue: "Me", documents: [] }
            ]);
            expect(result).toEqual([
                { collectionName: "notes", scopeType: "User", scopeValue: "Me", documents: [{ id: "u1", __etag: 1 }] },
                {
                    collectionName: "notes",
                    scopeType: "Default",
                    scopeValue: "Current",
                    documents: [{ id: "n1", __etag: 1 }]
                },
                { collectionName: "unknown", scopeType: "User", scopeValue: "Me", documents: [] }
            ]);
        });
    });

    describe("reset", () => {
        it("forgets the values and the documents on stateful.reset and stateful.disable", async () => {
            await manager.setValue("theme", "dark");
            await manager.createDocument("notes", { id: "n1" });
            stateful.reset();
            await expect(manager.getValue("theme")).resolves.toBeUndefined();
            await expect(manager.getDocuments("notes")).resolves.toEqual([]);
            await manager.setValue("theme", "dark");
            stateful.disable();
            await expect(manager.getValue("theme")).resolves.toBeUndefined();
        });

        it("stores data without the stateful mode", async () => {
            expect(stateful.isEnabled()).toBe(false);
            await manager.setValue("theme", "dark");
            await expect(manager.getValue("theme")).resolves.toBe("dark");
        });
    });
});
