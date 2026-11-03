/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {expect} from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {toPosixPath} from "../../shared";

export interface ManifestEntry {
    path: string;
    type: "directory" | "file";
}

export interface OracleCase {
    id: string;
    directory: string;
    argv: string[];
    env: Record<string, string>;
    inputDirectory: string;
    expectedDirectory: string;
}

export interface OracleResult {
    exitCode: number;
    stdout: Buffer;
    stderr: Buffer;
    tree: ManifestEntry[];
    files: Map<string, Buffer>;
}

function assertArtifact(caseId: string, artifactPath: string, actual: Buffer, expected: Buffer): void {
    expect(actual.equals(expected), `${caseId}: changed artifact ${artifactPath}`).toBe(true);
}

function toPosixRelativePath(relativePath: string): string {
    return relativePath.split(path.sep).join("/");
}

function unsupportedEntry(entryPath: string): never {
    throw new Error(`Unsupported filesystem entry in oracle fixture: ${entryPath}`);
}

function captureTree(directory: string, relativeDirectory: string, files: Map<string, Buffer>): ManifestEntry[] {
    const entries: ManifestEntry[] = [];

    for (const name of fs.readdirSync(directory).sort()) {
        const absolutePath = path.join(directory, name);
        const relativePath = toPosixRelativePath(path.join(relativeDirectory, name));
        const stat = fs.lstatSync(absolutePath);
        if (stat.isDirectory()) {
            entries.push({path: relativePath, type: "directory"});
            entries.push(...captureTree(absolutePath, path.join(relativeDirectory, name), files));
        } else if (stat.isFile()) {
            entries.push({path: relativePath, type: "file"});
            files.set(relativePath, fs.readFileSync(absolutePath));
        } else {
            unsupportedEntry(absolutePath);
        }
    }

    return entries;
}

function copyDirectory(sourceDirectory: string, targetDirectory: string): void {
    const sourceStat = fs.lstatSync(sourceDirectory);
    if (!sourceStat.isDirectory()) {
        unsupportedEntry(sourceDirectory);
    }

    fs.mkdirSync(targetDirectory, {recursive: true});

    for (const entry of fs.readdirSync(sourceDirectory).sort()) {
        const sourcePath = path.join(sourceDirectory, entry);
        const targetPath = path.join(targetDirectory, entry);
        const stat = fs.lstatSync(sourcePath);
        if (stat.isDirectory()) {
            copyDirectory(sourcePath, targetPath);
        } else if (stat.isFile()) {
            fs.writeFileSync(targetPath, fs.readFileSync(sourcePath));
        } else {
            unsupportedEntry(sourcePath);
        }
    }
}

function expectedFilePath(expectedDirectory: string, relativePath: string): string {
    return path.join(expectedDirectory, "files", ...relativePath.split("/"));
}

function expectedFilePaths(expectedDirectory: string): string[] {
    const filesDirectory = path.join(expectedDirectory, "files");
    if (!fs.existsSync(filesDirectory)) {
        return [];
    }

    const files = new Map<string, Buffer>();
    captureTree(filesDirectory, "", files);

    return [...files.keys()].sort();
}

function loadOracleCase(directory: string): OracleCase {
    const id = path.basename(directory);
    const argv = JSON.parse(fs.readFileSync(path.join(directory, "argv.json"), "utf-8")) as unknown;
    const env = JSON.parse(fs.readFileSync(path.join(directory, "env.json"), "utf-8")) as unknown;

    if (!Array.isArray(argv) || argv.some(argument => typeof argument !== "string")) {
        throw new Error(`${id}: argv.json must contain an array of strings`);
    }

    if (typeof env !== "object" || env === null || Array.isArray(env)
        || Object.entries(env).some(([key, value]) => typeof key !== "string" || typeof value !== "string")) {
        throw new Error(`${id}: env.json must contain a string object`);
    }

    return {
        id,
        directory,
        argv,
        env: env as Record<string, string>,
        inputDirectory: path.join(directory, "input"),
        expectedDirectory: path.join(directory, "expected"),
    };
}

