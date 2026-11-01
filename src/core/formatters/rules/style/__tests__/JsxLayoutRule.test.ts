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
});