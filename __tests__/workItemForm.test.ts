import { IdentityRef } from "azure-devops-extension-api/WebApi";
import {
    IWorkItemFormNavigationService,
    IWorkItemFormService,
    WorkItemRelation,
    WorkItemTrackingServiceIds
} from "azure-devops-extension-api/WorkItemTracking";
import {
    MockWorkItemFormNavigationService,
    MockWorkItemFormService,
    getFormWorkItem,
    getService,
    resetWorkItemForm,
    setFormWorkItem
} from "../azure-devops-extension-api";
import {
    fields,
    makeWorkItem,
    relationTypes,
    states,
    types,
    workItems
} from "../azure-devops-extension-api/workItemTracking/Data";
import * as SDK from "../azure-devops-extension-sdk";

const relation = (url: string, rel = "System.LinkTypes.Related"): WorkItemRelation => ({ rel, url, attributes: {} });

describe("work item form service mock", () => {
    const form = getService<IWorkItemFormService>(WorkItemTrackingServiceIds.WorkItemFormService);

    afterEach(() => resetWorkItemForm());

    it("is registered for the work item form service id", async () => {
        expect(form).toBe(MockWorkItemFormService);
        expect(WorkItemTrackingServiceIds.WorkItemFormService).toBe("ms.vss-work-web.work-item-form");
        await expect(
            SDK.getService<IWorkItemFormService>(WorkItemTrackingServiceIds.WorkItemFormService)
        ).resolves.toBe(form);
    });

    it("holds the first seeded work item", async () => {
        await expect(form.getId()).resolves.toBe(workItems[0].id);
        await expect(form.getRevision()).resolves.toBe(workItems[0].rev);
        await expect(form.getFieldValue("System.Title")).resolves.toBe(workItems[0].fields["System.Title"]);
        await expect(form.hasActiveWorkItem()).resolves.toBe(true);
        await expect(form.isNew()).resolves.toBe(false);
        await expect(form.isDirty()).resolves.toBe(false);
        await expect(form.isValid()).resolves.toBe(true);
    });

    it("returns the seeded fields and relation types", async () => {
        await expect(form.getFields()).resolves.toBe(fields);
        await expect(form.getWorkItemRelationTypes()).resolves.toBe(relationTypes);
        await expect(form.getInvalidFields()).resolves.toEqual([]);
    });

    it("reads several field values and an identity field value", async () => {
        const values = await form.getFieldValues(["System.Title", "System.State", "Custom.Missing"]);
        expect(values).toEqual({
            "System.Title": workItems[0].fields["System.Title"],
            "System.State": workItems[0].fields["System.State"],
            "Custom.Missing": undefined
        });
        const assignee: IdentityRef = await form.getIdentityFieldValue("System.AssignedTo");
        expect(assignee.displayName).toBe(workItems[0].fields["System.AssignedTo"].displayName);
    });

    it("changes a field value and reports the form as dirty", async () => {
        await expect(form.setFieldValue("System.Title", "New title")).resolves.toBe(true);
        await expect(form.getFieldValue("System.Title")).resolves.toBe("New title");
        await expect(form.isDirty()).resolves.toBe(true);
        const dirty = await form.getDirtyFields();
        expect(dirty.map(field => field.referenceName)).toEqual(["System.Title"]);
        expect(dirty[0]).toBe(fields.find(field => field.referenceName === "System.Title"));
        expect(workItems[0].fields["System.Title"]).not.toBe("New title");
    });

    it("returns the original value when a caller asks for it", async () => {
        const original = workItems[0].fields["System.Title"];
        await form.setFieldValue("System.Title", "New title");
        await expect(form.getFieldValue("System.Title", true)).resolves.toBe(original);
        await expect(form.getFieldValue("System.Title", false)).resolves.toBe("New title");
        await expect(form.getFieldValue("System.Title", { returnOriginalValue: true })).resolves.toBe(original);
        await expect(form.getFieldValue("System.Title", { returnOriginalValue: false })).resolves.toBe("New title");
        await expect(form.getFieldValues(["System.Title"], true)).resolves.toEqual({ "System.Title": original });
        await expect(form.getFieldValues(["System.Title"], { returnOriginalValue: true })).resolves.toEqual({
            "System.Title": original
        });
        await form.setFieldValue("System.AssignedTo", { displayName: "Ada Lovelace" });
        const before: IdentityRef = await form.getIdentityFieldValue("System.AssignedTo", {
            returnOriginalValue: true
        });
        expect(before.displayName).toBe(workItems[0].fields["System.AssignedTo"].displayName);
    });

    it("changes several field values and reports each one", async () => {
        await expect(
            form.setFieldValues({ "System.State": "Closed", "Custom.Effort": 5, "System.Title": "Done" })
        ).resolves.toEqual({ "System.State": true, "Custom.Effort": true, "System.Title": true });
        const dirty = await form.getDirtyFields(true);
        expect(dirty.map(field => field.referenceName).sort()).toEqual([
            "Custom.Effort",
            "System.State",
            "System.Title"
        ]);
        expect(dirty.find(field => field.referenceName === "Custom.Effort")?.name).toBe("Effort");
    });

    it("is not dirty when a field gets the value it has", async () => {
        await form.setFieldValue("System.Title", workItems[0].fields["System.Title"]);
        await expect(form.isDirty()).resolves.toBe(false);
        await expect(form.getDirtyFields()).resolves.toEqual([]);
    });

    it("saves the changes, clears the dirty state and raises the revision", async () => {
        await form.setFieldValue("System.Title", "Saved title");
        await expect(form.save()).resolves.toBeUndefined();
        await expect(form.isDirty()).resolves.toBe(false);
        await expect(form.getRevision()).resolves.toBe(workItems[0].rev + 1);
        await expect(form.getFieldValue("System.Title", true)).resolves.toBe("Saved title");
    });

    it.each(["reset", "refresh"] as const)("drops the changes on %s", async method => {
        await form.setFieldValue("System.Title", "Dropped");
        await form.addWorkItemRelations([relation("https://example.com/1")]);
        await form.setError("Bad");
        await expect(form[method]()).resolves.toBeUndefined();
        await expect(form.isDirty()).resolves.toBe(false);
        await expect(form.isValid()).resolves.toBe(true);
        await expect(form.getFieldValue("System.Title")).resolves.toBe(workItems[0].fields["System.Title"]);
        await expect(form.getWorkItemRelations()).resolves.toEqual([]);
        await expect(form.getRevision()).resolves.toBe(workItems[0].rev);
    });

    it("is invalid while an error is set and rejects a save", async () => {
        await form.setError("Title is required");
        await expect(form.isValid()).resolves.toBe(false);
        await expect(form.save()).rejects.toThrow("Title is required");
        await form.clearError();
        await expect(form.isValid()).resolves.toBe(true);
        await expect(form.save()).resolves.toBeUndefined();
    });

    it("calls the success callback of beginSaveWorkItem after a save", async () => {
        const success = jest.fn();
        const failure = jest.fn();
        await form.setFieldValue("System.Title", "Saved title");
        await form.beginSaveWorkItem(success, failure);
        expect(success).toHaveBeenCalledTimes(1);
        expect(failure).not.toHaveBeenCalled();
        await expect(form.isDirty()).resolves.toBe(false);
    });

    it("calls the error callback of beginSaveWorkItem when the form is invalid", async () => {
        const success = jest.fn();
        const failure = jest.fn();
        await form.setFieldValue("System.Title", "Not saved");
        await form.setError("Bad");
        await form.beginSaveWorkItem(success, failure);
        expect(failure).toHaveBeenCalledTimes(1);
        expect(success).not.toHaveBeenCalled();
        await expect(form.isDirty()).resolves.toBe(true);
    });

    it("adds and removes relations and reports the form as dirty", async () => {
        const first = relation("https://example.com/1");
        const second = relation("https://example.com/2", "System.LinkTypes.Hierarchy-Forward");
        await form.addWorkItemRelations([first, second]);
        await expect(form.getWorkItemRelations()).resolves.toEqual([first, second]);
        await expect(form.isDirty()).resolves.toBe(true);
        await form.removeWorkItemRelations([relation("https://example.com/1"), relation("https://example.com/2")]);
        await expect(form.getWorkItemRelations()).resolves.toEqual([second]);
        await form.save();
        await expect(form.isDirty()).resolves.toBe(false);
        await form.removeWorkItemRelations([second]);
        await form.addWorkItemRelations([first]);
        await expect(form.isDirty()).resolves.toBe(true);
        await form.reset();
        await form.removeWorkItemRelations([second]);
        await expect(form.isDirty()).resolves.toBe(true);
    });

    it("returns the allowed values of the state and the type fields", async () => {
        await expect(form.getAllowedFieldValues("System.State")).resolves.toEqual(states);
        await expect(form.getAllowedFieldValues("System.WorkItemType")).resolves.toEqual(types);
        await expect(form.getAllowedFieldValues("System.Title")).resolves.toEqual([]);
        (await form.getAllowedFieldValues("System.State")).pop();
        await expect(form.getAllowedFieldValues("System.State")).resolves.toEqual(states);
    });

    it("returns the url of a seeded work item and builds one for an unknown id", async () => {
        await expect(form.getWorkItemResourceUrl(workItems[1].id)).resolves.toBe(workItems[1].url);
        await expect(form.getWorkItemResourceUrl(424_242)).resolves.toBe(
            "https://dev.azure.com/mock/_apis/wit/workItems/424242"
        );
    });

    it("lets a test set the work item of the form and read it back", async () => {
        const custom = { ...makeWorkItem(77), relations: undefined as unknown as WorkItemRelation[] };
        setFormWorkItem(custom);
        await expect(form.getId()).resolves.toBe(77);
        await expect(form.isNew()).resolves.toBe(false);
        await expect(form.getWorkItemRelations()).resolves.toEqual([]);
        await form.setFieldValue("System.Title", "Changed");
        expect(getFormWorkItem().fields["System.Title"]).toBe("Changed");
        expect(custom.fields["System.Title"]).not.toBe("Changed");
        getFormWorkItem().fields["System.Title"] = "Leak";
        await expect(form.getFieldValue("System.Title")).resolves.toBe("Changed");
        setFormWorkItem(makeWorkItem(78), true);
        await expect(form.isNew()).resolves.toBe(true);
    });

    it("goes back to the first seeded work item on a reset of the mock", async () => {
        setFormWorkItem(makeWorkItem(77));
        resetWorkItemForm();
        await expect(form.getId()).resolves.toBe(workItems[0].id);
    });
});

