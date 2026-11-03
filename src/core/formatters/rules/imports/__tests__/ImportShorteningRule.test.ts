/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterAll, beforeAll, describe, expect, it} from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {Project} from "ts-morph";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {ImportShorteningRule} from "../ImportShorteningRule";

describe("ImportShorteningRule", () => {
    const root = path.join(os.tmpdir(), "tsfmt-shorten-fixture");
    const components = path.join(root, "packages/themes/gm/components");
    const consumerDir = path.join(components, "themekit/variants/section");
    const consumer = path.join(consumerDir, "FeatureGridLargeBlock.tsx");

    function write(rel: string, content: string): void {
        const full = path.join(root, rel);
        fs.mkdirSync(path.dirname(full), {recursive: true});
        fs.writeFileSync(full, content);
    }

    beforeAll(() => {
        fs.rmSync(root, {recursive: true, force: true});

        write("tsconfig.json", JSON.stringify({
            compilerOptions: {baseUrl: ".", paths: {"@gm/*": ["packages/themes/gm/*"]}},
        }));

        write("package.json", JSON.stringify({name: "fixture"}));
        write("packages/themes/gm/components/themekit/shared/CardBlockRenderer.tsx",
            "export function CardBlockRenderer(): null {\n    return null;\n}\n");
        write("packages/themes/gm/components/themekit/shared/Private.tsx",
            "export function Private(): null {\n    return null;\n}\n");
        write("packages/themes/gm/components/themekit/index.ts",
            "export * from \"./shared/CardBlockRenderer\";\n");
        write("packages/themes/gm/components/index.ts", "export * from \"./themekit\";\n");
        write("packages/themes/gm/components/themekit/variants/section/Local.tsx",
            "export function CardBlockRenderer(): string {\n    return \"x\";\n}\n");
    });

    afterAll(() => {
        fs.rmSync(root, {recursive: true, force: true});
    });

    function run(source: string): string {
        const config = {imports: {enabled: true, shortenPaths: true}} as CoreConfig;
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ImportShorteningRule(container);
        const context = new FormatContext(source, consumer);
        rule.applyToContext(context);

        return context.getText();
    }

    it("rewrites a deep relative import to the shortest alias whose barrel re-exports it", () => {
        const input = "import {CardBlockRenderer} from \"../../shared/CardBlockRenderer\";\n";
        expect(run(input)).toBe("import {CardBlockRenderer} from \"@gm/components\";\n");
    });

    it("is idempotent once shortened", () => {
        const shortened = "import {CardBlockRenderer} from \"@gm/components\";\n";
        expect(run(shortened)).toBe(shortened);
    });

    it("leaves a symbol the barrel does not re-export as a relative import", () => {
        const input = "import {Private} from \"../../shared/Private\";\n";
        expect(run(input)).toBe(input);
    });

    it("does not rewrite a same-named symbol that resolves to a different module", () => {
        const input = "import {CardBlockRenderer} from \"./Local\";\n";
        expect(run(input)).toBe(input);
    });

    it("does not touch a default import", () => {
        const input = "import CardBlockRenderer from \"../../shared/CardBlockRenderer\";\n";
        expect(run(input)).toBe(input);
    });

    it("does nothing when shortenPaths is disabled", () => {
        const config = {imports: {enabled: true, shortenPaths: false}} as CoreConfig;
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ImportShorteningRule(container);
        const input = "import {CardBlockRenderer} from \"../../shared/CardBlockRenderer\";\n";
        const context = new FormatContext(input, consumer);
        rule.applyToContext(context);
        expect(context.getText()).toBe(input);
    });

    it("follows tsconfig extends when resolving aliases", () => {
        const original = fs.readFileSync(path.join(root, "tsconfig.json"));

        write("base-tsconfig.json", JSON.stringify({
            compilerOptions: {baseUrl: ".", paths: {"@gm/*": ["packages/themes/gm/*"]}},
        }));

        write("tsconfig.json", JSON.stringify({extends: "./base-tsconfig.json"}));
        try {
            expect(run("import {CardBlockRenderer} from \"../../shared/CardBlockRenderer\";\n"))
                .toBe("import {CardBlockRenderer} from \"@gm/components\";\n");
        } finally {
            fs.writeFileSync(path.join(root, "tsconfig.json"), original);
        }
    });

    it("does nothing when no tsconfig is present", () => {
        const tsconfigPath = path.join(root, "tsconfig.json");
        const original = fs.readFileSync(tsconfigPath);

        fs.rmSync(tsconfigPath);
        try {
            const input = "import {CardBlockRenderer} from \"../../shared/CardBlockRenderer\";\n";
            expect(run(input)).toBe(input);
        } finally {
            fs.writeFileSync(tsconfigPath, original);
        }
    });

    it("does nothing for an invalid tsconfig", () => {
        const tsconfigPath = path.join(root, "tsconfig.json");
        const original = fs.readFileSync(tsconfigPath);

        fs.writeFileSync(tsconfigPath, "{invalid");
        try {
            const input = "import {CardBlockRenderer} from \"../../shared/CardBlockRenderer\";\n";
            expect(() => run(input)).not.toThrow();
            expect(run(input)).toBe(input);
        } finally {
            fs.writeFileSync(tsconfigPath, original);
        }
    });

    it("caches the nearest tsconfig lookup for repeated files", {timeout: 15_000}, () => {
        const config = {imports: {enabled: true, shortenPaths: true}} as CoreConfig;
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ImportShorteningRule(container);
        const input = "import {CardBlockRenderer} from \"../../shared/CardBlockRenderer\";\n";
        const first = new FormatContext(input, consumer);
        rule.applyToContext(first);
        fs.rmSync(path.join(root, "tsconfig.json"));
        try {
            const second = new FormatContext(input, consumer);
            rule.applyToContext(second);
            expect(first.getText()).toBe("import {CardBlockRenderer} from \"@gm/components\";\n");
            expect(second.getText()).toBe("import {CardBlockRenderer} from \"@gm/components\";\n");
        } finally {
            write("tsconfig.json", JSON.stringify({
                compilerOptions: {baseUrl: ".", paths: {"@gm/*": ["packages/themes/gm/*"]}},
            }));
        }
    });

    it("leaves side-effect, missing-module, and unresolved-symbol imports unchanged", () => {
        const source = [
            'import "../../shared/CardBlockRenderer";',
            'import {CardBlockRenderer} from "../../shared/Missing";',
            'import {Private} from "../../shared/CardBlockRenderer";',
        ].join("\n");

        expect(run(source)).toBe(source);
    });

    it("handles literal aliases and wildcard entries without wildcard targets", () => {
        const container = new Container();
        container.singleton<CoreConfig>({imports: {enabled: true, shortenPaths: true}} as CoreConfig);

        const rule = new ImportShorteningRule(container) as ImportShorteningRule & {
            aliasForDir: (dir: string, info: { baseDir: string; entries: Array<{ pattern: string; targets: string[] }> }) => string | null;
        };

        const dir = path.join(root, "packages/themes/gm/components");

        expect(rule.aliasForDir(dir, {
            baseDir: root,
            entries: [
                {pattern: "@bad/*", targets: ["packages/themes/gm/components"]},
                {pattern: "@components", targets: ["packages/themes/gm/components"]},
            ],
        })).toBe("@components");
    });

    it("treats missing re-export files and malformed barrels as empty", () => {
        const container = new Container();
        container.singleton<CoreConfig>({imports: {enabled: true, shortenPaths: true}} as CoreConfig);

        const rule = new ImportShorteningRule(container) as ImportShorteningRule & {
            addReexportSubtree: (project: Project, filePath: string, seen: Set<string>, depth: number) => void;
            getBarrelExports: (project: Project, barrelPath: string) => Map<string, string>;
        };

        const project = new Project({useInMemoryFileSystem: true});
        const missing = path.join(root, "missing.ts");

        expect(() => rule.addReexportSubtree(project, missing, new Set(), 0)).not.toThrow();
        expect(() => rule.addReexportSubtree(project, missing, new Set([missing]), 0)).not.toThrow();
        expect(() => rule.addReexportSubtree(project, missing, new Set(), 16)).not.toThrow();

        expect(rule.getBarrelExports({
            addSourceFileAtPathIfExists: () => {
                throw new Error("invalid project");
            },
        } as unknown as Project, missing)).toEqual(new Map());
    });

    it("walks to the filesystem root while trying a shortening candidate", {timeout: 15_000}, () => {
        const container = new Container();
        container.singleton<CoreConfig>({imports: {enabled: true, shortenPaths: true}} as CoreConfig);

        const rule = new ImportShorteningRule(container) as ImportShorteningRule & {
            tryShorten: (declaration: any, fileDir: string, projectRoot: string, project: Project, pathsInfo: any) => void;
        };

        const context = new FormatContext(
            'import {CardBlockRenderer} from "../../shared/CardBlockRenderer";\n',
            consumer
        );

        const project = new Project({
            tsConfigFilePath: path.join(root, "tsconfig.json"),
            skipAddingFilesFromTsConfig: true,
        });

        expect(() => rule.tryShorten(
            context.sourceFile.getImportDeclarations()[0],
            consumerDir,
            path.parse(root).root,
            project,
            {baseDir: root, entries: []}
        )).not.toThrow();
    });
});