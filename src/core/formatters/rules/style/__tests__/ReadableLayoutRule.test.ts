/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {SyntaxKind} from "ts-morph";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {ReadableLayoutRule} from "../ReadableLayoutRule";

describe("ReadableLayoutRule", () => {
    function run(source: string, filePath = "test.ts", lineWidth = 120): { result: string; context: FormatContext; } {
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

        const context = new FormatContext(source, filePath);
        new ReadableLayoutRule(container).applyToContext(context);

        return {result: context.getText(), context};
    }

    it("wraps a long type literal and keeps nested short types inline", () => {
        const input = "type PageProps = {id?: number; auth: { id: number } | null; tenant: { id: number } | null; organization: { id: number } | null};";
        const expected = [
            "type PageProps = {",
            "    id?: number;",
            "    auth: { id: number } | null;",
            "    tenant: { id: number } | null;",
            "    organization: { id: number } | null;",
            "};",
        ].join("\n");

        expect(run(input).result).toBe(expected);
    });

    it("wraps objects and calls without wrapping a short nested object", () => {
        const input = "const emptyValues: Values = {name: \"\", website: \"\", emailDomain: \"\", crmTypeId: null, crmClassificationId: null, companyOwnerId: null, leadSourceId: null, lifecycleStageId: null, dqReasonId: null, keyCompany: false, keyReasonId: null};\nconst result = useQuery({...queryOptions(tenantId, userId, id), enabled: enabled && id !== undefined});\nconst short = {sx: {flexWrap: \"wrap\"}, identity: {tenantId: tenant.id, userId: auth.id}};";
        const expected = [
            "const emptyValues: Values = {",
            "    name: \"\",",
            "    website: \"\",",
            "    emailDomain: \"\",",
            "    crmTypeId: null,",
            "    crmClassificationId: null,",
            "    companyOwnerId: null,",
            "    leadSourceId: null,",
            "    lifecycleStageId: null,",
            "    dqReasonId: null,",
            "    keyCompany: false,",
            "    keyReasonId: null,",
            "};",
            "const result = useQuery({",
            "    ...queryOptions(tenantId, userId, id),",
            "    enabled: enabled && id !== undefined,",
            "});",
            "const short = {sx: {flexWrap: \"wrap\"}, identity: {tenantId: tenant.id, userId: auth.id}};",
        ].join("\n");

        expect(run(input).result).toBe(expected);
    });

    it("wraps calls inside a conditional and places each branch at one continuation level", () => {
        const input = "const saved = id === undefined ? await client.post<{ id: number }>(store.url(), value, {resolveOnCancel: false}) : await client.put<{ id: number }>(update.url(id), value, {resolveOnCancel: false});";
        const expected = [
            "const saved = id === undefined",
            "    ? await client.post<{ id: number }>(",
            "        store.url(),",
            "        value,",
            "        {resolveOnCancel: false},",
            "    )",
            "    : await client.put<{ id: number }>(",
            "        update.url(id),",
            "        value,",
            "        {resolveOnCancel: false},",
            "    );",
        ].join("\n");

        expect(run(input).result).toBe(expected);
    });

    it("wraps a validation object and nested conditional branches", () => {
        const validation = "const validation = {companyId: values.companyId === null ? \"Required\" : undefined, name: values.name.length === 0 ? \"Required\" : undefined, email: values.email.length > 100 ? \"Too long\" : undefined};";
        expect(run(validation).result).toBe([
            "const validation = {",
            "    companyId: values.companyId === null ? \"Required\" : undefined,",
            "    name: values.name.length === 0 ? \"Required\" : undefined,",
            "    email: values.email.length > 100 ? \"Too long\" : undefined,",
            "};",
        ].join("\n"));

        const nested = "const message = firstCondition && firstOtherCondition ? firstValue : secondCondition && secondOtherCondition ? secondValue : fallbackValue;";
        expect(run(nested).result).toBe([
            "const message = firstCondition && firstOtherCondition",
            "    ? firstValue",
            "    : secondCondition && secondOtherCondition",
            "        ? secondValue",
            "        : fallbackValue;",
        ].join("\n"));
    });

    it("wraps a long function signature without taking ownership of destructured parameters", () => {
        const input = "function buildRows(commands: Command[], query: string, options: OptionsWithAReallyLongName, includeArchived: boolean, includeDeleted: boolean): Row[] { return []; }";
        expect(run(input).result).toBe([
            "function buildRows(",
            "    commands: Command[],",
            "    query: string,",
            "    options: OptionsWithAReallyLongName,",
            "    includeArchived: boolean,",
            "    includeDeleted: boolean,",
            "): Row[] { return []; }",
        ].join("\n"));

        const destructured = "function buildRows({commands, query, includeArchived}: Props) { return commands; }";
        expect(run(destructured).result).toBe(destructured);
    });

    it("leaves imports, comments, and short expressions unchanged", () => {
        const importSource = "import {one, two, three, four, five, six, seven, eight, nine, ten} from \"a-module-with-a-long-name\";";
        expect(run(importSource).result).toBe(importSource);

        const commentSource = "const values = {first: 1, /* keep this layout */ second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8};";
        expect(run(commentSource).result).toBe(commentSource);

        const short = "const sx = {flexWrap: \"wrap\"};\nconst identity = {tenantId: tenant.id, userId: auth.id};";
        expect(run(short).result).toBe(short);
    });

    it("keeps the proposed batch syntactically valid and is idempotent", () => {
        const source = "const value = enabled ? {first: 1, second: 2, third: 3, fourth: 4, fifth: 5} : {first: 0, second: 0, third: 0, fourth: 0, fifth: 0};";
        const first = run(source);
        const second = run(first.result);

        expect(first.context.project.getProgram().getSyntacticDiagnostics(first.context.sourceFile)).toHaveLength(0);
        expect(second.result).toBe(first.result);
    });

    it("repairs malformed multiline generic calls with type-literal arguments", () => {
        const input = [
            "const bulkStatusMutation = useMutation<",
            "",
            "    Data.TicketBulkStatusResultData | undefined,",
            "    unknown,",
            "    { ticketIds: number[]; statusId: number; statusName?: string },",
            "    BulkStatusOptimisticContext",
            "    >({});",
        ].join("\n");

        expect(run(input).result).toBe([
            "const bulkStatusMutation = useMutation<Data.TicketBulkStatusResultData | undefined, unknown, {",
            "        ticketIds: number[];",
            "        statusId: number;",
            "        statusName?: string",
            "    }, BulkStatusOptimisticContext>(",
            "    {});",
        ].join("\n"));
    });

    it("restores malformed generic-call source when its proposed repair is invalid", () => {
        const source = [
            "const mutation = useMutation<",
            "    { id: string }",
            ">({});",
        ].join("\n");

        const container = new Container();
        container.singleton<CoreConfig>({
            codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4},
        } as CoreConfig);

        const rule = new ReadableLayoutRule(container) as ReadableLayoutRule & {
            renderTypeLiteral: () => string;
        };

        const context = new FormatContext(source, "test.ts");

        rule.renderTypeLiteral = () => "{";
        rule.applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("gives a single object argument its own layout and handles a rest property", () => {
        const result = run(
            "const value = anIntentionallyLongFunctionName({...defaults, enabled: true, ...rest});",
            "test.ts",
            40
        ).result;

        expect(result).toContain("anIntentionallyLongFunctionName({");
        expect(result).toContain("    ...defaults,");
        expect(result).toContain("    ...rest");
    });

    it("keeps an already-rendered spread boundary unchanged", () => {
        const source = "const options = {...defaults, enabled: true};";
        const config = {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4, lineWidth: 120}} as CoreConfig;
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ReadableLayoutRule(container) as ReadableLayoutRule & {
            renderCandidate: (candidate: any) => string;
        };

        const context = new FormatContext(source, "test.ts");

        rule.renderCandidate = candidate => source.slice(candidate.start, candidate.end);
        rule.applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("restores the original source if a proposed layout is syntactically invalid", () => {
        const source = "const options = {first: 1, second: 2};";
        const config = {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4, lineWidth: 10}} as CoreConfig;
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ReadableLayoutRule(container) as ReadableLayoutRule & {
            renderCandidate: (candidate: any) => string;
        };

        const context = new FormatContext(source, "test.ts");

        rule.renderCandidate = () => "{";
        rule.applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("adds an object child when only its containing call needs wrapping", () => {
        const result = run("const value = anIntentionallyLongFunctionName({first: 1, second: 2});", "test.ts", 40).result;
        expect(result).toContain("anIntentionallyLongFunctionName({");
        expect(result).toContain("    first: 1,");
    });

    it("recognizes a no-op render result for a query object boundary", () => {
        const source = "const value = useQuery({...defaults, enabled: true});";
        const config = {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4, lineWidth: 120}} as CoreConfig;
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ReadableLayoutRule(container) as ReadableLayoutRule & {
            renderCandidate: (candidate: any) => string;
        };

        const context = new FormatContext(source, "test.ts");

        rule.renderCandidate = candidate => source.slice(candidate.start, candidate.end);
        rule.applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("leaves source unchanged when indentation is not configured", () => {
        const source = "const value = {first: 1, second: 2};";
        const container = new Container();
        container.singleton<CoreConfig>({codeStyle: {enabled: true}} as CoreConfig);

        const context = new FormatContext(source, "test.ts");

        new ReadableLayoutRule(container).applyToContext(context);
        expect(context.getText()).toBe(source);
    });

    it("sorts multiple triggered layout roots by source position", () => {
        const source = [
            "const first = anIntentionallyLongFunctionName({first: 1, second: 2});",
            "const second = anotherIntentionallyLongFunctionName({first: 3, second: 4});",
        ].join("\n");

        const result = run(source, "test.ts", 40).result;
        expect(result).toContain("const first = anIntentionallyLongFunctionName({");
        expect(result).toContain("const second = anotherIntentionallyLongFunctionName({");
    });

    it("sorts multiple nested layout candidates from right to left", () => {
        const source = "const value = outerIntentionallyLongFunctionName(firstIntentionallyLongFunctionName(one, two), secondIntentionallyLongFunctionName(three, four));";
        const result = run(source, "test.ts", 40).result;

        expect(result).toContain("outerIntentionallyLongFunctionName(");
        expect(result).toContain("firstIntentionallyLongFunctionName(");
        expect(result).toContain("secondIntentionallyLongFunctionName(");
    });

    it("orders nested candidates when their enclosing candidate is excluded", () => {
        const source = "outer(firstIntentionallyLongFunctionName(one, two), secondIntentionallyLongFunctionName(three, four));";
        const context = new FormatContext(source, "test.ts");
        const container = new Container();
        container.singleton<CoreConfig>(
            {codeStyle: {enabled: true, indentStyle: "space", indentWidth: 4}} as CoreConfig
        );

        const rule = new ReadableLayoutRule(container) as ReadableLayoutRule & {
            getCandidate: (node: any) => any;
            applyNested: (...args: any[]) => string;
        };

        const candidates = context.sourceFile.getDescendants()
            .map(node => rule.getCandidate(node))
            .filter(Boolean);

        const nested = candidates.filter(candidate => candidate.node.getText().startsWith("first")
            || candidate.node.getText().startsWith("second"));
        expect(rule.applyNested(0, source.length, source, "", 0, source, [0], 1, nested)).toContain("first");
    });

    it("recognizes a type-literal single argument", () => {
        const container = new Container();
        container.singleton<CoreConfig>({codeStyle: {enabled: true}} as CoreConfig);

        const rule = new ReadableLayoutRule(container) as ReadableLayoutRule & {
            isSingleObjectArgument: (candidate: any) => boolean;
        };

        expect(rule.isSingleObjectArgument({
            kind: "list",
            node: {getKind: () => SyntaxKind.CallExpression},
            elements: [{getKind: () => SyntaxKind.TypeLiteral}],
        })).toBe(true);
    });
});