/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import * as path from "path";
import {
    assertExpectedSnapshotUnchanged,
    compareOracleResult,
    copyOracleInput,
    discoverOracleCases,
    runOracleCase,
    snapshotExpectedArtifacts,
    writeOracleResult,
} from "./oracle-helpers";
import type {OracleResult} from "./oracle-helpers";

const repositoryRoot = path.resolve(import.meta.dir, "../../..");
const oracleCases = discoverOracleCases(repositoryRoot);
const updateMode = process.env.TSFMT_UPDATE_ORACLE === "1";
describe("CLI byte oracle", () => {
    for (const oracleCase of oracleCases) {
        it(oracleCase.id, async () => {
            if (updateMode && process.env.CI) {
                throw new Error("TSFMT_UPDATE_ORACLE=1 is not allowed in CI");
            }

            const beforeExpected = updateMode ? undefined : snapshotExpectedArtifacts(oracleCase.expectedDirectory);
            let copiedInput: ReturnType<typeof copyOracleInput>;
            try {
                copiedInput = copyOracleInput(oracleCase.inputDirectory);
            } catch (error) {
                throw new Error(`${oracleCase.id}: ${error instanceof Error ? error.message : String(error)}`);
            }
            try {
                const result = await runOracleCase(repositoryRoot, oracleCase, copiedInput.projectRoot);

                if (updateMode) {
                    writeOracleResult(oracleCase, result);
                    compareOracleResult(oracleCase, result);
                } else {
                    compareOracleResult(oracleCase, result);

                    const afterExpected = snapshotExpectedArtifacts(oracleCase.expectedDirectory);
                    assertExpectedSnapshotUnchanged(oracleCase.id, beforeExpected!, afterExpected);
                }
            } finally {
                copiedInput.cleanup();
            }
        }, 30_000);
    }

    it("keeps F-01 serial and parallel runs aligned on exit and filesystem tree", async () => {
        const cases = oracleCases.filter(oracleCase => oracleCase.id.startsWith("cli-f01-formatter-order-"));
        expect(cases).toHaveLength(2);

        const results: OracleResult[] = [];

        for (const oracleCase of cases) {
            const copiedInput = copyOracleInput(oracleCase.inputDirectory);
            try {
                results.push(await runOracleCase(repositoryRoot, oracleCase, copiedInput.projectRoot));
            } finally {
                copiedInput.cleanup();
            }
        }

        expect(results[0].exitCode).toBe(results[1].exitCode);
        expect(results[0].tree).toEqual(results[1].tree);
    }, 30_000);
});