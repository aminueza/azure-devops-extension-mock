import type {
    ContextIdentifier,
    IExtensionContext,
    IHostContext,
    IPageContext,
    ITeamContext,
    IUserContext
} from "azure-devops-extension-sdk";
import { fake, onSeed } from "./fixtures";

export interface MockContext {
    user: IUserContext;
    host: IHostContext;
    extension: IExtensionContext;
    team: ITeamContext;
    project: ContextIdentifier;
    globalization: IPageContext["globalization"];
    timeZonesConfiguration: IPageContext["timeZonesConfiguration"];
    configuration: { [key: string]: unknown };
    contributionId: string;
}

export type MockContextOverrides = {
    [Key in keyof MockContext]?: Partial<MockContext[Key]>;
};

const HOST_TYPES = [0, 1, 2, 4];

const makeContext = (): MockContext => ({
    user: {
        descriptor: "aad." + Buffer.from(fake.word.noun()).toString("base64"),
        id: fake.string.uuid(),
        name: fake.internet.exampleEmail(),
        displayName: fake.person.firstName() + " " + fake.person.lastName(),
        imageUrl: fake.image.avatar()
    },
    host: {
        id: fake.lorem.slug(),
        name: fake.lorem.slug(),
        serviceVersion: fake.system.semver(),
        isHosted: fake.datatype.boolean(),
        type: fake.helpers.arrayElement(HOST_TYPES)
    },
    extension: {
        id: fake.lorem.slug(),
        publisherId: fake.lorem.slug(),
        extensionId: fake.lorem.slug(),
        version: fake.system.semver()
    },
    team: {
        id: fake.string.uuid(),
        name: fake.lorem.slug()
    },
    project: {
        id: fake.string.uuid(),
        name: fake.lorem.slug()
    },
    globalization: {
        culture: fake.lorem.slug(),
        explicitTheme: fake.lorem.slug(),
        theme: fake.lorem.slug(),
        timeZoneId: fake.lorem.slug(),
        timezoneOffset: fake.number.int(),
        typeAheadDisabled: fake.datatype.boolean()
    },
    timeZonesConfiguration: {
        daylightSavingsAdjustments: [
            {
                offset: fake.number.int(),
                start: fake.date.recent()
            }
        ]
    },
    configuration: {
        id: fake.string.uuid(),
        version: fake.system.semver(),
        name: fake.lorem.slug(),
        publisherId: fake.lorem.slug(),
        commitSha: fake.git.commitSha()
    },
    contributionId: fake.lorem.slug()
});

let context: MockContext | undefined;

export const getContext = (): MockContext => {
    context ??= makeContext();
    return context;
};

export const resetContext = (): void => {
    context = undefined;
};

export const setContext = (overrides: MockContextOverrides): void => {
    const current = getContext();
    context = {
        user: { ...current.user, ...overrides.user },
        host: { ...current.host, ...overrides.host },
        extension: { ...current.extension, ...overrides.extension },
        team: { ...current.team, ...overrides.team },
        project: { ...current.project, ...overrides.project },
        globalization: { ...current.globalization, ...overrides.globalization },
        timeZonesConfiguration: { ...current.timeZonesConfiguration, ...overrides.timeZonesConfiguration },
        configuration: { ...current.configuration, ...overrides.configuration },
        contributionId: overrides.contributionId ?? current.contributionId
    };
};

onSeed(resetContext);
