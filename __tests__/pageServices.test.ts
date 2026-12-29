import { BuildServiceIds, IBuildPageDataService } from "azure-devops-extension-api/Build";
import { GitRestClient, GitServiceIds, IVersionControlRepositoryService } from "azure-devops-extension-api/Git";
import {
    MockBuildPageDataService,
    MockIdentityService,
    MockVersionControlRepositoryService,
    getClient,
    getService,
    resetIdentityService
} from "../azure-devops-extension-api";
import { buildDefinitions, buildList } from "../azure-devops-extension-api/build/Data";
import { IDENTITY_SERVICE_ID, identities } from "../azure-devops-extension-api/common/PageServices";
import * as SDK from "../azure-devops-extension-sdk";

describe("build page data service mock", () => {
    const service = getService<IBuildPageDataService>(BuildServiceIds.BuildPageDataService);

    it("is registered for the build page data service id", () => {
        expect(service).toBe(MockBuildPageDataService);
        expect(BuildServiceIds.BuildPageDataService).toBe("ms.vss-build-web.build-page-data-service");
    });

    it("returns a seeded build and a seeded definition", () => {
        const data = service.getBuildPageData();
        expect(data?.build).toBe(buildList[0]);
        expect(data?.definition).toBe(buildDefinitions[0]);
    });

    it("returns the definition of the build when a seeded definition has its id", () => {
        const original = buildList[0].definition;
        buildList[0].definition = { ...original, id: buildDefinitions[2].id };
        expect(service.getBuildPageData()?.definition).toBe(buildDefinitions[2]);
        buildList[0].definition = original;
    });
});

describe("version control repository service mock", () => {
    const service = getService<IVersionControlRepositoryService>(GitServiceIds.VersionControlRepositoryService);

    it("is registered for the repository service id", () => {
        expect(service).toBe(MockVersionControlRepositoryService);
        expect(GitServiceIds.VersionControlRepositoryService).toBe("ms.vss-code-web.vc-repository-service");
    });

    it("returns a repository that GitRestClient.getRepositories also lists", async () => {
        const current = await service.getCurrentGitRepository();
        const listed = await getClient(GitRestClient).getRepositories("project");
        expect(current).not.toBeNull();
        expect(listed).toContain(current);
    });
});

describe("identity service mock", () => {
    const service = getService<typeof MockIdentityService>("ms.vss-features.identity-service");
    const users = identities.filter(identity => identity.entityType === "User");
    const group = identities.find(identity => identity.entityType === "Group");

    afterEach(() => resetIdentityService());

    it("is registered for the identity service id, through the SDK too", async () => {
        expect(IDENTITY_SERVICE_ID).toBe("ms.vss-features.identity-service");
        expect(service).toBe(MockIdentityService);
        await expect(SDK.getService(IDENTITY_SERVICE_ID)).resolves.toBe(service);
    });

    it("seeds identities with the fields of IIdentity", () => {
        expect(users).toHaveLength(5);
        expect(group?.displayName).toBe("Project Administrators");
        for (const identity of identities) {
            expect(identity.entityId).toMatch(/^[0-9a-f-]{36}$/);
            expect(identity.originId).toMatch(/^[0-9a-f-]{36}$/);
            expect(identity.originDirectory).toBe("aad");
        }
        expect(new Set(identities.map(identity => identity.displayName)).size).toBe(identities.length);
    });

    it("returns the most recently used identities", async () => {
        await expect(service.getIdentityMruAsync()).resolves.toEqual([identities[0], identities[1]]);
    });

    it("adds identities to the most recently used list one time each", async () => {
        await expect(service.addMruIdentitiesAsync([identities[1], identities[3]])).resolves.toBe(true);
        await expect(service.getIdentityMruAsync()).resolves.toEqual([identities[0], identities[1], identities[3]]);
    });

    it("removes identities from the most recently used list", async () => {
        await expect(service.removeMruIdentitiesAsync([identities[0], identities[4]])).resolves.toBe(true);
        await expect(service.getIdentityMruAsync()).resolves.toEqual([identities[1]]);
    });

    it("restores the most recently used list on a reset and returns a copy of it", async () => {
        await service.addMruIdentitiesAsync([identities[3]]);
        (await service.getIdentityMruAsync()).pop();
        await expect(service.getIdentityMruAsync()).resolves.toHaveLength(3);
        resetIdentityService();
        await expect(service.getIdentityMruAsync()).resolves.toEqual([identities[0], identities[1]]);
    });

    it("searches identities by display name, mail and id, without regard to case", async () => {
        const target = users[2];
        await expect(service.searchIdentitiesAsync(target.displayName.toUpperCase())).resolves.toContain(target);
        await expect(service.searchIdentitiesAsync(target.mail)).resolves.toContain(target);
        await expect(service.searchIdentitiesAsync(target.entityId)).resolves.toEqual([target]);
        await expect(service.searchIdentitiesAsync("no identity has this text")).resolves.toEqual([]);
        await expect(service.searchIdentitiesAsync("")).resolves.toEqual(identities);
    });

    it("filters the search by identity type", async () => {
        await expect(service.searchIdentitiesAsync("", ["user"])).resolves.toEqual(users);
        await expect(service.searchIdentitiesAsync("", ["Group"])).resolves.toEqual([group]);
        await expect(service.searchIdentitiesAsync("", ["user", "group"])).resolves.toEqual(identities);
        await expect(service.searchIdentitiesAsync("", [])).resolves.toEqual([]);
    });

    it("passes the search result through the filter of the caller", async () => {
        const filter = jest.fn((found: typeof identities) => found.slice(0, 1));
        await expect(
            service.searchIdentitiesAsync("", undefined, ["ims"], "uid", { MinResults: 5 }, filter)
        ).resolves.toEqual([identities[0]]);
        expect(filter).toHaveBeenCalledWith(identities);
    });

    it("returns the connections of an identity, with direct reports on request", async () => {
        const withReports = await service.getConnections(users[0], true);
        expect(withReports).toEqual({ successors: [], managers: [users[1]], directReports: users.slice(2) });
        const withoutReports = await service.getConnections(users[1]);
        expect(withoutReports).toEqual({ successors: [], managers: [users[0]], directReports: undefined });
    });
});