function manifestBytes(tree: ManifestEntry[]): Buffer {
    return Buffer.from(JSON.stringify(tree, null, 4));
}

function readExpectedTree(expectedDirectory: string): ManifestEntry[] {
    return JSON.parse(fs.readFileSync(path.join(expectedDirectory, "tree.json"), "utf-8")) as ManifestEntry[];
}

export function assertExpectedSnapshotUnchanged(caseId: string, before: Map<string, Buffer>, after: Map<string, Buffer>): void {
    if (before.size !== after.size) {
        throw new Error(`${caseId}: normal mode changed expected artifacts`);
    }

    for (const [artifactPath, bytes] of before) {
        if (!after.has(artifactPath) || !after.get(artifactPath)!.equals(bytes)) {
            throw new Error(`${caseId}: normal mode changed expected/${artifactPath}`);
        }
    }
}

export function normalizeProjectRoot(bytes: Buffer, projectRoot: string): Buffer {
    const roots = [...new Set([projectRoot, toPosixPath(projectRoot)])]
        .sort((left, right) => right.length - left.length)
        .map(root => Buffer.from(root));
    const token = Buffer.from("<PROJECT_ROOT>");

    if (roots.every(root => root.length === 0)) {
        return bytes;
    }

    for (const root of roots) {
        const parts: Buffer[] = [];
        let offset = 0;

        for (let match = bytes.indexOf(root, offset); match !== -1; match = bytes.indexOf(root, offset)) {
            parts.push(bytes.subarray(offset, match), token);
            offset = match + root.length;
        }

        bytes = Buffer.concat([...parts, bytes.subarray(offset)]);
    }

    return bytes;
}

export function captureOracleResult(projectRoot: string, processResult: {
    exitCode: number;
    stdout: Buffer;
    stderr: Buffer;
}, materializedRoot: string,): OracleResult {
    const files = new Map<string, Buffer>();
    const tree = captureTree(projectRoot, "", files)
        .sort((left, right) => left.path < right.path ? -1
            : left.path > right.path ? 1
                : left.type < right.type ? -1
                : left.type > right.type ? 1 : 0);

    return {
        exitCode: processResult.exitCode,
        stdout: normalizeProjectRoot(processResult.stdout, materializedRoot),
        stderr: normalizeProjectRoot(processResult.stderr, materializedRoot),
        tree,
        files,
    };
}

export function compareOracleResult(caseDefinition: OracleCase, result: OracleResult): void {
    const expectedDirectory = caseDefinition.expectedDirectory;

    assertArtifact(caseDefinition.id, "expected/exit-code.txt", Buffer.from(String(result.exitCode)),
        fs.readFileSync(path.join(expectedDirectory, "exit-code.txt")));
    assertArtifact(caseDefinition.id, "expected/stdout.bin", result.stdout,
        fs.readFileSync(path.join(expectedDirectory, "stdout.bin")));
    assertArtifact(caseDefinition.id, "expected/stderr.bin", result.stderr,
        fs.readFileSync(path.join(expectedDirectory, "stderr.bin")));
    assertArtifact(caseDefinition.id, "expected/tree.json", manifestBytes(result.tree),
        fs.readFileSync(path.join(expectedDirectory, "tree.json")));

    const actualPaths = [...result.files.keys()].sort();
    const expectedPaths = expectedFilePaths(expectedDirectory);

    expect(actualPaths.length, `${caseDefinition.id}: changed artifact expected/files/manifest`).toBe(
        expectedPaths.length
    );

    for (let index = 0; index < actualPaths.length; index++) {
        const relativePath = actualPaths[index];
        expect(relativePath, `${caseDefinition.id}: changed artifact expected/files/${relativePath}`).toBe(
            expectedPaths[index]
        );

        assertArtifact(caseDefinition.id, `expected/files/${relativePath}`, result.files.get(relativePath)!,
            fs.readFileSync(expectedFilePath(expectedDirectory, relativePath)));
    }

    const expectedFileEntries = readExpectedTree(expectedDirectory).filter(entry => entry.type === "file")
        .map(entry => entry.path).sort();
    expect(expectedFileEntries.join("\n"), `${caseDefinition.id}: changed artifact expected/tree.json`)
        .toBe(expectedPaths.join("\n"));
}

