/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterEach, describe, expect, it, spyOn} from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {sortPackageJsonObject} from "../packageJsonSorter";
import {sortPackageFile, sortPackageJson} from "../sortPackage";
import {sortTsConfigFile} from "../sortTSConfig";

describe("file sorters", () => {
    let tempDir: string;
    afterEach(() => {
        if (tempDir) {
            fs.rmSync(tempDir, {recursive: true, force: true});
        }
    });

    it("sorts package.json with configured indentation and writes a final newline", () => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sort-files-"));

        const packagePath = path.join(tempDir, "package.json");
        fs.writeFileSync(packagePath, '{"version":"1.0.0","name":"demo"}');

        const sorted = sortPackageFile(packagePath, {indentation: 2});

        expect(sorted.name).toBe("demo");

        expect(fs.readFileSync(packagePath, "utf8")).toBe(`{
  "name": "demo",
  "version": "1.0.0"
}
`);
    });

    it("sorts tsconfig recursively with configured indentation", () => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sort-tsconfig-"));

        const configPath = path.join(tempDir, "tsconfig.json");
        fs.writeFileSync(configPath, '{"include":["src"],"compilerOptions":{"target":"ES2020","baseUrl":"."}}');
        sortTsConfigFile(configPath, {indentation: 2});

        expect(fs.readFileSync(configPath, "utf8")).toBe(`{
  "compilerOptions": {
    "baseUrl": ".",
    "target": "ES2020"
  },
  "include": [
    "src"
  ]
}
`);
    });

    it("sorts package exports through the file-level package sorter", () => {
        const sorted = sortPackageJson({
            exports: {
                default: "./index.js",
                ".": {default: "./index.js", import: "./index.mjs"},
            },
        });

        expect(Object.keys(sorted.exports)).toEqual([".", "default"]);
        expect(Object.keys(sorted.exports["."])).toEqual(["import", "default"]);
    });

    it("does not write package.json or tsconfig.json in dry-run mode", () => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sort-dry-run-"));

        const packagePath = path.join(tempDir, "package.json");
        const configPath = path.join(tempDir, "tsconfig.json");

        fs.writeFileSync(packagePath, '{"version":"1.0.0","name":"demo"}');
        fs.writeFileSync(configPath, '{"include":["src"],"compilerOptions":{"target":"ES2020","baseUrl":"."}}');

        const packageBefore = fs.readFileSync(packagePath);
        const configBefore = fs.readFileSync(configPath);

        sortPackageFile(packagePath, {dryRun: true});
        sortTsConfigFile(configPath, {dryRun: true});
        expect(fs.readFileSync(packagePath).equals(packageBefore)).toBe(true);
        expect(fs.readFileSync(configPath).equals(configBefore)).toBe(true);
    });

    it("reports and rethrows invalid package JSON", () => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sort-invalid-package-"));

        const packagePath = path.join(tempDir, "package.json");
        fs.writeFileSync(packagePath, "{invalid");

        const consoleSpy = spyOn(console, "error").mockImplementation(() => undefined);

        expect(() => sortPackageFile(packagePath)).toThrow();
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Error processing"), expect.anything());
        consoleSpy.mockRestore();
    });

    it("reports and rethrows invalid tsconfig JSON", () => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sort-invalid-tsconfig-"));

        const configPath = path.join(tempDir, "tsconfig.json");
        fs.writeFileSync(configPath, "{invalid");

        const consoleSpy = spyOn(console, "error").mockImplementation(() => undefined);

        expect(() => sortTsConfigFile(configPath)).toThrow();
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Error processing"), expect.anything());
        consoleSpy.mockRestore();
    });

    it("reports and rethrows filesystem write errors", () => {
        const packagePath = path.join(os.tmpdir(), "tsfmt-missing-sort-parent", "package.json");
        const consoleSpy = spyOn(console, "error").mockImplementation(() => undefined);

        expect(() => sortPackageFile(packagePath)).toThrow();
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Error processing"), expect.anything());
        consoleSpy.mockRestore();
    });

    it("reports and rethrows tsconfig filesystem write errors", () => {
        const configPath = path.join(os.tmpdir(), "tsfmt-missing-sort-parent", "tsconfig.json");
        const consoleSpy = spyOn(console, "error").mockImplementation(() => undefined);

        expect(() => sortTsConfigFile(configPath)).toThrow();
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Error processing"), expect.anything());
        consoleSpy.mockRestore();
    });

    it("runs every recognized package-field sorter", () => {
        const input = {
            markdown: "markdown",
            preview: true,
            badges: [{href: "href", url: "url", description: "description"}],
            icon: "icon",
            publishConfig: {registry: "registry", access: "public"},
            preferGlobal: {z: 1, a: 2},
            cpu: ["x", "x"],
            os: ["win", "linux"],
            languageName: "JavaScript",
            volta: {node: "22", yarn: "1"},
            devEngines: {packageManager: {onFail: "warn", version: "1", name: "bun"}},
            engineStrict: {z: 1, a: 2},
            engines: {npm: ">=9", node: ">=22"},
            packageManager: "bun@1",
            flat: false,
            extensionDependencies: ["z", "a", "z"],
            extensionPack: ["z", "a", "z"],
            bundleDependencies: ["z", "a", "z"],
            bundledDependencies: ["z", "a", "z"],
            optionalDependencies: {z: "1", a: "1"},
            peerDependenciesMeta: {z: {optional: true}, a: {optional: false}},
            peerDependencies: {z: "1", a: "1"},
            dependenciesMeta: {"z@1": {unplugged: true}, "a@1": {unplugged: false}},
            devDependencies: {z: "1", a: "1"},
            dependencies: {z: "1", a: "1"},
            overrides: {z: "1", a: "1"},
            resolutions: {z: "1", a: "1"},
            oclif: {z: {b: 1, a: 2}, a: {d: 1, c: 2}},
            tap: {z: 1, a: 2},
            c8: {z: 1, a: 2},
            nyc: {z: 1, a: 2},
            mocha: {z: 1, a: 2},
            jestStare: {z: 1, a: 2},
            "jest-junit": {z: 1, a: 2},
            jest: {z: 1, a: 2},
            ava: {z: 1, a: 2},
            stylelint: {z: 1, a: 2},
            remarkConfig: {z: 1, a: 2},
            release: {z: 1, a: 2},
            npmpackagejsonlint: {z: 1, a: 2},
            npmPackageJsonLintConfig: {z: 1, a: 2},
            npmpkgjsonlint: {z: 1, a: 2},
            eslintIgnore: ["z", "a"],
            eslintConfig: {
                rules: {"z/rule": "error", "a/rule": "warn"},
                parserOptions: {z: 1, a: 2},
                overrides: [{rules: {z: 1}, files: ["*.ts"]}],
                globals: {z: "readonly", a: "readonly"},
                env: {z: true, a: true},
            },
            prettier: {overrides: [{options: {z: 1, a: 2}, files: ["*.ts"]}], z: 1, a: 2},
            xo: {z: 1, a: 2},
            browserslist: ["last 2 versions"],
            babel: {z: 1, a: 2},
            browserify: {z: 1, a: 2},
            nodemonConfig: {z: 1, a: 2},
            config: {z: 1, a: 2},
            commitlint: {z: 1, a: 2},
            nanoStaged: {z: "z", a: "a"},
            "lint-staged": {z: "z", a: "a"},
            preCommit: "pre-commit",
            simpleGitHooks: {"post-commit": "post", "pre-commit": "pre"},
            husky: {hooks: {"post-commit": "post", "pre-commit": "pre"}},
            activationEvents: ["z", "a", "z"],
            contributes: {z: 1, a: 2},
            l10n: {z: 1, a: 2},
            wireit: {
                z: {
                    service: {readyWhen: {z: 1, a: 2}},
                    env: {Z: {default: "z", external: true}, A: {default: "a", external: false}},
                    output: ["z"],
                    files: ["z"],
                    dependencies: [{cascade: true, script: "z"}],
                    command: "z",
                },
            },
            betterScripts: {"post-test": "post", test: "test", "pre-test": "pre", "test:unit": "unit"},
            scripts: {"post-test": "post", test: "test", "pre-test": "pre", "test:unit": "unit"},
            binary: {
                host: "host",
                package_name: "package",
                remote_path: "remote",
                module_path: "module",
                module_name: "name",
            },
            workspaces: ["packages/*"],
            files: ["z", "a", "z"],
            directories: {test: "test", lib: "lib", bin: "bin"},
            man: ["z"],
            bin: {z: "z", a: "a"},
            style: "style",
            typings: "typings",
            types: "types",
            "react-native": "react-native",
            browser: "browser",
            "jsnext:main": "jsnext",
            source: "source",
            module: "module",
            unpkg: "unpkg",
            jsdelivr: "jsdelivr",
            "umd:main": "umd",
            svelte: "svelte",
            main: "main",
            exports: {"./z": {default: "z", import: "import"}, "./a": "a", browser: "browser", default: "default"},
            imports: {"#z": "z", "#a": "a"},
            type: "module",
            sideEffects: false,
            publisher: "publisher",
            contributors: [{url: "url", email: "email", name: "name"}],
            maintainers: [{url: "url", email: "email", name: "name"}],
            author: {url: "url", email: "email", name: "name"},
            qna: "qna",
            license: "MIT",
            funding: {url: "url", type: "individual"},
            repository: {url: "url", type: "git"},
            bugs: {url: "url", email: "email"},
            homepage: "homepage",
            keywords: ["z", "a", "z"],
            categories: ["z", "a", "z"],
            description: "description",
            private: false,
            stableVersion: "1",
            version: "1",
            displayName: "display",
            name: "name",
            $schema: "schema",
        };

        const output = sortPackageJsonObject(input);

        expect(output).toBeDefined();
        expect(output.categories).toEqual(["z", "a"]);
        expect(output.keywords).toEqual(["z", "a"]);
        expect(output.files).toEqual(["z", "a"]);
        expect(Object.keys(output.dependencies)).toEqual(["a", "z"]);
        expect(Object.keys(output.devDependencies)).toEqual(["a", "z"]);
        expect(Object.keys(output.scripts)).toEqual(["post-test", "pre-test", "test", "test:unit"]);
        expect(Object.keys(output.exports)).toEqual(["./z", "./a", "browser", "default"]);
        expect(output).toHaveProperty("wireit");
        expect(output).toHaveProperty("eslintConfig");
        expect(output).toHaveProperty("prettier");
    });
});