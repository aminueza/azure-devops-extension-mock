import { IVssRestClientOptions } from "azure-devops-extension-api/Common";
import { RestClientBase } from "../common/RestClientBase";
import { patchOperations } from "../common/jsonPatch";
import { everyOwn, forget, keep, own, remember, stored } from "../common/state";
import {
    Attachment,
    BuildRestClient,
    Build,
    BuildBadge,
    BuildController,
    BuildDefinition,
    BuildLog,
    BuildDefinitionReference,
    BuildDefinitionRevision,
    BuildDefinitionTemplate,
    BuildArtifact,
    BuildMetric,
    BuildOptionDefinition,
    BuildReportMetadata,
    BuildResourceUsage,
    BuildRetentionHistory,
    BuildSettings,
    DefinitionQueueStatus,
    DefinitionResourceReference,
    DefinitionTriggerType,
    Folder,
    FolderQueryOrder,
    MinimalRetentionLease,
    NewRetentionLease,
    PipelineGeneralSettings,
    ProjectRetentionSetting,
    PullRequest,
    RepositoryWebhook,
    ResultSet,
    RetentionLease,
    RetentionLeaseUpdate,
    SourceProviderAttributes,
    SourceRepositories,
    SourceRepositoryItem,
    Timeline,
    Change,
    UpdateProjectRetentionSettingModel,
    UpdateStageParameters,
    UpdateTagParameters,
    YamlBuild
} from "azure-devops-extension-api/Build";
import { JsonPatchDocument, PagedList, ResourceRef } from "azure-devops-extension-api/WebApi";
import {
    artifacts,
    attachments,
    attachmentType,
    buildControllers,
    buildDefinitions,
    buildList,
    buildLogLines,
    buildMetrics,
    buildProperties,
    buildReports,
    buildSettings,
    buildsPage,
    buildTags,
    buildWorkItemRefs,
    changes,
    definitionProperties,
    definitionResources,
    definitionRevisions,
    definitionTags,
    definitionTemplates,
    folders,
    generalSettings,
    makeArtifact,
    makeAttachment,
    makeBuild,
    makeBuildBadge,
    makeBuildController,
    makeBuildDefinition,
    makeBuildDefinitionTemplate,
    makeBuildReportMetadata,
    makeDefinitionResourceReference,
    makeFolder,
    makeLeaseFromNew,
    makePagedList,
    makePullRequest,
    makeRetentionLease,
    makeStageTimeline,
    makeUpdatedLease,
    optionDefinitions,
    projectRetentionSetting,
    projectTags,
    pullRequests,
    repositoryWebhooks,
    resourceUsage,
    retentionHistory,
    retentionLeases,
    sourceBranches,
    sourceProviders,
    sourceRepositories,
    sourceRepositoryItems,
    stageTimelines,
    timeline
} from "./Data";

const rememberTags = (list: string[], tags: string[]): void => {
    for (const tag of tags) {
        remember(list, tag, existing => existing === tag);
        remember(projectTags, tag, existing => existing === tag);
    }
};

const forgetTags = (list: string[], tags: string[]): void => {
    forget(list, existing => tags.includes(existing));
};

const rememberResources = (resources: DefinitionResourceReference[]): DefinitionResourceReference[] =>
    resources.map(resource =>
        remember(
            definitionResources,
            { ...makeDefinitionResourceReference(resource.id, resource.type), ...resource },
            existing => existing.id === resource.id && existing.type === resource.type
        )
    );

const encode = (value: string): ArrayBuffer => {
    const buffer = new ArrayBuffer(value.length);
    const view = new Uint8Array(buffer);
    for (let index = 0; index < value.length; index += 1) {
        view[index] = value.charCodeAt(index) & 0xff;
    }
    return buffer;
};

export class MockBuildRestClient extends RestClientBase {
    public TYPE = BuildRestClient;
    constructor(options: IVssRestClientOptions) {
        super(options);
    }

    getDefinitions(_project: string): Promise<PagedList<BuildDefinitionReference>> {
        return Promise.resolve(makePagedList<BuildDefinitionReference>(buildDefinitions));
    }

