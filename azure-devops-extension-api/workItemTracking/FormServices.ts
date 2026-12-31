import {
    FieldType,
    IWorkItemFormNavigationService,
    IWorkItemFormService,
    WorkItem,
    WorkItemField,
    WorkItemOptions,
    WorkItemRelation
} from "azure-devops-extension-api/WorkItemTracking";
import { fields, makeWorkItem, makeWorkItemField, relationTypes, states, types, workItems } from "./Data";

interface FormState {
    workItem: WorkItem;
    original: WorkItem;
    isNew: boolean;
    error: string | undefined;
}

let state: FormState | undefined;

const copy = (workItem: WorkItem): WorkItem => ({
    ...workItem,
    fields: { ...workItem.fields },
    relations: [...(workItem.relations ?? [])]
});

const load = (workItem: WorkItem, isNew: boolean): WorkItem => {
    state = { workItem: copy(workItem), original: copy(workItem), isNew, error: undefined };
    return state.workItem;
};

const form = (): FormState => {
    state ??= { workItem: copy(workItems[0]), original: copy(workItems[0]), isNew: false, error: undefined };
    return state;
};

const wantsOriginal = (options?: boolean | WorkItemOptions): boolean =>
    typeof options === "object" ? options.returnOriginalValue : options === true;

const source = (options?: boolean | WorkItemOptions): WorkItem =>
    wantsOriginal(options) ? form().original : form().workItem;

const sameRelation =
    (relation: WorkItemRelation) =>
    (existing: WorkItemRelation): boolean =>
        existing.rel === relation.rel && existing.url === relation.url;

const dirtyFieldNames = (): string[] => {
    const { workItem, original } = form();
    const names = new Set([...Object.keys(original.fields), ...Object.keys(workItem.fields)]);
    return [...names].filter(name => workItem.fields[name] !== original.fields[name]);
};

const relationsChanged = (): boolean => {
    const { workItem, original } = form();
    return (
        workItem.relations.length !== original.relations.length ||
        workItem.relations.some(relation => !original.relations.some(sameRelation(relation)))
    );
};

const fieldOf = (referenceName: string): WorkItemField =>
    fields.find(field => field.referenceName === referenceName) ?? makeWorkItemField(referenceName, FieldType.String);

const allowedValues: { [fieldReferenceName: string]: string[] } = {
    "System.State": states,
    "System.WorkItemType": types
};

const commit = (): void => {
    const current = form();
    if (current.error !== undefined) {
        throw new Error(current.error);
    }
    const saved = { ...current.workItem, rev: current.workItem.rev + 1 };
    state = { workItem: copy(saved), original: copy(saved), isNew: false, error: undefined };
};

const revert = (): void => {
    const current = form();
    state = { ...current, workItem: copy(current.original), error: undefined };
};

export const setFormWorkItem = (workItem: WorkItem, isNew = false): void => {
    load(workItem, isNew);
};

export const getFormWorkItem = (): WorkItem => copy(form().workItem);

export const resetWorkItemForm = (): void => {
    state = undefined;
};

export const MockWorkItemFormService: IWorkItemFormService = {
    getId: async () => form().workItem.id,
    getRevision: async () => form().workItem.rev,
    getFields: async () => fields,
    getFieldValue: async (fieldReferenceName: string, options?: boolean | WorkItemOptions) =>
        source(options).fields[fieldReferenceName],
    getIdentityFieldValue: async (fieldReferenceName: string, options?: WorkItemOptions) =>
        source(options).fields[fieldReferenceName],
    getFieldValues: async (fieldReferenceNames: string[], options?: boolean | WorkItemOptions) => {
        const values = source(options).fields;
        return Object.fromEntries(fieldReferenceNames.map(name => [name, values[name]]));
    },
    setFieldValue: async (fieldReferenceName: string, value: unknown) => {
        form().workItem.fields[fieldReferenceName] = value;
        return true;
    },
    setFieldValues: async (values: { [fieldName: string]: unknown }) => {
        Object.assign(form().workItem.fields, values);
        return Object.fromEntries(Object.keys(values).map(name => [name, true]));
    },
    getAllowedFieldValues: async (fieldReferenceName: string) => [...(allowedValues[fieldReferenceName] ?? [])],
    isDirty: async () => dirtyFieldNames().length > 0 || relationsChanged(),
    isNew: async () => form().isNew,
    isValid: async () => form().error === undefined,
    setError: async (errorMessage: string) => {
        form().error = errorMessage;
    },
    clearError: async () => {
        form().error = undefined;
    },
    save: async () => commit(),
    refresh: async () => revert(),
    reset: async () => revert(),
    getInvalidFields: async () => [],
    getDirtyFields: async (_includeSystemChanges?: boolean) => dirtyFieldNames().map(fieldOf),
    addWorkItemRelations: async (workItemRelations: WorkItemRelation[]) => {
        form().workItem.relations.push(...workItemRelations);
    },
    removeWorkItemRelations: async (workItemRelations: WorkItemRelation[]) => {
        const current = form().workItem;
        current.relations = current.relations.filter(
            existing => !workItemRelations.some(relation => sameRelation(relation)(existing))
        );
    },
    getWorkItemRelations: async () => [...form().workItem.relations],
    getWorkItemResourceUrl: async (workItemId: number) =>
        workItems.find(workItem => workItem.id === workItemId)?.url ??
        `https://dev.azure.com/mock/_apis/wit/workItems/${workItemId}`,
    getWorkItemRelationTypes: async () => relationTypes,
    hasActiveWorkItem: async () => true,
    beginSaveWorkItem: async (successCallback: () => void, errorCallback: () => void) => {
        if (form().error === undefined) {
            commit();
            successCallback();
        } else {
            errorCallback();
        }
    }
};

export const MockWorkItemFormNavigationService: IWorkItemFormNavigationService = {
    openWorkItem: async (workItemId: number, _openInNewTab?: boolean) =>
        copy(load(workItems.find(workItem => workItem.id === workItemId) ?? makeWorkItem(workItemId), false)),
    openNewWorkItem: async (workItemTypeName: string, initialValues?: { [fieldName: string]: unknown }) => {
        const created = makeWorkItem();
        return copy(
            load(
                {
                    ...created,
                    rev: 0,
                    fields: {
                        ...created.fields,
                        "System.State": "New",
                        "System.WorkItemType": workItemTypeName,
                        ...initialValues
                    }
                },
                true
            )
        );
    }
};
