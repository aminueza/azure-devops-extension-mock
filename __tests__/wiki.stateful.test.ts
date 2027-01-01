import { CommentState } from "azure-devops-extension-api/Comments";
import { GitVersionDescriptor, GitVersionOptions, GitVersionType } from "azure-devops-extension-api/Git";
import {
    WikiCreateParametersV2,
    WikiRestClient,
    WikiType,
    WikiUpdateParameters
} from "azure-devops-extension-api/Wiki";

import { getClient, stateful } from "../azure-devops-extension-api";
import { comments, wikis } from "../azure-devops-extension-api/wiki/Data";

const partial = <T>(value: Partial<T>): T => value as T;

const version: GitVersionDescriptor = {
    version: "main",
    versionOptions: GitVersionOptions.None,
    versionType: GitVersionType.Branch
};

const newWiki: WikiCreateParametersV2 = {
    name: "Stateful.wiki",
    projectId: "proj-id",
    repositoryId: "repo-id",
    mappedPath: "/docs",
    type: WikiType.CodeWiki,
    version
};

describe("WikiRestClient mock in stateful mode", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });
    beforeEach(() => stateful.enable());
    afterEach(() => stateful.disable());

    const client = getClient(WikiRestClient);

    describe("wikis", () => {
        it("returns a created wiki from get by id, get by name and list", async () => {
            const seeded = [...wikis];
            const created = await client.createWiki(newWiki, "proj");
            await expect(client.getWiki(created.id, "proj")).resolves.toBe(created);
            await expect(client.getWiki("Stateful.wiki", "proj")).resolves.toBe(created);
            const listed = await client.getAllWikis("proj");
            expect(listed).toContain(created);
            expect(listed.length).toBe(seeded.length + 1);
            stateful.reset();
            expect([...wikis]).toEqual(seeded);
            expect((await client.getAllWikis("proj")).map(wiki => wiki.name)).toEqual(["Project.wiki", "Code.wiki"]);
            expect(await client.getWiki("Stateful.wiki", "proj")).not.toBe(created);
        });

        it("gives each created wiki its own id", async () => {
            const first = await client.createWiki({ ...newWiki, name: "First.wiki" }, "proj");
            const second = await client.createWiki({ ...newWiki, name: "Second.wiki" }, "proj");
            expect(second.id).not.toBe(first.id);
            expect(wikis.map(wiki => wiki.id)).toEqual(expect.arrayContaining([first.id, second.id]));
            expect(new Set(wikis.map(wiki => wiki.id)).size).toBe(wikis.length);
        });

        it("replaces a wiki created again with the same name", async () => {
            const count = wikis.length;
            const seeded = wikis[1];
            const created = await client.createWiki({ ...newWiki, name: seeded.name }, "proj");
            expect(wikis.length).toBe(count);
            expect(wikis[1]).toBe(created);
            await expect(client.getWiki(seeded.name, "proj")).resolves.toBe(created);
            expect(await client.getWiki(seeded.id, "proj")).not.toBe(seeded);
        });

        it("starts an update from the stored wiki and returns it from the next read", async () => {
            const created = await client.createWiki(newWiki, "proj");
            const count = wikis.length;
            const updated = await client.updateWiki(
                { name: "Renamed.wiki", versions: [{ ...version, version: "release" }] },
                created.id,
                "proj"
            );
            expect(updated.id).toBe(created.id);
            expect(updated.mappedPath).toBe("/docs");
            expect(updated.repositoryId).toBe("repo-id");
            expect(updated.type).toBe(WikiType.CodeWiki);
            expect(wikis.length).toBe(count);
            await expect(client.getWiki(created.id, "proj")).resolves.toBe(updated);
            await expect(client.getWiki("Renamed.wiki", "proj")).resolves.toBe(updated);
            expect(await client.getAllWikis("proj")).toContain(updated);
            expect(await client.getAllWikis("proj")).not.toContain(created);
            expect((await client.getWiki("Stateful.wiki", "proj")).id).toBe("Stateful.wiki");
        });

        it("updates a seeded wiki found by name in place", async () => {
            const seeded = [...wikis];
            const updated = await client.updateWiki(
                partial<WikiUpdateParameters>({ versions: [{ ...version, version: "release" }] }),
                "Code.wiki",
                "proj"
            );
            expect(updated.id).toBe(seeded[1].id);
            expect(updated.mappedPath).toBe("/docs");
            expect(wikis[1]).toBe(updated);
            expect(wikis[0]).toBe(seeded[0]);
            stateful.reset();
            expect([...wikis]).toEqual(seeded);
            await expect(client.getWiki("Code.wiki", "proj")).resolves.toBe(seeded[1]);
        });

        it("appends an updated wiki that is not stored", async () => {
            const count = wikis.length;
            const added = await client.updateWiki({ name: "Late.wiki", versions: [version] }, "late-id", "proj");
            expect(added.id).toBe("late-id");
            expect(wikis.length).toBe(count + 1);
            await expect(client.getWiki("late-id", "proj")).resolves.toBe(added);
        });

        it("removes a deleted wiki from the reads", async () => {
            const seeded = [...wikis];
            const created = await client.createWiki(newWiki, "proj");
            await expect(client.deleteWiki(created.id, "proj")).resolves.toBe(created);
            await expect(client.deleteWiki(seeded[0].name, "proj")).resolves.toBe(seeded[0]);
            const listed = await client.getAllWikis("proj");
            expect(listed).toEqual([seeded[1]]);
            expect(await client.getWiki(created.id, "proj")).not.toBe(created);
            expect(await client.getWiki(seeded[0].id, "proj")).not.toBe(seeded[0]);
            stateful.reset();
            expect([...wikis]).toEqual(seeded);
        });

        it("keeps the list when the deleted wiki is not stored", async () => {
            const seeded = [...wikis];
            const deleted = await client.deleteWiki("missing-id", "proj");
            expect(deleted.id).toBe("missing-id");
            expect([...wikis]).toEqual(seeded);
        });
    });

    describe("comments", () => {
        it("returns an added comment from get and list", async () => {
            const seeded = [...comments];
            const added = await client.addComment({ parentId: 0, text: "stateful" }, "proj", "wiki", 1);
            expect(seeded.map(comment => comment.id)).not.toContain(added.id);
            await expect(client.getComment("proj", "wiki", 1, added.id)).resolves.toBe(added);
            const list = await client.listComments("proj", "wiki", 1);
            expect(list.comments).toContain(added);
            expect(list.totalCount).toBe(seeded.length + 1);
            stateful.reset();
            expect([...comments]).toEqual(seeded);
            expect((await client.listComments("proj", "wiki", 1)).totalCount).toBe(seeded.length);
        });

        it("starts an update from the stored comment and returns it from the next read", async () => {
            const added = await client.addComment({ parentId: 4, text: "first" }, "proj", "wiki", 1);
            const count = comments.length;
            const updated = await client.updateComment(
                { text: "edited", state: CommentState.Resolved },
                "proj",
                "wiki",
                1,
                added.id
            );
            expect(updated.id).toBe(added.id);
            expect(updated.parentId).toBe(4);
            expect(updated.createdBy).toBe(added.createdBy);
            expect(comments.length).toBe(count);
            await expect(client.getComment("proj", "wiki", 1, added.id)).resolves.toBe(updated);
            expect((await client.listComments("proj", "wiki", 1)).comments).not.toContain(added);
        });

        it("appends an updated comment that is not stored", async () => {
            const count = comments.length;
            const added = await client.updateComment(
                { text: "late", state: CommentState.Active },
                "proj",
                "wiki",
                1,
                987_654_321
            );
            expect(comments.length).toBe(count + 1);
            await expect(client.getComment("proj", "wiki", 1, 987_654_321)).resolves.toBe(added);
        });

        it("removes a deleted comment from the reads", async () => {
            const seeded = [...comments];
            const target = seeded[1];
            await client.deleteComment("proj", "wiki", 1, target.id);
            const list = await client.listComments("proj", "wiki", 1);
            expect(list.comments).toEqual([seeded[0], seeded[2]]);
            expect(await client.getComment("proj", "wiki", 1, target.id)).not.toBe(target);
            stateful.reset();
            expect([...comments]).toEqual(seeded);
        });
    });

    it("leaves the seeded data alone when the mode is off", async () => {
        stateful.disable();
        const lists: unknown[][] = [wikis, comments];
        const seeded = lists.map(list => [...list]);
        await client.createWiki(newWiki, "proj");
        await client.createWiki({ ...newWiki, name: wikis[0].name }, "proj");
        await client.updateWiki({ name: "Renamed.wiki", versions: [version] }, wikis[0].id, "proj");
        await client.updateWiki({ name: "Late.wiki", versions: [version] }, "late-id", "proj");
        await client.deleteWiki(wikis[1].id, "proj");
        await client.addComment({ parentId: 0, text: "off" }, "proj", "wiki", 1);
        await client.updateComment({ text: "off", state: CommentState.Active }, "proj", "wiki", 1, comments[0].id);
        await client.deleteComment("proj", "wiki", 1, comments[1].id);
        lists.forEach((list, index) => expect([...list]).toEqual(seeded[index]));
        expect(wikis[0].name).toBe("Project.wiki");
        expect(comments[0]).toBe(seeded[1][0]);
    });
});