export function copyOracleInput(inputDirectory: string): { projectRoot: string; cleanup: () => void } {
    const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tsfmt-oracle-"));
    const projectRoot = path.join(temporaryRoot, "project");
    try {
        copyDirectory(inputDirectory, projectRoot);
    } catch (error) {
        fs.rmSync(temporaryRoot, {recursive: true, force: true});

        throw error;
    }

    return {
        projectRoot,
        cleanup: () => fs.rmSync(temporaryRoot, {recursive: true, force: true}),
    };
}

export function discoverOracleCases(repositoryRoot: string): OracleCase[] {
    const casesDirectory = path.join(repositoryRoot, "testdata", "oracle", "cases");
    if (!fs.existsSync(casesDirectory)) {
        return [];
    }

    return fs.readdirSync(casesDirectory, {withFileTypes: true})
        .filter(entry => entry.isDirectory())
        .map(entry => loadOracleCase(path.join(casesDirectory, entry.name)))
        .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
}

export async function runOracleCase(repositoryRoot: string, oracleCase: OracleCase, projectRoot: string): Promise<OracleResult> {
    const repositoryCliPath = path.resolve(repositoryRoot, "src", "cli.ts");
    const processResult = Bun.spawn(["bun", repositoryCliPath, ...oracleCase.argv], {
        cwd: projectRoot,
        env: {...process.env, ...oracleCase.env},
        stdout: "pipe",
        stderr: "pipe",
    });

    const [stdout, stderr, exitCode] = await Promise.all([
        new Response(processResult.stdout).arrayBuffer().then(Buffer.from),
        new Response(processResult.stderr).arrayBuffer().then(Buffer.from),
        processResult.exited,
    ]);

    return captureOracleResult(projectRoot, {exitCode, stdout, stderr}, projectRoot);
}

export function snapshotExpectedArtifacts(expectedDirectory: string): Map<string, Buffer> {
    const snapshot = new Map<string, Buffer>();
    const files = ["exit-code.txt", "stdout.bin", "stderr.bin", "tree.json"];
    for (const file of files) {
        snapshot.set(file, fs.readFileSync(path.join(expectedDirectory, file)));
    }

    const expectedFilesDirectory = path.join(expectedDirectory, "files");
    const expectedFiles = new Map<string, Buffer>();
    captureTree(expectedFilesDirectory, "files", expectedFiles);

    for (const [relativePath, bytes] of expectedFiles) {
        snapshot.set(relativePath, bytes);
    }

    return snapshot;
}

export function writeOracleResult(caseDefinition: OracleCase, result: OracleResult): void {
    const expectedDirectory = caseDefinition.expectedDirectory;
    const filesDirectory = path.join(expectedDirectory, "files");
    fs.mkdirSync(filesDirectory, {recursive: true});
    fs.rmSync(filesDirectory, {recursive: true, force: true});
    fs.mkdirSync(filesDirectory, {recursive: true});
    fs.writeFileSync(path.join(expectedDirectory, "exit-code.txt"), String(result.exitCode));
    fs.writeFileSync(path.join(expectedDirectory, "stdout.bin"), result.stdout);
    fs.writeFileSync(path.join(expectedDirectory, "stderr.bin"), result.stderr);
    fs.writeFileSync(path.join(expectedDirectory, "tree.json"), manifestBytes(result.tree));

    for (const [relativePath, bytes] of result.files) {
        const targetPath = expectedFilePath(expectedDirectory, relativePath);
        fs.mkdirSync(path.dirname(targetPath), {recursive: true});
        fs.writeFileSync(targetPath, bytes);
    }
}
