import { IVssRestClientOptions } from "azure-devops-extension-api/Common";
import { RestClientBase } from "../common/RestClientBase";
import { fake } from "../common/fixtures";
import { forget, remember, stateful, stored } from "../common/state";
import {
    DashboardRestClient,
    Dashboard,
    DashboardGroup,
    Widget,
    WidgetMetadataResponse,
    WidgetScope,
    WidgetTypesResponse
} from "azure-devops-extension-api/Dashboard";
import { TeamContext } from "azure-devops-extension-api/Core";
import {
    dashboards,
    dashboardGroup,
    makeDashboard,
    makeWidget,
    makeWidgetMetadata,
    widgets,
    widgetTypes
} from "./Data";

const owned = (dashboard: Dashboard): Dashboard =>
    stateful.isEnabled() ? { ...dashboard, widgets: [...dashboard.widgets] } : dashboard;

const readableWidgets = (dashboardId: string): Widget[] =>
    stateful.isEnabled() ? (dashboards.find(d => d.id === dashboardId)?.widgets ?? []) : widgets;

const writableWidgets = (dashboardId: string): Widget[] => {
    const known = dashboards.find(d => d.id === dashboardId);
    return (known ?? remember(dashboards, { ...makeDashboard(), id: dashboardId, widgets: [] })).widgets;
};

const writeWidget = (widget: Widget, dashboardId: string, widgetId: string): Widget => {
    if (!stateful.isEnabled()) {
        return { ...makeWidget(), ...widget, id: widgetId };
    }
    const list = writableWidgets(dashboardId);
    const same = (existing: Widget): boolean => existing.id === widgetId;
    return remember(list, { ...stored(list, same, makeWidget), ...widget, id: widgetId }, same);
};

export class MockDashboardRestClient extends RestClientBase {
    public TYPE = DashboardRestClient;
    constructor(options: IVssRestClientOptions) {
        super(options);
    }

    createDashboard(dashboard: Dashboard, _teamContext: TeamContext): Promise<Dashboard> {
        const created = owned({ ...makeDashboard(), ...dashboard });
        return Promise.resolve(remember(dashboards, created, existing => existing.id === created.id));
    }

    deleteDashboard(_teamContext: TeamContext, dashboardId: string): Promise<void> {
        forget(dashboards, existing => existing.id === dashboardId);
        return Promise.resolve();
    }

    getDashboard(_teamContext: TeamContext, dashboardId: string): Promise<Dashboard> {
        const found = dashboards.find(d => d.id === dashboardId);
        return Promise.resolve(found ?? { ...makeDashboard(), id: dashboardId });
    }

    getDashboardsByProject(_teamContext: TeamContext): Promise<Dashboard[]> {
        return Promise.resolve(dashboards);
    }

    replaceDashboard(dashboard: Dashboard, _teamContext: TeamContext, dashboardId: string): Promise<Dashboard> {
        const same = (existing: Dashboard): boolean => existing.id === dashboardId;
        const replaced = owned({ ...stored(dashboards, same, makeDashboard), ...dashboard, id: dashboardId });
        return Promise.resolve(remember(dashboards, replaced, same));
    }

    replaceDashboards(group: DashboardGroup, _teamContext: TeamContext): Promise<DashboardGroup> {
        if (!stateful.isEnabled()) {
            return Promise.resolve({ ...dashboardGroup, ...group });
        }
        const dashboardEntries = group.dashboardEntries.map(entry => {
            const same = (existing: Dashboard): boolean => existing.id === entry.id;
            const known = dashboards.find(same);
            const kept = known
                ? { ...known, name: entry.name, position: entry.position }
                : owned({ ...makeDashboard(), ...entry });
            return remember(dashboards, kept, same);
        });
        forget(dashboards, existing => !dashboardEntries.includes(existing));
        return Promise.resolve({ ...dashboardGroup, ...group, dashboardEntries });
    }

    createWidget(widget: Widget, _teamContext: TeamContext, dashboardId: string): Promise<Widget> {
        const created = { ...makeWidget(), ...widget };
        if (stateful.isEnabled()) {
            remember(writableWidgets(dashboardId), created, existing => existing.id === created.id);
        }
        return Promise.resolve(created);
    }

    deleteWidget(_teamContext: TeamContext, dashboardId: string, widgetId: string): Promise<Dashboard> {
        const found = dashboards.find(d => d.id === dashboardId);
        forget(found?.widgets ?? [], existing => existing.id === widgetId);
        return Promise.resolve(found ?? { ...makeDashboard(), id: dashboardId });
    }

    getWidget(_teamContext: TeamContext, dashboardId: string, widgetId: string): Promise<Widget> {
        const found = readableWidgets(dashboardId).find(w => w.id === widgetId);
        return Promise.resolve(found ?? { ...makeWidget(), id: widgetId });
    }

    replaceWidget(widget: Widget, _teamContext: TeamContext, dashboardId: string, widgetId: string): Promise<Widget> {
        return Promise.resolve(writeWidget(widget, dashboardId, widgetId));
    }

    updateWidget(widget: Widget, _teamContext: TeamContext, dashboardId: string, widgetId: string): Promise<Widget> {
        return Promise.resolve(writeWidget(widget, dashboardId, widgetId));
    }

    getWidgetMetadata(contributionId: string, _project?: string): Promise<WidgetMetadataResponse> {
        const found = widgetTypes.find(w => w.contributionId === contributionId);
        return Promise.resolve({
            uri: fake.internet.url(),
            widgetMetadata: found ?? makeWidgetMetadata(contributionId)
        });
    }

    getWidgetTypes(scope: WidgetScope, _project?: string): Promise<WidgetTypesResponse> {
        return Promise.resolve({
            _links: {},
            uri: fake.internet.url(),
            widgetTypes: widgetTypes.filter(w => w.supportedScopes.includes(scope))
        });
    }
}
