import {
    CommonServiceIds,
    IExtensionDataService,
    IGlobalMessagesService,
    IHostNavigationService,
    IHostPageLayoutService
} from "azure-devops-extension-api/Common";
import { getService, hostCalls, resetExtensionData } from "../azure-devops-extension-api";
import { recordHostCall } from "../azure-devops-extension-api/common/hostCalls";
import * as SDK from "../azure-devops-extension-sdk";

describe("hostCalls", () => {
    let logSpy: jest.SpyInstance;

    beforeEach(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
        hostCalls.reset();
    });
    afterEach(() => {
        hostCalls.log(false);
        logSpy.mockRestore();
    });

    const navigation = getService<IHostNavigationService>(CommonServiceIds.HostNavigationService);
    const layout = getService<IHostPageLayoutService>(CommonServiceIds.HostPageLayoutService);
    const messages = getService<IGlobalMessagesService>(CommonServiceIds.GlobalMessagesService);

    it("records the service, the method and the arguments of each call in order", () => {
        navigation.navigate("https://dev.azure.com/org");
        messages.addToast({ message: "Saved", duration: 2000 });
        navigation.openNewWindow("https://example.com", "width=400");
        expect(hostCalls.all()).toEqual([
            { service: "HostNavigationService", method: "navigate", args: ["https://dev.azure.com/org"] },
            { service: "GlobalMessagesService", method: "addToast", args: [{ message: "Saved", duration: 2000 }] },
            { service: "HostNavigationService", method: "openNewWindow", args: ["https://example.com", "width=400"] }
        ]);
    });

    it("writes nothing to the console by default", () => {
        navigation.navigate("https://dev.azure.com/org");
        layout.openMessageDialog("Delete?");
        messages.addBanner({ message: "Heads up" });
        SDK.resize(100, 200);
        SDK.applyTheme({ background: "white" });
        expect(logSpy).not.toHaveBeenCalled();
    });

    it("writes one line for each call after the log is turned on", () => {
        hostCalls.log(true);
        navigation.setHash("#tab");
        expect(logSpy).toHaveBeenCalledTimes(1);
        expect(logSpy).toHaveBeenCalledWith("HostNavigationService.setHash", "#tab");
        hostCalls.log(false);
        navigation.setHash("#other");
        expect(logSpy).toHaveBeenCalledTimes(1);
    });

    it("filters the calls by method and by service", () => {
        messages.closeDialog();
        recordHostCall("Custom", "closeDialog", 1);
        navigation.reload();
        expect(hostCalls.of("closeDialog")).toHaveLength(2);
        expect(hostCalls.of("closeDialog", "Custom")).toEqual([
            { service: "Custom", method: "closeDialog", args: [1] }
        ]);
        expect(hostCalls.of("navigate")).toEqual([]);
    });

    it("returns the last call of a method, or undefined when there is none", () => {
        navigation.navigate("https://first");
        navigation.navigate("https://second");
        expect(hostCalls.last("navigate")?.args).toEqual(["https://second"]);
        expect(hostCalls.last("navigate", "HostNavigationService")?.args).toEqual(["https://second"]);
        expect(hostCalls.last("reload")).toBeUndefined();
    });

    it("returns a copy, so a test cannot change the record", () => {
        navigation.reload();
        hostCalls.all().pop();
        expect(hostCalls.all()).toHaveLength(1);
    });

    it("forgets the calls and the open dialogs on a reset", () => {
        navigation.reload();
        layout.openMessageDialog("Delete?");
        hostCalls.reset();
        expect(hostCalls.all()).toEqual([]);
        expect(hostCalls.openDialogCount()).toBe(0);
    });

    it("closes a message dialog with a result and calls onClose", () => {
        const onClose = jest.fn();
        layout.openMessageDialog("Delete the item?", { onClose });
        expect(hostCalls.openDialogCount()).toBe(1);
        expect(onClose).not.toHaveBeenCalled();
        hostCalls.closeDialog(true);
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledWith(true);
        expect(hostCalls.openDialogCount()).toBe(0);
    });

    it("closes a custom dialog and a panel with their results, last opened first", () => {
        const closed: string[] = [];
        layout.openCustomDialog<{ id: number }>("publisher.extension.dialog", {
            onClose: result => closed.push(`dialog:${result?.id}`)
        });
        layout.openPanel<string>("publisher.extension.panel", {
            onClose: result => closed.push(`panel:${result}`)
        });
        hostCalls.closeDialog("saved");
        hostCalls.closeDialog({ id: 7 });
        expect(closed).toEqual(["panel:saved", "dialog:7"]);
    });

    it("closes a dialog that has no onClose, and passes undefined without a result", () => {
        const onClose = jest.fn();
        layout.openCustomDialog("publisher.extension.dialog", { onClose });
        layout.openMessageDialog("Plain");
        layout.openCustomDialog("publisher.extension.other", { title: "No handler" });
        expect(() => hostCalls.closeDialog()).not.toThrow();
        expect(() => hostCalls.closeDialog()).not.toThrow();
        hostCalls.closeDialog();
        expect(onClose).toHaveBeenCalledWith(undefined);
    });

    it("throws when a test closes a dialog and none is open", () => {
        expect(() => hostCalls.closeDialog()).toThrow("No dialog or panel is open");
    });

    it("records the SDK functions that only talk to the host", async () => {
        const instance = { execute: jest.fn() };
        SDK.register("action", instance);
        SDK.unregister("action");
        SDK.resize(300, 150);
        SDK.applyTheme({ background: "black" });
        await SDK.enableNestedAppAuth();
        SDK.disableNestedAppAuth();
        expect(hostCalls.all()).toEqual([
            { service: "SDK", method: "register", args: ["action", instance] },
            { service: "SDK", method: "unregister", args: ["action"] },
            { service: "SDK", method: "resize", args: [300, 150] },
            { service: "SDK", method: "applyTheme", args: [{ background: "black" }] },
            { service: "SDK", method: "enableNestedAppAuth", args: [] },
            { service: "SDK", method: "disableNestedAppAuth", args: [] }
        ]);
    });

    it("records the calls of the extension data service and its manager, without the access token", async () => {
        const service = getService<IExtensionDataService>(CommonServiceIds.ExtensionDataService);
        const manager = await service.getExtensionDataManager("publisher.extension", "secret-token");
        const user = { scopeType: "User" };
        await manager.setValue("theme", "dark", user);
        await manager.getValue("theme", user);
        const created = await manager.createDocument("notes", { id: "n1" });
        await manager.setDocument("notes", { id: "n2" });
        await manager.updateDocument("notes", created);
        await manager.getDocument("notes", "n1");
        await manager.getDocuments("notes");
        await manager.deleteDocument("notes", "n2");
        await manager.queryCollectionsByName(["notes"]);
        const collections = [{ collectionName: "notes", scopeType: "User", scopeValue: "Me", documents: [] }];
        await manager.queryCollections(collections);
        resetExtensionData();
        expect(hostCalls.all()).toEqual([
            { service: "ExtensionDataService", method: "getExtensionDataManager", args: ["publisher.extension"] },
            { service: "ExtensionDataManager", method: "setValue", args: ["theme", "dark", user] },
            { service: "ExtensionDataManager", method: "getValue", args: ["theme", user] },
            { service: "ExtensionDataManager", method: "createDocument", args: ["notes", { id: "n1" }, undefined] },
            { service: "ExtensionDataManager", method: "setDocument", args: ["notes", { id: "n2" }, undefined] },
            { service: "ExtensionDataManager", method: "updateDocument", args: ["notes", created, undefined] },
            { service: "ExtensionDataManager", method: "getDocument", args: ["notes", "n1", undefined] },
            { service: "ExtensionDataManager", method: "getDocuments", args: ["notes", undefined] },
            { service: "ExtensionDataManager", method: "deleteDocument", args: ["notes", "n2", undefined] },
            { service: "ExtensionDataManager", method: "queryCollectionsByName", args: [["notes"]] },
            { service: "ExtensionDataManager", method: "queryCollections", args: [collections] }
        ]);
        expect(JSON.stringify(hostCalls.all())).not.toContain("secret-token");
        expect(logSpy).not.toHaveBeenCalled();
    });

    it("exports the same record from the sdk entry", () => {
        expect(SDK.hostCalls).toBe(hostCalls);
    });
});
