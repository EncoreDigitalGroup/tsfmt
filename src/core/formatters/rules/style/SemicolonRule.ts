/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {Node, SyntaxKind} from "ts-morph";
import {BaseFormattingRule} from "../../BaseFormattingRule";
import {FormatContext} from "../../FormatContext";
import {getProtectedRanges, overlapsProtectedEdit} from "../../ProtectedRanges";
import {selectTerminalSemicolonChange, TerminalSeparatorChange} from "../../TerminalSeparator";

// Declarations that end in a closing brace and must never carry a trailing semicolon.
const BRACE_DECLARATION_KINDS = new Set<SyntaxKind>([
    SyntaxKind.InterfaceDeclaration,
    SyntaxKind.ClassDeclaration,
    SyntaxKind.EnumDeclaration,
]);

/** Adds or removes semicolons based on configuration using the shared AST */
const TERMINAL_SEMICOLON_KINDS = new Set<SyntaxKind>([
    SyntaxKind.VariableStatement,
    SyntaxKind.ExpressionStatement,
    SyntaxKind.ReturnStatement,
    SyntaxKind.ThrowStatement,
    SyntaxKind.BreakStatement,
    SyntaxKind.ContinueStatement,
    SyntaxKind.ImportDeclaration,
    SyntaxKind.ExportDeclaration,
    SyntaxKind.TypeAliasDeclaration,
    SyntaxKind.PropertySignature,
    SyntaxKind.MethodSignature,
    SyntaxKind.CallSignature,
    SyntaxKind.ConstructSignature,
]);

export class SemicolonRule extends BaseFormattingRule {
    readonly name = "SemicolonRule";

    private isFinalTypeMember(node: Node): boolean {
        const parent = node.getParentIfKind(SyntaxKind.TypeLiteral)
            ?? node.getParentIfKind(SyntaxKind.InterfaceDeclaration);

        if (!parent) {
            return false;
        }

        const members = parent.getMembers();
        return members[members.length - 1]?.getEnd() === node.getEnd();
    }

    override applyToContext(context: FormatContext): void {
        const config = this.getCodeStyleConfig();
        if (!config?.semicolons) {
            return;
        }

        const semicolonMode = config.semicolons;
        const original = context.getText();
        const protectedRanges = getProtectedRanges(context);
        const changes = new Map<number, TerminalSeparatorChange>();
        const visit = (node: Node) => {
            const kind = node.getKind();
            if (TERMINAL_SEMICOLON_KINDS.has(kind)) {
                const change = semicolonMode === "always" && this.isFinalTypeMember(node)
                    ? undefined
                    : selectTerminalSemicolonChange(node, original, semicolonMode);

                if (change && !overlapsProtectedEdit(change.pos, change.end, protectedRanges)) {
                    changes.set(change.pos, change);
                }
            }

            // Remove incorrect semicolons from interfaces, classes, and enums
            if (BRACE_DECLARATION_KINDS.has(kind)) {
                const nodeEnd = node.getEnd();
                const hasSemicolon = original[nodeEnd] === ";";
                if (hasSemicolon) {
                    const change = {pos: nodeEnd, type: "remove" as const, end: nodeEnd + 1};
                    if (!overlapsProtectedEdit(change.pos, change.end, protectedRanges)) {
                        changes.set(change.pos, change);
                    }
                }
            }

            node.forEachChild(visit);
        };

        visit(context.sourceFile);

        if (changes.size === 0) {
            return;
        }

        const proposed = [...changes.values()]
            .sort((a, b) => b.pos - a.pos)
            .reduce((text, change) => change.type === "add"
                ? text.slice(0, change.pos) + ";" + text.slice(change.pos)
                : text.slice(0, change.pos) + text.slice(change.end), original);

        if (proposed === original) {
            return;
        }

        context.sourceFile.replaceWithText(proposed);

        if (context.project.getProgram().getSyntacticDiagnostics(context.sourceFile).length > 0) {
            context.sourceFile.replaceWithText(original);
        }
    }
}