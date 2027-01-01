import { ReportingRestClient } from "azure-devops-extension-api/AdvancedSecurity.Reporting";
import { AlertRestClient, AlertType } from "azure-devops-extension-api/Alert";
import { BuildRestClient, ResultSet } from "azure-devops-extension-api/Build";
import { CoreRestClient } from "azure-devops-extension-api/Core";
import { GitRestClient } from "azure-devops-extension-api/Git";
import { ServiceEndpointRestClient } from "azure-devops-extension-api/ServiceEndpoint";
import { TaskAgentRestClient } from "azure-devops-extension-api/TaskAgent";
import { TestLogType, TestRestClient } from "azure-devops-extension-api/Test";
import { TestPlanRestClient } from "azure-devops-extension-api/TestPlan";
import { TestResultsRestClient } from "azure-devops-extension-api/TestResults";
import { TfvcRestClient } from "azure-devops-extension-api/Tfvc";
import { PagedList } from "azure-devops-extension-api/WebApi";
import { WikiRestClient } from "azure-devops-extension-api/Wiki";
import { WorkItemTrackingRestClient } from "azure-devops-extension-api/WorkItemTracking";

import { getClient } from "../azure-devops-extension-api";
import { alerts, assessmentsByAlert } from "../azure-devops-extension-api/alert/Data";
import { sourceRepositories } from "../azure-devops-extension-api/build/Data";
import { makePagedList, NO_MORE_PAGES, pageOf, takePage } from "../azure-devops-extension-api/common/pagedList";
import { agentRequests } from "../azure-devops-extension-api/taskAgent/Data";
import { revisions } from "../azure-devops-extension-api/workItemTracking/Data";

interface Chunk {
    items: unknown[];
    next: string | null;
}

type Call = (top?: number, token?: string) => Promise<Chunk>;

const chunk = <T>(list: PagedList<T>): Chunk => ({ items: [...list], next: list.continuationToken });

const readAll = async (call: Call, top?: number): Promise<{ items: unknown[]; pages: number }> => {
    const items: unknown[] = [];
    let pages = 0;
    let token: string | undefined;
    do {
        const page = await call(top, token);
        items.push(...page.items);
        pages += 1;
        token = page.next ?? undefined;
    } while (token !== undefined && pages < 100);
    return { items, pages };
};

const EARLIEST = new Date(0);
const LATEST = new Date(8_640_000_000_000_000);
const [assessedAlertId] = [...assessmentsByAlert.keys()];
const alertWithJobs = alerts[3].alertId;

const alert = getClient(AlertRestClient);
const reporting = getClient(ReportingRestClient);
const build = getClient(BuildRestClient);
const core = getClient(CoreRestClient);
const git = getClient(GitRestClient);
const serviceEndpoint = getClient(ServiceEndpointRestClient);
const taskAgent = getClient(TaskAgentRestClient);
const test = getClient(TestRestClient);
const testPlan = getClient(TestPlanRestClient);
const testResults = getClient(TestResultsRestClient);
const tfvc = getClient(TfvcRestClient);
const wiki = getClient(WikiRestClient);
const workItemTracking = getClient(WorkItemTrackingRestClient);

const numeric = (token?: string): number | undefined => (token === undefined ? undefined : Number(token));

