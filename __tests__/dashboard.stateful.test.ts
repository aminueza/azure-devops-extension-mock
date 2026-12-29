import { TeamContext } from "azure-devops-extension-api/Core";
import {
    Dashboard,
    DashboardGroup,
    DashboardRestClient,
    GroupMemberPermission,
    Widget
} from "azure-devops-extension-api/Dashboard";

import { getClient, stateful } from "../azure-devops-extension-api";
import { dashboardGroup, dashboards, widgets } from "../azure-devops-extension-api/dashboard/Data";

const partial = <T>(value: Partial<T>): T => value as T;

const teamContext: TeamContext = { project: "proj", projectId: "p", team: "team", teamId: "t" };

describe("DashboardRestClient mock in stateful mode", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => stateful.enable());
    afterEach(() => stateful.disable());

    const client = getClient(DashboardRestClient);

    describe("dashboards", () => {
        it("returns a created dashboard from get and list", async () => {
            const seeded = [...dashboards];
            const created = await client.createDashboard(partial<Dashboard>({ name: "Stateful" }), teamContext);
            await expect(client.getDashboard(teamContext, created.id)).resolves.toBe(created);
            const list = await client.getDashboardsByProject(teamContext);
            expect(list).toContain(created);
            expect(list.length).toBe(seeded.length + 1);
            stateful.reset();
            expect([...dashboards]).toEqual(seeded);
            const fabricated = await client.getDashboard(teamContext, created.id);
            expect(fabricated).not.toBe(created);
        });

        it("replaces a dashboard created again with the same id", async () => {
            const count = dashboards.length;
            const created = await client.createDashboard(
                partial<Dashboard>({ id: dashboards[0].id, name: "Again" }),
                teamContext
            );
            expect(dashboards.length).toBe(count);
            await expect(client.getDashboard(teamContext, created.id)).resolves.toBe(created);
        });

        it("keeps its own copy of the widgets of a created dashboard", async () => {
            const given: Widget[] = [];
            const created = await client.createDashboard(
                partial<Dashboard>({ name: "Owned", widgets: given }),
                teamContext
            );
            await client.createWidget(partial<Widget>({ name: "Burndown" }), teamContext, created.id);
            expect(given).toEqual([]);
            expect((await client.getDashboard(teamContext, created.id)).widgets).toHaveLength(1);
        });

        it("starts a replaced dashboard from the stored one and appends an unknown one", async () => {
            const seeded = [...dashboards];
            const target = seeded[1];
            const replaced = await client.replaceDashboard(
                partial<Dashboard>({ name: "Renamed", id: "ignored" }),
                teamContext,
                target.id
            );
            expect(replaced).toMatchObject({ id: target.id, name: "Renamed", description: target.description });
            expect(replaced.widgets).toEqual(target.widgets);
            expect(dashboards.length).toBe(seeded.length);
            await expect(client.getDashboard(teamContext, target.id)).resolves.toBe(replaced);
            expect((await client.getDashboardsByProject(teamContext))[1]).toBe(replaced);
            const added = await client.replaceDashboard(
                partial<Dashboard>({ name: "New" }),
                teamContext,
                "dash-stateful"
            );
            expect(dashboards.length).toBe(seeded.length + 1);
            await expect(client.getDashboard(teamContext, "dash-stateful")).resolves.toBe(added);
            stateful.reset();
            expect([...dashboards]).toEqual(seeded);
        });

        it("removes a deleted dashboard and ignores an unknown one", async () => {
            const seeded = [...dashboards];
            await client.deleteDashboard(teamContext, seeded[0].id);
            expect(await client.getDashboardsByProject(teamContext)).toEqual(seeded.slice(1));
            expect(await client.getDashboard(teamContext, seeded[0].id)).not.toBe(seeded[0]);
            await client.deleteDashboard(teamContext, "missing-dash");
            expect(dashboards.length).toBe(seeded.length - 1);
            stateful.reset();
            expect([...dashboards]).toEqual(seeded);
        });

        it("replaces the set of dashboards with the entries of a group", async () => {
            const seeded = [...dashboards];
            const kept = seeded[2];
            const group = await client.replaceDashboards(
                partial<DashboardGroup>({
                    permission: GroupMemberPermission.Edit,
                    dashboardEntries: [
                        { ...kept, name: "Moved", position: 9, description: "not stored", widgets: [] },
                        partial<Dashboard>({ id: "dash-group", name: "From group", widgets: [] })
                    ]
                }),
                teamContext
            );
            expect(group.permission).toBe(GroupMemberPermission.Edit);
            expect(group.url).toBe(dashboardGroup.url);
            const list = await client.getDashboardsByProject(teamContext);
            expect(list).toEqual(group.dashboardEntries);
            expect(list.map(dashboard => dashboard.id)).toEqual([kept.id, "dash-group"]);
            expect(list[0]).toMatchObject({ name: "Moved", position: 9, description: kept.description });
            expect(list[0].widgets).toEqual(kept.widgets);
            expect(list[1].name).toBe("From group");
            await expect(client.getDashboard(teamContext, "dash-group")).resolves.toBe(list[1]);
            stateful.reset();
            expect([...dashboards]).toEqual(seeded);
        });
    });

    describe("widgets", () => {
        it("returns a created widget from its dashboard only", async () => {
            const [first, second] = dashboards;
            const seeded = [...first.widgets];
            const created = await client.createWidget(partial<Widget>({ name: "Burndown" }), teamContext, first.id);
            await expect(client.getWidget(teamContext, first.id, created.id)).resolves.toBe(created);
            expect((await client.getDashboard(teamContext, first.id)).widgets).toEqual([...seeded, created]);
            expect(await client.getWidget(teamContext, second.id, created.id)).not.toBe(created);
            expect(second.widgets).not.toContain(created);
            expect(widgets).not.toContain(created);
            stateful.reset();
            expect(first.widgets).toEqual(seeded);
        });

        it("reads the widgets of the dashboard and not the shared list", async () => {
            const [first, second] = dashboards;
            await expect(client.getWidget(teamContext, first.id, first.widgets[0].id)).resolves.toBe(first.widgets[0]);
            expect(await client.getWidget(teamContext, second.id, first.widgets[0].id)).not.toBe(first.widgets[0]);
            expect(await client.getWidget(teamContext, first.id, widgets[0].id)).not.toBe(widgets[0]);
            const fabricated = await client.getWidget(teamContext, "missing-dash", "missing-widget");
            expect(fabricated.id).toBe("missing-widget");
            expect(dashboards.some(dashboard => dashboard.id === "missing-dash")).toBe(false);
        });

        it("replaces a widget created again with the same id", async () => {
            const [first] = dashboards;
            const count = first.widgets.length;
            const created = await client.createWidget(
                partial<Widget>({ id: first.widgets[1].id, name: "Again" }),
                teamContext,
                first.id
            );
            expect(first.widgets.length).toBe(count);
            expect(first.widgets[1]).toBe(created);
        });

        it("stores a widget written to an unknown dashboard", async () => {
            const count = dashboards.length;
            const created = await client.createWidget(partial<Widget>({ name: "Orphan" }), teamContext, "dash-new");
            expect(dashboards.length).toBe(count + 1);
            expect((await client.getDashboard(teamContext, "dash-new")).widgets).toEqual([created]);
            await expect(client.getWidget(teamContext, "dash-new", created.id)).resolves.toBe(created);
            stateful.reset();
            expect(dashboards.length).toBe(count);
        });

        it("starts a replaced or updated widget from the stored one", async () => {
            const [first, second] = dashboards;
            const seeded = [...first.widgets];
            const [one, two] = seeded;
            const replaced = await client.replaceWidget(
                partial<Widget>({ name: "Replaced", id: "ignored" }),
                teamContext,
                first.id,
                one.id
            );
            expect(replaced).toMatchObject({ id: one.id, name: "Replaced", contributionId: one.contributionId });
            await expect(client.getWidget(teamContext, first.id, one.id)).resolves.toBe(replaced);
            const updated = await client.updateWidget(
                partial<Widget>({ settings: '{"a":1}' }),
                teamContext,
                first.id,
                two.id
            );
            expect(updated).toMatchObject({ id: two.id, settings: '{"a":1}', typeId: two.typeId });
            await expect(client.getWidget(teamContext, first.id, two.id)).resolves.toBe(updated);
            expect(first.widgets.length).toBe(seeded.length);
            const added = await client.updateWidget(partial<Widget>({ name: "New" }), teamContext, first.id, "w-new");
            expect(first.widgets.length).toBe(seeded.length + 1);
            await expect(client.getWidget(teamContext, first.id, "w-new")).resolves.toBe(added);
            expect(await client.getWidget(teamContext, second.id, "w-new")).not.toBe(added);
            stateful.reset();
            expect(first.widgets).toEqual(seeded);
        });

        it("removes a deleted widget from its dashboard", async () => {
            const [first] = dashboards;
            const seeded = [...first.widgets];
            const dashboard = await client.deleteWidget(teamContext, first.id, seeded[0].id);
            expect(dashboard).toBe(first);
            expect(dashboard.widgets).toEqual(seeded.slice(1));
            expect(await client.getWidget(teamContext, first.id, seeded[0].id)).not.toBe(seeded[0]);
            const fabricated = await client.deleteWidget(teamContext, "missing-dash", "w-1");
            expect(fabricated.id).toBe("missing-dash");
            stateful.reset();
            expect(first.widgets).toEqual(seeded);
        });
    });

    it("keeps no state after the mode is turned off", async () => {
        stateful.disable();
        const count = dashboards.length;
        const created = await client.createDashboard(partial<Dashboard>({ name: "Stateless" }), teamContext);
        expect(dashboards.length).toBe(count);
        const widget = await client.createWidget(partial<Widget>({ name: "Stateless" }), teamContext, dashboards[0].id);
        expect(dashboards[0].widgets).not.toContain(widget);
        expect(await client.getDashboard(teamContext, created.id)).not.toBe(created);
        await expect(client.getWidget(teamContext, "any", widgets[0].id)).resolves.toBe(widgets[0]);
    });
});
