import {
    AlertBatchStateUpdateRequest,
    AlertMetadata,
    AlertMetadataErrorPolicy,
    AlertRestClient,
    AlertStateUpdate,
    AlertTriageDisposition,
    AlertTriageUrgency,
    AlertType,
    AlertValidationRequestStatus,
    AlertValidityStatus,
    AssessmentDecisionSubmissionItem,
    AssessmentKind,
    AutofixCallbackRequest,
    AutofixCallbackStatus,
    AutofixRequestStatus,
    DismissalType,
    MetadataChangeType,
    MetadataOperation,
    SarifJobStatus,
    SearchCriteria,
    Severity,
    State,
    TriageSignalAssessment
} from "azure-devops-extension-api/Alert";
import { getClient, getRegisteredMockClient, MockAlertRestClient } from "../azure-devops-extension-api";
import {
    alertInstances,
    alerts,
    alertsMetadata,
    assessmentsByAlert,
    autofixRequests,
    branches,
    DECISION_RECORDED,
    DEFAULT_BRANCH,
    draftAlerts,
    DRAFT_SUBMISSION_ID,
    jobs,
    makeAssessmentDetail,
    makeAssessmentSummary,
    makeRelationMetadata,
    SECRET_PLACEHOLDER,
    sarifUploadStatus,
    uxFilters
} from "../azure-devops-extension-api/alert/Data";

const decode = (buffer: ArrayBuffer): any => JSON.parse(new TextDecoder().decode(buffer));

const criteria = (partial: Partial<SearchCriteria>): SearchCriteria => partial as SearchCriteria;

const decision = (partial: Partial<AssessmentDecisionSubmissionItem>): AssessmentDecisionSubmissionItem =>
    partial as AssessmentDecisionSubmissionItem;

const OTHER_BRANCH = "refs/heads/develop";

