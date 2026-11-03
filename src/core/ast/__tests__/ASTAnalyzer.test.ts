/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import ts from "typescript";
import {ASTAnalyzer} from "../ASTAnalyzer";

function sourceFile(source: string): ts.SourceFile {
    return ts.createSourceFile("fixture.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function firstClassMember(source: string): ts.ClassElement {
    const file = sourceFile(source);
    const classDeclaration = file.statements.find(ts.isClassDeclaration);
    if (!classDeclaration) {
        throw new Error("Expected a class declaration");
    }

    return classDeclaration.members[0];
}

describe("ASTAnalyzer", () => {
    it("extracts this references, string element references, identifiers, and direct calls", () => {
        const file = sourceFile("class Sample { method() { return this.value + this['other'] + helper(); } }");
        const method = (file.statements[0] as ts.ClassDeclaration).members[0];
        const refs = ASTAnalyzer.extractReferences(method, name => name !== "ignored");

        expect(refs.thisReferences).toEqual(new Set(["value", "other"]));
        expect(refs.identifiers).toEqual(new Set(["method", "value", "other", "helper"]));
        expect(refs.directCalls).toEqual(new Set(["helper"]));
    });

    it("extracts class member references while excluding constructors and out-of-scope names", () => {
        const constructor = firstClassMember("class Sample { constructor() { this.value = missing; } }");
        const method = firstClassMember("class Sample { method() { return this.value + value + missing; } }");

        expect(ASTAnalyzer.extractClassMemberReferences(constructor, new Set(["value", "missing"]))).toEqual(new Set());
        expect(ASTAnalyzer.extractClassMemberReferences(method, new Set(["value"]))).toEqual(new Set(["value"]));
    });

    it("skips imports and exports when extracting file declaration references", () => {
        const file = sourceFile([
            "import {Thing} from './thing';",
            "export {Thing};",
            "export {Thing} from './other';",
            "const result = Thing;",
        ].join("\n"));

        const available = new Set(["Thing", "result"]);

        expect(ASTAnalyzer.extractFileDeclarationReferences(file.statements[0], available)).toEqual(new Set());
        expect(ASTAnalyzer.extractFileDeclarationReferences(file.statements[1], available)).toEqual(new Set());
        expect(ASTAnalyzer.extractFileDeclarationReferences(file.statements[2], available)).toEqual(new Set());
        expect(ASTAnalyzer.extractFileDeclarationReferences(file.statements[3], available)).toEqual(
            new Set(["result", "Thing"])
        );
    });

    it("returns names for supported class members and an empty name otherwise", () => {
        const file = sourceFile([
            "class Sample {",
            "    constructor() {}",
            "    value = 1;",
            "    method() {}",
            "    get label() { return ''; }",
            "    set label(value: string) {}",
            "    \"computed\"() {}",
            "    [value]() {}",
            "}",
        ].join("\n"));

        const members = (file.statements[0] as ts.ClassDeclaration).members;

        expect(members.map(member => ASTAnalyzer.getClassMemberName(member))).toEqual([
            "constructor", "value", "method", "label", "label", "computed", "",
        ]);
    });

    it("returns names for supported declarations and variables, otherwise empty", () => {
        const file = sourceFile([
            "interface Options {}",
            "type Value = string;",
            "enum Color { Red }",
            "function helper() {}",
            "class Service {}",
            "const named = 1;",
            "const {destructured} = value;",
            "import value from './value';",
        ].join("\n"));

        expect(file.statements.map(statement => ASTAnalyzer.getDeclarationName(statement))).toEqual([
            "Options", "Value", "Color", "helper", "Service", "named", "", "",
        ]);

        expect(ASTAnalyzer.getDeclarationName(ts.factory.createEmptyStatement())).toBe("");
    });

    it("detects modifiers and export/default export forms", () => {
        const file = sourceFile([
            "export default class DefaultClass {}",
            "export const value = 1;",
            "export = value;",
            "const local = 1;",
        ].join("\n"));

        const [defaultClass, exportedValue, exportAssignment, local] = file.statements;

        expect(ASTAnalyzer.hasModifier(defaultClass, ts.SyntaxKind.DefaultKeyword)).toBe(true);
        expect(ASTAnalyzer.hasModifier(local, ts.SyntaxKind.DefaultKeyword)).toBe(false);
        expect(ASTAnalyzer.isDefaultExport(defaultClass)).toBe(true);
        expect(ASTAnalyzer.isDefaultExport(exportAssignment)).toBe(true);
        expect(ASTAnalyzer.isExported(defaultClass)).toBe(true);
        expect(ASTAnalyzer.isExported(exportedValue)).toBe(true);
        expect(ASTAnalyzer.isExported(exportAssignment)).toBe(true);
        expect(ASTAnalyzer.isExported(local)).toBe(false);
    });
});