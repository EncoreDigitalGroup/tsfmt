/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterEach, describe, expect, it, spyOn} from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
    assertExpectedSnapshotUnchanged,
    captureOracleResult,
    compareOracleResult,
    copyOracleInput,
    discoverOracleCases,
    normalizeProjectRoot,
    snapshotExpectedArtifacts,
    writeOracleResult,
} from "./oracle-helpers";

describe("oracle helpers", () => {
    const roots: string[] = [];
    afterEach(() => {
        for (const root of roots.splice(0)) {
            fs.rmSync(root, {recursive: true, force: true});
        }
    });

    function tempRoot(): string {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "oracle-helper-test-"));
        roots.push(root);

        return root;
    }

    it("returns no cases when the cases directory is absent", () => {
        expect(discoverOracleCases(tempRoot())).toEqual([]);
    });

    it("rejects malformed argv and environment definitions", () => {
        const root = tempRoot();
        const cases = path.join(root, "testdata/oracle/cases");
        fs.mkdirSync(path.join(cases, "bad-argv"), {recursive: true});
        fs.writeFileSync(path.join(cases, "bad-argv/argv.json"), "{}", "utf8");
        fs.writeFileSync(path.join(cases, "bad-argv/env.json"), "{}", "utf8");
        expect(() => discoverOracleCases(root)).toThrow("argv.json must contain an array of strings");
        fs.writeFileSync(path.join(cases, "bad-argv/argv.json"), "[]", "utf8");
        fs.writeFileSync(path.join(cases, "bad-argv/env.json"), '{"INVALID": 1}', "utf8");
        expect(() => discoverOracleCases(root)).toThrow("env.json must contain a string object");
    });

    it("copies inputs and rejects a non-directory input", () => {
        const root = tempRoot();
        const input = path.join(root, "input");
        fs.mkdirSync(path.join(input, "nested"), {recursive: true});
        fs.writeFileSync(path.join(input, "nested/value.txt"), "value", "utf8");

        const copied = copyOracleInput(input);
        try {
            expect(fs.readFileSync(path.join(copied.projectRoot, "nested/value.txt"), "utf8")).toBe("value");
        } finally {
            copied.cleanup();
        }

        const file = path.join(root, "not-a-directory");
        fs.writeFileSync(file, "value", "utf8");
        expect(() => copyOracleInput(file)).toThrow("Unsupported filesystem entry");
    });

    it("cleans up a temporary copy when copying a file fails", () => {
        const root = tempRoot();
        const input = path.join(root, "input");
        fs.mkdirSync(input);
        fs.writeFileSync(path.join(input, "value.txt"), "value", "utf8");

        const writeSpy = spyOn(fs, "writeFileSync").mockImplementation(() => {
            throw new Error("write failed");
        });

        expect(() => copyOracleInput(input)).toThrow("write failed");
        writeSpy.mockRestore();
    });

    it("rejects unsupported entries while copying and capturing", () => {
        const root = tempRoot();
        const input = path.join(root, "input");
        fs.mkdirSync(input);

        const inputEntry = path.join(input, "unsupported");
        fs.writeFileSync(inputEntry, "value", "utf8");

        const originalLstat = fs.lstatSync;
        const copyStatSpy = spyOn(fs, "lstatSync").mockImplementation((entryPath, ...args) => {
            if (entryPath === inputEntry) {
                return {isDirectory: () => false, isFile: () => false} as fs.Stats;
            }

            return originalLstat(entryPath, ...args);
        });

        expect(() => copyOracleInput(input)).toThrow("Unsupported filesystem entry");
        copyStatSpy.mockRestore();

        const project = path.join(root, "project");
        fs.mkdirSync(project);

        const projectEntry = path.join(project, "unsupported");
        fs.writeFileSync(projectEntry, "value", "utf8");

        const captureStatSpy = spyOn(fs, "lstatSync").mockImplementation((entryPath, ...args) => {
            if (entryPath === projectEntry) {
                return {isDirectory: () => false, isFile: () => false} as fs.Stats;
            }

            return originalLstat(entryPath, ...args);
        });

        expect(
            () => captureOracleResult(project, {exitCode: 0, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0)}, project)
        )
            .toThrow("Unsupported filesystem entry");
        captureStatSpy.mockRestore();
    });

    it("normalizes roots including an empty root and repeated byte matches", () => {
        expect(normalizeProjectRoot(Buffer.from("unchanged"), "")).toEqual(Buffer.from("unchanged"));
        expect(normalizeProjectRoot(Buffer.from("root/root-end/root"), "root")).toEqual(Buffer.from(
            "<PROJECT_ROOT>/<PROJECT_ROOT>-end/<PROJECT_ROOT>"
        ));
        expect(normalizeProjectRoot(Buffer.from("C:/project/src/main.ts"), "C:\\project")).toEqual(
            Buffer.from("<PROJECT_ROOT>/src/main.ts")
        );
    });

    it("sorts manifest ties by entry type and accepts an expected tree with no files directory", () => {
        const root = tempRoot();
        const project = path.join(root, "project");
        fs.mkdirSync(project);

        const entry = path.join(project, "same");
        fs.writeFileSync(entry, "value", "utf8");

        let statCalls = 0;
        const readdirSpy = spyOn(fs, "readdirSync").mockImplementation((directory, ...args) => {
            if (directory === project) {
                return ["same", "same"] as any;
            }

            return [] as any;
        });

        const lstatSpy = spyOn(fs, "lstatSync").mockImplementation(entryPath => {
            if (entryPath === entry) {
                statCalls++;

                return statCalls === 1
                    ? {isDirectory: () => true, isFile: () => false} as fs.Stats
                    : {isDirectory: () => false, isFile: () => true} as fs.Stats;
            }

            return {isDirectory: () => false, isFile: () => true} as fs.Stats;
        });

        const result = captureOracleResult(
            project,
            {exitCode: 0, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0)},
            project
        );

        expect(result.tree).toEqual([
            {path: "same", type: "directory"},
            {path: "same", type: "file"},
        ]);

        readdirSpy.mockRestore();
        lstatSpy.mockRestore();

        const expected = path.join(root, "expected");
        fs.mkdirSync(expected, {recursive: true});
        fs.writeFileSync(path.join(expected, "exit-code.txt"), "0", "utf8");
        fs.writeFileSync(path.join(expected, "stdout.bin"), "", "utf8");
        fs.writeFileSync(path.join(expected, "stderr.bin"), "", "utf8");
        fs.writeFileSync(path.join(expected, "tree.json"), "[]", "utf8");

        compareOracleResult({
            id: "empty-files",
            directory: root,
            argv: [],
            env: {},
            inputDirectory: root,
            expectedDirectory: expected,
        }, {
            exitCode: 0,
            stdout: Buffer.alloc(0),
            stderr: Buffer.alloc(0),
            tree: [],
            files: new Map(),
        });
    });

    it("writes and snapshots complete expected artifacts", () => {
        const root = tempRoot();
        const expected = path.join(root, "expected");
        fs.mkdirSync(path.join(expected, "files/nested"), {recursive: true});

        const caseDefinition = {
            id: "fixture",
            directory: root,
            argv: [],
            env: {},
            inputDirectory: path.join(root, "input"),
            expectedDirectory: expected,
        };

        const result = {
            exitCode: 0,
            stdout: Buffer.from("stdout"),
            stderr: Buffer.from("stderr"),
            tree: [
                {path: "nested", type: "directory" as const},
                {path: "nested/value.txt", type: "file" as const},
            ],
            files: new Map([["nested/value.txt", Buffer.from("value")]]),
        };

        writeOracleResult(caseDefinition, result);

        const snapshot = snapshotExpectedArtifacts(expected);
        expect(snapshot.get("exit-code.txt")).toEqual(Buffer.from("0"));

        const fileSnapshot = [...snapshot.entries()].find(([key]) => key.includes("value.txt"));
        expect(fileSnapshot?.[1]).toEqual(Buffer.from("value"));
        assertExpectedSnapshotUnchanged("fixture", snapshot, new Map(snapshot));
    });

    it("reports changed expected snapshots by size and bytes", () => {
        expect(() => assertExpectedSnapshotUnchanged("fixture", new Map([["one", Buffer.from("1")]]), new Map()))
            .toThrow("normal mode changed expected artifacts");
        expect(() => assertExpectedSnapshotUnchanged(
            "fixture",
            new Map([["one", Buffer.from("1")]]),
            new Map([["one", Buffer.from("2")]])
        )).toThrow("normal mode changed expected/one");
    });
});
