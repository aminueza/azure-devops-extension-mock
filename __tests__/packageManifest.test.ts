import * as fs from "fs";
import * as path from "path";

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const lockfile = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
const renovate = JSON.parse(fs.readFileSync(path.join(root, "renovate.json"), "utf8"));
const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "node.js.yml"), "utf8");
const releaseWorkflow = fs.readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8");
const readme = fs.readFileSync(path.join(root, "readme.md"), "utf8");
const jestConfig = require("../jest.config.js") as { coverageThreshold: { global: Record<string, number> } };
const compat = require("../scripts/compat") as {
    PEERS: string[];
    TARGETS: string[];
    compareVersions(a: string, b: string): number;
    floorOf(range: string): string;
    peerVersions(target: string, peers?: Record<string, string>): Record<string, string>;
};

const compareVersions = (left: string, right: string): number => {
    const a = left.split(".").map(Number);
    const b = right.split(".").map(Number);
    for (let index = 0; index < 3; index += 1) {
        if (a[index] !== b[index]) {
            return a[index] - b[index];
        }
    }
    return 0;
};

const inRange = (version: string, from: string, to: string): boolean =>
    compareVersions(version, from) >= 0 && compareVersions(version, to) < 0;

const installedVersions = (name: string): string[] =>
    Object.entries(lockfile.packages as Record<string, { version?: string }>)
        .filter(([key]) => new RegExp(`(^|/)node_modules/${name}$`).test(key))
        .map(([, entry]) => entry.version ?? "");

const ADVISORIES: Array<[string, string, Array<[string, string]>, string]> = [
    [
        "minimatch",
        "GHSA-g3hv-75wg-m249 or GHSA-3924-r96c-gp9w affects",
        [
            ["7.0.0", "11.0.1"],
            ["11.0.6", "11.0.10"]
        ],
        "11.0.10"
    ],
    ["glob", "GHSA-3g3m-2fjr-6pw4 affects", [["9.0.0", "14.0.2"]], "14.0.2"]
];

const SHIPPED_SOURCE_DIRECTORIES = ["azure-devops-extension-api", "azure-devops-extension-sdk", "jest-helpers"];
const TEST_FRAMEWORK_IMPORT = /(?:require\(|from\s+|import\()\s*["'](?:jest|@jest\/[^"']+|vitest|mocha)["']/;

const sourceFiles = (directory: string): string[] =>
    fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return sourceFiles(entryPath);
        }
        return /\.(ts|js)$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [entryPath] : [];
    });

