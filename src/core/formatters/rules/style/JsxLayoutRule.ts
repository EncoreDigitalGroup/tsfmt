/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {Node, SyntaxKind} from "ts-morph";
import {BaseFormattingRule} from "../../BaseFormattingRule";
import {FormatContext} from "../../FormatContext";
import {getCommentRanges, overlapsProtectedEdit, ProtectedRange} from "../../ProtectedRanges";

interface LayoutEdit {
    start: number;
    end: number;
    replacement: string;
}

type JsxNodeKind = SyntaxKind.JsxElement | SyntaxKind.JsxSelfClosingElement | SyntaxKind.JsxFragment;

/** AST-derived line levels used by StructuralIndentationRule for JSX token lines. */
export type JsxStructuralLineLevels = Map<number, number>;

/** Reflows structural JSX tokens without rewriting rendered JSX text. */
export class JsxLayoutRule extends BaseFormattingRule {
    readonly name = "JsxLayoutRule";

    private static attributes(node: Node): Node[] {
        if (node.getKind() === SyntaxKind.JsxElement) {
            return node.asKindOrThrow(SyntaxKind.JsxElement).getOpeningElement().getAttributes();
        }

        if (node.getKind() === SyntaxKind.JsxSelfClosingElement) {
            return node.asKindOrThrow(SyntaxKind.JsxSelfClosingElement).getAttributes();
        }

        return [];
    }

    private static children(node: Node): Node[] {
        if (node.getKind() === SyntaxKind.JsxElement) {
            return node.asKindOrThrow(SyntaxKind.JsxElement).getJsxChildren();
        }

        if (node.getKind() === SyntaxKind.JsxFragment) {
            return node.asKindOrThrow(SyntaxKind.JsxFragment).getJsxChildren();
        }

        return [];
    }

    private static closingNode(node: Node): Node | undefined {
        if (node.getKind() === SyntaxKind.JsxElement) {
            return node.asKindOrThrow(SyntaxKind.JsxElement).getClosingElement();
        }

        if (node.getKind() === SyntaxKind.JsxFragment) {
            return node.asKindOrThrow(SyntaxKind.JsxFragment).getClosingFragment();
        }

        return undefined;
    }

    private static openingNode(node: Node): Node {
        if (node.getKind() === SyntaxKind.JsxElement) {
            return node.asKindOrThrow(SyntaxKind.JsxElement).getOpeningElement();
        }

        if (node.getKind() === SyntaxKind.JsxFragment) {
            return node.asKindOrThrow(SyntaxKind.JsxFragment).getOpeningFragment();
        }

        return node;
    }

    private static terminatorNode(node: Node): Node | undefined {
        const opening = JsxLayoutRule.openingNode(node);

        if (node.getKind() === SyntaxKind.JsxSelfClosingElement) {
            return opening.getChildren().find(child => child.getKind() === SyntaxKind.SlashToken);
        }

        return opening.getChildren().find(child => child.getKind() === SyntaxKind.GreaterThanToken);
    }

