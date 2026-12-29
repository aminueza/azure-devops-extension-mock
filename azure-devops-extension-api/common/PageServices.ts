import { IBuildPageData, IBuildPageDataService } from "azure-devops-extension-api/Build";
import { IVersionControlRepositoryService } from "azure-devops-extension-api/Git";
import { buildDefinitions, buildList } from "../build/Data";
import { repositories } from "../git/Data";
import { fake } from "./fixtures";

export const IDENTITY_SERVICE_ID = "ms.vss-features.identity-service";

export interface MockIdentity {
    entityId: string;
    entityType: string;
    originDirectory: string;
    originId: string;
    displayName: string;
    mail: string;
}

interface IdentityKey {
    entityId: string;
}

interface IdentityConnections {
    successors?: MockIdentity[];
    managers?: MockIdentity[];
    directReports?: MockIdentity[];
}

const makeIdentity = (entityType = "User"): MockIdentity => {
    const firstName = fake.person.firstName();
    const lastName = fake.person.lastName();
    return {
        entityId: fake.string.uuid(),
        entityType,
        originDirectory: "aad",
        originId: fake.string.uuid(),
        displayName: `${firstName} ${lastName}`,
        mail: `${firstName}.${lastName}@example.com`.toLowerCase()
    };
};

const MRU_SIZE = 2;

export const identities: MockIdentity[] = [
    ...fake.helpers.distinct(
        5,
        () => makeIdentity(),
        identity => identity.displayName
    ),
    { ...makeIdentity("Group"), displayName: "Project Administrators", mail: "" }
];

const mru: MockIdentity[] = identities.slice(0, MRU_SIZE);

const isOneOf =
    (keys: IdentityKey[]) =>
    (identity: IdentityKey): boolean =>
        keys.some(key => key.entityId === identity.entityId);

const matches = (identity: MockIdentity, query: string): boolean => {
    const text = query.toLowerCase();
    return [identity.displayName, identity.mail, identity.entityId].some(value => value.toLowerCase().includes(text));
};

const hasType = (identity: MockIdentity, identityTypes?: string[]): boolean =>
    identityTypes === undefined ||
    identityTypes.some(identityType => identityType.toLowerCase() === identity.entityType.toLowerCase());

export const resetIdentityService = (): void => {
    mru.splice(0, mru.length, ...identities.slice(0, MRU_SIZE));
};

export const MockBuildPageDataService: IBuildPageDataService = {
    getBuildPageData: (): IBuildPageData => {
        const build = buildList[0];
        const definition = buildDefinitions.find(candidate => candidate.id === build.definition.id);
        return { build, definition: definition ?? buildDefinitions[0] };
    }
};

export const MockVersionControlRepositoryService: IVersionControlRepositoryService = {
    getCurrentGitRepository: async () => repositories[0]
};

export const MockIdentityService = {
    getIdentityMruAsync: async (): Promise<MockIdentity[]> => [...mru],

    searchIdentitiesAsync: async (
        query: string,
        identityTypes?: string[],
        _operationScopes?: string[],
        _queryTypeHint?: string,
        _options?: unknown,
        filterIdentity?: (returnedEntities: MockIdentity[]) => MockIdentity[]
    ): Promise<MockIdentity[]> => {
        const found = identities.filter(identity => matches(identity, query) && hasType(identity, identityTypes));
        return filterIdentity ? filterIdentity(found) : found;
    },

    addMruIdentitiesAsync: async (added: MockIdentity[]): Promise<boolean> => {
        mru.push(...added.filter(identity => !isOneOf(mru)(identity)));
        return true;
    },

    removeMruIdentitiesAsync: async (removed: IdentityKey[]): Promise<boolean> => {
        mru.splice(0, mru.length, ...mru.filter(identity => !isOneOf(removed)(identity)));
        return true;
    },

    getConnections: async (identity: IdentityKey, getDirectReports?: boolean): Promise<IdentityConnections> => {
        const others = identities.filter(
            candidate => candidate.entityType === "User" && candidate.entityId !== identity.entityId
        );
        return {
            successors: [],
            managers: others.slice(0, 1),
            directReports: getDirectReports ? others.slice(1) : undefined
        };
    }
};