    getDefinition(_project: string, definitionId: number): Promise<BuildDefinition> {
        const found = buildDefinitions.find(d => d.id === definitionId);
        return Promise.resolve(found ?? { ...makeBuildDefinition(), id: definitionId });
    }

    createDefinition(definition: BuildDefinition, _project: string): Promise<BuildDefinition> {
        const created = { ...makeBuildDefinition(), ...definition };
        keep(definitionTags, [...created.tags], created.id);
        return Promise.resolve(remember(buildDefinitions, created, existing => existing.id === created.id));
    }

    updateDefinition(definition: BuildDefinition, _project: string, definitionId: number): Promise<BuildDefinition> {
        const updated = {
            ...stored(buildDefinitions, existing => existing.id === definitionId, makeBuildDefinition),
            ...definition,
            id: definitionId
        };
        return Promise.resolve(remember(buildDefinitions, updated, existing => existing.id === definitionId));
    }

    deleteDefinition(_project: string, definitionId: number): Promise<void> {
        forget(buildDefinitions, existing => existing.id === definitionId);
        return Promise.resolve();
    }

    getBuilds(_project: string): Promise<PagedList<Build>> {
        return Promise.resolve(buildsPage);
    }

    getBuild(_project: string, buildId: number): Promise<Build> {
        const found = buildList.find(b => b.id === buildId);
        return Promise.resolve(found ?? { ...makeBuild(), id: buildId });
    }

    queueBuild(build: Build, _project: string): Promise<Build> {
        const queued = { ...makeBuild(), ...build };
        keep(buildTags, [...queued.tags], queued.id);
        keep(artifacts, [], queued.id);
        return Promise.resolve(remember(buildList, queued, existing => existing.id === queued.id));
    }

    updateBuild(build: Build, _project: string, buildId: number): Promise<Build> {
        const updated = { ...stored(buildList, existing => existing.id === buildId, makeBuild), ...build, id: buildId };
        return Promise.resolve(remember(buildList, updated, existing => existing.id === buildId));
    }

    updateBuilds(builds: Build[], _project: string): Promise<Build[]> {
        const updated = builds.map(build => ({
            ...stored(buildList, existing => existing.id === build.id, makeBuild),
            ...build
        }));
        for (const build of updated) {
            remember(buildList, build, existing => existing.id === build.id);
        }
        return Promise.resolve(updated);
    }

    deleteBuild(_project: string, buildId: number): Promise<void> {
        forget(buildList, existing => existing.id === buildId);
        return Promise.resolve();
    }

    getLatestBuild(_project: string, definition: string, branchName?: string): Promise<Build> {
        const found = buildList.find(build => build.definition.name === definition);
        const latest = found ?? {
            ...makeBuild(),
            definition: { ...makeBuildDefinition(), name: definition } as BuildDefinitionReference
        };
        return Promise.resolve(branchName === undefined ? latest : { ...latest, sourceBranch: branchName });
    }

    getArtifacts(_project: string, buildId: number): Promise<BuildArtifact[]> {
        return Promise.resolve(own(artifacts, buildId));
    }

    getArtifact(_project: string, buildId: number, artifactName: string): Promise<BuildArtifact> {
        const found = own(artifacts, buildId).find(a => a.name === artifactName);
        return Promise.resolve(found ?? makeArtifact(artifactName));
    }

    createArtifact(artifact: BuildArtifact, _project: string, buildId: number): Promise<BuildArtifact> {
        const created = { ...makeArtifact(), ...artifact };
        return Promise.resolve(remember(own(artifacts, buildId), created, existing => existing.name === created.name));
    }

    getArtifactContentZip(): Promise<ArrayBuffer> {
        return Promise.resolve(new ArrayBuffer(0));
    }

    getBuildTimeline(_project: string, _buildId: number, _timelineId?: string): Promise<Timeline> {
        return Promise.resolve(timeline);
    }

    getBuildChanges(_project: string, _buildId: number): Promise<PagedList<Change>> {
        return Promise.resolve(makePagedList<Change>(changes));
    }

