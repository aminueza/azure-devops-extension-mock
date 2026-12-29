import {
    IWorkItemChangedArgs,
    IWorkItemFieldChangedArgs,
    IWorkItemLoadedArgs,
    IWorkItemNotificationListener
} from "azure-devops-extension-api/WorkItemTracking";
import { recordHostCall } from "./hostCalls";

export const instanceObjects: Record<string, unknown> = {};

export const WorkItemNotificationListener: IWorkItemNotificationListener = {
    onLoaded: function (workItemLoadedArgs: IWorkItemLoadedArgs): void {
        recordHostCall("WorkItemNotificationListener", "onLoaded", workItemLoadedArgs);
    },
    onFieldChanged: function (fieldChangedArgs: IWorkItemFieldChangedArgs): void {
        recordHostCall("WorkItemNotificationListener", "onFieldChanged", fieldChangedArgs);
    },
    onSaved: function (savedEventArgs: IWorkItemChangedArgs): void {
        recordHostCall("WorkItemNotificationListener", "onSaved", savedEventArgs);
    },
    onRefreshed: function (refreshEventArgs: IWorkItemChangedArgs): void {
        recordHostCall("WorkItemNotificationListener", "onRefreshed", refreshEventArgs);
    },
    onReset: function (undoEventArgs: IWorkItemChangedArgs): void {
        recordHostCall("WorkItemNotificationListener", "onReset", undoEventArgs);
    },
    onUnloaded: function (unloadedEventArgs: IWorkItemChangedArgs): void {
        recordHostCall("WorkItemNotificationListener", "onUnloaded", unloadedEventArgs);
    }
};
