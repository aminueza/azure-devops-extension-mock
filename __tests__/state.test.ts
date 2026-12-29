import { everyOwn, forget, keep, own, remember, stateful } from "../azure-devops-extension-api/common/state";
import * as api from "../azure-devops-extension-api";

describe("stateful mode", () => {
    afterEach(() => stateful.disable());

    it("is off by default and leaves lists alone", () => {
        const list = [{ id: 1 }];
        expect(stateful.isEnabled()).toBe(false);
        const item = { id: 2 };
        expect(remember(list, item)).toBe(item);
        forget(list, existing => existing.id === 1);
        expect(list).toEqual([{ id: 1 }]);
    });

    it("adds, replaces and removes items once enabled", () => {
        const list = [{ id: 1, name: "one" }];
        stateful.enable();
        expect(stateful.isEnabled()).toBe(true);
        remember(list, { id: 2, name: "two" });
        expect(list.map(item => item.id)).toEqual([1, 2]);
        remember(list, { id: 1, name: "uno" }, existing => existing.id === 1);
        expect(list).toEqual([
            { id: 1, name: "uno" },
            { id: 2, name: "two" }
        ]);
        remember(list, { id: 3, name: "three" }, existing => existing.id === 3);
        expect(list.length).toBe(3);
        forget(list, existing => existing.id === 2 || existing.id === 3);
        expect(list).toEqual([{ id: 1, name: "uno" }]);
    });

    it("restores every touched list on reset and keeps the same array", () => {
        const first = [{ id: 1 }];
        const second = Object.assign([{ id: 5 }], { continuationToken: "token" });
        stateful.enable();
        remember(first, { id: 2 });
        remember(first, { id: 3 });
        forget(second, existing => existing.id === 5);
        expect(first.length).toBe(3);
        expect(second.length).toBe(0);
        stateful.reset();
        expect(first).toEqual([{ id: 1 }]);
        expect(second.map(item => item.id)).toEqual([5]);
        expect(second.continuationToken).toBe("token");
        expect(stateful.isEnabled()).toBe(true);
        remember(first, { id: 9 });
        expect(first.length).toBe(2);
    });

    it("restores the lists and turns off on disable", () => {
        const list = [{ id: 1 }];
        stateful.enable();
        remember(list, { id: 2 });
        stateful.disable();
        expect(list).toEqual([{ id: 1 }]);
        expect(stateful.isEnabled()).toBe(false);
        remember(list, { id: 3 });
        expect(list).toEqual([{ id: 1 }]);
    });

    it("keeps no value of its own while the mode is off", () => {
        const seed = [1];
        const value = [2];
        expect(keep(seed, value, "a")).toBe(value);
        expect(own(seed, "a")).toBe(seed);
        expect(everyOwn(seed)).toEqual([seed]);
    });

    it("keeps one value for each key of a seed once enabled", () => {
        const seed = { name: "seed" };
        const first = { name: "first" };
        const second = { name: "second" };
        stateful.enable();
        expect(own(seed)).toBe(seed);
        expect(own(seed, 7)).toBe(seed);
        expect(everyOwn(seed)).toEqual([seed]);
        expect(keep(seed, first)).toBe(first);
        expect(keep(seed, second, 7)).toBe(second);
        expect(own(seed)).toBe(first);
        expect(own(seed, 7)).toBe(second);
        expect(own(seed, 8)).toBe(seed);
        expect(everyOwn(seed)).toEqual([seed, first, second]);
        keep(seed, seed, 7);
        expect(own(seed, 7)).toBe(seed);
    });

    it("drops the kept values on reset and on disable", () => {
        const seed = [1];
        const list = [2];
        stateful.enable();
        keep(seed, list, "a");
        remember(list, 3);
        expect(own(seed, "a")).toEqual([2, 3]);
        stateful.reset();
        expect(own(seed, "a")).toBe(seed);
        expect(everyOwn(seed)).toEqual([seed]);
        keep(seed, list, "a");
        stateful.disable();
        expect(own(seed, "a")).toBe(seed);
        stateful.enable();
        expect(own(seed, "a")).toBe(seed);
    });

    it("is exported from the package root", () => {
        expect(api.stateful).toBe(stateful);
    });
});