    getBuildLog(): Promise<string> {
        return Promise.resolve(["Starting: Build", "Finishing: Build"].join("\n"));
    }

    getBuildLogs(): Promise<BuildLog[]> {
        return Promise.resolve([]);
    }

    addBuildTag(_project: string, buildId: number, tag: string): Promise<string[]> {
        const current = own(buildTags, buildId);
        const tags = [...new Set([...current, tag])];
        rememberTags(current, [tag]);
        return Promise.resolve(tags);
    }

    addBuildTags(tags: string[], _project: string, buildId: number): Promise<string[]> {
        const current = own(buildTags, buildId);
        const merged = [...new Set([...current, ...tags])];
        rememberTags(current, tags);
        return Promise.resolve(merged);
    }

    deleteBuildTag(_project: string, buildId: number, tag: string): Promise<string[]> {
        const current = own(buildTags, buildId);
        const tags = current.filter(existing => existing !== tag);
        forgetTags(current, [tag]);
        return Promise.resolve(tags);
    }

    getBuildTags(_project: string, buildId: number): Promise<string[]> {
        const current = own(buildTags, buildId);
        return Promise.resolve([...current]);
    }

    updateBuildTags(updateParameters: UpdateTagParameters, _project: string, buildId: number): Promise<string[]> {
        const current = own(buildTags, buildId);
        const removed = new Set(updateParameters.tagsToRemove);
        const tags = [...new Set([...current, ...updateParameters.tagsToAdd])].filter(tag => !removed.has(tag));
        rememberTags(current, updateParameters.tagsToAdd);
        forgetTags(current, updateParameters.tagsToRemove);
        return Promise.resolve(tags);
    }

    addDefinitionTag(_project: string, definitionId: number, tag: string): Promise<string[]> {
        const current = own(definitionTags, definitionId);
        const tags = [...new Set([...current, tag])];
        rememberTags(current, [tag]);
        return Promise.resolve(tags);
    }

    addDefinitionTags(tags: string[], _project: string, definitionId: number): Promise<string[]> {
        const current = own(definitionTags, definitionId);
        const merged = [...new Set([...current, ...tags])];
        rememberTags(current, tags);
        return Promise.resolve(merged);
    }

    deleteDefinitionTag(_project: string, definitionId: number, tag: string): Promise<string[]> {
        const current = own(definitionTags, definitionId);
        const tags = current.filter(existing => existing !== tag);
        forgetTags(current, [tag]);
        return Promise.resolve(tags);
    }

    getDefinitionTags(_project: string, definitionId: number, revision?: number): Promise<string[]> {
        const current = own(definitionTags, definitionId);
        return Promise.resolve(revision === undefined ? [...current] : current.slice(0, revision));
    }

    updateDefinitionTags(
        updateParameters: UpdateTagParameters,
        _project: string,
        definitionId: number
    ): Promise<string[]> {
        const current = own(definitionTags, definitionId);
        const removed = new Set(updateParameters.tagsToRemove);
        const tags = [...new Set([...current, ...updateParameters.tagsToAdd])].filter(tag => !removed.has(tag));
        rememberTags(current, updateParameters.tagsToAdd);
        forgetTags(current, updateParameters.tagsToRemove);
        return Promise.resolve(tags);
    }

    deleteTag(_project: string, tag: string): Promise<string[]> {
        const tags = projectTags.filter(existing => existing !== tag);
        forgetTags(projectTags, [tag]);
        for (const list of [...everyOwn(buildTags), ...everyOwn(definitionTags)]) {
            forgetTags(list, [tag]);
        }
        return Promise.resolve(tags);
    }

    getTags(_project: string): Promise<string[]> {
        return Promise.resolve([...projectTags]);
    }

    getBuildBadge(_project: string, _repoType: string, _repoId?: string, _branchName?: string): Promise<BuildBadge> {
        return Promise.resolve(
            buildList
                .slice(0, 1)
                .reduce<BuildBadge>((badge, build) => ({ ...badge, buildId: build.id }), makeBuildBadge())
        );
    }

