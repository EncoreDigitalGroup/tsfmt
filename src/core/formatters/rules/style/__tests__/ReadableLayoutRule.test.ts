/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {ReadableLayoutRule} from "../ReadableLayoutRule";

describe("ReadableLayoutRule", () => {
    function run(source: string, filePath = "test.ts"): { result: string; context: FormatContext; } {
        const config = {
            codeStyle: {
                enabled: true,
                indentStyle: "space",
                indentWidth: 4,
                lineWidth: 120,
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
});