    /** Builds line overrides for JSX token lines from the same structural model used by reflow. */
    static getStructuralLineLevels(
        context: FormatContext,
        emitted: number[],
        source: string,
    ): JsxStructuralLineLevels {
        const result: JsxStructuralLineLevels = new Map();
        const lineAt = (position: number): number => {
            let line = 0;

            for (let i = 0; i < position; i++) {
                if (source[i] === "\n") {
                    line++;
                }
            }

            return line;
        };

        const nodes = context.sourceFile.getDescendants().filter(node => {
            const kind = node.getKind();
            return kind === SyntaxKind.JsxElement || kind === SyntaxKind.JsxSelfClosingElement || kind === SyntaxKind.JsxFragment;
        }).sort((a, b) => a.getStart() - b.getStart() || b.getEnd() - a.getEnd());

        const visit = (node: Node, level?: number): void => {
            const ownOpening = JsxLayoutRule.openingNode(node);
            const openingLine = lineAt(ownOpening.getStart());
            const baseLevel = level ?? emitted[openingLine] ?? 0;
            const multiline = source.slice(node.getStart(), node.getEnd()).includes("\n");
            const openingLineStart = source.lastIndexOf("\n", ownOpening.getStart() - 1) + 1;
            const openingStartsLine = source.slice(openingLineStart, ownOpening.getStart()).trim() === "";
            if (multiline && openingStartsLine) {
                result.set(openingLine, baseLevel);
            }

            for (const attribute of JsxLayoutRule.attributes(node)) {
                const attributeLine = lineAt(attribute.getStart());
                if (attributeLine !== openingLine) {
                    result.set(attributeLine, baseLevel + 1);
                }
            }

            const endToken = JsxLayoutRule.terminatorNode(node);
            if (endToken) {
                const endLine = lineAt(endToken.getStart());
                if (endLine !== openingLine) {
                    result.set(endLine, baseLevel);
                }
            }

            const childLevel = baseLevel + 1;
            const hasLiteralText = JsxLayoutRule.children(node).some(child => child.getKind() === SyntaxKind.JsxText);

            for (const child of JsxLayoutRule.children(node)) {
                if (child.getKind() === SyntaxKind.JsxText) {
                    continue;
                }

                const childLine = lineAt(child.getStart());
                if (multiline && childLine !== openingLine) {
                    result.set(childLine, childLevel);
                }

                if (child.getKind() === SyntaxKind.JsxExpression && !hasLiteralText) {
                    const endLine = lineAt(child.getEnd() - 1);
                    if (multiline && endLine !== childLine) {
                        result.set(endLine, childLevel);
                    }
                }
            }

            const close = JsxLayoutRule.closingNode(node);
            if (close) {
                const closeLine = lineAt(close.getStart());
                if (closeLine !== openingLine) {
                    result.set(closeLine, baseLevel);
                }
            }
        };

        const levels = new Map<Node, number>();
        const jsxAncestor = (node: Node): { node: Node; nestedInExpression: boolean; } | undefined => {
            let parent = node.getParent();
            let nestedInExpression = false;

            while (parent) {
                if (parent.getKind() === SyntaxKind.JsxElement
                    || parent.getKind() === SyntaxKind.JsxSelfClosingElement
                    || parent.getKind() === SyntaxKind.JsxFragment) {
                    return {node: parent, nestedInExpression};
                }

                if (parent.getKind() === SyntaxKind.JsxExpression || parent.getKind() === SyntaxKind.JsxAttribute) {
                    nestedInExpression = true;
                }

                parent = parent.getParent();
            }

            return undefined;
        };

        for (const node of nodes) {
            const ownOpening = JsxLayoutRule.openingNode(node);
            const openingLine = lineAt(ownOpening.getStart());
            const ancestor = jsxAncestor(node);
            const level = ancestor
                ? (levels.get(ancestor.node)
                    ?? emitted[lineAt(JsxLayoutRule.openingNode(ancestor.node).getStart())]
                    ?? 0)
                    + (ancestor.nestedInExpression ? 2 : 1)
                : emitted[openingLine] ?? 0;
            levels.set(node, level);
            visit(node, level);
        }

        return result;
    }

    private addWhitespaceEdit(
        edits: LayoutEdit[],
        start: number,
        end: number,
        replacement: string,
        source: string,
        comments: ProtectedRange[],
    ): void {
        if (start > end || !/^[ \t\r\n]*$/.test(source.slice(start, end)) || overlapsProtectedEdit(start, end, comments)) {
            return;
        }

        if (source.slice(start, end) === replacement) {
            return;
        }

        edits.push({start, end, replacement});
    }

    private nodeKind(node: Node): JsxNodeKind | undefined {
        const kind = node.getKind();
        if (kind === SyntaxKind.JsxElement || kind === SyntaxKind.JsxSelfClosingElement || kind === SyntaxKind.JsxFragment) {
            return kind;
        }

        return undefined;
    }

    private lineStart(source: string, position: number): number {
        return source.lastIndexOf("\n", position - 1) + 1;
    }

    private exceedsLineWidth(node: Node, source: string, lineWidth: number): boolean {
        const lineStart = this.lineStart(source, node.getStart());
        return node.getEnd() - lineStart > lineWidth;
    }

    private hasLineBreak(source: string, start: number, end: number): boolean {
        return source.slice(start, end).includes("\n");
    }

    private hasMultilineAttribute(node: Node, source: string): boolean {
        return JsxLayoutRule.attributes(node).some(
            attribute => this.hasLineBreak(source, attribute.getStart(), attribute.getEnd())
        );
    }

