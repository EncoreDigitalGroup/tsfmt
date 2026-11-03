/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {JsxLayoutRule} from "../JsxLayoutRule";
import {StructuralIndentationRule} from "../StructuralIndentationRule";

describe("JsxLayoutRule", () => {
    function run(source: string, lineWidth = 120): { result: string; context: FormatContext; } {
        const config = {
            codeStyle: {
                enabled: true,
                indentStyle: "space",
                indentWidth: 4,
                lineWidth,
            },
        } as CoreConfig;

        const container = new Container();
        container.singleton<CoreConfig>(config);

        const context = new FormatContext(source, "test.tsx");
        new JsxLayoutRule(container).applyToContext(context);
        new StructuralIndentationRule(container).applyToContext(context);

        return {result: context.getText(), context};
    }

    it("keeps a short leaf self-closing component inline", () => {
        const source = "const field = <field.AppSelect label=\"Company\" options={companies}/>;";
        expect(run(source).result).toBe(source);
    });

    it("leaves source unchanged when indentation is not configured", () => {
        const source = "const field = <Field />;";
        const container = new Container();
        container.singleton<CoreConfig>({codeStyle: {enabled: true}} as CoreConfig);

        const context = new FormatContext(source, "test.tsx");

        new JsxLayoutRule(container).applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("reflows nested field callbacks and aligns attributes and the terminator", () => {
        const result = run(
            "const field = <field.AppSelect field={form.field(\"companyId\", value => value.id)} label=\"Company\" options={companies}/>;",
            80
        ).result;

        expect(result).toBe([
            "const field = <field.AppSelect",
            "    field={form.field(\"companyId\", value => value.id)}",
            "    label=\"Company\"",
            "    options={companies}",
            "/>;",
        ].join("\n"));
    });

    it("reflows a nested component tree and preserves JSX text", () => {
        const source = "const view = <Stack header={<Stack direction=\"row\"><Field name=\"id\"/></Stack>}><Text>literal JSX text</Text><Button onClick={() => save()}/></Stack>;";
        const result = run(source, 80);
        expect(result.result).toContain("<Text>literal JSX text</Text>");
        expect(result.result).toContain("const view = <Stack");
        expect(result.result).toContain("    header={<Stack");
        expect(result.result).toContain("    <Button");
        expect(result.context.project.getProgram().getSyntacticDiagnostics(result.context.sourceFile)).toHaveLength(0);
    });

    it("reflows a record header attribute containing a Stack", () => {
        const result = run("const record = <Record header={<Stack direction=\"row\"><Field name=\"id\"/></Stack>} />;").result;
        expect(result).toContain("const record = <Record");
        expect(result).toContain("    header={<Stack");
        expect(result).toContain("<Field name=\"id\"/>");
        expect(result).toContain("\n/>;");
    });

    it("reflows conditional JSX branches without changing their expressions", () => {
        const result = run(
            "const branch = <Stack>{condition ? <Status /> : <Button onClick={() => save()} />}</Stack>;"
        ).result;

        expect(result).toContain("<Stack>\n");
        expect(result).toContain("{condition ? <Status /> : <Button");
        expect(result).toContain("onClick={() => save()}");
        expect(result).toContain("</Stack>");
    });

    it("reflows a fragment with a conditional status message and button", () => {
        const result = run(
            "const content = <>{condition ? <StatusMessage /> : null}<Button onClick={() => save()} /></>;"
        ).result;

        expect(result).toContain("const content = <>\n");
        expect(result).toContain("{condition ? <StatusMessage /> : null}");
        expect(result).toContain("    <Button");
        expect(result).toContain("</>;");
    });

    it("expands a short element with multiple plain expression children", () => {
        const result = run("const value = <div>{one}{two}</div>;").result;
        expect(result).toContain("<div>\n");
        expect(result).toContain("{one}");
        expect(result).toContain("{two}");
    });

    it("reflows multiline self-closing nested components", () => {
        const result = run(
            "const nested = <Outer first={one} second={two}><Inner alpha={alpha} beta={beta} onClick={() => save()}/></Outer>;"
        ).result;

        expect(result).toContain("const nested = <Outer");
        expect(result).toContain("    first={one}");
        expect(result).toContain("        alpha={alpha}");
        expect(result).toContain("        beta={beta}");
        expect(result).toContain("</Outer>;");
    });

    it("recognizes a multiline JSX attribute while deciding whether to expand", () => {
        const result = run("const item = <Item label={\n    value\n} />;").result;
        expect(result).toContain("value");
    });

    it("wraps an expanded JSX return without a newline after return", () => {
        const result = run(
            "function Component() {\n    return <Stack><Field name=\"id\"/><Button onClick={() => save()}/></Stack>;\n}"
        ).result;

        expect(result).toContain("return (\n");
        expect(result).not.toContain("return\n");
        expect(result).toContain("\n    );\n}");
    });

    it("reflows a complex return JSX expression", () => {
        const result = run(
            "function Page() {\n    return <PageLayout header={<Stack><Title value={title}/></Stack>} footer={<Button onClick={() => save()} />}>{condition ? <Body /> : <Empty />}</PageLayout>;\n}"
        ).result;

        expect(result).toContain("return (\n");
        expect(result).toContain("header={<Stack>");
        expect(result).toContain("footer={<Button");
        expect(result).toContain("{condition ? <Body /> : <Empty />}");
        expect(result).toContain("\n    );\n}");
    });

    it("skips comments and remains byte-idempotent", () => {
        const source = "const view = <Stack>{/* keep this comment */}<Button onClick={() => save()}/></Stack>;";
        const first = run(source);
        const second = run(first.result);

        expect(first.result).toBe(source);
        expect(second.result).toBe(first.result);
    });

    it("skips a returned JSX expression with a comment boundary", () => {
        const source = "function Component() {\n    return /* keep this comment */ <Stack><Button onClick={() => save()}/></Stack>;\n}";
        expect(run(source).result).toBe(source);
    });

    it("preserves literal JSX text and is syntax-safe on a second pass", () => {
        const source = "function Component() { return <div>It's fine over here</div>; }";
        const first = run(source);
        const second = run(first.result);

        expect(first.result).toContain("It's fine over here");
        expect(first.context.project.getProgram().getSyntacticDiagnostics(first.context.sourceFile)).toHaveLength(0);
        expect(second.result).toBe(first.result);
    });

    it("covers protected edit boundaries, empty children, and non-return nodes", () => {
        const container = new Container();
        container.singleton<CoreConfig>(
            {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4}} as CoreConfig
        );

        const rule = new JsxLayoutRule(container) as JsxLayoutRule & {
            addWhitespaceEdit: (edits: any[], start: number, end: number, replacement: string, source: string, comments: any[]) => void;
            layoutChildren: (node: any, source: string, comments: any[], edits: any[]) => void;
            returnStatement: (node: any) => any;
            layoutReturnedExpression: (node: any, source: string, comments: any[], edits: any[]) => void;
            hasUnsupportedReturn: (node: any, source: string, comments: any[]) => boolean;
            selectedEdits: (edits: any[]) => any[];
        };

        const edits: any[] = [];

        rule.addWhitespaceEdit(edits, 2, 1, "\n", "abc", []);
        rule.addWhitespaceEdit(edits, 0, 1, "\n", "abc", []);
        rule.addWhitespaceEdit(edits, 0, 0, "", "", []);
        rule.addWhitespaceEdit(edits, 0, 1, "\n", " ", [{start: 0, end: 1}]);
        rule.addWhitespaceEdit(edits, 0, 1, "\n", " ", []);
        expect(edits).toEqual([{start: 0, end: 1, replacement: "\n"}]);

        const emptyContext = new FormatContext("const empty = <div></div>; const leaf = <Leaf />;", "test.tsx");
        const nodes = emptyContext.sourceFile.getDescendants();
        const emptyElement = nodes.find(node => node.getText() === "<div></div>");
        const leaf = nodes.find(node => node.getText() === "<Leaf />");

        expect(emptyElement).toBeDefined();
        expect(leaf).toBeDefined();
        expect((JsxLayoutRule as any).attributes(emptyElement)).toEqual([]);
        expect((JsxLayoutRule as any).children(emptyElement)).toEqual([]);
        expect((JsxLayoutRule as any).closingNode(emptyElement)).toBeDefined();
        expect((JsxLayoutRule as any).openingNode(emptyElement)).toBeDefined();
        expect((JsxLayoutRule as any).terminatorNode(leaf)).toBeDefined();
        expect((JsxLayoutRule as any).terminatorNode(emptyElement)).toBeDefined();

        const childEdits: any[] = [];
        rule.layoutChildren(leaf, emptyContext.getText(), [], childEdits);
        rule.layoutChildren(emptyElement, emptyContext.getText(), [], childEdits);
        expect(childEdits).toEqual([]);
        expect(rule.returnStatement(leaf)).toBeUndefined();
        rule.layoutReturnedExpression(leaf, emptyContext.getText(), [], childEdits);

        const returnedContext = new FormatContext("function render() { return (<Stack />); }", "test.tsx");
        const returnedNode = returnedContext.sourceFile.getDescendants().find(node => node.getText() === "<Stack />");
        expect(rule.hasUnsupportedReturn(returnedNode, returnedContext.getText(), [])).toBe(true);

        const returnedStatement = returnedNode!.getParent();

        expect(rule.hasUnsupportedReturn(returnedNode, returnedContext.getText(), [
            {start: returnedStatement.getStart(), end: returnedStatement.getStart() + 1},
        ])).toBe(true);

        const safeReturnedContext = new FormatContext("function render() { return <Stack />; }", "test.tsx");
        const safeReturnedNode = safeReturnedContext.sourceFile.getDescendants().find(
            node => node.getText() === "<Stack />"
        );

        const safeReturnedStatement = safeReturnedNode!.getParent();

        expect(rule.hasUnsupportedReturn(safeReturnedNode, safeReturnedContext.getText(), [
            {start: safeReturnedStatement.getStart(), end: safeReturnedStatement.getStart() + 1},
        ])).toBe(true);

        expect(rule.selectedEdits([
            {start: 0, end: 3, replacement: "one"},
            {start: 1, end: 2, replacement: "two"},
            {start: 3, end: 3, replacement: "three"},
        ])).toHaveLength(2);
    });

    it("restores the source when a selected JSX edit creates diagnostics", () => {
        const source = "const view = <Stack><Button /></Stack>;";
        const container = new Container();
        container.singleton<CoreConfig>(
            {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4}} as CoreConfig
        );

        const rule = new JsxLayoutRule(container) as JsxLayoutRule & {
            shouldExpand: () => boolean;
            layoutAttributes: (node: any, source: string, comments: any[], edits: any[]) => void;
        };

        const context = new FormatContext(source, "test.tsx");

        rule.shouldExpand = () => true;
        rule.layoutAttributes = (_node, _source, _comments, edits) => edits.push({start: 0, end: 0, replacement: "<"});
        rule.applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("covers multiline JSX expressions, fragment delimiters, and no-op selected edits", () => {
        const source = [
            "const view = <Stack>{",
            "    condition ?",
            "        <Button /> :",
            "        <Status />",
            "}</Stack>;",
        ].join("\n");

        const result = run(source, 120).result;
        expect(result).toContain("<Button />");
        expect(result).toContain("<Status />");

        const structuralContext = new FormatContext(source, "test.tsx");
        expect(JsxLayoutRule.getStructuralLineLevels(structuralContext, [0, 0, 0, 0, 0], source).size).toBeGreaterThan(
            0
        );

        const expression = structuralContext.sourceFile.getDescendants().find(node => node.getText().startsWith("{\n"));
        expect(expression).toBeDefined();

        const context = new FormatContext("const fragment = <><Leaf /></>;", "test.tsx");
        const fragment = context.sourceFile.getDescendants().find(node => node.getText() === "<><Leaf /></>");
        expect(fragment).toBeDefined();

        const container = new Container();
        container.singleton<CoreConfig>(
            {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4}} as CoreConfig
        );

        const rule = new JsxLayoutRule(container) as JsxLayoutRule & {
            tagNameEnd: (node: any) => number | undefined;
            selectedEdits: (edits: any[]) => any[];
            shouldExpand: () => boolean;
            hasStructuralExpressionChild: (node: any, source: string) => boolean;
        };

        expect((rule as any).tagNameEnd(fragment)).toBeUndefined();
        expect(
            rule.hasStructuralExpressionChild(
                structuralContext.sourceFile.getDescendants().find(node => node.getText().startsWith("<Stack>"))!,
                source
            )
        ).toBe(
            true
        );

        const attributeContext = new FormatContext("const item = <Item label=\"value\" />;", "test.tsx");
        const item = attributeContext.sourceFile.getDescendants().find(
            node => node.getText() === "<Item label=\"value\" />"
        );

        rule.tagNameEnd = () => undefined;
        expect(() => (rule as any).layoutAttributes(item, attributeContext.getText(), [], [])).not.toThrow();

        const returnedContext = new FormatContext("function render() { return /* comment */ <Stack />; }", "test.tsx");
        const returned = returnedContext.sourceFile.getDescendants().find(node => node.getText() === "<Stack />");
        expect(() => (rule as any).layoutReturnedExpression(returned, returnedContext.getText(), [], [])).not.toThrow();

        const noOpContext = new FormatContext("const item = <Item />;", "test.tsx");

        rule.shouldExpand = () => true;
        rule.selectedEdits = () => [{start: 0, end: 0, replacement: ""}];
        rule.applyToContext(noOpContext);
        expect(noOpContext.getText()).toBe("const item = <Item />;");
    });
});