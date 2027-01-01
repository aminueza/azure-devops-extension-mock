import {
    CoreRestClient,
    Proxy,
    TeamProject,
    WebApiConnectedServiceDetails,
    WebApiTeam
} from "azure-devops-extension-api/Core";

import { getClient, stateful } from "../azure-devops-extension-api";
import { connectedServices, projects, proxies, teams } from "../azure-devops-extension-api/core/Data";

const partial = <T>(value: Partial<T>): T => value as T;

const serviceDetails = (metaData: object): WebApiConnectedServiceDetails =>
    ({ connectedServiceMetaData: metaData }) as WebApiConnectedServiceDetails;

describe("CoreRestClient mock in stateful mode", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => stateful.enable());
    afterEach(() => stateful.disable());

    const client = getClient(CoreRestClient);

    describe("teams", () => {
        it("returns a created team from get and from every list", async () => {
            const seeded = [...teams];
            const created = await client.createTeam(partial<WebApiTeam>({ name: "Stateful Team" }), "proj");
            expect(seeded.map(team => team.id)).not.toContain(created.id);
            await expect(client.getTeam("proj", created.id)).resolves.toBe(created);
            await expect(client.getTeam("proj", "Stateful Team")).resolves.toBe(created);
            const listed = await client.getTeams("proj");
            expect(listed.map(team => team.id)).toEqual([...seeded.map(team => team.id), created.id]);
            await expect(client.getAllTeams()).resolves.toEqual([...seeded, created]);
            const categorised = await client.getProjectTeamsByCategory("proj");
            expect(categorised.myTeams.map(team => team.id)).toContain(created.id);
            stateful.reset();
            expect(teams).toEqual(seeded);
            expect((await client.getTeams("proj")).length).toBe(seeded.length);
        });

        it("pages the lists over the stored teams", async () => {
            const seeded = [...teams];
            const first = await client.createTeam(partial<WebApiTeam>({ name: "Page One" }), "proj");
            const second = await client.createTeam(partial<WebApiTeam>({ name: "Page Two" }), "proj");
            await expect(client.getAllTeams(undefined, 1, seeded.length)).resolves.toEqual([first]);
            await expect(client.getAllTeams(undefined, undefined, seeded.length + 1)).resolves.toEqual([second]);
            const paged = await client.getTeams("proj", undefined, 2, seeded.length - 1);
            expect(paged.map(team => team.id)).toEqual([seeded[seeded.length - 1].id, first.id]);
            const categorised = await client.getProjectTeamsByCategory("proj", undefined, 5, seeded.length);
            expect(categorised.myTeams.map(team => team.id)).toEqual([first.id, second.id]);
        });

        it("replaces a team created again with the same id", async () => {
            const count = teams.length;
            const created = await client.createTeam(partial<WebApiTeam>({ id: teams[0].id, name: "Again" }), "proj");
            expect(teams.length).toBe(count);
            await expect(client.getTeam("proj", teams[0].id)).resolves.toBe(created);
        });

        it("starts an update from the stored team", async () => {
            const seeded = [...teams];
            const target = seeded[1];
            const updated = await client.updateTeam(partial<WebApiTeam>({ description: "changed" }), "proj", target.id);
            expect(updated).toMatchObject({ id: target.id, name: target.name, description: "changed" });
            expect(updated.identity).toBe(target.identity);
            expect(teams.length).toBe(seeded.length);
            await expect(client.getTeam("proj", target.id)).resolves.toBe(updated);
            expect((await client.getAllTeams())[1]).toBe(updated);
            stateful.reset();
            expect(teams).toEqual(seeded);
        });

        it("keeps the id of a team updated by name", async () => {
            const target = teams[2];
            const updated = await client.updateTeam(partial<WebApiTeam>({ name: "Renamed" }), "proj", target.name);
            expect(updated.id).toBe(target.id);
            await expect(client.getTeam("proj", "Renamed")).resolves.toBe(updated);
            await expect(client.getTeam("proj", target.id)).resolves.toBe(updated);
        });

        it("appends an updated team that is not stored", async () => {
            const count = teams.length;
            const updated = await client.updateTeam(partial<WebApiTeam>({ name: "Unknown" }), "proj", "team-unknown");
            expect(updated.id).toBe("team-unknown");
            expect(teams.length).toBe(count + 1);
            await expect(client.getTeam("proj", "team-unknown")).resolves.toBe(updated);
        });

        it("removes a deleted team from the reads", async () => {
            const seeded = [...teams];
            const target = seeded[0];
            await client.deleteTeam("proj", target.id);
            expect((await client.getTeams("proj")).map(team => team.id)).not.toContain(target.id);
            await expect(client.getAllTeams()).resolves.toEqual(seeded.slice(1));
            expect(await client.getTeam("proj", target.id)).not.toBe(target);
            await client.deleteTeam("proj", seeded[1].name);
            await expect(client.getAllTeams()).resolves.toEqual(seeded.slice(2));
            stateful.reset();
            expect(teams).toEqual(seeded);
        });
    });

    describe("projects", () => {
        it("returns a created project from get and list", async () => {
            const seeded = [...projects];
            await client.queueCreateProject(partial<TeamProject>({ name: "Stateful Project" }));
            const read = await client.getProject("Stateful Project");
            expect(seeded.map(project => project.id)).not.toContain(read.id);
            expect(read).toHaveProperty("capabilities");
            const listed = await client.getProjects();
            expect(listed).toContain(read);
            expect(listed.length).toBe(seeded.length + 1);
            const paged = await client.getProjects(undefined, 1, seeded.length);
            expect([...paged]).toEqual([read]);
            expect(paged.continuationToken).toBeNull();
            stateful.reset();
            expect(projects).toEqual(seeded);
        });

        it("replaces a project created again with the same id", async () => {
            const count = projects.length;
            await client.queueCreateProject(partial<TeamProject>({ id: projects[0].id, name: "Again" }));
            expect(projects.length).toBe(count);
            expect((await client.getProject(projects[0].id)).name).toBe("Again");
        });

        it("starts an update from the stored project", async () => {
            const seeded = [...projects];
            const target = seeded[1];
            await client.updateProject(partial<TeamProject>({ description: "changed" }), target.id);
            const read = await client.getProject(target.id);
            expect(read).toMatchObject({ id: target.id, name: target.name, description: "changed" });
            expect(projects.length).toBe(seeded.length);
            await client.updateProject(partial<TeamProject>({ name: "Renamed Project" }), target.name);
            expect((await client.getProject(target.id)).name).toBe("Renamed Project");
            expect(projects.length).toBe(seeded.length);
            stateful.reset();
            expect(projects).toEqual(seeded);
        });

        it("appends an updated project that is not stored", async () => {
            const count = projects.length;
            await client.updateProject(partial<TeamProject>({ name: "Unknown Project" }), "project-unknown");
            expect(projects.length).toBe(count + 1);
            expect((await client.getProject("project-unknown")).name).toBe("Unknown Project");
        });

        it("removes a deleted project from the reads", async () => {
            const seeded = [...projects];
            const target = seeded[0];
            await client.queueDeleteProject(target.id);
            const listed = await client.getProjects();
            expect(listed.map(project => project.id)).toEqual(seeded.slice(1).map(project => project.id));
            expect(await client.getProject(target.id)).not.toBe(target);
            stateful.reset();
            expect(projects).toEqual(seeded);
        });
    });

    describe("proxies", () => {
        it("lists a created proxy and replaces it when saved again", async () => {
            const seeded = [...proxies];
            const url = "https://proxy.stateful.example";
            const created = await client.createOrUpdateProxy(partial<Proxy>({ url, friendlyName: "edge" }));
            await expect(client.getProxies(url)).resolves.toEqual([created]);
            await expect(client.getProxies()).resolves.toEqual([...seeded, created]);
            const updated = await client.createOrUpdateProxy(partial<Proxy>({ url, description: "changed" }));
            expect(updated).toMatchObject({ url, friendlyName: "edge", description: "changed" });
            await expect(client.getProxies(url)).resolves.toEqual([updated]);
            expect(proxies.length).toBe(seeded.length + 1);
            stateful.reset();
            expect(proxies).toEqual(seeded);
        });

        it("removes a deleted proxy and honours the site", async () => {
            const seeded = [...proxies];
            const target = seeded[0];
            await client.deleteProxy(target.url, `${target.site}.other`);
            expect(proxies).toEqual(seeded);
            await client.deleteProxy(target.url, target.site);
            await expect(client.getProxies()).resolves.toEqual(seeded.slice(1));
            await client.deleteProxy(seeded[1].url);
            await expect(client.getProxies()).resolves.toEqual(seeded.slice(2));
            stateful.reset();
            expect(proxies).toEqual(seeded);
        });
    });

    describe("connected services", () => {
        it("returns a created service from the list and the details", async () => {
            const seeded = [...connectedServices];
            const created = await client.createConnectedService(serviceDetails({ friendlyName: "stateful" }), "proj");
            await expect(client.getConnectedServices("proj")).resolves.toEqual([...seeded, created]);
            const details = await client.getConnectedServiceDetails("proj", "stateful");
            expect(details.connectedServiceMetaData).toBe(created);
            const replaced = await client.createConnectedService(
                serviceDetails({ id: created.id, friendlyName: "replaced" }),
                "proj"
            );
            expect(connectedServices.length).toBe(seeded.length + 1);
            expect((await client.getConnectedServiceDetails("proj", created.id)).connectedServiceMetaData).toBe(
                replaced
            );
            stateful.reset();
            expect(connectedServices).toEqual(seeded);
        });
    });

    it("leaves every list untouched when the mode is off", async () => {
        stateful.disable();
        const lists: unknown[][] = [teams, projects, proxies, connectedServices];
        const seeded = lists.map(list => [...list]);
        await client.createTeam(partial<WebApiTeam>({ name: "Off" }), "proj");
        const updated = await client.updateTeam(partial<WebApiTeam>({ description: "off" }), "proj", teams[0].name);
        expect(updated.id).toBe(teams[0].name);
        expect(updated.identity).not.toBe(teams[0].identity);
        await client.deleteTeam("proj", teams[1].id);
        await client.queueCreateProject(partial<TeamProject>({ name: "Off" }));
        await client.updateProject(partial<TeamProject>({ name: "Off" }), projects[0].id);
        await client.queueDeleteProject(projects[1].id);
        const saved = await client.createOrUpdateProxy(partial<Proxy>({ url: proxies[0].url }));
        expect(saved.authorization).not.toBe(proxies[0].authorization);
        await client.deleteProxy(proxies[1].url);
        await client.createConnectedService(serviceDetails({ friendlyName: "off" }), "proj");
        lists.forEach((list, index) => expect([...list]).toEqual(seeded[index]));
    });
});
