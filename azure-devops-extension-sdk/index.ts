import type {
    IHostContext,
    IUserContext,
    IExtensionInitOptions,
    ContextIdentifier,
    IExtensionContext,
    ITeamContext,
    IPageContext
} from "azure-devops-extension-sdk";
import { getContext } from "../azure-devops-extension-api/common/context";
import { fake } from "../azure-devops-extension-api/common/fixtures";
import { instanceObjects } from "../azure-devops-extension-api/common/WorkItemNotificationListener";
import { getService as getMockService } from "../azure-devops-extension-api";

export { resetContext, setContext } from "../azure-devops-extension-api/common/context";
export type { MockContext, MockContextOverrides } from "../azure-devops-extension-api/common/context";

export const sdkVersion = 4.2;

export const getService = async <T>(contributionId: string): Promise<T> => getMockService<T>(contributionId);

/**
 * Mocking SDK's HostType enum
 */
export enum HostType {
    Unknown = 0,
    Deployment = 1,
    Enterprise = 2,
    Organization = 4
}

/**
 * Mocking SDK's init function to return
 * resolve(successful execution/init) to activate the .then block
 */
export const init = (_options?: IExtensionInitOptions): Promise<void> => Promise.resolve();

/**
 * Mocking SDK.ready() to return
 * resolve(successful execution/init) to activate the .then block
 */
export const ready = (): Promise<void> => Promise.resolve();

/**
 * Mocking SDK.notifyLoadSucceeded does nothing
 */
export const notifyLoadSucceeded = () => {};

/**
 * Mocking SDK.notifyLoadFailed does nothing
 * */
export const notifyLoadFailed = (_: Error | string): Promise<void> => Promise.resolve();

/**
 * Mocking SDK.getConfiguration(), will return fix witInput parameters for all controls
 * except for 'RepositoryId' which can be overwritten within the unit test.
 */
export const getConfiguration = (params?: { [key: string]: unknown }) => params ?? getContext().configuration;

export function getContributionId() {
    return getContext().contributionId;
}

export const getUser = (): IUserContext => getContext().user;

export const getHost = (): IHostContext => getContext().host;

export const getExtensionContext = (): IExtensionContext => getContext().extension;

export const getTeamContext = (): ITeamContext => getContext().team;

export const getWebContext = (): { project: ContextIdentifier; team: ITeamContext } => {
    const { project, team } = getContext();
    return { project, team };
};

export const getPageContext = (): IPageContext => {
    const { globalization, timeZonesConfiguration } = getContext();
    return { webContext: getWebContext(), timeZonesConfiguration, globalization };
};

/**
 * Mocking SDK.register()
 * Assign the callback methods (parameter instance) passed from the controls to the spy
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const register = <T = any>(instanceId: string, instance: T) => {
    instanceObjects[instanceId] = instance;
    console.log("Registering instance: " + instanceId);
};

/**
 * Mocking SDK.unregister()
 * Assign the callback methods (parameter instance) passed from the controls to the spy
 * */
export const unregister = (instanceId: string) => {
    delete instanceObjects[instanceId];
    console.log("Unregistering instance: " + instanceId);
};

/**
 * Mocking SDK.notifyLoadSucceeded does nothing
 * */
export const getAppToken = (): Promise<string> =>
    new Promise<string>(resolve => resolve(Buffer.from(fake.string.uuid()).toString("base64")));
/**
 * Mocking SDK.notifyLoadSucceeded does nothing
 * */
export const getAccessToken = (): Promise<string> =>
    new Promise<string>(resolve => resolve(Buffer.from(fake.string.uuid()).toString("base64")));

/**
 * Mocking SDK.notifyLoadSucceeded does nothing
 * */
export const resize = (width?: number, height?: number) => {
    console.log(`Resizing to ${width}x${height}`);
};

/**
 * Mocking SDK.notifyLoadSucceeded does nothing
 * */
export const applyTheme = (themeData: { [varName: string]: string }) => {
    console.log(`Applying theme: ${JSON.stringify(themeData)}`);
};

export const getRegisteredObject = <T = unknown>(instanceId: string, contextData?: unknown): T => {
    if (!Object.prototype.hasOwnProperty.call(instanceObjects, instanceId)) {
        throw new Error(`No object is registered for instance id: ${instanceId}`);
    }
    const registered = instanceObjects[instanceId];
    return (typeof registered === "function" ? registered(contextData) : registered) as T;
};

export const getRegisteredObjectIds = (): string[] => Object.keys(instanceObjects);

export const resetRegisteredObjects = (): void => {
    Object.keys(instanceObjects).forEach(instanceId => delete instanceObjects[instanceId]);
};

let nestedAppAuthEnabled = false;

export const enableNestedAppAuth = (): Promise<void> => {
    nestedAppAuthEnabled = true;
    console.log("Enabling nested app auth");
    return Promise.resolve();
};

export const disableNestedAppAuth = (): void => {
    nestedAppAuthEnabled = false;
    console.log("Disabling nested app auth");
};

export const isNestedAppAuthEnabled = (): boolean => nestedAppAuthEnabled;
