/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {Node, Project} from "ts-morph";
import {selectTerminalSemicolonChange} from "../../../TerminalSeparator";

describe("terminal separator helpers", () => {
    it("selects the same semicolon edits for statements and type members", () => {
        const project = new Project({useInMemoryFileSystem: true});
        const sourceFile = project.createSourceFile("test.ts", "const value = 1\ninterface Values { value: string }");
        const nodes = [sourceFile.getVariableStatementOrThrow("value"), sourceFile.getInterfaceOrThrow("Values").getProperties()[0]];

        expect(nodes.map(node => selectTerminalSemicolonChange(node as Node, sourceFile.getFullText(), "always"))).toEqual([
            {pos: 15, end: 15, type: "add"},
            {pos: 48, end: 48, type: "add"},
        ]);
    });
});