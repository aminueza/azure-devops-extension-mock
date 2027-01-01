import {
    Release,
    ReleaseDefinition,
    ReleaseRestClient,
    ReleaseStartMetadata,
    ReleaseStatus
} from "azure-devops-extension-api/Release";

import { getClient, stateful } from "../azure-devops-extension-api";
import {
    deletedReleaseDefinitions,
    deletedReleases,
    releaseDefinitions,
    releaseDefinitionsPage,
    releases
} from "../azure-devops-extension-api/release/Data";

const partial = <T>(value: Partial<T>): T => value as T;

const UNKNOWN_ID = 987_654_321;

const start = (description: string, definitionId: number): ReleaseStartMetadata =>
    partial<ReleaseStartMetadata>({ description, definitionId });

describe("ReleaseRestClient mock in stateful mode", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => stateful.enable());
    afterEach(() => stateful.disable());

    const client = getClient(ReleaseRestClient);

    describe("release definitions", () => {
        it("returns a created definition from get and list", async () => {
            const seeded = [...releaseDefinitions];
            const created = await client.createReleaseDefinition(
                partial<ReleaseDefinition>({ name: "stateful-def" }),
                "proj"
            );
            await expect(client.getReleaseDefinition("proj", created.id)).resolves.toBe(created);
            const listed = await client.getReleaseDefinitions("proj");
            expect(listed).toContain(created);
            expect(listed.length).toBe(seeded.length + 1);
            expect(listed.continuationToken).toBe("");
            stateful.reset();
            expect(releaseDefinitions).toEqual(seeded);
            expect([...releaseDefinitionsPage]).toEqual(seeded);
            expect((await client.getReleaseDefinitions("proj")).length).toBe(seeded.length);
        });

        it("replaces a definition created again with the same id", async () => {
            const count = releaseDefinitions.length;
            const created = await client.createReleaseDefinition(
                partial<ReleaseDefinition>({ id: releaseDefinitions[0].id, name: "again" }),
                "proj"
            );
            expect(releaseDefinitions.length).toBe(count);
            await expect(client.getReleaseDefinition("proj", created.id)).resolves.toBe(created);
        });

        it("replaces an updated definition and keeps the fields it does not pass", async () => {
            const seeded = [...releaseDefinitions];
            const target = seeded[1];
            const updated = await client.updateReleaseDefinition(
                partial<ReleaseDefinition>({ id: target.id, name: "renamed" }),
                "proj"
            );
            expect(updated.description).toBe(target.description);
            expect(releaseDefinitions.length).toBe(seeded.length);
            await expect(client.getReleaseDefinition("proj", target.id)).resolves.toBe(updated);
            expect((await client.getReleaseDefinitions("proj"))[1].name).toBe("renamed");
            stateful.reset();
            expect(releaseDefinitions).toEqual(seeded);
        });

        it("appends an updated definition that is not stored", async () => {
            const count = releaseDefinitions.length;
            const added = await client.updateReleaseDefinition(
                partial<ReleaseDefinition>({ id: UNKNOWN_ID, name: "unknown" }),
                "proj"
            );
            expect(releaseDefinitions.length).toBe(count + 1);
            await expect(client.getReleaseDefinition("proj", UNKNOWN_ID)).resolves.toBe(added);
        });

        it("removes a deleted definition and brings it back on undelete", async () => {
            const seeded = [...releaseDefinitions];
            const target = seeded[2];
            await client.deleteReleaseDefinition("proj", target.id);
            const listed = await client.getReleaseDefinitions("proj");
            expect(listed.map(definition => definition.id)).not.toContain(target.id);
            expect(listed.length).toBe(seeded.length - 1);
            expect(deletedReleaseDefinitions).toEqual([{ ...target, isDeleted: true }]);
            const restored = await client.undeleteReleaseDefinition({ comment: "back" }, "proj", target.id);
            expect(restored).toEqual({ ...target, comment: "back", isDeleted: false });
            expect(deletedReleaseDefinitions).toEqual([]);
            await expect(client.getReleaseDefinition("proj", target.id)).resolves.toBe(restored);
            expect((await client.getReleaseDefinitions("proj")).length).toBe(seeded.length);
            stateful.reset();
            expect(releaseDefinitions).toEqual(seeded);
            expect(deletedReleaseDefinitions).toEqual([]);
        });

        it("ignores the deletion of a definition that is not stored", async () => {
            const seeded = [...releaseDefinitions];
            await client.deleteReleaseDefinition("proj", UNKNOWN_ID);
            expect(releaseDefinitions).toEqual(seeded);
            expect(deletedReleaseDefinitions).toEqual([]);
        });

        it("keeps the comment of an undelete on a listed definition", async () => {
            const target = releaseDefinitions[0];
            const count = releaseDefinitions.length;
            const restored = await client.undeleteReleaseDefinition({ comment: "listed" }, "proj", target.id);
            expect(releaseDefinitions.length).toBe(count);
            const read = await client.getReleaseDefinition("proj", target.id);
            expect(read).toBe(restored);
            expect(read.comment).toBe("listed");
            expect(read.name).toBe(target.name);
        });

        it("stores an undeleted definition that was never stored", async () => {
            const count = releaseDefinitions.length;
            const restored = await client.undeleteReleaseDefinition({ comment: "new" }, "proj", UNKNOWN_ID);
            expect(releaseDefinitions.length).toBe(count + 1);
            await expect(client.getReleaseDefinition("proj", UNKNOWN_ID)).resolves.toBe(restored);
        });

        it("clears the deleted entry when the definition is created or updated again", async () => {
            const [first, second] = releaseDefinitions;
            await client.deleteReleaseDefinition("proj", first.id);
            await client.deleteReleaseDefinition("proj", second.id);
            await client.createReleaseDefinition(partial<ReleaseDefinition>({ id: first.id }), "proj");
            await client.updateReleaseDefinition(partial<ReleaseDefinition>({ id: second.id }), "proj");
            expect(deletedReleaseDefinitions).toEqual([]);
            const ids = releaseDefinitions.map(definition => definition.id);
            expect(ids.filter(id => id === first.id || id === second.id).length).toBe(2);
        });
    });

    describe("releases", () => {
        it("returns a created release from get, list and the definition summary", async () => {
            const seeded = [...releases];
            const created = await client.createRelease(start("stateful", 77), "proj");
            expect(created.releaseDefinition.id).toBe(77);
            await expect(client.getRelease("proj", created.id)).resolves.toBe(created);
            const page = await client.getReleases("proj");
            expect(page).toContain(created);
            expect(page.length).toBe(seeded.length + 1);
            const summary = await client.getReleaseDefinitionSummary("proj", 77, seeded.length + 1);
            expect(summary.releases).toContain(created);
            stateful.reset();
            expect(releases).toEqual(seeded);
            expect((await client.getReleases("proj")).length).toBe(seeded.length);
        });

        it("replaces an updated release and appends an unknown one", async () => {
            const seeded = [...releases];
            const target = seeded[2];
            const updated = await client.updateRelease(partial<Release>({ keepForever: true }), "proj", target.id);
            expect(updated.name).toBe(target.name);
            expect(releases.length).toBe(seeded.length);
            await expect(client.getRelease("proj", target.id)).resolves.toBe(updated);
            expect((await client.getReleases("proj"))[2]).toBe(updated);
            const added = await client.updateRelease(partial<Release>({ name: "new" }), "proj", UNKNOWN_ID);
            expect(releases.length).toBe(seeded.length + 1);
            await expect(client.getRelease("proj", UNKNOWN_ID)).resolves.toBe(added);
            stateful.reset();
            expect(releases).toEqual(seeded);
        });

        it("starts a resource update from the stored release", async () => {
            const seeded = [...releases];
            const created = await client.createRelease(start("to abandon", 5), "proj");
            const updated = await client.updateReleaseResource(
                {
                    comment: "stop",
                    keepForever: true,
                    manualEnvironments: [],
                    name: "abandoned",
                    status: ReleaseStatus.Abandoned
                },
                "proj",
                created.id
            );
            expect(updated.description).toBe("to abandon");
            expect(updated.status).toBe(ReleaseStatus.Abandoned);
            expect(releases.length).toBe(seeded.length + 1);
            await expect(client.getRelease("proj", created.id)).resolves.toBe(updated);
            const added = await client.updateReleaseResource(
                {
                    comment: "",
                    keepForever: false,
                    manualEnvironments: [],
                    name: "fresh",
                    status: ReleaseStatus.Active
                },
                "proj",
                UNKNOWN_ID
            );
            expect(releases.length).toBe(seeded.length + 2);
            await expect(client.getRelease("proj", UNKNOWN_ID)).resolves.toBe(added);
        });

        it("removes a deleted release and brings it back on undelete", async () => {
            const seeded = [...releases];
            const target = seeded[1];
            await client.deleteRelease("proj", target.id, "obsolete");
            const page = await client.getReleases("proj");
            expect(page.map(release => release.id)).not.toContain(target.id);
            expect(page.length).toBe(seeded.length - 1);
            expect(await client.getRelease("proj", target.id)).not.toBe(target);
            expect(deletedReleases).toEqual([target]);
            await client.undeleteRelease("proj", target.id, "restore");
            expect(deletedReleases).toEqual([]);
            await expect(client.getRelease("proj", target.id)).resolves.toBe(target);
            expect((await client.getReleases("proj")).length).toBe(seeded.length);
            stateful.reset();
            expect(releases).toEqual(seeded);
            expect(deletedReleases).toEqual([]);
        });

        it("ignores the deletion and the undelete of a release that is not stored", async () => {
            const seeded = [...releases];
            await client.deleteRelease("proj", UNKNOWN_ID);
            await client.undeleteRelease("proj", UNKNOWN_ID, "restore");
            await client.undeleteRelease("proj", seeded[0].id, "restore");
            expect(releases).toEqual(seeded);
            expect(deletedReleases).toEqual([]);
        });

        it("clears the deleted entry when the release is updated again", async () => {
            const [first, second] = releases;
            const count = releases.length;
            await client.deleteRelease("proj", first.id);
            await client.deleteRelease("proj", second.id);
            await client.updateRelease(partial<Release>({ name: "again" }), "proj", first.id);
            await client.updateReleaseResource(
                {
                    comment: "",
                    keepForever: false,
                    manualEnvironments: [],
                    name: "again",
                    status: ReleaseStatus.Active
                },
                "proj",
                second.id
            );
            expect(deletedReleases).toEqual([]);
            expect(releases.length).toBe(count);
            await client.undeleteRelease("proj", first.id, "restore");
            expect(releases.length).toBe(count);
        });
    });

    describe("with the mode off", () => {
        it("keeps no write", async () => {
            stateful.disable();
            const seededDefinitions = [...releaseDefinitions];
            const seededReleases = [...releases];
            const created = await client.createReleaseDefinition(partial<ReleaseDefinition>({ name: "off" }), "proj");
            await client.updateReleaseDefinition(partial<ReleaseDefinition>({ id: seededDefinitions[0].id }), "proj");
            await client.deleteReleaseDefinition("proj", seededDefinitions[1].id);
            await client.undeleteReleaseDefinition({ comment: "off" }, "proj", seededDefinitions[2].id);
            const release = await client.createRelease(start("off", 1), "proj");
            await client.updateRelease(partial<Release>({ name: "off" }), "proj", seededReleases[0].id);
            await client.deleteRelease("proj", seededReleases[1].id);
            await client.undeleteRelease("proj", seededReleases[1].id, "off");
            expect(releaseDefinitions).toEqual(seededDefinitions);
            expect(releases).toEqual(seededReleases);
            expect(deletedReleaseDefinitions).toEqual([]);
            expect(deletedReleases).toEqual([]);
            expect(await client.getReleaseDefinition("proj", created.id)).not.toBe(created);
            expect(await client.getRelease("proj", release.id)).not.toBe(release);
        });
    });
});
