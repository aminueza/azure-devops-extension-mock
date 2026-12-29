import {
    WidgetSettings,
    WidgetStatus,
    WidgetStatusHelper,
    WidgetStatusType
} from "azure-devops-extension-api/Dashboard";
import {
    getRegisteredObject,
    getRegisteredObjectIds,
    register,
    resetRegisteredObjects,
    unregister
} from "../azure-devops-extension-sdk";

interface Widget {
    load: (settings: WidgetSettings) => Promise<WidgetStatus>;
}

const settings = (name: string): WidgetSettings => ({
    name,
    size: { columnSpan: 1, rowSpan: 1 },
    customSettings: { data: "{}", version: { major: 1, minor: 0, patch: 0 } },
    lightboxOptions: { resizable: true, height: 400, width: 600 }
});

describe("objects registered with SDK.register", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    afterEach(() => resetRegisteredObjects());

    it("returns the registered object so a test can call it as the host does", async () => {
        const titles: string[] = [];
        register<Widget>("my-widget", {
            load: async widgetSettings => {
                titles.push(widgetSettings.name);
                return WidgetStatusHelper.Success();
            }
        });
        const widget = getRegisteredObject<Widget>("my-widget");
        const status = await widget.load(settings("Open bugs"));
        expect(status.statusType).toBe(WidgetStatusType.Success);
        expect(titles).toEqual(["Open bugs"]);
    });

    it("returns the same object that the extension registered", () => {
        const listener = { onLoaded: jest.fn() };
        register("form-listener", listener);
        expect(getRegisteredObject("form-listener")).toBe(listener);
    });

    it("returns the result of a registered factory and passes the context data", () => {
        const factory = jest.fn((context?: { id: number }) => ({ execute: () => context?.id }));
        register("menu-action", factory);
        const action = getRegisteredObject<{ execute: () => number | undefined }>("menu-action", { id: 7 });
        expect(action.execute()).toBe(7);
        expect(factory).toHaveBeenCalledWith({ id: 7 });
        expect(getRegisteredObject<{ execute: () => number | undefined }>("menu-action").execute()).toBeUndefined();
    });

    it("throws for an id that no object is registered for", () => {
        expect(() => getRegisteredObject("missing")).toThrow("No object is registered for instance id: missing");
        expect(() => getRegisteredObject("toString")).toThrow(/toString/);
    });

    it("lists the registered ids and forgets an unregistered one", () => {
        register("first", {});
        register("second", {});
        expect(getRegisteredObjectIds()).toEqual(["first", "second"]);
        unregister("first");
        expect(getRegisteredObjectIds()).toEqual(["second"]);
        expect(() => getRegisteredObject("first")).toThrow(/first/);
    });

    it("forgets every object on a reset", () => {
        register("first", {});
        register("second", () => ({}));
        resetRegisteredObjects();
        expect(getRegisteredObjectIds()).toEqual([]);
    });
});
