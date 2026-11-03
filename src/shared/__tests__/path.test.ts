/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {toPosixPath} from "../path";

describe("toPosixPath", () => {
    it("normalizes Windows separators in CLI output", () => {
        expect(toPosixPath("C:\\project\\src\\file.ts")).toBe("C:/project/src/file.ts");
        expect(toPosixPath("src/file.ts")).toBe("src/file.ts");
    });
});