describe("AlertRestClient mock", () => {
    beforeAll(() => {
        jest.spyOn(console, "log").mockImplementation(() => undefined);
    });
    afterAll(() => {
        jest.restoreAllMocks();
    });

    const client = getClient(AlertRestClient);
    const [dependency, dismissed, secret, code, fixed] = alerts;

    it("is registered for the real client", () => {
        expect(getRegisteredMockClient(AlertRestClient)).toBe(MockAlertRestClient);
    });

    it("downloads the SARIF of a submission", async () => {
        const sarif = decode(await client.getSarifContent(7));
        expect(sarif.version).toBe("2.1.0");
        expect(sarif.runs[0].results.map((r: any) => r.properties.alertId)).toEqual(alerts.map(a => a.alertId));
    });

    it("lists the jobs of an alert", async () => {
        const list = await client.getJobsForAlert("proj", "repo", code.alertId);
        expect([...list]).toEqual([jobs[0], jobs[1]]);
        expect(list.continuationToken).toBeNull();
    });

    it("limits the jobs of an alert with top", async () => {
        const list = await client.getJobsForAlert("proj", "repo", fixed.alertId, 1, "token");
        expect([...list]).toEqual([jobs[1]]);
    });

    it("lists no job for an alert without jobs", async () => {
        const list = await client.getJobsForAlert("proj", "repo", 999_999);
        expect(list.length).toBe(0);
        expect(list.continuationToken).toBeNull();
    });

    it("gets a known alert", async () => {
        expect(await client.getAlert("proj", secret.alertId, "repo")).toBe(secret);
    });

    it("gets a known draft alert", async () => {
        expect(await client.getAlert("proj", draftAlerts[0].alertId, "repo", "refs/heads/main")).toBe(draftAlerts[0]);
    });

    it("fabricates an unknown alert", async () => {
        const made = await client.getAlert("proj", 999_999, "repo");
        expect(made.alertId).toBe(999_999);
        expect(made.alertType).toBe(AlertType.Code);
        expect(made.state).toBe(State.Active);
        expect(made.dismissal).toBeUndefined();
        expect(made.truncatedSecret).toBeUndefined();
    });

    it("lists every alert", async () => {
        const list = await client.getAlerts("proj", "repo");
        expect([...list]).toEqual(alerts);
        expect(list.continuationToken).toBeNull();
        expect(new Set(list.map(a => a.alertId)).size).toBe(5);
        expect(list.map(a => a.alertType)).toEqual([
            AlertType.Dependency,
            AlertType.Dependency,
            AlertType.Secret,
            AlertType.Code,
            AlertType.Code
        ]);
    });

    it("limits the alerts with top", async () => {
        const list = await client.getAlerts("proj", "repo", 2);
        expect([...list]).toEqual([dependency, dismissed]);
    });

    it("lists every alert for empty criteria", async () => {
        const list = await client.getAlerts("proj", "repo", undefined, "id", criteria({ states: [], severities: [] }));
        expect(list.length).toBe(5);
    });

    it("filters the alerts by type", async () => {
        const list = await client.getAlerts(
            "proj",
            "repo",
            undefined,
            undefined,
            criteria({ alertType: AlertType.Code })
        );
        expect([...list]).toEqual([code, fixed]);
    });

    it("filters the alerts by id", async () => {
        const list = await client.getAlerts(
            "proj",
            "repo",
            undefined,
            undefined,
            criteria({ alertIds: [secret.alertId, fixed.alertId] })
        );
        expect([...list]).toEqual([secret, fixed]);
    });

    it("filters the alerts by state", async () => {
        const list = await client.getAlerts(
            "proj",
            "repo",
            undefined,
            undefined,
            criteria({ states: [State.Dismissed, State.Fixed] })
        );
        expect([...list]).toEqual([dismissed, fixed]);
    });

    it("filters the alerts by severity", async () => {
        const list = await client.getAlerts(
            "proj",
            "repo",
            undefined,
            undefined,
            criteria({ alertType: AlertType.Dependency, severities: [Severity.Critical] })
        );
        expect([...list]).toEqual([dependency]);
    });

    it("gets the SARIF of a single alert", async () => {
        const sarif = JSON.parse(await client.getAlertSarif("proj", code.alertId, "repo"));
        expect(sarif.runs[0].results).toEqual([
            {
                ruleId: code.tools[0].rules[0].opaqueId,
                message: { text: code.title },
                properties: { alertId: code.alertId }
            }
        ]);
    });

    it("dismisses a known alert", async () => {
        const update: AlertStateUpdate = {
            state: State.Dismissed,
            dismissedReason: DismissalType.FalsePositive,
            dismissedComment: "not reachable"
        };
        const updated = await client.updateAlert(update, "proj", dependency.alertId, "repo");
        expect(updated.alertId).toBe(dependency.alertId);
        expect(updated.state).toBe(State.Dismissed);
        expect(updated.dismissal.dismissalType).toBe(DismissalType.FalsePositive);
        expect(updated.dismissal.message).toBe("not reachable");
        expect(typeof updated.dismissal.stateChangedByIdentity.displayName).toBe("string");
        expect(updated.title).toBe(dependency.title);
        expect(dependency.state).toBe(State.Active);
    });

    it("reactivates a dismissed alert", async () => {
        const update = { state: State.Active } as AlertStateUpdate;
        const updated = await client.updateAlert(update, "proj", dismissed.alertId, "repo");
        expect(updated.state).toBe(State.Active);
        expect(updated.dismissal).toBeUndefined();
        expect(dismissed.state).toBe(State.Dismissed);
        expect(dismissed.dismissal).toBeDefined();
    });

    it("updates an unknown alert", async () => {
        const updated = await client.updateAlert({ state: State.Active } as AlertStateUpdate, "proj", 888_888, "repo");
        expect(updated.alertId).toBe(888_888);
        expect(updated.state).toBe(State.Active);
    });

    it("gets alerts by id without sensitive information", async () => {
        const found = await client.getAlertsByIds(
            { alertIds: [secret.alertId, code.alertId, 777_777], alertType: AlertType.Unknown },
            "proj",
            "repo"
        );
        expect(found.map(a => a.alertId)).toEqual([secret.alertId, code.alertId, 777_777]);
        expect(found[0].validationFingerprints.length).toBe(1);
        expect(found[0].validationFingerprints[0].validationFingerprintJson).toBeUndefined();
        expect(found[0].validationFingerprints[0].validationFingerprintHash).toBe(
            secret.validationFingerprints[0].validationFingerprintHash
        );
        expect(found[0].truncatedSecret).toBe(SECRET_PLACEHOLDER);
        expect(found[1].validationFingerprints).toEqual([]);
    });

    it("leaves out sensitive information when asked to", async () => {
        const found = await client.getAlertsByIds(
            { alertIds: [secret.alertId], alertType: AlertType.Secret },
            "proj",
            "repo",
            false
        );
        expect(found[0].validationFingerprints[0].validationFingerprintJson).toBeUndefined();
    });

    it("gets alerts by id with placeholder sensitive information", async () => {
        const found = await client.getAlertsByIds(
            { alertIds: [secret.alertId], alertType: AlertType.Secret },
            "proj",
            "repo",
            true
        );
        expect(found).toEqual([secret]);
        expect(found[0].validationFingerprints[0].validationFingerprintJson).toBe(SECRET_PLACEHOLDER);
    });

    it("updates alert states in a batch", async () => {
        const request: AlertBatchStateUpdateRequest = {
            alertType: AlertType.Code,
            alertStateUpdateList: [
                {
                    alertId: draftAlerts[0].alertId,
                    state: State.Active,
                    dismissedReason: DismissalType.Unknown,
                    dismissedComment: ""
                },
                {
                    alertId: 666_666,
                    state: State.Dismissed,
                    dismissedReason: DismissalType.FalsePositive,
                    dismissedComment: "Dismissed by AI scan validation"
                }
            ]
        };
        const updated = await client.updateAlertsBatch(request, "proj", "repo");
        expect(updated.map(a => a.alertId)).toEqual([draftAlerts[0].alertId, 666_666]);
        expect(updated[0].state).toBe(State.Active);
        expect(updated[0].dismissal).toBeUndefined();
        expect(updated[1].state).toBe(State.Dismissed);
        expect(updated[1].dismissal.message).toBe("Dismissed by AI scan validation");
        expect(draftAlerts[0].state).toBe(State.Draft);
    });

    it("queries the alerts linked to a metadata type", async () => {
        const list = await client.queryAlerts({ metadataTypeFilters: { WorkItem: true } }, "proj", "repo");
        expect([...list]).toEqual([code]);
        expect(list.continuationToken).toBeNull();
    });

    it("queries the alerts not linked to a metadata type", async () => {
        const list = await client.queryAlerts({ metadataTypeFilters: { WorkItem: false } }, "proj", "repo", 2, "id");
        expect([...list]).toEqual([dependency, dismissed]);
    });

    it("queries every alert without metadata filters", async () => {
        const list = await client.queryAlerts({ metadataTypeFilters: {} }, "proj", "repo");
        expect([...list]).toEqual(alerts);
    });

    it("lists the branches without pull request refs", async () => {
        const list = await client.getBranches("proj", "repo", AlertType.Code);
        expect(list).toEqual(branches.slice(0, 3));
        expect(list.map(b => b.name)).toEqual(["refs/heads/main", "refs/heads/develop", "refs/heads/release/1.0"]);
        expect(list[0].deletedDate).toBeUndefined();
    });

    it("leaves out pull request branches when asked to", async () => {
        const list = await client.getBranches("proj", "repo", AlertType.Code, undefined, undefined, undefined, false);
        expect(list.length).toBe(3);
    });

    it("includes pull request branches when asked to", async () => {
        const list = await client.getBranches("proj", "repo", AlertType.Code, undefined, undefined, undefined, true);
        expect(list).toEqual(branches);
        expect(new Set(list.map(b => b.branchId)).size).toBe(4);
    });

    it("filters the branches by name and top", async () => {
        expect(await client.getBranches("proj", "repo", AlertType.Code, undefined, "release")).toEqual([branches[2]]);
        expect(await client.getBranches("proj", "repo", AlertType.Code, "token", "refs/heads", 2)).toEqual(
            branches.slice(0, 2)
        );
        expect(await client.getBranches("proj", "repo", AlertType.Code, undefined, "missing")).toEqual([]);
    });

    it("gets the UX filters", async () => {
        const filters = await client.getUxFilters("proj", "repo", AlertType.Secret);
        expect(filters).toBe(uxFilters);
        expect(filters.progressPercentage).toBe(100);
        expect(filters.tools.length).toBe(3);
    });

    it("creates a pending autofix request", async () => {
        const request = await client.createAutofixRequest("proj", code.alertId, "repo", "refs/heads/main");
        expect(request.status).toBe(AutofixRequestStatus.Pending);
        expect(typeof request.requestId).toBe("number");
        expect(request.pullRequestId).toBeUndefined();
        expect(request.createdDate).toBeInstanceOf(Date);
        expect(autofixRequests.map(r => r.requestId)).not.toContain(request.requestId);
    });

    it("lists the autofix requests of an alert", async () => {
        const list = await client.getAutofixRequestsByAlertId("proj", code.alertId, "repo", "refs/heads/main");
        expect(list).toBe(autofixRequests);
        expect(list.map(r => r.status)).toEqual([AutofixRequestStatus.Done, AutofixRequestStatus.Pending]);
        expect(typeof list[0].pullRequestId).toBe("number");
    });

    it("accepts an autofix callback", async () => {
        const callback: AutofixCallbackRequest = {
            errorDetails: "",
            pipelinePlanId: "plan",
            pullRequestId: 12,
            requestId: autofixRequests[1].requestId,
            status: AutofixCallbackStatus.Done,
            tokenUsage: 0
        };
        await expect(client.autofixCallback(callback, "proj", "repo")).resolves.toBeUndefined();
    });

    it("lists the draft alerts", async () => {
        const list = await client.getDraftAlerts("proj", "repo");
        expect([...list]).toEqual(draftAlerts);
        expect(list.continuationToken).toBeNull();
        for (const alert of list) {
            expect(alert.state).toBe(State.Draft);
        }
    });

    it("filters the draft alerts by SARIF submission", async () => {
        const list = await client.getDraftAlerts(
            "proj",
            "repo",
            undefined,
            undefined,
            undefined,
            DRAFT_SUBMISSION_ID + 1,
            "TriageSucceeded"
        );
        expect([...list]).toEqual([draftAlerts[1]]);
        expect(list[0]).not.toHaveProperty("triage");
        expect([...(await client.getDraftAlerts("proj", "repo", undefined, undefined, undefined, 404))]).toEqual([]);
    });

    it("filters the draft alerts by branch and by id", async () => {
        const drafts = async (ref?: string, alertIds?: number[]) => [
            ...(await client.getDraftAlerts(
                "proj",
                "repo",
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                ref,
                alertIds
            ))
        ];
        await expect(drafts(DEFAULT_BRANCH)).resolves.toEqual(draftAlerts);
        await expect(drafts("main")).resolves.toEqual(draftAlerts);
        await expect(drafts(OTHER_BRANCH)).resolves.toEqual([]);
        await expect(drafts(DEFAULT_BRANCH, [draftAlerts[1].alertId])).resolves.toEqual([draftAlerts[1]]);
        await expect(drafts(DEFAULT_BRANCH, [])).resolves.toEqual(draftAlerts);
        await expect(drafts(undefined, [404])).resolves.toEqual([]);
    });

    it("appends an exploitability assessment to the history of an alert", async () => {
        const seeded = assessmentsByAlert.get(code.alertId)!;
        const posted = {
            ...makeAssessmentDetail({ alertId: 0, gitRef: "ignored" }),
            alertAssessmentId: 0,
            alertId: code.alertId,
            externalReferenceId: "external-1",
            gitRef: DEFAULT_BRANCH,
            kind: AssessmentKind.InitialScanner
        };
        const result = await client.createAlertExploitability({ assessment: posted }, "proj", "repo", code.alertId);
        expect(result.alertId).toBe(code.alertId);
        expect(result.gitRef).toBe(DEFAULT_BRANCH);
        expect(result.sarifSubmissionId).toBe(DRAFT_SUBMISSION_ID);
        expect(result.assessments.slice(1)).toEqual(seeded);
        const [created] = result.assessments;
        expect(created.alertAssessmentId).not.toBe(0);
        expect(created.createdBy.id).not.toBe(posted.createdBy.id);
        expect(created.createdDate.getTime()).toBeGreaterThanOrEqual(seeded[0].createdDate.getTime());
        expect(created.scope).toEqual({ alertId: code.alertId, gitRef: DEFAULT_BRANCH });
        expect(created.externalReferenceId).toBe("external-1");
        expect(created.kind).toBe(AssessmentKind.InitialScanner);
        expect(created.evidence).toEqual(posted.evidence);
        expect(created).not.toHaveProperty("alertId");
        expect(created).not.toHaveProperty("gitRef");
        expect(assessmentsByAlert.get(code.alertId)).toEqual(seeded);
    });

    it("defaults a posted assessment to the provider kind", async () => {
        const result = await client.createAlertExploitability(
            {
                assessment: {
                    ...makeAssessmentDetail({ alertId: 404, gitRef: OTHER_BRANCH }),
                    alertId: 404,
                    gitRef: OTHER_BRANCH,
                    kind: undefined as never
                }
            },
            "proj",
            "repo",
            404
        );
        expect(result.assessments).toHaveLength(1);
        expect(result.assessments[0].kind).toBe(AssessmentKind.AssessmentProvider);
        expect(result.gitRef).toBe(OTHER_BRANCH);
        expect(result.sarifSubmissionId).toBeUndefined();
    });

    it("gets the exploitability history of an alert on a branch", async () => {
        const seeded = assessmentsByAlert.get(code.alertId)!;
        const history = await client.getAlertExploitability("proj", "repo", code.alertId);
        expect(history).toEqual({
            alertId: code.alertId,
            assessments: seeded,
            gitRef: DEFAULT_BRANCH,
            sarifSubmissionId: DRAFT_SUBMISSION_ID
        });
        const first = await client.getAlertExploitability("proj", "repo", code.alertId, 1, "token", DEFAULT_BRANCH);
        expect(first.assessments).toEqual([seeded[0]]);
        expect(first.sarifSubmissionId).toBeUndefined();
        const elsewhere = await client.getAlertExploitability(
            "proj",
            "repo",
            code.alertId,
            undefined,
            undefined,
            OTHER_BRANCH
        );
        expect(elsewhere.assessments).toEqual([]);
        expect(elsewhere.gitRef).toBe(OTHER_BRANCH);
        expect((await client.getAlertExploitability("proj", "repo", 404)).assessments).toEqual([]);
    });

    it("lists the assessment summaries of an alert", async () => {
        const seeded = assessmentsByAlert.get(code.alertId)!;
        const list = await client.getAlertAssessments("proj", "repo", code.alertId);
        expect(list.assessments).toEqual(seeded.map(makeAssessmentSummary));
        expect(list.assessments.map(summary => summary.kind)).toEqual([
            AssessmentKind.AssessmentProvider,
            AssessmentKind.InitialScanner
        ]);
        expect(list.scope.alertId).toBe(code.alertId);
        expect(list.continuationToken).toBeUndefined();
        const limited = await client.getAlertAssessments("proj", "repo", code.alertId, 1, "token");
        expect(limited.assessments).toEqual([makeAssessmentSummary(seeded[0])]);
        expect((await client.getAlertAssessments("proj", "repo", 404)).assessments).toEqual([]);
    });

    it("gets a stored assessment by id and branch", async () => {
        const [stored] = assessmentsByAlert.get(code.alertId)!;
        await expect(
            client.getAlertAssessment("proj", "repo", code.alertId, stored.alertAssessmentId, DEFAULT_BRANCH)
        ).resolves.toBe(stored);
    });

    it("fabricates an assessment that is not stored", async () => {
        const [stored] = assessmentsByAlert.get(code.alertId)!;
        const unknown = await client.getAlertAssessment("proj", "repo", code.alertId, 404, DEFAULT_BRANCH);
        expect(unknown.alertAssessmentId).toBe(404);
        expect(unknown.scope).toEqual({ alertId: code.alertId, gitRef: DEFAULT_BRANCH });
        const elsewhere = await client.getAlertAssessment(
            "proj",
            "repo",
            code.alertId,
            stored.alertAssessmentId,
            OTHER_BRANCH
        );
        expect(elsewhere).not.toBe(stored);
        expect(elsewhere.scope.gitRef).toBe(OTHER_BRANCH);
        const noAlert = await client.getAlertAssessment("proj", "repo", 404, 1, DEFAULT_BRANCH);
        expect(noAlert.scope.alertId).toBe(404);
    });

    it("records a batch of assessment decisions in request order", async () => {
        const judge = {
            engineVersion: "1.0.0",
            name: "judge",
            policyVersion: "2026-12",
            resultSchemaVersion: "1.0",
            runId: "run-1"
        };
        const response = await client.submitAssessmentDecisions(
            {
                contractVersion: "1.0",
                decisions: [
                    decision({ alertId: code.alertId, externalReferenceId: "decision-1", gitRef: DEFAULT_BRANCH }),
                    decision({ alertId: dependency.alertId, externalReferenceId: "decision-2", gitRef: OTHER_BRANCH })
                ],
                judge
            },
            "proj",
            "repo"
        );
        expect(response.results.map(result => [result.alertId, result.externalReferenceId, result.gitRef])).toEqual([
            [code.alertId, "decision-1", DEFAULT_BRANCH],
            [dependency.alertId, "decision-2", OTHER_BRANCH]
        ]);
        for (const result of response.results) {
            expect(result.status).toBe(DECISION_RECORDED);
            expect(result.replayed).toBe(false);
            expect(result.errors).toEqual([]);
            expect(result.recordedAt).toBeInstanceOf(Date);
            expect(result.lifecycle).toBeUndefined();
        }
        const empty = await client.submitAssessmentDecisions(
            { contractVersion: "1.0", decisions: [], judge },
            "proj",
            "repo"
        );
        expect(empty.results).toEqual([]);
    });

    it("uploads evidence and downloads it by id", async () => {
        const first = await client.uploadEvidence(new ArrayBuffer(4), "proj", "repo", "trace.txt");
        const second = await client.uploadEvidence("text", "proj", "repo", "trace.txt");
        expect(first.evidenceId).toMatch(/^\d+$/);
        expect(second.evidenceId).not.toBe(first.evidenceId);
        expect(first.url.startsWith("https://")).toBe(true);
        expect(first.url.endsWith(`/proj/_apis/Alert/repositories/repo/evidence/${first.evidenceId}`)).toBe(true);
        const content = await client.downloadEvidence("proj", "repo", first.evidenceId);
        expect(new TextDecoder().decode(content)).toBe(`evidence ${first.evidenceId}`);
    });

    it("limits the draft alerts with top", async () => {
        const list = await client.getDraftAlerts("proj", "repo", 1, "id", "token");
        expect([...list]).toEqual([draftAlerts[0]]);
    });

    it("uploads a SARIF to GitHub", async () => {
        const url = await client.uploadSarifToGitHub("{}", "proj", "github.example.com", "owner", "repo");
        expect(url).toMatch(/^https:\/\/github\.example\.com\/owner\/repo\/code-scanning\/analyses\/\d+$/);
    });

    it("lists the analysis instances of an alert", async () => {
        const list = await client.getAlertInstances("proj", code.alertId, "repo", "refs/heads/main");
        expect(list).toBe(alertInstances);
        expect(list.length).toBe(2);
    });

    it("creates a job echoing the posted object", async () => {
        const created = await client.createJob({ provider: "custom", alertIds: [1, 2] }, "proj", "repo");
        expect(created.provider).toBe("custom");
        expect(created.alertIds).toEqual([1, 2]);
        expect(typeof created.jobId).toBe("string");
        expect(created.revision).toBe(1);
        expect(created.createdDate).toBeInstanceOf(Date);
    });

    it("gets a known job", async () => {
        expect(await client.getJob("proj", "repo", jobs[1].jobId)).toBe(jobs[1]);
    });

    it("fabricates an unknown job", async () => {
        const made = await client.getJob("proj", "repo", "missing-job");
        expect(made.jobId).toBe("missing-job");
        expect(made.alertIds).toEqual([]);
        expect(made.artifacts.length).toBe(1);
    });

    it("updates a known job", async () => {
        const updated = await client.updateJob({ jobState: "failed", jobId: "ignored" }, "proj", "repo", jobs[1].jobId);
        expect(updated.jobId).toBe(jobs[1].jobId);
        expect(updated.jobState).toBe("failed");
        expect(updated.alertIds).toBe(jobs[1].alertIds);
        expect(jobs[1].jobState).toBe("running");
    });

    it("updates an unknown job", async () => {
        const updated = await client.updateJob({ revision: 4 }, "proj", "repo", "missing-job");
        expect(updated.jobId).toBe("missing-job");
        expect(updated.revision).toBe(4);
    });

    it("creates a legal review", async () => {
        const review = await client.createLegalReview("proj", "repo", dependency.alertId, "refs/heads/main");
        expect(typeof review.id).toBe("number");
        expect(review.state).toBe("Active");
        expect(review.webUrl.endsWith(`/_workitems/edit/${review.id}`)).toBe(true);
    });

    it("reports the change of every posted metadata operation", async () => {
        const added = makeRelationMetadata("pullRequest");
        const removed = makeRelationMetadata();
        const untouched = makeRelationMetadata();
        const posted: AlertMetadata[] = [
            {
                alertId: code.alertId,
                metadata: [
                    { op: MetadataOperation.Add, value: added },
                    { op: MetadataOperation.Remove, value: removed }
                ]
            },
            { alertId: fixed.alertId, metadata: [{ op: MetadataOperation.None, value: untouched }] }
        ];
        expect(await client.updateAlertsMetadata(posted, "proj", "repo")).toEqual([
            { alertId: code.alertId, metadataChange: { changeType: MetadataChangeType.Created, value: added } },
            { alertId: code.alertId, metadataChange: { changeType: MetadataChangeType.Deleted, value: removed } },
            { alertId: fixed.alertId, metadataChange: { changeType: MetadataChangeType.None, value: untouched } }
        ]);
    });

    it("gets the metadata of a known alert", async () => {
        const metadata = await client.getAlertMetadata("proj", code.alertId, "repo");
        expect(metadata).toBe(alertsMetadata[3]);
        expect(metadata.metadata).toEqual([{ op: MetadataOperation.Add, value: code.relations[0] }]);
    });

    it("fabricates the metadata of an unknown alert", async () => {
        const metadata = await client.getAlertMetadata("proj", 555_555, "repo");
        expect(metadata.alertId).toBe(555_555);
        expect(metadata.metadata.length).toBe(1);
        expect(metadata.metadata[0].value.rel).toBe("WorkItem");
    });

    it("gets the metadata of a batch of alerts", async () => {
        const list = await client.getAlertMetadataBatch(
            { alertIds: [dependency.alertId, 444_444], errorPolicy: AlertMetadataErrorPolicy.Omit },
            "proj",
            "repo"
        );
        expect(list[0]).toBe(alertsMetadata[0]);
        expect(list[0].metadata).toEqual([]);
        expect(list[1].alertId).toBe(444_444);
    });

    it("gets org level alerts by id", async () => {
        const found = await client.getOrgLevelAlertsByIds([fixed.alertId, 333_333]);
        expect(found[0]).toBe(fixed);
        expect(found[1].alertId).toBe(333_333);
    });

    it("deletes the pipeline analyses", async () => {
        await expect(client.deleteAllPipelineAnalyses("proj", "repo")).resolves.toBeUndefined();
        await expect(client.deletePipelineAnalysis("proj", "repo", 12)).resolves.toBeUndefined();
    });

    it("exports the SARIF of the requested alerts", async () => {
        const sarif = decode(
            await client.exportSarif("proj", "repo", [code.alertId, fixed.alertId], "refs/heads/main")
        );
        expect(sarif.runs[0].results.map((r: any) => r.properties.alertId)).toEqual([code.alertId, fixed.alertId]);
    });

    it("uploads a SARIF and returns a new id each time", async () => {
        const first = await client.uploadSarif("{}", "proj", "repo");
        const second = await client.uploadSarif("{}", "proj", "repo", "true");
        const third = await client.uploadOrgSarif("{}");
        expect(new Set([first, second, third]).size).toBe(3);
        expect(typeof first).toBe("number");
    });

    it("admits a batch of triage signals", async () => {
        const assess = (alertId: number): TriageSignalAssessment => ({
            alertId,
            assessmentId: `assessment-${alertId}`,
            attackPath: "network",
            classification: "true-positive",
            commitId: "0123456789abcdef0123456789abcdef01234567",
            decisionEvidence: [{ axis: "reachability", evidenceIds: ["e1"], reasonCode: "reachable" }],
            disposition: AlertTriageDisposition.Fix,
            evaluatedAt: new Date("2026-10-01T00:00:00Z"),
            externalReferenceId: `external-${alertId}`,
            gitRef: "refs/heads/main",
            kind: AssessmentKind.AssessmentProvider,
            missingEvidence: [],
            processingState: "complete",
            providerExtensions: {},
            severity: { rating: "high", score: 8.1, system: "cvss" },
            urgency: AlertTriageUrgency.Immediate
        });
        const module = { name: "triage", runId: "run-1", version: "1.0.0" };
        const receipt = await client.submitTriageSignals(
            { assessments: [assess(dependency.alertId), assess(code.alertId)], contractVersion: "1.0", module },
            "proj",
            "repo"
        );
        expect(receipt.assessmentCount).toBe(2);
        expect(typeof receipt.submissionId).toBe("number");
        const empty = await client.submitTriageSignals(
            { assessments: [], contractVersion: "1.0", module },
            "proj",
            "repo"
        );
        expect(empty.assessmentCount).toBe(0);
        expect(empty.submissionId).not.toBe(receipt.submissionId);
    });

    it("gets the status of a SARIF upload", async () => {
        const status = await client.getSarif(12);
        expect(status).toBe(sarifUploadStatus);
        expect(status.processingStatus).toBe(SarifJobStatus.Completed);
        expect(status.errors).toEqual([]);
    });

    it("gets the validity data of a secret alert", async () => {
        const validity = await client.getValidityData("proj", "repo", secret.alertId);
        expect(validity).toEqual({
            ...secret.validityDetails,
            alertValidationRequestStatus: AlertValidationRequestStatus.Completed
        });
    });

    it("fabricates the validity data of an alert without any", async () => {
        const validity = await client.getValidityData("proj", "repo", code.alertId);
        expect(validity.validityStatus).toBe(AlertValidityStatus.Active);
        expect(validity.validityLastCheckedDate).toBeInstanceOf(Date);
        expect(validity.alertValidationRequestStatus).toBe(AlertValidationRequestStatus.Completed);
    });

    it("initiates a validation", async () => {
        expect(await client.initiateValidation("proj", "repo", secret.alertId)).toBe(
            AlertValidationRequestStatus.Created
        );
    });
});
