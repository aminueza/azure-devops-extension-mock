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
        console.log(`Opening custom dialog with ID: ${contentContributionId}`);
        if (options) {
            console.log(`Dialog options: ${JSON.stringify(options)}`);
        }
    },

    openMessageDialog: (message: string, options?: IMessageDialogOptions) => {
        console.log(`Opening message dialog with message: ${message}`);
        if (options) {
            console.log(`Message dialog options: ${JSON.stringify(options)}`);
        }
    },

    openPanel: <TResult>(contentContributionId: string, options: IPanelOptions<TResult>) => {
        console.log(`Opening panel with ID: ${contentContributionId}`);
        console.log(`Panel options: ${JSON.stringify(options)}`);
    },

    setFullScreenMode: (fullScreenMode: boolean) => {
        console.log(`Setting full screen mode: ${fullScreenMode}`);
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
        console.log(`Navigating to: ${url}`);
    },

    onHashChanged: (callback: (hash: string) => void) => {
        callback(`#${fake.lorem.word()}`);
    },

    openNewWindow: (url: string, features: string) => {
        console.log(`Opening a new window with URL: ${url} and features: ${features}`);
    },

    reload: () => {
        console.log(`Reloading parent frame.`);
    },

    replaceHash: (hash: string) => {
        console.log(`Replacing current hash with: ${hash}`);
    },

    setDocumentTitle: (title: string) => {
        console.log(`Setting document title to: ${title}`);
    },

    setHash: (hash: string) => {
        console.log(`Setting hash to: ${hash}`);
    },

    setQueryParams: (parameters: { [key: string]: string }) => {
        console.log(`Setting query parameters to: ${JSON.stringify(parameters)}`);
    }
};

/**
 * Mocking IGlobalMessagesService to log
 * the function calls
 * */
export const MockGlobalMessagesService: IGlobalMessagesService = {
    addBanner(banner: IGlobalMessageBanner) {
        console.log(`Adding banner: ${JSON.stringify(banner)}`);
    },

    addDialog(dialog: IGlobalDialog) {
        console.log(`Adding dialog: ${JSON.stringify(dialog)}`);
    },

    addToast(toast: IToast) {
        console.log(`Adding toast: ${JSON.stringify(toast)}`);
    },

    closeBanner() {
        console.log(`Closing banner.`);
    },

    closeDialog() {
        console.log(`Closing dialog.`);
    }
};

export { MockExtensionDataManager, MockExtensionDataService } from "./extensionData";
