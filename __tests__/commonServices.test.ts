import {
    CommonServiceIds,
    IGlobalMessagesService,
    IHostNavigationService,
    IHostPageLayoutService,
    ILocationService,
    IProjectPageService
} from "azure-devops-extension-api/Common";
import { getService, hostCalls } from "../azure-devops-extension-api";
import { RestClientBase, RestClientRequestParams } from "../azure-devops-extension-api/common/RestClientBase";
import {
    WorkItemNotificationListener,
    instanceObjects
} from "../azure-devops-extension-api/common/WorkItemNotificationListener";

let logSpy: jest.SpyInstance;

const recorded = (): string => JSON.stringify(hostCalls.all());

afterEach(() => {
    expect(logSpy).not.toHaveBeenCalled();
});

describe("MockProjectPageService", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });

    const svc = getService<IProjectPageService>(CommonServiceIds.ProjectPageService);

    it("returns a project with id and name", async () => {
        const project = await svc.getProject();
        expect(project?.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(project?.name).toEqual(expect.any(String));
    });
});

describe("MockLocationService", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });

    const svc = getService<ILocationService>(CommonServiceIds.LocationService);

    it("builds a resource area location", async () => {
        const url = await svc.getResourceAreaLocation("area-1");
        expect(url).toMatch(/^https:\/\/.+\/resource\/area-1$/);
    });

    it("builds a service location with defaults", async () => {
        const url = await svc.getServiceLocation();
        expect(url).toMatch(/\/service\/defaultService\/defaultHost$/);
    });

    it("builds a service location from explicit arguments", async () => {
        const url = await svc.getServiceLocation("svc", 4 as any);
        expect(url).toMatch(/\/service\/svc\/4$/);
    });

    it("builds a route url without route values or host path", async () => {
        const url = await svc.routeUrl("route-a");
        expect(url).toMatch(/^https:\/\/.+\/route\/route-a$/);
    });

    it("builds a route url with route values and host path", async () => {
        const url = await svc.routeUrl("route-b", { a: "1", b: "2" }, "https://host");
        expect(url).toBe("https://host/route/route-b?a=1&b=2");
    });

    it("omits the query string for empty route values", async () => {
        const url = await svc.routeUrl("route-c", {}, "https://host");
        expect(url).toBe("https://host/route/route-c");
    });
});

describe("MockHostPageLayoutService", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => {
        hostCalls.reset();
    });

    const svc = getService<IHostPageLayoutService>(CommonServiceIds.HostPageLayoutService);

    it("reports full screen mode as a boolean", async () => {
        expect(typeof (await svc.getFullScreenMode())).toBe("boolean");
    });

    it("opens a custom dialog without options", () => {
        svc.openCustomDialog("dialog-id");
        expect(hostCalls.all()).toHaveLength(1);
        expect(recorded()).toContain("dialog-id");
    });

    it("opens a custom dialog with options", () => {
        svc.openCustomDialog("dialog-id", { title: "T" });
        expect(hostCalls.all()).toHaveLength(1);
        expect(recorded()).toContain('"title":"T"');
    });

    it("opens a message dialog without options", () => {
        svc.openMessageDialog("hello");
        expect(hostCalls.all()).toHaveLength(1);
        expect(recorded()).toContain("hello");
    });

    it("opens a message dialog with options", () => {
        svc.openMessageDialog("hello", { okText: "Go" });
        expect(hostCalls.all()).toHaveLength(1);
        expect(recorded()).toContain('"okText":"Go"');
    });

    it("opens a panel", () => {
        svc.openPanel("panel-id", { title: "P" } as any);
        expect(hostCalls.all()).toHaveLength(1);
        expect(recorded()).toContain("panel-id");
    });

    it("sets full screen mode", () => {
        svc.setFullScreenMode(true);
        expect(recorded()).toContain("true");
    });
});