    getBuildBadgeData(_project: string, repoType: string, repoId?: string, branchName?: string): Promise<string> {
        const scope = [repoType, repoId, branchName].filter(Boolean).join(" ");
        return Promise.resolve(`<svg width="120" height="20"><text x="60" y="14">${scope} succeeded</text></svg>`);
    }

    getBadge(_project: string, definitionId: number, branchName?: string): Promise<string> {
        const scope = [`definition ${definitionId}`, branchName].filter(Boolean).join(" ");
        return Promise.resolve(`<svg width="120" height="20"><text x="60" y="14">${scope} succeeded</text></svg>`);
    }

    getStatusBadge(
        _project: string,
        definition: string,
        branchName?: string,
        stageName?: string,
        jobName?: string,
        configuration?: string,
        label?: string
    ): Promise<string> {
        const scope = [definition, branchName, stageName, jobName, configuration].filter(Boolean).join(" ");
        return Promise.resolve(label === undefined ? `${scope} succeeded` : `${scope} ${label}`);
    }

    getBuildController(controllerId: number): Promise<BuildController> {
        const found = buildControllers.find(controller => controller.id === controllerId);
        return Promise.resolve(found ?? { ...makeBuildController(), id: controllerId });
    }

    getBuildControllers(name?: string): Promise<BuildController[]> {
        return Promise.resolve(
            name === undefined ? [...buildControllers] : buildControllers.filter(c => c.name === name)
        );
    }

    createFolder(folder: Folder, _project: string, path: string): Promise<Folder> {
        const created = { ...makeFolder(path), ...folder, path };
        return Promise.resolve(remember(folders, created, existing => existing.path === path));
    }

    deleteFolder(_project: string, path: string): Promise<void> {
        forget(folders, existing => existing.path === path || existing.path.startsWith(`${path}\\`));
        return Promise.resolve();
    }

    getFolders(_project: string, path?: string, queryOrder?: FolderQueryOrder): Promise<Folder[]> {
        const matched = folders.filter(folder => folder.path.startsWith(path ?? "\\"));
        const ascending = [...matched].sort((left, right) => left.path.localeCompare(right.path));
        return Promise.resolve(queryOrder === FolderQueryOrder.FolderDescending ? ascending.reverse() : ascending);
    }

    updateFolder(folder: Folder, _project: string, path: string): Promise<Folder> {
        const updated = {
            ...stored(
                folders,
                existing => existing.path === path,
                () => makeFolder(path)
            ),
            ...folder,
            path
        };
        return Promise.resolve(remember(folders, updated, existing => existing.path === path));
    }

    deleteTemplate(_project: string, templateId: string): Promise<void> {
        forget(definitionTemplates, existing => existing.id === templateId);
        return Promise.resolve();
    }

    getTemplate(_project: string, templateId: string): Promise<BuildDefinitionTemplate> {
        const found = definitionTemplates.find(template => template.id === templateId);
        return Promise.resolve(found ?? makeBuildDefinitionTemplate(templateId, "Build"));
    }

    getTemplates(_project: string): Promise<BuildDefinitionTemplate[]> {
        return Promise.resolve([...definitionTemplates]);
    }

    saveTemplate(
        template: BuildDefinitionTemplate,
        _project: string,
        templateId: string
    ): Promise<BuildDefinitionTemplate> {
        const saved = {
            ...makeBuildDefinitionTemplate(templateId, "Build"),
            ...template,
            id: templateId
        };
        return Promise.resolve(remember(definitionTemplates, saved, existing => existing.id === templateId));
    }

    restoreDefinition(_project: string, definitionId: number, deleted: boolean): Promise<BuildDefinition> {
        const found = buildDefinitions.find(definition => definition.id === definitionId);
        const definition = found ?? { ...makeBuildDefinition(), id: definitionId };
        const restored = {
            ...definition,
            queueStatus: deleted ? DefinitionQueueStatus.Disabled : DefinitionQueueStatus.Enabled
        };
        return Promise.resolve(remember(buildDefinitions, restored, existing => existing.id === definitionId));
    }

