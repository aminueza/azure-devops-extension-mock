import {
    TaskAgentRestClient,
    VariableGroupParameters,
    VariableGroupProjectReference
} from "azure-devops-extension-api/TaskAgent";

import { getClient, stateful } from "../azure-devops-extension-api";
import { variableGroups } from "../azure-devops-extension-api/taskAgent/Data";

const partial = <T>(value: Partial<T>): T => value as T;

const reference = (id: string): VariableGroupProjectReference => ({
    description: `shared with ${id}`,
    name: "Common",
    projectReference: { id, name: id }
});

describe("TaskAgentRestClient mock in stateful mode", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => stateful.enable());
    afterEach(() => stateful.disable());

    const client = getClient(TaskAgentRestClient);

    describe("variable groups", () => {
        it("returns an added group from get, list and list by id", async () => {
            const seeded = [...variableGroups];
            const added = await client.addVariableGroup(partial<VariableGroupParameters>({ name: "stateful-group" }));
            expect(seeded.map(group => group.id)).not.toContain(added.id);
            await expect(client.getVariableGroup("proj", added.id)).resolves.toBe(added);
            const listed = await client.getVariableGroups("proj");
            expect(listed).toContain(added);
            expect(listed.length).toBe(seeded.length + 1);
            await expect(client.getVariableGroupsById("proj", [added.id, seeded[0].id])).resolves.toEqual([
                seeded[0],
                added
            ]);
            stateful.reset();
            expect(variableGroups).toEqual(seeded);
            expect((await client.getVariableGroups("proj")).length).toBe(seeded.length);
        });

        it("replaces a group added again with the same id", async () => {
            const seeded = [...variableGroups];
            const added = await client.addVariableGroup({
                ...partial<VariableGroupParameters>({ name: "again" }),
                ...{ id: seeded[0].id }
            });
            expect(variableGroups.length).toBe(seeded.length);
            await expect(client.getVariableGroup("proj", seeded[0].id)).resolves.toBe(added);
        });

        it("starts an update from the stored group and reads it back", async () => {
            const seeded = [...variableGroups];
            const target = seeded[1];
            const updated = await client.updateVariableGroup(
                partial<VariableGroupParameters>({ description: "changed" }),
                target.id
            );
            expect(updated.name).toBe(target.name);
            expect(updated.createdOn).toBe(target.createdOn);
            expect(updated.description).toBe("changed");
            expect(variableGroups.length).toBe(seeded.length);
            await expect(client.getVariableGroup("proj", target.id)).resolves.toBe(updated);
            expect((await client.getVariableGroups("proj"))[1]).toBe(updated);
            await expect(client.getVariableGroupsById("proj", [target.id])).resolves.toEqual([updated]);
            stateful.reset();
            expect(variableGroups).toEqual(seeded);
        });

        it("appends an updated group that is not stored", async () => {
            const seeded = [...variableGroups];
            const updated = await client.updateVariableGroup(
                partial<VariableGroupParameters>({ name: "unknown" }),
                987_654_321
            );
            expect(updated.id).toBe(987_654_321);
            expect(variableGroups.length).toBe(seeded.length + 1);
            await expect(client.getVariableGroup("proj", 987_654_321)).resolves.toBe(updated);
        });

        it("removes a deleted group from every read", async () => {
            const seeded = [...variableGroups];
            const target = seeded[0];
            await client.deleteVariableGroup(target.id, ["proj"]);
            expect(await client.getVariableGroups("proj")).toEqual(seeded.slice(1));
            await expect(client.getVariableGroupsById("proj", [target.id])).resolves.toEqual([]);
            expect(await client.getVariableGroup("proj", target.id)).not.toBe(target);
            stateful.reset();
            expect(variableGroups).toEqual(seeded);
        });

        it("records the project references of a shared group", async () => {
            const seeded = [...variableGroups];
            const target = seeded[0];
            await client.shareVariableGroup([reference("project-a")], target.id);
            const once = await client.getVariableGroup("proj", target.id);
            expect(once.variableGroupProjectReferences).toEqual([reference("project-a")]);
            expect(once.isShared).toBe(false);
            expect(once.name).toBe(target.name);
            const again = { ...reference("project-a"), description: "replaced" };
            await client.shareVariableGroup([again, reference("project-b")], target.id);
            const twice = await client.getVariableGroup("proj", target.id);
            expect(twice.variableGroupProjectReferences).toEqual([again, reference("project-b")]);
            expect(twice.isShared).toBe(true);
            expect(variableGroups.length).toBe(seeded.length);
            stateful.reset();
            expect(variableGroups).toEqual(seeded);
            expect(target.variableGroupProjectReferences).toEqual([]);
        });

        it("does not create a group when it shares one that is not stored", async () => {
            const seeded = [...variableGroups];
            await expect(client.shareVariableGroup([reference("project-a")], 987_654_321)).resolves.toBeUndefined();
            expect(variableGroups).toEqual(seeded);
        });
    });

    it("leaves the list untouched when the mode is off", async () => {
        stateful.disable();
        const seeded = [...variableGroups];
        await client.addVariableGroup(partial<VariableGroupParameters>({ name: "off" }));
        await client.updateVariableGroup(partial<VariableGroupParameters>({ name: "off" }), seeded[0].id);
        await client.deleteVariableGroup(seeded[1].id, ["proj"]);
        await client.shareVariableGroup([reference("project-a")], seeded[0].id);
        expect(variableGroups).toEqual(seeded);
        expect(variableGroups[0]).toBe(seeded[0]);
        expect(seeded[0].variableGroupProjectReferences).toEqual([]);
        await expect(client.getVariableGroup("proj", seeded[1].id)).resolves.toBe(seeded[1]);
    });
});