describe("MockHostNavigationService", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => {
        hostCalls.reset();
    });

    const svc = getService<IHostNavigationService>(CommonServiceIds.HostNavigationService);

    it("returns a hash", async () => {
        expect(await svc.getHash()).toMatch(/^#\w+$/);
    });

    it("returns navigation elements", async () => {
        const elements = await svc.getPageNavigationElements();
        expect(elements).toHaveLength(1);
        expect(["link", "button"]).toContain(elements[0].type);
    });

    it("returns a page route", async () => {
        const route = await svc.getPageRoute();
        expect(route.id).toEqual(expect.any(String));
        expect(Object.keys(route.routeValues)).toEqual(["key1", "key2"]);
    });

    it("returns query params", async () => {
        const params = await svc.getQueryParams();
        expect(Object.keys(params)).toEqual(["param1", "param2"]);
    });

    it("navigates", () => {
        svc.navigate("https://x");
        expect(recorded()).toContain("https://x");
    });

    it("invokes the hash changed callback", () => {
        const callback = jest.fn();
        svc.onHashChanged(callback);
        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith(expect.stringMatching(/^#\w+$/));
    });

    it("opens a new window", () => {
        svc.openNewWindow("https://y", "width=1");
        expect(recorded()).toContain("width=1");
    });

    it("reloads", () => {
        svc.reload();
        expect(recorded()).toContain('"reload"');
    });

    it("replaces the hash", () => {
        svc.replaceHash("#new");
        expect(recorded()).toContain("#new");
    });

    it("sets the document title", () => {
        svc.setDocumentTitle("Title");
        expect(recorded()).toContain("Title");
    });

    it("sets the hash", () => {
        svc.setHash("#h");
        expect(recorded()).toContain("#h");
    });

    it("sets query params", () => {
        svc.setQueryParams({ q: "1" });
        expect(recorded()).toContain('"q":"1"');
    });
});

describe("MockGlobalMessagesService", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => {
        hostCalls.reset();
    });

    const svc = getService<IGlobalMessagesService>(CommonServiceIds.GlobalMessagesService);

    it("adds a banner", () => {
        svc.addBanner({ message: "b" } as any);
        expect(recorded()).toContain('"message":"b"');
    });

    it("adds a dialog", () => {
        svc.addDialog({ title: "d" } as any);
        expect(recorded()).toContain('"title":"d"');
    });

    it("adds a toast", () => {
        svc.addToast({ message: "t" } as any);
        expect(recorded()).toContain('"message":"t"');
    });

    it("closes the banner", () => {
        svc.closeBanner();
        expect(recorded()).toContain('"closeBanner"');
    });

    it("closes the dialog", () => {
        svc.closeDialog();
        expect(recorded()).toContain('"closeDialog"');
    });
});

describe("WorkItemNotificationListener", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => {
        hostCalls.reset();
    });

    it("exposes an empty instance registry", () => {
        expect(instanceObjects).toEqual({});
    });

    it("records on loaded", () => {
        WorkItemNotificationListener.onLoaded({ id: 1, isNew: false, isReadOnly: false } as any);
        expect(hostCalls.last("onLoaded")?.args).toEqual([{ id: 1, isNew: false, isReadOnly: false }]);
    });

    it("records on field changed", () => {
        WorkItemNotificationListener.onFieldChanged({ id: 2, changedFields: { "System.Title": "x" } } as any);
        expect(hostCalls.last("onFieldChanged")?.args).toEqual([{ id: 2, changedFields: { "System.Title": "x" } }]);
    });

    it("records on saved", () => {
        WorkItemNotificationListener.onSaved({ id: 3 } as any);
        expect(hostCalls.last("onSaved", "WorkItemNotificationListener")?.args).toEqual([{ id: 3 }]);
    });

    it("records on refreshed", () => {
        WorkItemNotificationListener.onRefreshed({ id: 4 } as any);
        expect(hostCalls.last("onRefreshed", "WorkItemNotificationListener")?.args).toEqual([{ id: 4 }]);
    });

    it("records on reset", () => {
        WorkItemNotificationListener.onReset({ id: 5 } as any);
        expect(hostCalls.last("onReset", "WorkItemNotificationListener")?.args).toEqual([{ id: 5 }]);
    });

    it("records on unloaded", () => {
        WorkItemNotificationListener.onUnloaded({ id: 6 } as any);
        expect(hostCalls.last("onUnloaded", "WorkItemNotificationListener")?.args).toEqual([{ id: 6 }]);
    });
});

describe("RestClientBase", () => {
    beforeAll(() => {
        logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });

    const params: RestClientRequestParams = { routeTemplate: "/_apis/x", apiVersion: "7.1" };

    class ProbeClient extends RestClientBase {
        rootPath() {
            return this.getRootPath();
        }
        request() {
            return this.beginRequest<{ id?: number }>(params);
        }
        issue() {
            return this._issueRequest<{ id?: number }>("https://h/_apis/x", "7.1", params);
        }
    }

    const probe = new ProbeClient({ rootPath: "https://h/" } as any);

    it("resolves an empty root path", async () => {
        await expect(probe.rootPath()).resolves.toBe("");
    });

    it("resolves an empty object for begin request", async () => {
        await expect(probe.request()).resolves.toEqual({});
    });

    it("resolves an empty object for issue request", async () => {
        await expect(probe.issue()).resolves.toEqual({});
    });
});