    getDefinitionMetrics(_project: string, _definitionId: number, minMetricsTime?: Date): Promise<BuildMetric[]> {
        const since = minMetricsTime ?? new Date(0);
        return Promise.resolve(buildMetrics.filter(metric => metric.date >= since));
    }

    getDefinitionProperties(_project: string, definitionId: number, filter?: string[]): Promise<unknown> {
        const properties: Record<string, unknown> = { ...own(definitionProperties, definitionId) };
        const keys = filter ?? Object.keys(properties);
        return Promise.resolve(Object.fromEntries(keys.map(key => [key, properties[key]])));
    }

    updateDefinitionProperties(document: JsonPatchDocument, _project: string, definitionId: number): Promise<unknown> {
        const properties: Record<string, unknown> = { ...own(definitionProperties, definitionId) };
        for (const operation of patchOperations(document)) {
            properties[String(operation.path).slice(1)] = operation.value;
        }
        return Promise.resolve(keep(definitionProperties, properties, definitionId));
    }

    getDefinitionRevisions(_project: string, _definitionId: number): Promise<BuildDefinitionRevision[]> {
        return Promise.resolve([...definitionRevisions]);
    }

    getDefinitionYaml(
        _project: string,
        definitionId: number,
        revision?: number,
        minMetricsTime?: Date,
        propertyFilters?: string[],
        includeLatestBuilds?: boolean
    ): Promise<YamlBuild> {
        const scope = [`definition ${definitionId}`, revision, minMetricsTime, propertyFilters, includeLatestBuilds]
            .filter(Boolean)
            .join(" ");
        return Promise.resolve({
            yaml: [
                `name: ${scope}`,
                "trigger:",
                "  - main",
                "pool:",
                "  vmImage: ubuntu-latest",
                "steps:",
                "  - script: npm ci",
                "  - script: npm test"
            ].join("\n")
        });
    }

    getDefinitionResources(_project: string, _definitionId: number): Promise<DefinitionResourceReference[]> {
        return Promise.resolve([...definitionResources]);
    }

    authorizeDefinitionResources(
        resources: DefinitionResourceReference[],
        _project: string,
        _definitionId: number
    ): Promise<DefinitionResourceReference[]> {
        return Promise.resolve(rememberResources(resources));
    }

    authorizeProjectResources(
        resources: DefinitionResourceReference[],
        _project: string
    ): Promise<DefinitionResourceReference[]> {
        return Promise.resolve(rememberResources(resources));
    }

    getProjectResources(_project: string, type?: string, id?: string): Promise<DefinitionResourceReference[]> {
        const typed = definitionResources.filter(resource => resource.type === (type ?? resource.type));
        return Promise.resolve(typed.filter(resource => resource.id === (id ?? resource.id)));
    }

    getProjectMetrics(_project: string, metricAggregationType?: string, minMetricsTime?: Date): Promise<BuildMetric[]> {
        const scoped = buildMetrics.filter(metric => metric.scope === (metricAggregationType ?? metric.scope));
        const since = minMetricsTime ?? new Date(0);
        return Promise.resolve(scoped.filter(metric => metric.date >= since));
    }

    getResourceUsage(): Promise<BuildResourceUsage> {
        return Promise.resolve({ ...resourceUsage });
    }

    getAttachments(_project: string, _buildId: number, type: string): Promise<Attachment[]> {
        return Promise.resolve(type === attachmentType ? [...attachments] : [makeAttachment(type)]);
    }

    getAttachment(
        _project: string,
        _buildId: number,
        _timelineId: string,
        _recordId: string,
        type: string,
        name: string
    ): Promise<ArrayBuffer> {
        return Promise.resolve(encode(`${type}:${name}`));
    }

    getBuildLogLines(
        _project: string,
        _buildId: number,
        _logId: number,
        startLine?: number,
        endLine?: number
    ): Promise<string[]> {
        return Promise.resolve(buildLogLines.slice(startLine ?? 0, endLine ?? buildLogLines.length));
    }

