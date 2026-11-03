/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterEach, describe, expect, it, spyOn} from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {ConfigDefaults, CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {toPosixPath} from "../../../../../shared";
import {FormatContext} from "../../../FormatContext";
import {IndexGenerationRule} from "../IndexGenerationRule";

describe("IndexGenerationRule", () => {
    let tempDir: string;
    afterEach(() => {
        if (tempDir) {
            fs.rmSync(tempDir, {recursive: true, force: true});
        }
    });

    function makeRule(indexGeneration: CoreConfig["indexGeneration"]): IndexGenerationRule {
        const config: CoreConfig = {
            ...ConfigDefaults.getDefaultConfig(),
            codeStyle: {enabled: false},
            imports: {enabled: false},
            sorting: {enabled: false},
            spacing: {enabled: false},
            packageJson: {enabled: false},
            tsConfig: {enabled: false},
            indexGeneration,
        };

        const container = new Container();
        container.register("CoreConfig", config);

        return new IndexGenerationRule(container, config);
    }

    function makeProject(): string {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "index-generation-"));
        fs.writeFileSync(path.join(tempDir, "package.json"), "{}");

        return tempDir;
    }

    function write(relativePath: string, content = "export const value = 1;\n"): string {
        const filePath = path.join(tempDir, relativePath);
        fs.mkdirSync(path.dirname(filePath), {recursive: true});
        fs.writeFileSync(filePath, content);

        return filePath;
    }

    it("generates recursive indexes, includes TSX, excludes tests, and updates the main index", () => {
        makeProject();
        write("src/z.ts");
        write("src/a.tsx", "export const component = true;\n");
        write("src/types.d.ts", "export type Value = string;\n");
        write("src/ignored.test.ts");
        write("src/__tests__/fixture.ts");
        write("src/nested/b.ts");
        write("src/nested/component.tsx", "export const component = true;\n");

        makeRule({
            enabled: true,
            directories: ["src"],
            options: {fileExtension: ".tsx", indexFileName: "index.ts", recursive: true},
            updateMainIndex: true,
        }).generate(tempDir);

        expect(fs.readFileSync(path.join(tempDir, "src", "nested", "index.ts"), "utf8")).toContain(
            'export * from "./b";'
        );

        expect(fs.readFileSync(path.join(tempDir, "src", "nested", "index.ts"), "utf8")).toContain(
            'export * from "./component";'
        );

        expect(fs.readFileSync(path.join(tempDir, "src", "index.ts"), "utf8")).toBe(
            "// Auto-generated exports - do not edit manually\n"
                + "// Run tsfmt to regenerate\n\n"
                + "export * from \"./nested\";\n"
                + "export * from \"./types.d\";\n"
        );

        expect(fs.readFileSync(path.join(tempDir, "src", "index.ts"), "utf8")).not.toContain("ignored");
    });

    it("generates only the requested directory when recursion is disabled", () => {
        makeProject();
        write("src/root.ts");
        write("src/nested/child.ts");

        makeRule({
            enabled: true,
            directories: ["src"],
            options: {recursive: false},
            updateMainIndex: false,
        }).generate(tempDir);

        expect(fs.existsSync(path.join(tempDir, "src", "index.ts"))).toBe(true);
        expect(fs.existsSync(path.join(tempDir, "src", "nested", "index.ts"))).toBe(false);
    });

    it("skips configured directories and leaves empty directories without an index", () => {
        makeProject();
        write("src/keep.ts");
        fs.mkdirSync(path.join(tempDir, "src", "skip"), {recursive: true});
        write("src/skip/hidden.ts");
        fs.mkdirSync(path.join(tempDir, "src", "empty"), {recursive: true});

        makeRule({
            enabled: true,
            directories: ["src"],
            skipDirectories: ["src/skip"],
            options: {recursive: true},
            updateMainIndex: false,
        }).generate(tempDir);

        expect(fs.readFileSync(path.join(tempDir, "src", "index.ts"), "utf8")).toContain('export * from "./keep";');
        expect(fs.existsSync(path.join(tempDir, "src", "skip", "index.ts"))).toBe(false);
        expect(fs.existsSync(path.join(tempDir, "src", "empty", "index.ts"))).toBe(false);
    });

    it("replaces an existing generated index and supports dry-run and missing directories", () => {
        makeProject();
        write("src/a.ts");

        const indexPath = write("src/index.ts", "old content\n");
        const rule = makeRule({
            enabled: true,
            directories: ["src", "missing"],
            options: {recursive: true},
            updateMainIndex: false,
        });

        rule.generate(tempDir, true);
        expect(fs.readFileSync(indexPath, "utf8")).toBe("old content\n");
        rule.generate(tempDir);
        expect(fs.readFileSync(indexPath, "utf8")).toContain('export * from "./a";');
    });

    it("catches a filesystem error, warns, and returns successfully for a file directory", () => {
        makeProject();

        const target = write("src/existing.ts");
        const warningSpy = spyOn(console, "warn").mockImplementation(() => undefined);

        expect(() => makeRule({
            enabled: true,
            directories: ["src/existing.ts"],
            options: {recursive: true},
            updateMainIndex: false,
        }).generate(tempDir)).not.toThrow();

        expect(warningSpy).toHaveBeenCalledWith(
            expect.stringContaining(`Warning: Failed to process directory ${toPosixPath(target)}`)
        );

        expect(fs.readFileSync(target, "utf8")).toBe("export const value = 1;\n");
        warningSpy.mockRestore();
    });

    it("returns without generating indexes when the rule is disabled", () => {
        makeProject();
        write("src/a.ts");
        makeRule({enabled: false, directories: ["src"]}).generate(tempDir);
        expect(fs.existsSync(path.join(tempDir, "src", "index.ts"))).toBe(false);
    });

    it("handles project-root lookup failures and the filesystem root", () => {
        makeProject();

        const target = path.join(tempDir, "source.ts");
        const existsSpy = spyOn(fs, "existsSync").mockImplementation(candidate => candidate === target);
        const statSpy = spyOn(fs, "statSync").mockImplementation(() => {
            throw new Error("stat failed");
        });

        expect(() => (makeRule({enabled: true}) as any).findProjectRoot(target)).not.toThrow();
        statSpy.mockRestore();
        existsSpy.mockRestore();

        const root = path.parse(tempDir).root;
        const rootExistsSpy = spyOn(fs, "existsSync").mockImplementation(
            candidate => candidate === path.join(root, "package.json")
        );

        expect((makeRule({enabled: true}) as any).findProjectRoot(root)).toBe(root);
        rootExistsSpy.mockRestore();
    });

    it("warns and returns for single-directory, module-discovery, and main-index write errors", () => {
        makeProject();

        const target = write("src/file.ts");
        const rule = makeRule({enabled: true});
        const warningSpy = spyOn(console, "warn").mockImplementation(() => undefined);

        expect(() => (rule as any).generateSingleDirectoryIndex(target, new Set(), {
            fileExtension: ".ts", indexFileName: "index.ts", recursive: true,
        })).not.toThrow();

        expect((rule as any).discoverExportableModules(target)).toEqual([]);
        expect(() => (rule as any).updateMainIndex(path.join(tempDir, "src"), [])).not.toThrow();
        expect(warningSpy).toHaveBeenCalled();
        warningSpy.mockRestore();
    });

    it("handles missing projects, skipped roots, invalid configuration, and context application", () => {
        const missingRoot = fs.mkdtempSync(path.join(os.tmpdir(), "index-no-package-"));
        try {
            const missingRule = makeRule({enabled: true, directories: ["src"]});
            expect(() => missingRule.generate(missingRoot)).not.toThrow();
        } finally {
            fs.rmSync(missingRoot, {recursive: true, force: true});
        }

        makeProject();
        write("skip/file.ts");

        const warningSpy = spyOn(console, "warn").mockImplementation(() => undefined);
        const skippedDirectory = path.join(tempDir, "skip");
        fs.rmSync(path.join(skippedDirectory, "index.ts"), {force: true});

        const skipped = makeRule({enabled: true, directories: ["skip"], skipDirectories: ["skip"]});
        skipped.generate(tempDir);
        expect(fs.existsSync(path.join(skippedDirectory, "index.ts"))).toBe(false);

        const invalid = makeRule({enabled: true, directories: 1 as unknown as string[]});
        expect(() => invalid.generate(tempDir)).not.toThrow();
        expect(warningSpy).toHaveBeenCalled();
        warningSpy.mockRestore();

        const context = new FormatContext("const value = 1;", path.join(tempDir, "src", "file.ts"));
        expect(() => skipped.applyToContext(context)).not.toThrow();
    });
});
