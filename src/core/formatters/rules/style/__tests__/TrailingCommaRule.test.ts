/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {TrailingCommaRule} from "../TrailingCommaRule";

describe("TrailingCommaRule", () => {
    function run(source: string, mode: "none" | "es5" | "all", filePath = "test.ts"): {
        result: string;
        context: FormatContext;
    } {
        const container = new Container();
        const config = {codeStyle: {enabled: true, trailingCommas: mode}} as CoreConfig;
        container.singleton<CoreConfig>(config);

        const context = new FormatContext(source, filePath);
        new TrailingCommaRule(container).applyToContext(context);

        return {result: context.getText(), context};
    }

    const multilineLists = [
        "const object = {\n    value: 1\n};",
        "const array = [\n    value\n];",
        "call(\n    value\n);",
        "new Thing(\n    value\n);",
        "function fn<\n    T\n>(\n    value: T\n) {}",
        "type Tuple = [\n    string\n];",
        "type Wrapped = Wrapper<\n    string\n>;",
        "const typed = call<\n    string\n>(\n    value\n);",
    ].join("\n");

    it("adds final commas only to supported multiline lists in 'all' mode", {timeout: 15_000}, () => {
        const {result, context} = run(multilineLists, "all");

        expect(result).toBe([
            "const object = {",
            "    value: 1,",
            "};",
            "const array = [",
            "    value,",
            "];",
            "call(",
            "    value",
            ");",
            "new Thing(",
            "    value",
            ");",
            "function fn<",
            "    T,",
            ">(",
            "    value: T,",
            ") {}",
            "type Tuple = [",
            "    string,",
            "];",
            "type Wrapped = Wrapper<",
            "    string",
            ">;",
            "const typed = call<",
            "    string",
            ">(",
            "    value",
            ");",
        ].join("\n"));

        expect(context.project.getProgram().getSyntacticDiagnostics(context.sourceFile)).toHaveLength(0);
    });

    it("removes a trailing comma after a multiline new-call argument", () => {
        const input = [
            "const kinds = new Set<SyntaxKind>([",
            "    SyntaxKind.InterfaceDeclaration,",
            "],);",
        ].join("\n");

        expect(run(input, "all").result).toBe([
            "const kinds = new Set<SyntaxKind>([",
            "    SyntaxKind.InterfaceDeclaration,",
            "]);",
        ].join("\n"));
    });

    it("removes a trailing comma after a multiline callback argument", () => {
        const input = [
            "describe(\"example\", () => {",
            "    run();",
            "},);",
        ].join("\n");

        expect(run(input, "all").result).toBe([
            "describe(\"example\", () => {",
            "    run();",
            "});",
        ].join("\n"));
    });

    it("limits 'es5' mode to object and array lists", () => {
        const {result} = run(multilineLists, "es5");

        expect(result).toContain("    value: 1,\n};");
        expect(result).toContain("    value,\n];");
        expect(result).toContain("call(\n    value\n);");
        expect(result).toContain("function fn<\n    T\n>(\n    value: T\n) {}");
        expect(result).toContain("type Wrapped = Wrapper<\n    string\n>;");
    });

    it("removes final commas from supported multiline lists in 'none' mode", () => {
        const input = multilineLists
            .replace(/value\n/g, "value,\n")
            .replace(/string\n/g, "string,\n")
            .replace("T\n", "T,\n");

        const {result} = run(input, "none");

        expect(result).toContain("const object = {\n    value: 1\n};");
        expect(result).toContain("function fn<\n    T\n>(\n    value: T\n) {}");
        expect(result).toContain("type Wrapped = Wrapper<\n    string,\n>;");
        expect(result).toContain("const typed = call<\n    string,\n>(\n    value\n);");
    });

    it("does not add commas after rest parameters or rest elements", () => {
        const input = [
            "function fn(\n    value: string,\n    ...rest: string[]\n) {}",
            "const values = [\n    value,\n    ...rest\n];",
        ].join("\n");

        expect(run(input, "all").result).toBe(input);
    });

    it("preserves JSX attributes and comments", () => {
        const input = [
            "const node = <Component props={{",
            "    value: 1",
            "}} />;",
            "const object = {",
            "    value: 1 // keep this comment",
            "};",
        ].join("\n");

        const {result} = run(input, "all", "test.tsx");

        expect(result).toBe([
            "const node = <Component props={{",
            "    value: 1",
            "}} />;",
            "const object = {",
            "    value: 1, // keep this comment",
            "};",
        ].join("\n"));
    });

    it("is idempotent across a second pass", () => {
        const first = run(multilineLists, "all").result;
        const second = run(first, "all").result;

        expect(second).toBe(first);
    });

    it("returns no list when delimiters are absent and restores invalid proposed syntax", () => {
        const container = new Container();
        container.singleton<CoreConfig>({codeStyle: {enabled: true, trailingCommas: "all"}} as CoreConfig);

        const rule = new TrailingCommaRule(container) as TrailingCommaRule & {
            getDelimitedList: (node: any, elements: any[], open: any, close: any, es5: boolean) => unknown;
        };

        expect(rule.getDelimitedList({getChildren: () => []}, [{}], 1, 2, true)).toBeUndefined();

        const context = new FormatContext("const value = {\n    entry: 1\n", "test.ts");
        rule.applyToContext(context);
        expect(context.getText()).toBe("const value = {\n    entry: 1\n");

        const validContext = new FormatContext("const value = {\n    entry: 1\n};", "test.ts");
        (validContext.project as any).getProgram = () => ({getSyntacticDiagnostics: () => [{}]});
        rule.applyToContext(validContext);
        expect(validContext.getText()).toBe("const value = {\n    entry: 1\n};");
    });
});