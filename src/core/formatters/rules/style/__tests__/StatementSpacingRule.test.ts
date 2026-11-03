/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {StatementSpacingRule} from "../StatementSpacingRule";

describe("StatementSpacingRule", () => {
    function run(source: string): string {
        const container = new Container();
        container.singleton<CoreConfig>({codeStyle: {enabled: true}} as CoreConfig);

        const rule = new StatementSpacingRule(container);
        const context = new FormatContext(source, "test.ts");
        rule.applyToContext(context);

        return context.getText();
    }

    it("adds a blank line before an if that follows an unrelated statement", () => {
        const input = [
            "function f() {",
            "    doThing();",
            "    if (ready) {",
            "        go();",
            "    }",
            "}",
        ].join("\n");

        const expected = [
            "function f() {",
            "    doThing();",
            "",
            "    if (ready) {",
            "        go();",
            "    }",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("keeps an if tight against a const it uses as a guard", () => {
        const input = [
            "function f() {",
            "    const match = value.match(re);",
            "",
            "    if (match) {",
            "        use(match);",
            "    }",
            "}",
        ].join("\n");

        const expected = [
            "function f() {",
            "    const match = value.match(re);",
            "    if (match) {",
            "        use(match);",
            "    }",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("keeps a return tight against a const it consumes", () => {
        const input = [
            "function f() {",
            "    const result = compute();",
            "",
            "    return result;",
            "}",
        ].join("\n");

        const expected = [
            "function f() {",
            "    const result = compute();",
            "    return result;",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("adds a blank line before a return that follows an unrelated statement", () => {
        const input = [
            "function f() {",
            "    sideEffect();",
            "    return 1;",
            "}",
        ].join("\n");

        const expected = [
            "function f() {",
            "    sideEffect();",
            "",
            "    return 1;",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("groups fields and separates each method from the fields and from other methods", () => {
        const input = [
            "class C {",
            "    private a = 1;",
            "",
            "    private b = 2;",
            "    first() {",
            "        return this.a;",
            "    }",
            "    second() {",
            "        return this.b;",
            "    }",
            "}",
        ].join("\n");

        const expected = [
            "class C {",
            "    private a = 1;",
            "    private b = 2;",
            "",
            "    first() {",
            "        return this.a;",
            "    }",
            "",
            "    second() {",
            "        return this.b;",
            "    }",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("keeps a braceless control body attached to its header", () => {
        const input = [
            "function f(name) {",
            "    if (!name)",
            "        return;",
            "    use(name);",
            "}",
        ].join("\n");

        // No blank between `if (!name)` and its single-statement body; a blank separates the body run.
        const expected = [
            "function f(name) {",
            "    if (!name)",
            "        return;",
            "",
            "    use(name);",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("separates a standalone function and a class method from a preceding declaration", () => {
        const moduleInput = [
            "export const a = 1;",
            "export function f() {",
            "    return a;",
            "}",
        ].join("\n");

        const moduleExpected = [
            "export const a = 1;",
            "",
            "export function f() {",
            "    return a;",
            "}",
        ].join("\n");

        expect(run(moduleInput)).toBe(moduleExpected);

        const classInput = [
            "class C {",
            "    readonly name = \"C\";",
            "    method() {",
            "        return this.name;",
            "    }",
            "}",
        ].join("\n");

        // A method is a major declaration, so it is separated from the field block by a blank line.
        const classExpected = [
            "class C {",
            "    readonly name = \"C\";",
            "",
            "    method() {",
            "        return this.name;",
            "    }",
            "}",
        ].join("\n");

        expect(run(classInput)).toBe(classExpected);
    });

    it("keeps a first-in-block return tight when the block header contains // inside a string", () => {
        const input = [
            "function f(s) {",
            "    if (s.startsWith(\"//\") || s.endsWith(\"*/\")) {",
            "        return false;",
            "    }",
            "}",
        ].join("\n");

        // The header ends with `{`, so the return is the first statement in the block: no blank.
        expect(run(input)).toBe(input);
    });

    it("does not insert a blank line inside a multi-line leading-operator expression", () => {
        const input = [
            "function f() {",
            "    return a",
            "        && b",
            "        && c;",
            "}",
        ].join("\n");

        expect(run(input)).toBe(input);
    });

    it("leaves the blank interior of a multi-line template literal untouched", () => {
        const input = [
            "function f() {",
            "    log(`line1",
            "",
            "line3`);",
            "    next();",
            "}",
        ].join("\n");

        // The blank inside the template is content and must survive; the two calls stay grouped.
        expect(run(input)).toBe(input);
    });

    it("separates class field groups by visibility and readonly with a blank line", () => {
        const input = [
            "class C {",
            "    readonly name = \"C\";",
            "    private readonly a = 1;",
            "    private readonly b = 2;",
            "}",
        ].join("\n");

        // public readonly `name` is a different group from the private readonly fields, so a blank
        // separates them; the two private readonly fields share a group and stay tight.
        const expected = [
            "class C {",
            "    readonly name = \"C\";",
            "",
            "    private readonly a = 1;",
            "    private readonly b = 2;",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("keeps local const/let declarations tight (they carry no visibility to rank)", () => {
        const input = [
            "function f() {",
            "    const a = 1;",
            "    const b = 2;",
            "    doThing();",
            "}",
        ].join("\n");

        // The two locals stay grouped (no rank splits them); the expression that follows is a kind
        // change and gets its blank as usual.
        const expected = [
            "function f() {",
            "    const a = 1;",
            "    const b = 2;",
            "",
            "    doThing();",
            "}",
        ].join("\n");

        expect(run(input)).toBe(expected);
    });

    it("covers the shared spacing policy predicates used by AST sorters", () => {
        const rule = StatementSpacingRule as any;
        expect(rule.opensScope("if (value) {")).toBe(true);
        expect(rule.opensScope("// {" )).toBe(false);
        expect(rule.classify("// comment")).toBe("comment");
        expect(rule.classify("}")).toBe("close");
        expect(rule.classify("if (value)")).toBe("control");
        expect(rule.classify("return value")).toBe("return");
        expect(rule.classify("import value from \"value\";")).toBe("import");
        expect(rule.classify("export {value} from \"value\";")).toBe("import");
        expect(rule.classify("class Value {")).toBe("major");
        expect(rule.classify("const value = 1;")).toBe("decl");
        expect(rule.classify("use(value);")).toBe("expr");
        expect(rule.declaredNames("const {first, second: alias} = value;")).toEqual(["first", "alias"]);
        expect(rule.declaredNames("let [first, second] = values;")).toEqual(["first", "second"]);
        expect(rule.declaredNames("run();")).toEqual([]);
        expect(rule.blankOptionalHere("const value = 1;", "use(value);")).toBe(true);
        expect(rule.blankOptionalHere("const value = 1;", "  .next();")).toBe(false);
        expect(rule.fieldGroupRank(false, false, false)).toBe(0);
        expect(rule.fieldGroupRank(false, false, true)).toBe(1);
        expect(rule.fieldGroupRank(true, false, false)).toBe(2);
        expect(rule.fieldGroupRank(false, true, true)).toBe(5);
        expect(rule.firstCodeLine("\n  value\n")).toBe("value");
        expect(rule.firstCodeLine("\n\n")).toBe("");
        expect(rule.lastCodeLine("\n  value\n")).toBe("value");
        expect(rule.lastCodeLine("\n\n")).toBe("");
        expect(rule.lineFieldGroupRank("public value = 1;")).toBe(0);
        expect(rule.lineFieldGroupRank("protected readonly value = 1;")).toBe(3);
        expect(rule.lineFieldGroupRank("private value = 1;")).toBe(4);
        expect(rule.lineFieldGroupRank("const value = 1;")).toBe(null);

        let enters = 0;
        let leaves = 0;
        rule.trackBlockComment("/*", () => enters++, () => leaves++);
        rule.trackBlockComment("*/", () => enters++, () => leaves++);
        rule.trackBlockComment("value", () => enters++, () => leaves++);
        expect(enters).toBe(1);
        expect(leaves).toBe(1);
        expect(rule.wantsBlankBefore("value = 1;", "use(value);")).toBe(false);
        expect(rule.wantsBlankBefore("value = 1;", "return value;")).toBe(true);
        expect(rule.wantsBlankBefore("if (value)", "return value;")).toBe(false);
        expect(rule.wantsBlankBefore("value = 1;", "}")).toBe(false);
        expect(rule.wantsBlankBefore("value = 1;", "// section")).toBe(true);
        expect(rule.wantsBlankBefore("/* first */", "/* second */")).toBe(true);
        expect(rule.wantsBlankBefore("// first", "// second")).toBe(false);
        expect(rule.wantsBlankBefore("// comment", "value = 1;")).toBe(false);
        expect(rule.wantsBlankBefore("const value = 1;", "if (value) {")).toBe(false);
        expect(rule.wantsBlankBefore("try {", "catch (error) {")).toBe(false);
        expect(rule.wantsBlankBefore("try", "catch (error) {")).toBe(false);
        expect(rule.wantsBlankBefore("value = 1;", "catch (error) {")).toBe(false);
        expect(rule.wantsBlankBefore("value = 1;", "if (other) {")).toBe(true);
        expect(rule.wantsBlankBefore("value = 1;", "return other;")).toBe(true);
        expect(rule.wantsBlankBefore("const value = 1;", "use(() => {")).toBe(false);
        expect(rule.wantsBlankBefore("type Value = string;", "use();")).toBe(true);
        expect(rule.wantsBlankBefore("public value = 1;", "private other = 2;")).toBe(true);
        expect(rule.wantsBlankBefore("const value = 1;", "const other = 2;")).toBe(false);
        expect(rule.wantsBlankBetweenBlocks("\n", "value")).toBe(false);
        expect(rule.wantsBlankBetweenBlocks("type Value = string;", "use(value)")).toBe(true);
    });

    it("keeps block-comment and template interiors on their original lines", () => {
        const input = [
            "const first = 1;",
            "/*",
            "comment body",
            "*/",
            "const template = `one",
            "template body",
            "two`;",
            "const last = 2;",
        ].join("\n");

        expect(run(input)).toContain("comment body\n*/");
        expect(run(input)).toContain("template body\ntwo`;");

        const protectedSource = "const value = `one\ninside\ntwo`;";
        const container = new Container();
        container.singleton<CoreConfig>({codeStyle: {enabled: true}} as CoreConfig);

        const context = new FormatContext(protectedSource, "test.ts");
        (context as any).getProtectedRanges = () => [{start: 0, end: protectedSource.length}];
        new StatementSpacingRule(container).applyToContext(context);
        expect(context.getText()).toBe(protectedSource);

        const protectedComment = "const value = 1;\n/*\ninside\n*/";
        const commentContext = new FormatContext(protectedComment, "test.ts");
        (commentContext as any).getProtectedRanges = () => [{start: 0, end: protectedComment.length}];
        new StatementSpacingRule(container).applyToContext(commentContext);
        expect(commentContext.getText()).toBe(protectedComment);
    });
});