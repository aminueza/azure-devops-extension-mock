import {
    IDialogOptions,
    IGlobalDialog,
    IGlobalMessageBanner,
    IGlobalMessagesService,
    IHostNavigationService,
    IHostPageLayoutService,
    ILocationService,
    IMessageDialogOptions,
    IPanelOptions,
    IProjectInfo,
    IProjectPageService,
    IToast,
    TeamFoundationHostType
} from "azure-devops-extension-api/Common";
import { getContext } from "./context";
import { fake } from "./fixtures";
import { recordHostCall, trackOpenDialog } from "./hostCalls";

const LAYOUT = "HostPageLayoutService";
const NAVIGATION = "HostNavigationService";
const MESSAGES = "GlobalMessagesService";

/**
 * Mocking IProjectPageService to return
 * a random project id and name
 */
export const MockProjectPageService: IProjectPageService = {
    getProject: async (): Promise<IProjectInfo> => {
        const { id, name } = getContext().project;
        return { id, name };
    }
};

/**
 * Mocking ILocationService to return
 * a random url
 * */
export const MockLocationService: ILocationService = {
    getResourceAreaLocation: async (resourceAreaId: string) => {
        return `https://${fake.internet.domainName()}/resource/${resourceAreaId}`;
    },

    getServiceLocation: async (serviceInstanceType?: string, hostType?: TeamFoundationHostType) => {
        return `https://${fake.internet.domainName()}/service/${serviceInstanceType || "defaultService"}/${hostType || "defaultHost"}`;
    },

    routeUrl: async (routeId: string, routeValues?: { [key: string]: string }, hostPath?: string) => {
        const baseHost = hostPath || `https://${fake.internet.domainName()}`;
        const routeValueString = routeValues
            ? Object.entries(routeValues)
                  .map(([key, value]) => `${key}=${value}`)
                  .join("&")
            : "";
        return `${baseHost}/route/${routeId}${routeValueString ? "?" + routeValueString : ""}`;
    }
};

/**
 * Mocking IHostPageLayoutService to log
 * the function calls
 * */
export const MockHostPageLayoutService: IHostPageLayoutService = {
    getFullScreenMode: async () => fake.datatype.boolean(),

    openCustomDialog: <TResult>(contentContributionId: string, options?: IDialogOptions<TResult>) => {
        recordHostCall(LAYOUT, "openCustomDialog", contentContributionId, options);
        trackOpenDialog(options);
    },

    openMessageDialog: (message: string, options?: IMessageDialogOptions) => {
        recordHostCall(LAYOUT, "openMessageDialog", message, options);
        trackOpenDialog(options);
    },

    openPanel: <TResult>(contentContributionId: string, options: IPanelOptions<TResult>) => {
        recordHostCall(LAYOUT, "openPanel", contentContributionId, options);
        trackOpenDialog(options);
    },

    setFullScreenMode: (fullScreenMode: boolean) => {
        recordHostCall(LAYOUT, "setFullScreenMode", fullScreenMode);
    }
};

/**
 * Mocking IHostNavigationService to log
 * the function calls
 * */
export const MockHostNavigationService: IHostNavigationService = {
    getHash: async () => `#${fake.lorem.word()}`,

    getPageNavigationElements: async () => [
        {
            id: fake.string.uuid(),
            name: fake.commerce.productName(),
            type: fake.helpers.arrayElement(["link", "button"])
        }
    ],

    getPageRoute: async () => ({
        id: fake.string.uuid(),
        routeValues: {
            key1: fake.lorem.word(),
            key2: fake.commerce.productName()
        }
    }),

    getQueryParams: async () => ({
        param1: fake.lorem.word(),
        param2: fake.lorem.word()
    }),

    navigate: (url: string) => {
        recordHostCall(NAVIGATION, "navigate", url);
    },

    onHashChanged: (callback: (hash: string) => void) => {
        callback(`#${fake.lorem.word()}`);
    },

    openNewWindow: (url: string, features: string) => {
        recordHostCall(NAVIGATION, "openNewWindow", url, features);
    },

    reload: () => {
        recordHostCall(NAVIGATION, "reload");
    },

    replaceHash: (hash: string) => {
        recordHostCall(NAVIGATION, "replaceHash", hash);
    },

    setDocumentTitle: (title: string) => {
        recordHostCall(NAVIGATION, "setDocumentTitle", title);
    },

    setHash: (hash: string) => {
        recordHostCall(NAVIGATION, "setHash", hash);
    },

    setQueryParams: (parameters: { [key: string]: string }) => {
        recordHostCall(NAVIGATION, "setQueryParams", parameters);
    }
};

/**
 * Mocking IGlobalMessagesService to log
 * the function calls
 * */
export const MockGlobalMessagesService: IGlobalMessagesService = {
    addBanner(banner: IGlobalMessageBanner) {
        recordHostCall(MESSAGES, "addBanner", banner);
    },

    addDialog(dialog: IGlobalDialog) {
        recordHostCall(MESSAGES, "addDialog", dialog);
    },

    addToast(toast: IToast) {
        recordHostCall(MESSAGES, "addToast", toast);
    },

    closeBanner() {
        recordHostCall(MESSAGES, "closeBanner");
    },

    closeDialog() {
        recordHostCall(MESSAGES, "closeDialog");
    }
};

export { MockExtensionDataManager, MockExtensionDataService } from "./extensionData";
