import { CommonServiceIds, IProjectPageService } from "azure-devops-extension-api/Common";
import { getService } from "../azure-devops-extension-api";
import { fake } from "../azure-devops-extension-api/common/fixtures";
import {
    getConfiguration,
    getContributionId,
    getExtensionContext,
    getHost,
    getPageContext,
    getTeamContext,
    getUser,
    getWebContext,
    resetContext,
    setContext
} from "../azure-devops-extension-sdk";

describe("SDK context", () => {
    afterEach(() => resetContext());

    it("returns the same context for every call", () => {
        expect(getUser()).toBe(getUser());
        expect(getHost()).toBe(getHost());
        expect(getExtensionContext()).toBe(getExtensionContext());
        expect(getTeamContext()).toBe(getTeamContext());
        expect(getConfiguration()).toBe(getConfiguration());
        expect(getContributionId()).toBe(getContributionId());
        expect(getWebContext().project).toBe(getWebContext().project);
        expect(getPageContext().globalization).toBe(getPageContext().globalization);
        expect(getPageContext().timeZonesConfiguration).toBe(getPageContext().timeZonesConfiguration);
    });

    it("uses one team and one project in the web context and the page context", () => {
        expect(getWebContext().team).toBe(getTeamContext());
        expect(getPageContext().webContext).toEqual(getWebContext());
    });

    it("gives the project page service the project of the web context", async () => {
        const service = getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
        const { id, name } = getWebContext().project;
        await expect(service.getProject()).resolves.toEqual({ id, name });
    });

    it("draws a new context after a reset", () => {
        const user = getUser();
        const project = getWebContext().project;
        resetContext();
        expect(getUser()).not.toBe(user);
        expect(getUser().id).not.toBe(user.id);
        expect(getWebContext().project.id).not.toBe(project.id);
    });

    it("draws the same context again for the same seed", () => {
        fake.seed(4321);
        const first = { user: getUser(), host: getHost(), web: getWebContext(), id: getContributionId() };
        fake.seed(4321);
        const second = { user: getUser(), host: getHost(), web: getWebContext(), id: getContributionId() };
        expect(second.user).not.toBe(first.user);
        expect(second).toEqual(first);
    });

    it("draws a new context for a new seed", () => {
        fake.seed(1);
        const first = getUser();
        fake.seed(2);
        expect(getUser().id).not.toBe(first.id);
    });

    it("sets parts of the context and keeps the other values", async () => {
        const before = { user: getUser(), host: getHost(), team: getTeamContext() };
        setContext({
            user: { id: "user-1", displayName: "Ada Lovelace" },
            project: { id: "project-1", name: "Apollo" },
            configuration: { witInputs: { RepositoryId: "repo-1" } }
        });
        expect(getUser()).toEqual({ ...before.user, id: "user-1", displayName: "Ada Lovelace" });
        expect(getHost()).toEqual(before.host);
        expect(getTeamContext()).toEqual(before.team);
        expect(getWebContext().project).toEqual({ id: "project-1", name: "Apollo" });
        expect(getPageContext().webContext.project.name).toBe("Apollo");
        expect(getConfiguration().witInputs).toEqual({ RepositoryId: "repo-1" });
        expect(getConfiguration().id).toEqual(expect.any(String));
        const service = getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
        await expect(service.getProject()).resolves.toEqual({ id: "project-1", name: "Apollo" });
    });

    it("sets every part of the context", () => {
        const start = new Date("2026-03-29T01:00:00Z");
        setContext({
            host: { name: "contoso", isHosted: true },
            extension: { extensionId: "my-extension" },
            team: { name: "Core" },
            globalization: { culture: "pt-BR", timezoneOffset: -180 },
            timeZonesConfiguration: { daylightSavingsAdjustments: [{ offset: 60, start }] },
            contributionId: "publisher.extension.hub"
        });
        expect(getHost().name).toBe("contoso");
        expect(getHost().isHosted).toBe(true);
        expect(getExtensionContext().extensionId).toBe("my-extension");
        expect(getTeamContext().name).toBe("Core");
        expect(getWebContext().team.name).toBe("Core");
        expect(getPageContext().globalization.culture).toBe("pt-BR");
        expect(getPageContext().globalization.timezoneOffset).toBe(-180);
        expect(getPageContext().timeZonesConfiguration.daylightSavingsAdjustments).toEqual([{ offset: 60, start }]);
        expect(getContributionId()).toBe("publisher.extension.hub");
    });

    it("keeps the values a test set when it sets other values later", () => {
        setContext({ user: { id: "user-1" }, contributionId: "first" });
        setContext({ user: { name: "ada@example.com" } });
        expect(getUser().id).toBe("user-1");
        expect(getUser().name).toBe("ada@example.com");
        expect(getContributionId()).toBe("first");
    });

    it("drops the values a test set on a reset", () => {
        setContext({ user: { id: "user-1" } });
        resetContext();
        expect(getUser().id).not.toBe("user-1");
    });

    it("returns the configuration a caller passes", () => {
        const params = { RepositoryId: "repo-2" };
        expect(getConfiguration(params)).toBe(params);
    });
});