describe("package manifest", () => {
    it("has no runtime dependencies", () => {
        expect(manifest.dependencies ?? {}).toEqual({});
    });

    it("peers only on the azure devops packages it mocks", () => {
        expect(Object.keys(manifest.peerDependencies).sort()).toEqual([
            "azure-devops-extension-api",
            "azure-devops-extension-sdk"
        ]);
        expect(manifest.peerDependenciesMeta).toBeUndefined();
    });

    it("ships source that never imports a test framework", () => {
        const files = SHIPPED_SOURCE_DIRECTORIES.flatMap(directory => sourceFiles(path.join(root, directory)));
        expect(files.length).toBeGreaterThan(20);
        const offenders = files.filter(file => TEST_FRAMEWORK_IMPORT.test(fs.readFileSync(file, "utf8")));
        expect(offenders).toEqual([]);
    });

    it.each(ADVISORIES)("installs no %s release that %s", (name, _advisory, ranges, firstSafe) => {
        const installed = installedVersions(name);
        expect(installed.length).toBeGreaterThan(0);
        expect(installed.filter(version => ranges.some(([from, to]) => inRange(version, from, to)))).toEqual([]);
        expect(compareVersions(manifest.overrides[name].replace(/^\^/, ""), firstSafe)).toBeGreaterThanOrEqual(0);
    });

    it("compares versions and ranges the way the advisory checks need", () => {
        expect(compareVersions("11.0.10", "11.0.9")).toBeGreaterThan(0);
        expect(compareVersions("14.0.2", "14.0.2")).toBe(0);
        expect(compareVersions("9.9.9", "10.0.0")).toBeLessThan(0);
        expect(inRange("11.0.9", "11.0.6", "11.0.10")).toBe(true);
        expect(inRange("11.0.10", "11.0.6", "11.0.10")).toBe(false);
        expect(inRange("11.0.5", "11.0.6", "11.0.10")).toBe(false);
    });

    it("keeps sprintf-js out of the installed tree", () => {
        const installed = Object.keys(lockfile.packages);
        expect(installed.length).toBeGreaterThan(100);
        expect(installed.filter(name => /(^|\/)node_modules\/sprintf-js$/.test(name))).toEqual([]);
        expect(lockfile.packages["node_modules/js-yaml"].version).toMatch(/^4\./);
    });

    it("stops renovate from raising the js-yaml override to a new major", () => {
        expect(manifest.overrides["@istanbuljs/load-nyc-config"]["js-yaml"]).toMatch(/^\^4\./);
        expect(renovate.packageRules).toContainEqual({
            matchPackageNames: ["js-yaml"],
            matchUpdateTypes: ["major"],
            enabled: false
        });
    });

    it("declares the peer ranges the compat check covers", () => {
        expect(manifest.peerDependencies).toEqual({
            "azure-devops-extension-api": "^5.273.0",
            "azure-devops-extension-sdk": "^4.0.2 || ^5.0.0"
        });
        expect(compat.PEERS.sort()).toEqual(Object.keys(manifest.peerDependencies).sort());
    });

    it("resolves the oldest version of a peer range", () => {
        expect(compat.floorOf("^5.273.0")).toBe("5.273.0");
        expect(compat.floorOf("^5.0.0 || ^4.0.2")).toBe("4.0.2");
        expect(compat.floorOf(">=4.10.0 || ~4.9.1")).toBe("4.9.1");
        expect(compat.compareVersions("5.273.0", "5.273.0")).toBe(0);
        expect(compat.compareVersions("5.9.0", "5.10.0")).toBeLessThan(0);
        expect(compat.compareVersions("5.273.1", "5.273.0")).toBeGreaterThan(0);
    });

    it("picks the peer versions for each compat target", () => {
        expect(compat.peerVersions("floor")).toEqual({
            "azure-devops-extension-api": "5.273.0",
            "azure-devops-extension-sdk": "4.0.2"
        });
        expect(compat.peerVersions("latest")).toEqual({
            "azure-devops-extension-api": "latest",
            "azure-devops-extension-sdk": "latest"
        });
        expect(() => compat.peerVersions("newest")).toThrow("Unknown target");
    });

    it("runs the compat check in CI for every target", () => {
        expect(workflow).toContain(`target: [${compat.TARGETS.join(", ")}]`);
        expect(workflow).toContain("npm run compat -- ${{ matrix.target }}");
        expect(manifest.scripts.compat).toBe("node scripts/compat.js");
    });

    it("lints in CI", () => {
        expect(manifest.scripts.lint).toBe("eslint .");
        expect(workflow).toContain("- run: npm run lint");
    });

    it("checks formatting in CI", () => {
        expect(manifest.scripts["format:check"]).toBe("prettier --check .");
        expect(workflow).toContain("- run: npm run format:check");
    });

    it("requires full coverage", () => {
        expect(jestConfig.coverageThreshold.global).toEqual({
            statements: 100,
            branches: 100,
            functions: 100,
            lines: 100
        });
    });

    it("runs the example extension in CI with the configuration the readme documents", () => {
        const exampleConfig = fs.readFileSync(path.join(root, "examples", "consumer", "jest.config.js"), "utf8").trim();
        expect(readme).toContain(`\`\`\`js\n${exampleConfig}\n\`\`\``);
        expect(manifest.scripts.example).toBe("node scripts/example.js");
        expect(workflow).toContain("- run: npm run example");
    });

    it("runs every check before publishing and only publishes from main", () => {
        const steps = [
            "git merge-base --is-ancestor",
            "- run: npm run lint",
            "- run: npm run format:check",
            "- run: npm run build",
            "- run: npm test",
            "- run: npm run compat -- floor",
            "- run: npm run compat -- latest",
            "- run: npm run example",
            "- run: npm run audit:prod",
            "- run: npm publish --provenance --access public"
        ];
        const positions = steps.map(step => releaseWorkflow.indexOf(step));
        expect(positions.every(position => position >= 0)).toBe(true);
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
        expect(releaseWorkflow).toContain("fetch-depth: 0");
    });

    it("tests the oldest supported node version in CI", () => {
        const oldest = `${manifest.engines.node.match(/^>=(\d+)\./)[1]}.x`;
        const versions = workflow.match(/node-version: \[(.+)\]/)![1].split(", ");
        expect(versions[0]).toBe(oldest);
        expect(workflow).toContain(`- target: floor\n            node-version: ${oldest}`);
    });

    it("keeps renovate from automerging or rewriting the mocked peers", () => {
        const rules: Array<Record<string, unknown>> = renovate.packageRules;
        const devAutomerge = rules.findIndex(rule => JSON.stringify(rule.matchDepTypes) === '["devDependencies"]');
        const peerReview = rules.findIndex(
            rule =>
                JSON.stringify(rule.matchPackageNames) === '["azure-devops-extension-api","azure-devops-extension-sdk"]'
        );
        expect(devAutomerge).toBeGreaterThanOrEqual(0);
        expect(peerReview).toBeGreaterThan(devAutomerge);
        expect(rules[peerReview].automerge).toBe(false);
        expect(rules).toContainEqual({ matchDepTypes: ["peerDependencies"], enabled: false });
    });

    it("keeps type-escaping casts out of shipped source", () => {
        const escapes = / as (?:any|unknown)\b/g;
        const counts: Record<string, number> = {};
        for (const directory of SHIPPED_SOURCE_DIRECTORIES) {
            for (const file of sourceFiles(path.join(root, directory))) {
                const found = fs.readFileSync(file, "utf8").match(escapes);
                if (found) {
                    counts[path.relative(root, file)] = found.length;
                }
            }
        }
        expect(counts).toEqual({
            [path.join("azure-devops-extension-api", "common", "CommonServices.ts")]: 1,
            [path.join("azure-devops-extension-api", "common", "fixtures.ts")]: 1
        });
    });

    it("lints shipped source for explicit any and allows it in tests only", () => {
        const config = fs.readFileSync(path.join(root, "eslint.config.mjs"), "utf8");
        expect(config).toContain('"@typescript-eslint/no-explicit-any": "error"');
        const directives: Record<string, number> = {};
        for (const directory of SHIPPED_SOURCE_DIRECTORIES) {
            for (const file of sourceFiles(path.join(root, directory))) {
                const found = fs.readFileSync(file, "utf8").match(/eslint-disable/g);
                if (found) {
                    directives[path.relative(root, file)] = found.length;
                }
            }
        }
        expect(directives).toEqual({
            [path.join("azure-devops-extension-api", "factory.ts")]: 1,
            [path.join("azure-devops-extension-api", "index.ts")]: 2,
            [path.join("azure-devops-extension-sdk", "index.ts")]: 1
        });
    });

    it("detects a test framework import when one is present", () => {
        expect(TEST_FRAMEWORK_IMPORT.test('const { expect } = require("@jest/globals");')).toBe(true);
        expect(TEST_FRAMEWORK_IMPORT.test('import { vi } from "vitest";')).toBe(true);
        expect(TEST_FRAMEWORK_IMPORT.test('const crypto = require("crypto");')).toBe(false);
    });
});
