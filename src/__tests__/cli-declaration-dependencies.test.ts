/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterAll, expect, it} from "bun:test";
import * as fs from "fs";
import * as path from "path";
import {createTempDirs, runCli} from "./cli-harness";

const {makeTempDir, cleanup} = createTempDirs();
afterAll(cleanup);

it("keeps object spread dependencies in order across repeated CLI runs", async () => {
    const dir = makeTempDir("cli-declaration-dependencies-");
    const file = path.join(dir, "example.ts");
    fs.writeFileSync(file, `const none = {catalog: false, workflows: false};
const catalog = {...none, catalog: true};
const workflows = {...none, workflows: true};
`);

    expect((await runCli(dir, ["example.ts"])).exitCode).toBe(0);
    const formatted = fs.readFileSync(file, "utf8");
    expect(formatted.indexOf("const none")).toBeLessThan(formatted.indexOf("const catalog"));
    expect(formatted.indexOf("const none")).toBeLessThan(formatted.indexOf("const workflows"));

    expect((await runCli(dir, ["example.ts"])).exitCode).toBe(0);
    expect(fs.readFileSync(file, "utf8")).toBe(formatted);
});
