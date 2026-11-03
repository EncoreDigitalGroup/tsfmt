/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {FormatContext} from "../FormatContext";

describe("FormatContext", () => {
    it("refreshes protected and literal range caches after source mutation", () => {
        const context = new FormatContext("const value = `one`;", "test.ts");
        const firstProtected = context.getProtectedRanges();
        const firstScan = context.getLiteralScanRanges();

        context.sourceFile.replaceWithText("const value = `a {two}`; const other = /[x]/;");

        const secondProtected = context.getProtectedRanges();
        const secondScan = context.getLiteralScanRanges();

        expect(firstProtected).not.toEqual(secondProtected);
        expect(firstScan).not.toEqual(secondScan);
        expect(secondProtected).toEqual([{start: 14, end: 23}]);
        expect(secondScan).toEqual(expect.arrayContaining([
            {start: 14, end: 23},
            {start: 39, end: 44},
        ]));
    });

    it("emits JSX element and fragment depth markers but not self-closing markers", () => {
        const source = "const view = <Outer><Inner /><></></Outer>;";
        const context = new FormatContext(source, "test.tsx");
        const markers = context.getJsxDepthMarkers();

        expect(markers).toEqual([
            {pos: source.indexOf("<Outer>"), delta: 1},
            {pos: source.indexOf("</Outer>"), delta: -1},
            {pos: source.indexOf("<>", source.indexOf("<Inner")), delta: 1},
            {pos: source.indexOf("</>"), delta: -1},
        ]);
    });

    it("keeps parser-recoverable invalid input observable without throwing", {timeout: 10_000}, () => {
        const context = new FormatContext("const value = ;", "test.ts");

        expect(() => context.getText()).not.toThrow();
        expect(context.project.getProgram().getSyntacticDiagnostics(context.sourceFile).length).toBeGreaterThan(0);
    });
});