const withTop: [string, Call][] = [
    [
        "Alert.getJobsForAlert",
        async (top, token) => chunk(await alert.getJobsForAlert("p", "r", alertWithJobs, top, token))
    ],
    [
        "Alert.getAlerts",
        async (top, token) => chunk(await alert.getAlerts("p", "r", top, undefined, undefined, undefined, token))
    ],
    [
        "Alert.queryAlerts",
        async (top, token) =>
            chunk(await alert.queryAlerts({ metadataTypeFilters: {} }, "p", "r", top, undefined, undefined, token))
    ],
    ["Alert.getDraftAlerts", async (top, token) => chunk(await alert.getDraftAlerts("p", "r", top, undefined, token))],
    [
        "Alert.getAlertAssessments",
        async (top, token) => {
            const list = await alert.getAlertAssessments("p", "r", assessedAlertId, top, token);
            return { items: list.assessments, next: list.continuationToken ?? null };
        }
    ],
    [
        "Reporting.getCombinedAlertsForOrg",
        async (top, token) => chunk(await reporting.getCombinedAlertsForOrg(undefined, top, token))
    ],
    [
        "Core.getProjects",
        async (top, token) => chunk(await core.getProjects(undefined, top, undefined, numeric(token)))
    ],
    [
        "Git.getRepositoriesPaged",
        async (top, token) =>
            chunk(await git.getRepositoriesPaged("p", undefined, undefined, undefined, undefined, top, token))
    ],
    [
        "Git.getCherryPickConflicts",
        async (top, token) => chunk(await git.getCherryPickConflicts("r", 1, "p", token, top))
    ],
    ["Git.getRevertConflicts", async (top, token) => chunk(await git.getRevertConflicts("r", 1, "p", token, top))],
    [
        "ServiceEndpoint.getServiceEndpointExecutionRecords",
        async (top, token) =>
            chunk(await serviceEndpoint.getServiceEndpointExecutionRecords("p", "endpoint", top, numeric(token)))
    ],
    ["TaskAgent.getAgentRequests", async (top, token) => chunk(await taskAgent.getAgentRequests(1, top ?? 100, token))],
    [
        "TaskAgent.getDeploymentGroupsMetrics",
        async (top, token) => chunk(await taskAgent.getDeploymentGroupsMetrics("p", undefined, token, top))
    ],
    [
        "TaskAgent.getDeploymentTargets",
        async (top, token) =>
            chunk(
                await taskAgent.getDeploymentTargets(
                    "p",
                    1,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    token,
                    top
                )
            )
    ],
    [
        "TaskAgent.getEnvironmentDeploymentExecutionRecords",
        async (top, token) => chunk(await taskAgent.getEnvironmentDeploymentExecutionRecords("p", 1, token, top))
    ],
    [
        "TaskAgent.getEnvironments",
        async (top, token) => chunk(await taskAgent.getEnvironments("p", undefined, token, top))
    ],
    [
        "TaskAgent.getVirtualMachines",
        async (top, token) =>
            chunk(await taskAgent.getVirtualMachines("p", 1, 1, token, undefined, undefined, undefined, top))
    ],
    [
        "Test.getTestResultsByRelease",
        async (top, token) =>
            chunk(await test.getTestResultsByRelease("p", 1, undefined, undefined, undefined, top, token))
    ],
    [
        "Test.queryTestRuns",
        async (top, token) =>
            chunk(
                await test.queryTestRuns(
                    "p",
                    EARLIEST,
                    LATEST,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "TestResults.getTestResultsByBuild",
        async (top, token) => chunk(await testResults.getTestResultsByBuild("p", 1, undefined, undefined, top, token))
    ],
    [
        "TestResults.getTestResultsByPipeline",
        async (top, token) =>
            chunk(
                await testResults.getTestResultsByPipeline(
                    "p",
                    1,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "TestResults.getTestResultsByRelease",
        async (top, token) =>
            chunk(await testResults.getTestResultsByRelease("p", 1, undefined, undefined, undefined, top, token))
    ],
    [
        "TestResults.queryTestRuns",
        async (top, token) =>
            chunk(
                await testResults.queryTestRuns(
                    "p",
                    EARLIEST,
                    LATEST,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    undefined,
                    token
                )
            )
    ],
    [
        "TestResults.getTestLogsForBuild",
        async (top, token) =>
            chunk(
                await testResults.getTestLogsForBuild(
                    "p",
                    1,
                    TestLogType.GeneralAttachment,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "TestResults.getTestResultLogs",
        async (top, token) =>
            chunk(
                await testResults.getTestResultLogs(
                    "p",
                    1,
                    1,
                    TestLogType.GeneralAttachment,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "TestResults.getTestSubResultLogs",
        async (top, token) =>
            chunk(
                await testResults.getTestSubResultLogs(
                    "p",
                    1,
                    1,
                    1,
                    TestLogType.GeneralAttachment,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "TestResults.getTestRunLogs",
        async (top, token) =>
            chunk(
                await testResults.getTestRunLogs(
                    "p",
                    1,
                    TestLogType.GeneralAttachment,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "TestResults.getTestResultsByPipelineMRX",
        async (top, token) =>
            chunk(
                await testResults.getTestResultsByPipelineMRX(
                    "p",
                    1,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    top,
                    token
                )
            )
    ],
    [
        "Tfvc.getChangesetChanges",
        async (top, token) => chunk(await tfvc.getChangesetChanges(undefined, numeric(token), top))
    ],
    [
        "Wiki.getPagesBatch",
        async (top, token) =>
            chunk(
                await wiki.getPagesBatch(
                    { top: top ?? 100, continuationToken: token ?? "", pageViewsForDays: 1 },
                    "p",
                    "wiki"
                )
            )
    ],
    [
        "Wiki.listComments",
        async (top, token) => {
            const list = await wiki.listComments("p", "wiki", 1, top, token);
            return { items: list.comments, next: list.continuationToken === "" ? null : list.continuationToken };
        }
    ],
    [
        "WorkItemTracking.readReportingRevisionsGet",
        async (top, token) => {
            const batch = await workItemTracking.readReportingRevisionsGet(
                "p",
                undefined,
                undefined,
                token,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                top
            );
            return { items: batch.values, next: batch.isLastBatch ? null : batch.continuationToken };
        }
    ]
];

const tokenOnly: [string, (token?: string) => Promise<PagedList<unknown>>][] = [
    ["Test.getResultGroupsByBuild", token => test.getResultGroupsByBuild("p", 1, "CI", undefined, token)],
    [
        "Test.getResultGroupsByRelease",
        token => test.getResultGroupsByRelease("p", 1, "CD", undefined, undefined, token)
    ],
    ["TestResults.getResultGroupsByBuild", token => testResults.getResultGroupsByBuild("p", 1, "CI", undefined, token)],
    [
        "TestResults.getResultGroupsByRelease",
        token => testResults.getResultGroupsByRelease("p", 1, "CD", undefined, undefined, token)
    ],
    ["TestPlan.getTestConfigurations", token => testPlan.getTestConfigurations("p", token)],
    ["TestPlan.getTestPlans", token => testPlan.getTestPlans("p", undefined, token)],
    ["TestPlan.getTestSuitesForPlan", token => testPlan.getTestSuitesForPlan("p", 1, undefined, token)],
    ["TestPlan.getTestCaseList", token => testPlan.getTestCaseList("p", 1, 1, undefined, undefined, undefined, token)],
    ["TestPlan.getDeletedTestPlans", token => testPlan.getDeletedTestPlans("p", token)],
    ["TestPlan.getPointsList", token => testPlan.getPointsList("p", 1, 1, undefined, undefined, token)],
    ["TestPlan.getDeletedTestSuitesForPlan", token => testPlan.getDeletedTestSuitesForPlan("p", 1, undefined, token)],
    [
        "TestPlan.getDeletedTestSuitesForProject",
        token => testPlan.getDeletedTestSuitesForProject("p", undefined, token)
    ],
    ["TestPlan.getTestVariables", token => testPlan.getTestVariables("p", token)]
];

const plainArrays: [string, (top?: number, token?: string) => Promise<unknown[]>][] = [
    ["Alert.getBranches", (top, token) => alert.getBranches("p", "r", AlertType.Code, token, undefined, top)],
    [
        "Alert.getAlertExploitability",
        async (top, token) => (await alert.getAlertExploitability("p", "r", assessedAlertId, top, token)).assessments
    ],
    ["TestResults.getSimilarTestResults", (top, token) => testResults.getSimilarTestResults("p", 1, 1, 0, top, token)]
];

describe("takePage", () => {
    const letters = ["a", "b", "c", "d", "e"];

    it("returns the first page and the token of the next page", () => {
        expect(takePage(letters, 2)).toEqual({ items: ["a", "b"], continuationToken: "2" });
    });

    it("returns a middle page from the token of the page before", () => {
        expect(takePage(letters, 2, "2")).toEqual({ items: ["c", "d"], continuationToken: "4" });
    });

    it("returns the last page with no token", () => {
        expect(takePage(letters, 2, "4")).toEqual({ items: ["e"], continuationToken: NO_MORE_PAGES });
        expect(takePage(letters, 1, "4").continuationToken).toBeNull();
    });

    it("returns the full list with no token when top is absent", () => {
        expect(takePage(letters)).toEqual({ items: letters, continuationToken: null });
        expect(takePage(letters).items).not.toBe(letters);
        expect(takePage(letters, undefined, "3")).toEqual({ items: ["d", "e"], continuationToken: null });
    });

    it("starts at the first item for a token that it did not issue", () => {
        for (const token of ["next", "", "-1", "1.5", "1e2", " 2", null, undefined, -1, 1.5, Number.NaN]) {
            expect(takePage(letters, 2, token)).toEqual({ items: ["a", "b"], continuationToken: "2" });
        }
    });

    it("accepts a numeric token", () => {
        expect(takePage(letters, 2, 2)).toEqual({ items: ["c", "d"], continuationToken: "4" });
    });

    it("returns an empty last page for a token past the end", () => {
        expect(takePage(letters, 2, "5")).toEqual({ items: [], continuationToken: null });
        expect(takePage(letters, 2, "50")).toEqual({ items: [], continuationToken: null });
    });

    it("returns the full list when top is larger than the list", () => {
        expect(takePage(letters, 50)).toEqual({ items: letters, continuationToken: null });
        expect(takePage(letters, 5)).toEqual({ items: letters, continuationToken: null });
    });

    it("returns an empty page with no token for an empty list", () => {
        expect(takePage([], 2)).toEqual({ items: [], continuationToken: null });
        expect(takePage([])).toEqual({ items: [], continuationToken: null });
    });

    it("returns an empty page with no token when top is zero", () => {
        expect(takePage(letters, 0)).toEqual({ items: [], continuationToken: null });
    });

    it("ignores a top that is not a count", () => {
        expect(takePage(letters, -1).items).toEqual(letters);
        expect(takePage(letters, Number.NaN).items).toEqual(letters);
        expect(takePage(letters, 2.9)).toEqual({ items: ["a", "b"], continuationToken: "2" });
    });
});

describe("pageOf", () => {
    it("returns the page as an array that carries the token", () => {
        const page = pageOf([1, 2, 3], 2);
        expect(Array.isArray(page)).toBe(true);
        expect([...page]).toEqual([1, 2]);
        expect(page.continuationToken).toBe("2");
        expect([...pageOf([1, 2, 3], 2, page.continuationToken)]).toEqual([3]);
    });

    it("makes a paged list of the full list with no token", () => {
        const source = [1, 2, 3];
        const list = makePagedList(source);
        expect([...list]).toEqual(source);
        expect(list).not.toBe(source);
        expect(list.continuationToken).toBeNull();
    });
});

describe.each(withTop)("%s pages with top and continuationToken", (_name, call) => {
    it("returns the full list with no token when top is absent", async () => {
        const full = await call();
        expect(full.items.length).toBeGreaterThan(1);
        expect(full.next).toBeNull();
    });

    it("returns every item exactly once to a loop that reads until the token ends", async () => {
        const full = await call();
        const read = await readAll(call, 1);
        expect(read.items).toEqual(full.items);
        expect(read.pages).toBe(full.items.length);
    });

    it("returns the full list with no token when top is larger than the list", async () => {
        const full = await call();
        const page = await call(full.items.length + 1);
        expect(page.items).toEqual(full.items);
        expect(page.next).toBeNull();
    });

    it("starts at the first item for a token that it did not issue", async () => {
        const full = await call();
        const page = await call(1, "x");
        expect(page.items).toEqual([full.items[0]]);
    });
});

describe.each(tokenOnly)("%s continues from continuationToken", (_name, call) => {
    it("returns the full list with no token on the first call", async () => {
        const full = await call();
        expect(full.length).toBeGreaterThan(1);
        expect(full.continuationToken).toBeNull();
    });

    it("returns the rest of the list after the token", async () => {
        const full = await call();
        const rest = await call("1");
        expect([...rest].length).toBe(full.length - 1);
        expect(rest.continuationToken).toBeNull();
    });
});

describe.each(plainArrays)("%s honours top and continuationToken in a plain array", (_name, call) => {
    it("returns the full list when top is absent", async () => {
        expect((await call()).length).toBeGreaterThan(1);
    });

    it("returns the page that the token points to", async () => {
        const full = await call();
        await expect(call(1)).resolves.toEqual([full[0]]);
        await expect(call(1, "1")).resolves.toEqual([full[1]]);
        await expect(call(undefined, "1")).resolves.toEqual(full.slice(1));
    });
});

describe("paging in methods with a filter or without top", () => {
    it("pages the agent requests of one queue", async () => {
        const original = agentRequests.map(request => request.queueId);
        agentRequests.forEach(request => {
            request.queueId = original[0];
        });
        const call: Call = async (top, token) =>
            chunk(await taskAgent.getAgentRequestsForQueue("p", original[0], top ?? 100, token));
        const read = await readAll(call, 1);
        agentRequests.forEach((request, index) => {
            request.queueId = original[index];
        });
        expect(read.pages).toBe(agentRequests.length);
        expect(read.items).toHaveLength(agentRequests.length);
    });

    it("continues the source repositories from the token and ends the list", async () => {
        const first = await build.listRepositories("p", "TfsGit", undefined, undefined, ResultSet.All, true);
        expect(first.repositories).toEqual(sourceRepositories);
        expect(first.continuationToken).toBe("");
        const rest = await build.listRepositories("p", "TfsGit", undefined, undefined, ResultSet.All, true, "1");
        expect(rest.repositories).toEqual(sourceRepositories.slice(1));
        expect(rest.pageLength).toBe(sourceRepositories.length - 1);
        expect(rest.continuationToken).toBe("");
    });

    it("marks only the last batch of reporting revisions", async () => {
        const first = await workItemTracking.readReportingRevisionsGet(
            "p",
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            2
        );
        expect(first.values).toEqual(revisions.slice(0, 2));
        expect(first.isLastBatch).toBe(false);
        expect(first.continuationToken).toBe("2");
        const last = await workItemTracking.readReportingRevisionsPost({ fields: [], types: [] } as never, "p", "2");
        expect(last.values).toEqual(revisions.slice(2));
        expect(last.isLastBatch).toBe(true);
        expect(last.continuationToken).toBe("2");
    });
});
