/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterAll, describe, expect, it, setDefaultTimeout} from "bun:test";
import * as fs from "fs";
import * as path from "path";
import {createTempDirs, runCli} from "./cli-harness";

function isFormatted(content: string): boolean {
    return content.includes('"x"');
}

function isUntouched(content: string): boolean {
    return content.includes("'x'");
}

/** Mis-formatted source (single quotes) — becomes `"x"` once the default double-quote style is applied. */
function src(): string {
    return "export const value = 'x';\n";
}

describe("paths config file discovery", () => {
    const {makeTempDir, cleanup} = createTempDirs();

    setDefaultTimeout(30_000);

    function write(dir: string, rel: string, content: string): void {
        const full = path.join(dir, rel);
        fs.mkdirSync(path.dirname(full), {recursive: true});
        fs.writeFileSync(full, content);
    }

    function read(dir: string, rel: string): string {
        return fs.readFileSync(path.join(dir, rel), "utf-8");
    }

    function writeConfig(dir: string, configLiteral: string): void {
        fs.writeFileSync(
            path.join(dir, "tsfmt.config.ts"),
            `import { tsfmt } from "tsfmt";\n\nexport default tsfmt(${configLiteral});\n`
        );
    }

    afterAll(cleanup);

    it("bare run with no paths config formats the cwd tree but not node_modules", async () => {
        const dir = makeTempDir("paths-bare-");
        write(dir, "a.ts", src());
        write(dir, "nested/b.ts", src());
        write(dir, "node_modules/pkg/c.ts", src());

        const result = await runCli(dir);
        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "a.ts"))).toBe(true);
        expect(isFormatted(read(dir, "nested/b.ts"))).toBe(true);
        expect(isUntouched(read(dir, "node_modules/pkg/c.ts"))).toBe(true);
    });

    it("honors config paths.exclude on a bare run", async () => {
        const dir = makeTempDir("paths-exclude-");
        writeConfig(dir, '{paths: {exclude: ["skip/**"]}}');
        write(dir, "keep.ts", src());
        write(dir, "skip/s.ts", src());

        const result = await runCli(dir);
        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "keep.ts"))).toBe(true);
        expect(isUntouched(read(dir, "skip/s.ts"))).toBe(true);
    });

    it("config paths.include overrides paths.exclude (augmenting)", async () => {
        const dir = makeTempDir("paths-include-override-");
        writeConfig(dir, '{paths: {exclude: ["skip/**"], include: ["skip/keepme.ts"]}}');
        write(dir, "root.ts", src());
        write(dir, "skip/s.ts", src());
        write(dir, "skip/keepme.ts", src());

        const result = await runCli(dir);
        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "root.ts"))).toBe(true);
        expect(isUntouched(read(dir, "skip/s.ts"))).toBe(true);
        expect(isFormatted(read(dir, "skip/keepme.ts"))).toBe(true);
    });

    it("a CLI path narrows the run and bypasses config paths.exclude", async () => {
        const dir = makeTempDir("paths-cli-narrow-");
        writeConfig(dir, '{paths: {exclude: ["sub/**"]}}');
        write(dir, "sibling.ts", src());
        write(dir, "sub/foo.ts", src());
        write(dir, "sub/bar.ts", src());

        const result = await runCli(dir, ["sub/foo.ts"]);
        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "sub/foo.ts"))).toBe(true);
        expect(isUntouched(read(dir, "sibling.ts"))).toBe(true);
        expect(isUntouched(read(dir, "sub/bar.ts"))).toBe(true);
    });

    it("formats exactly the multiple paths passed on the CLI", async () => {
        const dir = makeTempDir("paths-cli-multi-");
        write(dir, "a.ts", src());
        write(dir, "dir/b.ts", src());
        write(dir, "dir/c.ts", src());
        write(dir, "other.ts", src());

        const result = await runCli(dir, ["a.ts", "dir"]);
        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "a.ts"))).toBe(true);
        expect(isFormatted(read(dir, "dir/b.ts"))).toBe(true);
        expect(isFormatted(read(dir, "dir/c.ts"))).toBe(true);
        expect(isUntouched(read(dir, "other.ts"))).toBe(true);
    });

    it("exits non-zero when a passed literal path does not exist", async () => {
        const dir = makeTempDir("paths-missing-");
        write(dir, "present.ts", src());

        const result = await runCli(dir, ["does-not-exist.ts"]);
        expect(result.exitCode).not.toBe(0);
        expect(result.stderr).toContain("does not exist");
        expect(isUntouched(read(dir, "present.ts"))).toBe(true);
    });

    it("exits non-zero when a passed file has an unsupported extension", async () => {
        const dir = makeTempDir("paths-unsupported-");
        write(dir, "notes.md", "# notes\n");

        const result = await runCli(dir, ["notes.md"]);
        expect(result.exitCode).not.toBe(0);
        expect(result.stderr).toContain("Unsupported file type");
    });

    it("does not resurrect critical directories and deduplicates augmented includes", async () => {
        const dir = makeTempDir("paths-critical-");

        writeConfig(
            dir,
            '{paths: {include: ["keep.ts", "keep.ts", "node_modules/pkg/hidden.ts"], exclude: ["tsfmt.config.ts"]}}'
        );

        write(dir, "keep.ts", src());
        write(dir, "node_modules/pkg/hidden.ts", src());

        const result = await runCli(dir);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("Formatting 1 files...");
        expect(isFormatted(read(dir, "keep.ts"))).toBe(true);
        expect(isUntouched(read(dir, "node_modules/pkg/hidden.ts"))).toBe(true);
    });

    it("expands CLI directories and globs while keeping the run narrow", async () => {
        const dir = makeTempDir("paths-cli-glob-");
        write(dir, "src/a.ts", src());
        write(dir, "src/b.ts", src());
        write(dir, "other.ts", src());
        write(dir, "unselected.ts", src());

        const result = await runCli(dir, ["src", "other.ts"]);

        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "src/a.ts"))).toBe(true);
        expect(isFormatted(read(dir, "src/b.ts"))).toBe(true);
        expect(isFormatted(read(dir, "other.ts"))).toBe(true);
        expect(isUntouched(read(dir, "unselected.ts"))).toBe(true);
    });

    it("formats an explicitly named file inside a critical directory", async () => {
        const dir = makeTempDir("paths-critical-explicit-");
        write(dir, "node_modules/pkg/explicit.ts", src());

        const result = await runCli(dir, ["node_modules/pkg/explicit.ts"]);

        expect(result.exitCode).toBe(0);
        expect(isFormatted(read(dir, "node_modules/pkg/explicit.ts"))).toBe(true);
    });

    it("reports success and no files when an include glob has no matches", async () => {
        const dir = makeTempDir("paths-empty-glob-");
        writeConfig(dir, '{paths: {include: ["missing/**/*.ts"], exclude: ["tsfmt.config.ts"]}}');

        const result = await runCli(dir);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("No files found to format.");
        expect(result.stdout).toContain("Formatting completed successfully.");
    });

    it("reports success and no files for an empty directory", async () => {
        const dir = makeTempDir("paths-empty-directory-");
        const result = await runCli(dir);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("No files found to format.");
    });

    it("does not sort JSON files when sorting side effects are disabled", async () => {
        const dir = makeTempDir("paths-side-effects-disabled-");
        const packageBefore = '{\n    "version": "1.0.0",\n    "name": "demo"\n}';
        const tsconfigBefore = '{\n    "target": "ES2020",\n    "compilerOptions": {}\n}';

        writeConfig(dir, `{
            codeStyle: {enabled: false},
            imports: {enabled: false},
            sorting: {enabled: false},
            spacing: {enabled: false},
            packageJson: {enabled: false},
            tsConfig: {enabled: false},
        }`);

        write(dir, "package.json", packageBefore);
        write(dir, "tsconfig.json", tsconfigBefore);

        const result = await runCli(dir);

        expect(result.exitCode).toBe(0);
        expect(read(dir, "package.json")).toBe(packageBefore);
        expect(read(dir, "tsconfig.json")).toBe(tsconfigBefore);
    });

    it("ignores unsupported files selected only by a config glob", async () => {
        const dir = makeTempDir("paths-config-unsupported-");
        writeConfig(dir, '{paths: {include: ["**/*.md"], exclude: ["tsfmt.config.ts"]}}');
        write(dir, "notes.md", "# notes\n");

        const result = await runCli(dir);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("No files found to format.");
        expect(read(dir, "notes.md")).toBe("# notes\n");
    });
});