describe("work item form navigation service mock", () => {
    const navigation = getService<IWorkItemFormNavigationService>(
        WorkItemTrackingServiceIds.WorkItemFormNavigationService
    );
    const form = getService<IWorkItemFormService>(WorkItemTrackingServiceIds.WorkItemFormService);

    afterEach(() => resetWorkItemForm());

    it("is registered for the navigation service id", () => {
        expect(navigation).toBe(MockWorkItemFormNavigationService);
        expect(WorkItemTrackingServiceIds.WorkItemFormNavigationService).toBe(
            "ms.vss-work-web.work-item-form-navigation-service"
        );
    });

    it("opens a seeded work item and makes it the work item of the form", async () => {
        const opened = await navigation.openWorkItem(workItems[2].id, true);
        expect(opened).toEqual(workItems[2]);
        expect(opened).not.toBe(workItems[2]);
        await expect(form.getId()).resolves.toBe(workItems[2].id);
        await expect(form.isNew()).resolves.toBe(false);
    });

    it("opens a generated work item for an unknown id", async () => {
        const opened = await navigation.openWorkItem(909_090);
        expect(opened.id).toBe(909_090);
        await expect(form.getId()).resolves.toBe(909_090);
    });

    it("opens a new work item of a type with initial values", async () => {
        const opened = await navigation.openNewWorkItem("Bug", { "System.Title": "Crash on save" });
        expect(opened.rev).toBe(0);
        expect(opened.fields["System.WorkItemType"]).toBe("Bug");
        expect(opened.fields["System.State"]).toBe("New");
        expect(opened.fields["System.Title"]).toBe("Crash on save");
        await expect(form.isNew()).resolves.toBe(true);
        await expect(form.getFieldValue("System.Title")).resolves.toBe("Crash on save");
        await form.save();
        await expect(form.isNew()).resolves.toBe(false);
        await expect(form.getRevision()).resolves.toBe(1);
    });

    it("opens a new work item without initial values", async () => {
        const opened = await navigation.openNewWorkItem("Task");
        expect(opened.fields["System.WorkItemType"]).toBe("Task");
        expect(opened.fields["System.Title"]).toEqual(expect.any(String));
    });
});