    private hasInterestingDescendant(node: Node): boolean {
        return node.getDescendantsOfKind(SyntaxKind.JsxElement).length > 0
            || node.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement).length > 0
            || node.getDescendantsOfKind(SyntaxKind.JsxFragment).length > 0
            || node.getDescendantsOfKind(SyntaxKind.ArrowFunction).length > 0
            || node.getDescendantsOfKind(SyntaxKind.FunctionExpression).length > 0
            || node.getDescendantsOfKind(SyntaxKind.ConditionalExpression).length > 0;
    }

    private hasStructuralExpressionChild(node: Node, source: string): boolean {
        return JsxLayoutRule.children(node).some(child => {
            if (child.getKind() !== SyntaxKind.JsxExpression) {
                return child.getKind() === SyntaxKind.JsxElement
                    || child.getKind() === SyntaxKind.JsxSelfClosingElement
                    || child.getKind() === SyntaxKind.JsxFragment;
            }

            return this.hasInterestingDescendant(child) || this.hasLineBreak(source, child.getStart(), child.getEnd());
        });
    }

    private shouldExpand(node: Node, source: string, lineWidth: number): boolean {
        if (node.getKind() === SyntaxKind.JsxSelfClosingElement) {
            return this.exceedsLineWidth(node, source, lineWidth)
                || this.hasMultilineAttribute(node, source)
                || this.hasInterestingDescendant(node)
                || this.hasLineBreak(source, node.getStart(), node.getEnd());
        }

        const children = JsxLayoutRule.children(node);

        return this.exceedsLineWidth(node, source, lineWidth)
            || this.hasMultilineAttribute(node, source)
            || this.hasInterestingDescendant(node)
            || this.hasStructuralExpressionChild(node, source)
            || children.filter(child => child.getKind() !== SyntaxKind.JsxText).length > 1
            || this.hasLineBreak(source, node.getStart(), node.getEnd());
    }

    private hasLiteralJsxText(node: Node): boolean {
        return JsxLayoutRule.children(node).some(child => child.getKind() === SyntaxKind.JsxText);
    }

    private hasUnsafeJsxAncestor(node: Node, comments: ProtectedRange[]): boolean {
        let parent = node.getParent();
        while (parent) {
            const kind = parent.getKind();
            if (kind === SyntaxKind.JsxElement || kind === SyntaxKind.JsxFragment) {
                if (this.hasLiteralJsxText(parent) || overlapsProtectedEdit(
                    parent.getStart(),
                    parent.getEnd(),
                    comments,
                )) {
                    return true;
                }
            }

            parent = parent.getParent();
        }

        return false;
    }

    private hasUnsupportedReturn(node: Node, source: string, comments: ProtectedRange[]): boolean {
        let root = node;
        let parent = node.getParent();
        let statement: Node | undefined;

        while (parent) {
            const kind = parent.getKind();
            if (kind === SyntaxKind.JsxElement || kind === SyntaxKind.JsxSelfClosingElement || kind === SyntaxKind.JsxFragment) {
                root = parent;
            }

            if (kind === SyntaxKind.ReturnStatement) {
                statement = parent;
                break;
            }

            parent = parent.getParent();
        }

        if (!statement) {
            return false;
        }

        const expression = statement.getChildren().find(
            child => child.getStart() === root.getStart() && child.getEnd() === root.getEnd()
        );

        if (!expression) {
            return true;
        }

        const returnToken = statement.getFirstChildByKind(SyntaxKind.ReturnKeyword);
        if (!returnToken || !/^[ \t]*$/.test(source.slice(returnToken.getEnd(), root.getStart()))) {
            return true;
        }

        return comments.some(comment => statement!.getStart() <= comment.start && comment.end <= statement!.getEnd());
    }

    private tagNameEnd(node: Node): number | undefined {
        if (node.getKind() === SyntaxKind.JsxElement) {
            return node.asKindOrThrow(SyntaxKind.JsxElement).getOpeningElement().getTagNameNode().getEnd();
        }

        if (node.getKind() === SyntaxKind.JsxSelfClosingElement) {
            return node.asKindOrThrow(SyntaxKind.JsxSelfClosingElement).getTagNameNode().getEnd();
        }

        return undefined;
    }

    private terminatorStart(node: Node): number | undefined {
        return JsxLayoutRule.terminatorNode(node)?.getStart();
    }

    private layoutAttributes(node: Node, source: string, comments: ProtectedRange[], edits: LayoutEdit[]): void {
        const attributes = JsxLayoutRule.attributes(node);
        if (attributes.length === 0) {
            return;
        }

        const nameEnd = this.tagNameEnd(node);
        const terminator = this.terminatorStart(node);
        if (nameEnd === undefined || terminator === undefined) {
            return;
        }

        let previous = nameEnd;

        for (const attribute of attributes) {
            this.addWhitespaceEdit(edits, previous, attribute.getStart(), "\n", source, comments);
            previous = attribute.getEnd();
        }

        this.addWhitespaceEdit(edits, previous, terminator, "\n", source, comments);
    }

    private layoutChildren(node: Node, source: string, comments: ProtectedRange[], edits: LayoutEdit[]): void {
        if (node.getKind() === SyntaxKind.JsxSelfClosingElement) {
            return;
        }

        const opening = JsxLayoutRule.openingNode(node);
        const closing = JsxLayoutRule.closingNode(node);
        const children = JsxLayoutRule.children(node);
        if (!closing || children.length === 0) {
            return;
        }

        this.addWhitespaceEdit(edits, opening.getEnd(), children[0].getStart(), "\n", source, comments);

        for (let i = 1; i < children.length; i++) {
            this.addWhitespaceEdit(edits, children[i - 1].getEnd(), children[i].getStart(), "\n", source, comments);
        }

        this.addWhitespaceEdit(
            edits,
            children[children.length - 1].getEnd(),
            closing.getStart(),
            "\n",
            source,
            comments
        );
    }

    private returnStatement(node: Node): Node | undefined {
        const parent = node.getParent();
        if (parent?.getKind() !== SyntaxKind.ReturnStatement) {
            return undefined;
        }

        const expression = parent.getChildren().find(
            child => child.getStart() === node.getStart() && child.getEnd() === node.getEnd()
        );

        return expression ? parent : undefined;
    }

    private layoutReturnedExpression(node: Node, source: string, comments: ProtectedRange[], edits: LayoutEdit[]): void {
        const statement = this.returnStatement(node);
        if (!statement || overlapsProtectedEdit(node.getStart(), node.getEnd(), comments)) {
            return;
        }

        const returnToken = statement.getFirstChildByKind(SyntaxKind.ReturnKeyword);
        if (!returnToken || !/^[ \t]*$/.test(source.slice(returnToken.getEnd(), node.getStart()))) {
            return;
        }

        this.addWhitespaceEdit(edits, returnToken.getEnd(), node.getStart(), " (\n", source, comments);
        this.addWhitespaceEdit(edits, node.getEnd(), node.getEnd(), "\n)", source, comments);
    }

    private selectedEdits(edits: LayoutEdit[]): LayoutEdit[] {
        const selected: LayoutEdit[] = [];

        for (const edit of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
            if (selected.some(existing => existing.start < edit.end && edit.start < existing.end
                || existing.start === edit.end && existing.end === edit.start
                || existing.start === existing.end && existing.start === edit.start)) {
                continue;
            }

            selected.push(edit);
        }

        return selected;
    }

    override applyToContext(context: FormatContext): void {
        const config = this.getCodeStyleConfig();
        if (!config?.indentStyle || !config.indentWidth) {
            return;
        }

        const source = context.getText();
        const comments: ProtectedRange[] = getCommentRanges(context);
        const lineWidth = config.lineWidth ?? 120;
        const edits: LayoutEdit[] = [];
        const nodes = context.sourceFile.getDescendants().filter(node => this.nodeKind(node) !== undefined);

        // Outer JSX nodes are visited first. Their boundary edits do not overlap inner tag edits, so
        // each selected edit remains tied to an AST token range rather than a string parse.
        nodes.sort((a, b) => a.getStart() - b.getStart() || b.getEnd() - a.getEnd());

        for (const node of nodes) {
            if (!this.shouldExpand(node, source, lineWidth)
                || this.hasLiteralJsxText(node)
                || this.hasUnsafeJsxAncestor(node, comments)
                || this.hasUnsupportedReturn(node, source, comments)
                || overlapsProtectedEdit(node.getStart(), node.getEnd(), comments)) {
                continue;
            }

            this.layoutAttributes(node, source, comments, edits);
            this.layoutChildren(node, source, comments, edits);
            this.layoutReturnedExpression(node, source, comments, edits);
        }

        const selected = this.selectedEdits(edits);
        if (selected.length === 0) {
            return;
        }

        let proposed = source;

        for (const edit of [...selected].sort((a, b) => b.start - a.start)) {
            proposed = proposed.slice(0, edit.start) + edit.replacement + proposed.slice(edit.end);
        }

        if (proposed === source) {
            return;
        }

        context.sourceFile.replaceWithText(proposed);

        if (context.project.getProgram().getSyntacticDiagnostics(context.sourceFile).length > 0) {
            context.sourceFile.replaceWithText(source);
        }
    }
}