    getBuildLogZip(
        _project: string,
        _buildId: number,
        logId: number,
        startLine?: number,
        endLine?: number
    ): Promise<ArrayBuffer> {
        const range = [logId, startLine, endLine].filter(value => value !== undefined).join("-");
        return Promise.resolve(encode(`log-${range}`));
    }

    getBuildLogsZip(_project: string, buildId: number): Promise<ArrayBuffer> {
        return Promise.resolve(encode(`logs-${buildId}`));
    }

    getBuildProperties(_project: string, buildId: number, filter?: string[]): Promise<unknown> {
        const properties: Record<string, unknown> = { ...own(buildProperties, buildId) };
        const keys = filter ?? Object.keys(properties);
        return Promise.resolve(Object.fromEntries(keys.map(key => [key, properties[key]])));
    }

    updateBuildProperties(document: JsonPatchDocument, _project: string, buildId: number): Promise<unknown> {
        const properties: Record<string, unknown> = { ...own(buildProperties, buildId) };
        for (const operation of patchOperations(document)) {
            properties[String(operation.path).slice(1)] = operation.value;
        }
        return Promise.resolve(keep(buildProperties, properties, buildId));
    }

    getBuildReport(_project: string, buildId: number, type?: string): Promise<BuildReportMetadata> {
        const found = buildReports.find(report => report.buildId === buildId);
        const report = found ?? makeBuildReportMetadata(buildId, "build");
        return Promise.resolve(type === undefined ? report : { ...report, type });
    }

    getBuildReportHtmlContent(_project: string, buildId: number, type?: string): Promise<unknown> {
        const found = buildReports.find(report => report.buildId === buildId);
        const label = type ?? (found === undefined ? "build" : found.type);
        return Promise.resolve(`<html><body><h1>${label} report ${buildId}</h1></body></html>`);
    }

    getBuildStageLatestTimeline(
        _project: string,
        _buildId: number,
        stageName: string,
        changeId?: number,
        _planId?: string
    ): Promise<Timeline> {
        const found = stageTimelines.find(candidate => candidate.records[0].name === stageName);
        const stage = found ?? makeStageTimeline(`stage-${stageName}`, stageName);
        return Promise.resolve(changeId === undefined ? stage : { ...stage, changeId });
    }

    getBuildStageTimeline(
        _project: string,
        _buildId: number,
        timelineId: string,
        stageName: string,
        changeId?: number,
        _planId?: string
    ): Promise<Timeline> {
        const found = stageTimelines.find(candidate => candidate.id === timelineId);
        const stage = found ?? makeStageTimeline(timelineId, stageName);
        return Promise.resolve(changeId === undefined ? { ...stage } : { ...stage, changeId });
    }

    updateStage(
        _updateParameters: UpdateStageParameters,
        _buildId: number,
        _stageRefName: string,
        _project?: string
    ): Promise<void> {
        return Promise.resolve();
    }

    getBuildOptionDefinitions(_project?: string): Promise<BuildOptionDefinition[]> {
        return Promise.resolve([...optionDefinitions]);
    }

    getBuildGeneralSettings(_project: string): Promise<PipelineGeneralSettings> {
        return Promise.resolve({ ...own(generalSettings) });
    }

    updateBuildGeneralSettings(
        newSettings: PipelineGeneralSettings,
        _project: string
    ): Promise<PipelineGeneralSettings> {
        return Promise.resolve(keep(generalSettings, { ...own(generalSettings), ...newSettings }));
    }

    getBuildSettings(_project?: string): Promise<BuildSettings> {
        return Promise.resolve({ ...own(buildSettings) });
    }

    updateBuildSettings(settings: BuildSettings, _project?: string): Promise<BuildSettings> {
        return Promise.resolve(keep(buildSettings, { ...own(buildSettings), ...settings }));
    }

    getFile(
        _project: string,
        _buildId: number,
        artifactName: string,
        fileId: string,
        fileName: string
    ): Promise<ArrayBuffer> {
        return Promise.resolve(encode(`${artifactName}/${fileId}/${fileName}`));
    }

