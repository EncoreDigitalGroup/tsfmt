/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {Node, SyntaxKind} from "ts-morph";
import {BaseFormattingRule} from "../../BaseFormattingRule";
import {FormatContext} from "../../FormatContext";
import {getProtectedRanges, overlapsProtectedEdit, ProtectedRange} from "../../ProtectedRanges";

interface DelimitedList {
    elements: Node[];
    openPos: number;
    closePos: number;
    es5: boolean;
    allowsTrailingComma: boolean;
}

interface SeparatorEdit {
    pos: number;
    end: number;
    type: "add" | "remove";
}

/** Normalizes final commas in supported multiline TypeScript lists. */
export class TrailingCommaRule extends BaseFormattingRule {
    readonly name = "TrailingCommaRule";

    private getDelimitedList(
        node: Node,
        elements: Node[],
        openKind: SyntaxKind,
        closeKind: SyntaxKind,
        es5: boolean,
        allowsTrailingComma = true,
    ): DelimitedList | undefined {
        if (elements.length === 0) {
            return undefined;
        }

        const children = node.getChildren();
        const open = children.find(child => child.getKind() === openKind);
        const close = children.find(
            child => child.getKind() === closeKind && (!open || child.getStart() > open.getStart())
        );

        if (!open || !close) {
            return undefined;
        }

        return {elements, openPos: open.getStart(), closePos: close.getStart(), es5, allowsTrailingComma};
    }

    private isRestElement(element: Node): boolean {
        return element.getKind() === SyntaxKind.RestType
            || element.getFirstChildByKind(SyntaxKind.DotDotDotToken) !== undefined;
    }

    private collectList(node: Node, list: DelimitedList, source: string, mode: "none" | "es5" | "all", protectedRanges: ProtectedRange[], edits: Map<number, SeparatorEdit>): void {
        const last = list.elements[list.elements.length - 1];
        if (!last || !source.slice(list.openPos, list.closePos).includes("\n")) {
            return;
        }

        const commas = node.getDescendantsOfKind(SyntaxKind.CommaToken);
        const finalComma = commas.find(comma => comma.getStart() >= last.getEnd() && comma.getEnd() <= list.closePos);
        const wantsComma = list.allowsTrailingComma && (mode === "all" || mode === "es5" && list.es5);

        if (finalComma && (mode === "none" || !list.allowsTrailingComma)) {
            const edit = {pos: finalComma.getStart(), end: finalComma.getEnd(), type: "remove" as const};
            if (!overlapsProtectedEdit(edit.pos, edit.end, protectedRanges) && ![...edits.values()].some(
                existing => existing.pos < edit.end && edit.pos < existing.end
            )) {
                edits.set(edit.pos, edit);
            }

            return;
        }

        if (!finalComma && wantsComma && !this.isRestElement(last)) {
            const edit = {pos: last.getEnd(), end: last.getEnd(), type: "add" as const};
            if (!overlapsProtectedEdit(edit.pos, edit.end, protectedRanges) && ![...edits.values()].some(
                existing => existing.pos === edit.pos
            )) {
                edits.set(edit.pos, edit);
            }
        }
    }

    override applyToContext(context: FormatContext): void {
        const mode = this.getCodeStyleConfig()?.trailingCommas;
        if (!mode) {
            return;
        }

        const original = context.getText();
        const protectedRanges = getProtectedRanges(context);
        const edits = new Map<number, SeparatorEdit>();
        const visit = (node: Node) => {
            const kind = node.getKind();
            if (kind === SyntaxKind.ObjectLiteralExpression) {
                const object = node.asKindOrThrow(SyntaxKind.ObjectLiteralExpression);
                const list = this.getDelimitedList(
                    node,
                    object.getProperties(),
                    SyntaxKind.OpenBraceToken,
                    SyntaxKind.CloseBraceToken,
                    true
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            } else if (kind === SyntaxKind.ArrayLiteralExpression) {
                const array = node.asKindOrThrow(SyntaxKind.ArrayLiteralExpression);
                const list = this.getDelimitedList(
                    node,
                    array.getElements(),
                    SyntaxKind.OpenBracketToken,
                    SyntaxKind.CloseBracketToken,
                    true
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            } else if (kind === SyntaxKind.CallExpression || kind === SyntaxKind.NewExpression) {
                const argumented = node as Node & { getArguments(): Node[]; };
                const list = this.getDelimitedList(
                    node,
                    argumented.getArguments(),
                    SyntaxKind.OpenParenToken,
                    SyntaxKind.CloseParenToken,
                    false,
                    false
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            } else if (kind === SyntaxKind.TupleType) {
                const tuple = node.asKindOrThrow(SyntaxKind.TupleType);
                const list = this.getDelimitedList(
                    node,
                    tuple.getElements(),
                    SyntaxKind.OpenBracketToken,
                    SyntaxKind.CloseBracketToken,
                    false
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            }

            if (Node.isParametered(node)) {
                const list = this.getDelimitedList(
                    node,
                    node.getParameters(),
                    SyntaxKind.OpenParenToken,
                    SyntaxKind.CloseParenToken,
                    false
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            }

            if (Node.isTypeParametered(node)) {
                const list = this.getDelimitedList(
                    node,
                    node.getTypeParameters(),
                    SyntaxKind.LessThanToken,
                    SyntaxKind.GreaterThanToken,
                    false
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            }

            if (Node.isTypeArgumented(node)) {
                const list = this.getDelimitedList(
                    node,
                    node.getTypeArguments(),
                    SyntaxKind.LessThanToken,
                    SyntaxKind.GreaterThanToken,
                    false
                );

                if (list) {
                    this.collectList(node, list, original, mode, protectedRanges, edits);
                }
            }

            node.forEachChild(visit);
        };

        visit(context.sourceFile);

        if (edits.size === 0) {
            return;
        }

        const proposed = [...edits.values()]
            .sort((a, b) => b.pos - a.pos)
            .reduce((text, edit) => edit.type === "add"
                ? text.slice(0, edit.pos) + "," + text.slice(edit.pos)
                : text.slice(0, edit.pos) + text.slice(edit.end), original);

        if (proposed === original) {
            return;
        }

        context.sourceFile.replaceWithText(proposed);

        if (context.project.getProgram().getSyntacticDiagnostics(context.sourceFile).length > 0) {
            context.sourceFile.replaceWithText(original);
        }
    }
}