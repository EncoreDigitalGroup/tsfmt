/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {SemicolonRule} from "../SemicolonRule";

describe("SemicolonRule", () => {
    let rule: SemicolonRule;
    let container: Container;

    function run(source: string, filePath: string, config: CoreConfig): string {
        container = new Container();
        container.singleton<CoreConfig>(config);
        rule = new SemicolonRule(container);

        const context = new FormatContext(source, filePath);
        rule.applyToContext(context);

        return context.getText();
    }

    describe("applyToContext", () => {
        it("adds missing semicolons in a .ts file when semicolons is 'always'", () => {
            const input = "const foo = 1\nconst bar = 2;";
            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            const result = run(input, "test.ts", config);
            expect(result).toBe("const foo = 1;\nconst bar = 2;");
        });

        it("removes semicolons in a .ts file when semicolons is 'never'", () => {
            const input = "const foo = 1;\nconst bar = 2;";
            const config = {codeStyle: {enabled: true, semicolons: "never"}} as CoreConfig;
            const result = run(input, "test.ts", config);
            expect(result).toBe("const foo = 1\nconst bar = 2");
        });

        it("does not add a semicolon after an interface, class, or enum closing brace", () => {
            const input = "interface Foo {\n    bar: string;\n}\nclass Baz {}\nenum Qux { A, B }";
            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            const result = run(input, "test.ts", config);
            expect(result).not.toContain("}\n;");
            expect(result.endsWith(";")).toBe(false);
        });

        it("removes a stray semicolon after an interface closing brace", () => {
            const input = "interface Foo {\n    bar: string;\n};";
            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            const result = run(input, "test.ts", config);
            expect(result).toBe("interface Foo {\n    bar: string;\n}");
        });

        it("does nothing when semicolons is not configured", () => {
            const input = "const foo = 1";
            const config = {codeStyle: {enabled: true}} as CoreConfig;
            const result = run(input, "test.ts", config);
            expect(result).toBe(input);
        });

        it("adds statement semicolons in a .tsx file without injecting semicolons into JSX", () => {
            const input = "function Component() {\n" +

                "    const value = 1\n" +
                "    return <div>{value}</div>\n" +
                "}";

            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            const result = run(input, "test.tsx", config);
            expect(result).toContain("const value = 1;");

            // The JSX itself must not gain any semicolons inside its text/expression content.
            expect(result).toContain("<div>{value}</div>");
            expect(result).not.toContain("{value;}");
            expect(result).not.toContain("<div>;");
        });

        it("adds semicolons only between supported type members", () => {
            const input = [
                "type Values = {",
                "    value: string",
                "    method(value: string): number",
                "    (value: string): number",
                "    new (value: string): Values",
                "}",
                "interface Empty {}",
            ].join("\n");

            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            const result = run(input, "test.ts", config);

            expect(result).toBe([
                "type Values = {",
                "    value: string;",
                "    method(value: string): number;",
                "    (value: string): number;",
                "    new (value: string): Values",
                "};",
                "interface Empty {}",
            ].join("\n"));
        });

        it("does not add a trailing semicolon to the final inline type member", () => {
            const input = 'type Build = { allPlatforms: boolean; kind: "compile" }';
            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;

            expect(run(input, "test.ts", config)).toBe('type Build = { allPlatforms: boolean; kind: "compile" };');
        });

        it("removes only terminal type-member semicolons when semicolons is 'never'", () => {
            const input = [
                "type Values = {",
                "    value: string;",
                "    method(value: string): number;",
                "    (value: string): number;",
                "    new (value: string): Values;",
                "};",
            ].join("\n");

            const config = {codeStyle: {enabled: true, semicolons: "never"}} as CoreConfig;
            const result = run(input, "test.ts", config);

            expect(result).toBe([
                "type Values = {",
                "    value: string",
                "    method(value: string): number",
                "    (value: string): number",
                "    new (value: string): Values",
                "}",
            ].join("\n"));
        });

        it("leaves JSX expression containers unchanged while formatting their return statement", () => {
            const input = [
                "function Component() {",
                "    return <div>{value}</div>",
                "}",
            ].join("\n");

            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            const result = run(input, "test.tsx", config);

            expect(result).toBe([
                "function Component() {",
                "    return <div>{value}</div>;",
                "}",
            ].join("\n"));

            expect(result).not.toContain("{value;}");
        });

        it("does not keep a semicolon edit that leaves syntax diagnostics", () => {
            const input = "const value = ;\n";
            const config = {codeStyle: {enabled: true, semicolons: "always"}} as CoreConfig;
            expect(run(input, "test.ts", config)).toBe(input);

            const container = new Container();
            container.singleton<CoreConfig>(config);

            const context = new FormatContext("const value = 1\n", "test.ts");
            (context.project as any).getProgram = () => ({getSyntacticDiagnostics: () => [{}]});
            new SemicolonRule(container).applyToContext(context);
            expect(context.getText()).toBe("const value = 1\n");
        });
    });
});