    getFileContents(
        _project: string,
        providerName: string,
        serviceEndpointId?: string,
        repository?: string,
        commitOrBranch?: string,
        path?: string
    ): Promise<string> {
        return Promise.resolve(
            [providerName, serviceEndpointId, repository, commitOrBranch, path].filter(Boolean).join("/")
        );
    }

    getPathContents(
        _project: string,
        _providerName: string,
        _serviceEndpointId?: string,
        _repository?: string,
        _commitOrBranch?: string,
        path?: string
    ): Promise<SourceRepositoryItem[]> {
        return Promise.resolve(
            path === undefined
                ? [...sourceRepositoryItems]
                : sourceRepositoryItems.filter(item => item.path.startsWith(path))
        );
    }

    addRetentionLeases(newLeases: NewRetentionLease[], _project: string): Promise<RetentionLease[]> {
        return Promise.resolve(newLeases.map(newLease => remember(retentionLeases, makeLeaseFromNew(newLease))));
    }

    deleteRetentionLeasesById(_project: string, ids: number[]): Promise<void> {
        forget(retentionLeases, existing => ids.includes(existing.leaseId));
        return Promise.resolve();
    }

    getRetentionLease(_project: string, leaseId: number): Promise<RetentionLease> {
        const found = retentionLeases.find(lease => lease.leaseId === leaseId);
        return Promise.resolve(found ?? makeRetentionLease(leaseId, "owner-unknown", 0, 0));
    }

    getRetentionLeasesByMinimalRetentionLeases(
        _project: string,
        leasesToFetch: MinimalRetentionLease[]
    ): Promise<RetentionLease[]> {
        return Promise.resolve(
            retentionLeases.filter(lease =>
                leasesToFetch.some(
                    wanted =>
                        wanted.ownerId === lease.ownerId &&
                        wanted.definitionId === lease.definitionId &&
                        wanted.runId === lease.runId
                )
            )
        );
    }

    getRetentionLeasesByOwnerId(
        _project: string,
        ownerId?: string,
        definitionId?: number,
        runId?: number
    ): Promise<RetentionLease[]> {
        return Promise.resolve(
            retentionLeases.filter(
                lease =>
                    lease.ownerId === (ownerId ?? lease.ownerId) &&
                    lease.definitionId === (definitionId ?? lease.definitionId) &&
                    lease.runId === (runId ?? lease.runId)
            )
        );
    }

    getRetentionLeasesByUserId(
        _project: string,
        userOwnerId: string,
        definitionId?: number,
        runId?: number
    ): Promise<RetentionLease[]> {
        return Promise.resolve(
            retentionLeases.filter(
                lease =>
                    lease.ownerId === userOwnerId &&
                    lease.definitionId === (definitionId ?? lease.definitionId) &&
                    lease.runId === (runId ?? lease.runId)
            )
        );
    }

    getRetentionLeasesForBuild(_project: string, buildId: number): Promise<RetentionLease[]> {
        return Promise.resolve(retentionLeases.filter(lease => lease.runId === buildId));
    }

    updateRetentionLease(
        leaseUpdate: RetentionLeaseUpdate,
        _project: string,
        leaseId: number
    ): Promise<RetentionLease> {
        const updated = makeUpdatedLease(leaseId, leaseUpdate);
        const kept = stored(
            retentionLeases,
            existing => existing.leaseId === leaseId,
            () => updated
        );
        return Promise.resolve(
            remember(
                retentionLeases,
                {
                    ...updated,
                    ownerId: kept.ownerId,
                    definitionId: kept.definitionId,
                    runId: kept.runId
                },
                existing => existing.leaseId === leaseId
            )
        );
    }

    getRetentionHistory(daysToLookback?: number): Promise<BuildRetentionHistory> {
        const since = Date.now() - (daysToLookback ?? Number.MAX_SAFE_INTEGER) * 86_400_000;
        return Promise.resolve({
            buildRetentionSamples: retentionHistory.buildRetentionSamples.filter(
                sample => sample.sampleTime.getTime() >= since
            )
        });
    }

