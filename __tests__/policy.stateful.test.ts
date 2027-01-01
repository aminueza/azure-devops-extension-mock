import { PolicyConfiguration, PolicyRestClient } from "azure-devops-extension-api/Policy";

import { getClient, stateful } from "../azure-devops-extension-api";
import {
    configurationRevisions,
    configurations,
    evaluations,
    makePolicyConfiguration,
    policyTypes
} from "../azure-devops-extension-api/policy/Data";

const partial = <T>(value: Partial<T>): T => value as T;

const BUILD = "0609b952-1397-4640-95ec-e00a01b2c241";

describe("PolicyRestClient mock in stateful mode", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => stateful.enable());
    afterEach(() => stateful.disable());

    const client = getClient(PolicyRestClient);

    it("returns a created configuration from get, list and revisions", async () => {
        const seeded = [...configurations];
        const seededRevisions = [...configurationRevisions];
        const created = await client.createPolicyConfiguration(
            partial<PolicyConfiguration>({ isBlocking: false, settings: { minimumApproverCount: 2 } }),
            "proj"
        );
        expect(created.id).toBeGreaterThan(10_000_000);
        expect(seeded.map(c => c.id)).not.toContain(created.id);
        await expect(client.getPolicyConfiguration("proj", created.id)).resolves.toBe(created);
        const page = await client.getPolicyConfigurations("proj");
        expect(page).toContain(created);
        expect(page.length).toBe(seeded.length + 1);
        expect(page.continuationToken).toBeNull();
        await expect(client.getPolicyConfigurationRevisions("proj", created.id)).resolves.toEqual([created]);
        await expect(client.getPolicyConfigurationRevision("proj", created.id, 1)).resolves.toBe(created);
        stateful.reset();
        expect([...configurations]).toEqual(seeded);
        expect([...configurationRevisions]).toEqual(seededRevisions);
        expect((await client.getPolicyConfiguration("proj", created.id)).settings).not.toEqual(created.settings);
    });

    it("gives two configurations created without an id different ids", async () => {
        const first = await client.createPolicyConfiguration(partial<PolicyConfiguration>({}), "proj");
        const second = await client.createPolicyConfiguration(partial<PolicyConfiguration>({}), "proj");
        expect(second.id).not.toBe(first.id);
        expect(configurations).toEqual(expect.arrayContaining([first, second]));
    });

    it("filters the list by policy type over the created configurations", async () => {
        const created = await client.createPolicyConfiguration(makePolicyConfiguration(policyTypes[1]), "proj");
        const builds = await client.getPolicyConfigurations("proj", undefined, BUILD);
        expect([...builds]).toEqual([configurations[1], created]);
        const reviewers = await client.getPolicyConfigurations("proj", undefined, policyTypes[0].id);
        expect(reviewers).not.toContain(created);
    });

    it("records every revision of a configuration created at a later revision", async () => {
        const created = await client.createPolicyConfiguration(
            { ...makePolicyConfiguration(policyTypes[2]), revision: 3 },
            "proj"
        );
        const revisions = await client.getPolicyConfigurationRevisions("proj", created.id);
        expect(revisions.map(r => r.revision)).toEqual([1, 2, 3]);
        expect(revisions[2]).toBe(created);
    });

    it("replaces a configuration created again with the same id and keeps its older revisions", async () => {
        const target = configurations[0];
        const olderRevisions = configurationRevisions.filter(r => r.id === target.id && r.revision < target.revision);
        const created = await client.createPolicyConfiguration({ ...target, isEnabled: false }, "proj");
        expect(configurations.length).toBe(4);
        expect(configurations[0]).toBe(created);
        const revisions = await client.getPolicyConfigurationRevisions("proj", target.id);
        expect(revisions.slice(0, -1)).toEqual(olderRevisions);
        expect(revisions[revisions.length - 1]).toBe(created);
    });

    it("updates a stored configuration, adds a revision and reads it back", async () => {
        const seeded = [...configurations];
        const target = seeded[0];
        const updated = await client.updatePolicyConfiguration(
            partial<PolicyConfiguration>({ isBlocking: false, revision: 1 }),
            "proj",
            target.id
        );
        expect(updated).toEqual({ ...target, isBlocking: false, revision: target.revision + 1 });
        expect(configurations.length).toBe(seeded.length);
        expect(configurations[0]).toBe(updated);
        await expect(client.getPolicyConfiguration("proj", target.id)).resolves.toBe(updated);
        expect([...(await client.getPolicyConfigurations("proj", undefined, target.type.id))]).toEqual([updated]);
        const revisions = await client.getPolicyConfigurationRevisions("proj", target.id);
        expect(revisions.map(r => r.revision)).toEqual([1, 2, 3, 4]);
        expect(revisions[2].isBlocking).toBe(true);
        expect(revisions[3]).toBe(updated);
        await expect(client.getPolicyConfigurationRevision("proj", target.id, 4)).resolves.toBe(updated);
        await expect(client.getPolicyConfigurationRevisions("proj", target.id, 1, 3)).resolves.toEqual([updated]);
    });

    it("keeps the fields of an earlier update in a later one", async () => {
        const created = await client.createPolicyConfiguration(partial<PolicyConfiguration>({}), "proj");
        await client.updatePolicyConfiguration(partial<PolicyConfiguration>({ isEnabled: false }), "proj", created.id);
        const second = await client.updatePolicyConfiguration(
            partial<PolicyConfiguration>({ isBlocking: false }),
            "proj",
            created.id
        );
        expect(second.isEnabled).toBe(false);
        expect(second.isBlocking).toBe(false);
        expect(second.revision).toBe(3);
        const revisions = await client.getPolicyConfigurationRevisions("proj", created.id);
        expect(revisions.map(r => r.revision)).toEqual([1, 2, 3]);
        expect(revisions[0]).toBe(created);
    });

    it("stores an update of an unknown configuration with its first revision", async () => {
        const count = configurations.length;
        const updated = await client.updatePolicyConfiguration(
            partial<PolicyConfiguration>({ isEnabled: false }),
            "proj",
            987_654_321
        );
        expect(updated.id).toBe(987_654_321);
        expect(updated.revision).toBe(2);
        expect(configurations.length).toBe(count + 1);
        await expect(client.getPolicyConfiguration("proj", 987_654_321)).resolves.toBe(updated);
        const revisions = await client.getPolicyConfigurationRevisions("proj", 987_654_321);
        expect(revisions.map(r => r.revision)).toEqual([1, 2]);
        expect(revisions[0].isEnabled).toBe(true);
        expect(revisions[1]).toBe(updated);
    });

    it("deletes a configuration and its revisions", async () => {
        const seeded = [...configurations];
        const seededRevisions = [...configurationRevisions];
        const target = seeded[1];
        await expect(client.deletePolicyConfiguration("proj", target.id)).resolves.toBeUndefined();
        expect(configurations).not.toContain(target);
        expect(configurations.length).toBe(seeded.length - 1);
        expect(configurationRevisions.some(r => r.id === target.id)).toBe(false);
        expect([...(await client.getPolicyConfigurations("proj", undefined, BUILD))]).toEqual([]);
        expect(await client.getPolicyConfiguration("proj", target.id)).not.toBe(target);
        stateful.reset();
        expect([...configurations]).toEqual(seeded);
        expect([...configurationRevisions]).toEqual(seededRevisions);
        await expect(client.getPolicyConfiguration("proj", target.id)).resolves.toBe(target);
    });

    it("leaves the evaluations on the seeded configuration", async () => {
        const target = configurations[0];
        await client.updatePolicyConfiguration(partial<PolicyConfiguration>({ isBlocking: false }), "proj", target.id);
        const evaluation = await client.getPolicyEvaluation("proj", evaluations[0].evaluationId);
        expect(evaluation.configuration).toBe(target);
    });

    it("keeps no state and no new revision with the mode off", async () => {
        stateful.disable();
        const seeded = [...configurations];
        const seededRevisions = [...configurationRevisions];
        const created = await client.createPolicyConfiguration(partial<PolicyConfiguration>({}), "proj");
        expect(created.id).toBeLessThan(10_000_000);
        const updated = await client.updatePolicyConfiguration(
            partial<PolicyConfiguration>({ isBlocking: false }),
            "proj",
            seeded[0].id
        );
        expect(updated.revision).toBe(seeded[0].revision);
        await client.deletePolicyConfiguration("proj", seeded[1].id);
        expect([...configurations]).toEqual(seeded);
        expect([...configurationRevisions]).toEqual(seededRevisions);
        await expect(client.getPolicyConfiguration("proj", seeded[0].id)).resolves.toBe(seeded[0]);
    });
});