    getRetentionSettings(_project: string): Promise<ProjectRetentionSetting> {
        return Promise.resolve({ ...own(projectRetentionSetting) });
    }

    updateRetentionSettings(
        updateModel: UpdateProjectRetentionSettingModel,
        _project: string
    ): Promise<ProjectRetentionSetting> {
        const current = own(projectRetentionSetting);
        return Promise.resolve(
            keep(projectRetentionSetting, {
                purgeArtifacts: {
                    ...current.purgeArtifacts,
                    value: updateModel.artifactsRetention.value
                },
                purgePullRequestRuns: {
                    ...current.purgePullRequestRuns,
                    value: updateModel.pullRequestRunRetention.value
                },
                purgeRuns: {
                    ...current.purgeRuns,
                    value: updateModel.runRetention.value
                },
                retainRunsPerProtectedBranch: {
                    ...current.retainRunsPerProtectedBranch,
                    value: updateModel.retainRunsPerProtectedBranch.value
                }
            })
        );
    }

    getBuildWorkItemsRefs(_project: string, _buildId: number, top?: number): Promise<ResourceRef[]> {
        return Promise.resolve(buildWorkItemRefs.slice(0, top ?? buildWorkItemRefs.length));
    }

    getBuildWorkItemsRefsFromCommits(
        commitIds: string[],
        _project: string,
        _buildId: number,
        top?: number
    ): Promise<ResourceRef[]> {
        return Promise.resolve(buildWorkItemRefs.slice(0, top ?? commitIds.length));
    }

    getWorkItemsBetweenBuilds(
        _project: string,
        _fromBuildId: number,
        _toBuildId: number,
        top?: number
    ): Promise<ResourceRef[]> {
        return Promise.resolve(buildWorkItemRefs.slice(0, top ?? buildWorkItemRefs.length));
    }

    getChangesBetweenBuilds(
        _project: string,
        _fromBuildId?: number,
        _toBuildId?: number,
        top?: number
    ): Promise<Change[]> {
        return Promise.resolve(changes.slice(0, top ?? changes.length));
    }

    getPullRequest(
        _project: string,
        providerName: string,
        pullRequestId: string,
        _repositoryId?: string,
        _serviceEndpointId?: string
    ): Promise<PullRequest> {
        const found = pullRequests.find(request => request.id === pullRequestId);
        return Promise.resolve(found ?? makePullRequest(pullRequestId, providerName));
    }

    listBranches(
        _project: string,
        _providerName: string,
        _serviceEndpointId?: string,
        _repository?: string,
        branchName?: string
    ): Promise<string[]> {
        return Promise.resolve(sourceBranches.filter(branch => branch === (branchName ?? branch)));
    }

    listRepositories(
        _project: string,
        _providerName: string,
        _serviceEndpointId?: string,
        repository?: string,
        resultSet?: ResultSet,
        pageResults?: boolean,
        _continuationToken?: string
    ): Promise<SourceRepositories> {
        const named = sourceRepositories.filter(repo => repo.name === (repository ?? repo.name));
        const scoped = resultSet === ResultSet.Top ? named.slice(0, 1) : named;
        return Promise.resolve({
            repositories: scoped,
            pageLength: scoped.length,
            totalPageCount: scoped.length === 0 ? 0 : 1,
            continuationToken: pageResults === true ? "next-page" : ""
        });
    }

    listSourceProviders(_project: string): Promise<SourceProviderAttributes[]> {
        return Promise.resolve([...sourceProviders]);
    }

    listWebhooks(
        _project: string,
        _providerName: string,
        _serviceEndpointId?: string,
        repository?: string
    ): Promise<RepositoryWebhook[]> {
        return Promise.resolve(repositoryWebhooks.filter(webhook => webhook.name === (repository ?? webhook.name)));
    }

    restoreWebhooks(
        _triggerTypes: DefinitionTriggerType[],
        _project: string,
        _providerName: string,
        _serviceEndpointId?: string,
        _repository?: string
    ): Promise<void> {
        return Promise.resolve();
    }
}
