/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {Node, SyntaxKind} from "ts-morph";
import {BaseFormattingRule} from "../../BaseFormattingRule";
import {FormatContext} from "../../FormatContext";
import {getCommentRanges, overlapsProtectedEdit, ProtectedRange} from "../../ProtectedRanges";

type LayoutKind = "list" | "parameters" | "conditional";

interface Candidate {
    node: Node;
    kind: LayoutKind;
    start: number;
    end: number;
    openEnd?: number;
    closeStart?: number;
    elements: Node[];
}

interface LayoutEdit {
    start: number;
    end: number;
    replacement: string;
}

/** Wraps long, non-JSX TypeScript expressions without printing unrelated source text. */
export class ReadableLayoutRule extends BaseFormattingRule {
    readonly name = "ReadableLayoutRule";

    private hasLineBreak(source: string, start: number, end: number): boolean {
        return source.slice(start, end).includes("\n");
    }

    private lineAt(starts: number[], position: number): number {
        let low = 0;
        let high = starts.length - 1;
        while (low <= high) {
            const middle = Math.floor((low + high) / 2);
            if (starts[middle] <= position) {
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }

        return Math.max(0, high);
    }

    private candidateNeedsWrap(candidate: Candidate, source: string, starts: number[], lineWidth: number, prefixLength?: number): boolean {
        if (this.hasLineBreak(source, candidate.start, candidate.end)) {
            return false;
        }

        const lineStart = starts[this.lineAt(starts, candidate.start)] ?? 0;
        const prefix = prefixLength ?? candidate.start - lineStart;
        return prefix + (candidate.end - candidate.start) > lineWidth;
    }

    private applyNested(
        start: number,
        end: number,
        text: string,
        baseIndent: string,
        prefixLength: number,
        source: string,
        starts: number[],
        lineWidth: number,
        candidates: Candidate[],
        forceBranchLayouts = false,
        excluded?: Candidate,
    ): string {
        const nested = candidates
            .filter(candidate => candidate !== excluded && candidate.start >= start && candidate.end <= end)
            .filter(candidate => !candidates.some(other => other !== candidate
                && other.start >= start
                && other.end <= end
                && other.start <= candidate.start
                && other.end >= candidate.end
                && (other.start !== candidate.start || other.end !== candidate.end)))
            .filter(candidate => (forceBranchLayouts
                && (candidate.kind === "conditional"
                    || candidate.node.getKind() === SyntaxKind.CallExpression
                    || candidate.node.getKind() === SyntaxKind.NewExpression))
                || this.candidateNeedsWrap(candidate, source, starts, lineWidth, prefixLength + candidate.start - start))
            .sort((a, b) => b.start - a.start);

        for (const child of nested) {
            const childPrefix = prefixLength + child.start - start;
            const replacement = this.renderCandidate(
                child,
                baseIndent,
                childPrefix,
                source,
                starts,
                lineWidth,
                candidates
            );

            text = text.slice(0, child.start - start) + replacement + text.slice(child.end - start);
        }

        return text;
    }

    private lineStarts(source: string): number[] {
        const starts = [0];

        for (let i = 0; i < source.length; i++) {
            if (source[i] === "\n") {
                starts.push(i + 1);
            }
        }

        return starts;
    }

    private directDelimiter(node: Node, kind: SyntaxKind, after = -1): Node | undefined {
        return node.getChildren().find(child => child.getKind() === kind && child.getStart() > after);
    }

    private lineIndent(source: string, starts: number[], position: number): string {
        const start = starts[this.lineAt(starts, position)] ?? 0;
        return source.slice(start, position).match(/^[ \t]*/)?.[0] ?? "";
    }

    private inlineText(source: string): string {
        return source.replace(/\s+/g, " ").trim();
    }

    private indentUnit(): string {
        const config = this.getCodeStyleConfig();
        return config?.indentStyle === "tab" ? "\t" : " ".repeat(config?.indentWidth ?? 4);
    }

    private separator(source: string, element: Node, boundary: number, fallback: string): string {
        const between = source.slice(element.getEnd(), boundary);
        const match = between.match(/[;,]/);
        return match?.[0] ?? fallback;
    }

    private renderTypeLiteral(typeLiteral: Node, source: string, baseIndent: string): string {
        const members = typeLiteral.asKindOrThrow(SyntaxKind.TypeLiteral).getMembers();
        const memberIndent = baseIndent + this.indentUnit() + this.indentUnit();
        const closingIndent = baseIndent + this.indentUnit();
        const lines = members.map((member, index) => {
            const text = this.inlineText(source.slice(member.getStart(), member.getEnd()));
            const separator = index + 1 < members.length && !/[;,]$/.test(text) ? ";" : "";
            return memberIndent + text + separator;
        });

        return `{\n${lines.join("\n")}\n${closingIndent}}`;
    }

    /** Normalize malformed multiline type arguments before wrapping ordinary expressions. */
    private formatMultilineTypeArguments(context: FormatContext, source: string, starts: number[]): void {
        const edits: LayoutEdit[] = [];

        for (const node of context.sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
            const typeArgumented = node as Node & { getTypeArguments(): Node[]; };
            const typeArguments = typeArgumented.getTypeArguments();
            const typeLiteralIndex = typeArguments.findIndex(argument => argument.getKind() === SyntaxKind.TypeLiteral);
            const open = this.directDelimiter(node, SyntaxKind.LessThanToken);
            const close = open ? this.directDelimiter(node, SyntaxKind.GreaterThanToken, open.getStart()) : undefined;
            if (typeLiteralIndex === -1 || !open || !close || !this.hasLineBreak(
                source,
                open.getStart(),
                close.getEnd()
            )) {
                continue;
            }

            const baseIndent = this.lineIndent(source, starts, node.getStart());
            const before = typeArguments.slice(0, typeLiteralIndex)
                .map(argument => this.inlineText(source.slice(argument.getStart(), argument.getEnd())));

            const after = typeArguments.slice(typeLiteralIndex + 1)
                .map(argument => this.inlineText(source.slice(argument.getStart(), argument.getEnd())));

            const typeLiteral = this.renderTypeLiteral(typeArguments[typeLiteralIndex], source, baseIndent);
            const argumentsText = [...before, typeLiteral, ...after].join(", ");

            edits.push({start: open.getStart(), end: close.getEnd(), replacement: `<${argumentsText}>`});

            const firstArgument = node.getArguments()[0];
            const callOpen = this.directDelimiter(node, SyntaxKind.OpenParenToken, close.getStart());
            if (firstArgument?.getKind() === SyntaxKind.ObjectLiteralExpression && callOpen) {
                edits.push({
                    start: close.getEnd(),
                    end: firstArgument.getStart(),
                    replacement: `(\n${baseIndent}${this.indentUnit()}`,
                });
            }
        }

        if (edits.length === 0) {
            return;
        }

        const proposed = edits.sort((left, right) => right.start - left.start)
            .reduce((text, edit) => text.slice(0, edit.start) + edit.replacement + text.slice(edit.end), source);
        context.sourceFile.replaceWithText(proposed);

        if (context.project.getProgram().getSyntacticDiagnostics(context.sourceFile).length > 0) {
            context.sourceFile.replaceWithText(source);
        }
    }

    private isOwnedByDestructuredParam(parameters: Node[]): boolean {
        if (parameters.length !== 1) {
            return false;
        }

        const name = (parameters[0] as Node & { getNameNode(): Node; }).getNameNode();
        return name.getKind() === SyntaxKind.ObjectBindingPattern && name.getText().includes("\n");
    }

    private getCandidate(node: Node): Candidate | undefined {
        const kind = node.getKind();
        if (kind === SyntaxKind.TypeLiteral) {
            const typeLiteral = node.asKindOrThrow(SyntaxKind.TypeLiteral);
            const open = this.directDelimiter(node, SyntaxKind.OpenBraceToken);
            const close = open ? this.directDelimiter(node, SyntaxKind.CloseBraceToken, open.getStart()) : undefined;
            const elements = typeLiteral.getMembers();
            if (open && close && elements.length > 0) {
                return {
                    node,
                    kind: "list",
                    start: node.getStart(),
                    end: node.getEnd(),
                    openEnd: open.getEnd(),
                    closeStart: close.getStart(),
                    elements,
                };
            }
        }

        if (kind === SyntaxKind.ObjectLiteralExpression) {
            const object = node.asKindOrThrow(SyntaxKind.ObjectLiteralExpression);
            const open = this.directDelimiter(node, SyntaxKind.OpenBraceToken);
            const close = open ? this.directDelimiter(node, SyntaxKind.CloseBraceToken, open.getStart()) : undefined;
            const elements = object.getProperties();
            if (open && close && elements.length > 0) {
                return {
                    node,
                    kind: "list",
                    start: node.getStart(),
                    end: node.getEnd(),
                    openEnd: open.getEnd(),
                    closeStart: close.getStart(),
                    elements,
                };
            }
        }

        if (kind === SyntaxKind.CallExpression || kind === SyntaxKind.NewExpression) {
            const argumented = node as Node & { getArguments(): Node[]; };
            const open = this.directDelimiter(node, SyntaxKind.OpenParenToken);
            const close = open ? this.directDelimiter(node, SyntaxKind.CloseParenToken, open.getStart()) : undefined;
            const elements = argumented.getArguments();
            if (open && close && elements.length > 0) {
                return {
                    node,
                    kind: "list",
                    start: node.getStart(),
                    end: node.getEnd(),
                    openEnd: open.getEnd(),
                    closeStart: close.getStart(),
                    elements,
                };
            }
        }

        if (kind === SyntaxKind.FunctionDeclaration || kind === SyntaxKind.FunctionExpression || kind === SyntaxKind.ArrowFunction) {
            const parametered = node as Node & { getParameters(): Node[]; };
            const open = this.directDelimiter(node, SyntaxKind.OpenParenToken);
            const close = open ? this.directDelimiter(node, SyntaxKind.CloseParenToken, open.getStart()) : undefined;
            const elements = parametered.getParameters();
            if (open && close && elements.length > 0 && !this.isOwnedByDestructuredParam(elements)) {
                return {
                    node,
                    kind: "parameters",
                    start: open.getStart(),
                    end: close.getEnd(),
                    openEnd: open.getEnd(),
                    closeStart: close.getStart(),
                    elements,
                };
            }
        }

        if (kind === SyntaxKind.ConditionalExpression) {
            return {node, kind: "conditional", start: node.getStart(), end: node.getEnd(), elements: []};
        }

        return undefined;
    }

    private isSingleObjectArgument(candidate: Candidate): boolean {
        return candidate.kind === "list"
            && (candidate.node.getKind() === SyntaxKind.CallExpression || candidate.node.getKind() === SyntaxKind.NewExpression)
            && candidate.elements.length === 1
            && (candidate.elements[0].getKind() === SyntaxKind.ObjectLiteralExpression
                || candidate.elements[0].getKind() === SyntaxKind.TypeLiteral);
    }

    private renderCandidate(
        candidate: Candidate,
        baseIndent: string,
        prefixLength: number,
        source: string,
        starts: number[],
        lineWidth: number,
        candidates: Candidate[],
    ): string {
        if (candidate.kind === "conditional") {
            return this.renderConditional(candidate, baseIndent, prefixLength, source, starts, lineWidth, candidates);
        }

        return this.renderList(candidate, baseIndent, prefixLength, source, starts, lineWidth, candidates);
    }

    override applyToContext(context: FormatContext): void {
        const config = this.getCodeStyleConfig();
        if (!config?.indentStyle || !config.indentWidth) {
            return;
        }

        const initial = context.getText();
        const lineWidth = config.lineWidth ?? 120;
        const initialStarts = this.lineStarts(initial);
        this.formatMultilineTypeArguments(context, initial, initialStarts);

        const original = context.getText();
        const starts = this.lineStarts(original);
        const comments: ProtectedRange[] = getCommentRanges(context);
        const candidates: Candidate[] = [];
        const visit = (node: Node): void => {
            const candidate = this.getCandidate(node);
            if (candidate && !overlapsProtectedEdit(candidate.start, candidate.end, comments)) {
                candidates.push(candidate);
            }

            node.forEachChild(visit);
        };

        visit(context.sourceFile);

        const triggered = candidates.filter(candidate => {
            if (this.candidateNeedsWrap(candidate, original, starts, lineWidth)) {
                return true;
            }

            // A query/options object is a deliberate layout boundary even when its compact source
            // happens to fit: the spread plus a second property would otherwise hide the option
            // boundary in a dense call.
            return candidate.node.getKind() === SyntaxKind.ObjectLiteralExpression
                && candidate.node.getParent()?.getKind() === SyntaxKind.CallExpression
                && candidate.node.asKindOrThrow(SyntaxKind.ObjectLiteralExpression).getProperties()
                .some(property => property.getKind() === SyntaxKind.SpreadAssignment);
        });

        const roots: Candidate[] = [];

        for (const candidate of triggered.sort((a, b) => a.start - b.start || b.end - a.end)) {
            if (roots.some(root => root.start <= candidate.start && root.end >= candidate.end)) {
                continue;
            }

            // An object argument owns its own readable layout. Keeping a one-object call inline
            // avoids turning `useQuery({ ... })` into a second, unrelated wrapper.
            const isSingleObjectArgument = this.isSingleObjectArgument(candidate);
            if (isSingleObjectArgument && triggered.some(
                child => child.start === candidate.elements[0].getStart() && child.end === candidate.elements[0].getEnd()
            )) {
                continue;
            }

            roots.push(candidate);
        }

        if (roots.length === 0) {
            return;
        }

        const edits: LayoutEdit[] = roots
            .sort((a, b) => b.start - a.start)
            .map(candidate => {
                const indent = this.lineIndent(original, starts, candidate.start);
                const lineStart = starts[this.lineAt(starts, candidate.start)] ?? 0;
                const prefixLength = candidate.start - lineStart;

                return {
                    start: candidate.start,
                    end: candidate.end,
                    replacement: this.renderCandidate(
                        candidate,
                        indent,
                        prefixLength,
                        original,
                        starts,
                        lineWidth,
                        candidates
                    ),
                };
            });

        let proposed = original;

        for (const edit of edits) {
            proposed = proposed.slice(0, edit.start) + edit.replacement + proposed.slice(edit.end);
        }

        if (proposed === original) {
            return;
        }

        context.sourceFile.replaceWithText(proposed);

        const diagnostics = context.project.getProgram().getSyntacticDiagnostics(context.sourceFile);
        if (diagnostics.length > 0) {
            context.sourceFile.replaceWithText(original);
        }
    }

    private isRestElement(element: Node): boolean {
        return element.getFirstChildByKind(SyntaxKind.DotDotDotToken) !== undefined;
    }

    private fallbackSeparator(candidate: Candidate, element: Node, isLast: boolean): string {
        if (candidate.node.getKind() === SyntaxKind.TypeLiteral) {
            return ";";
        }

        if (!isLast) {
            return ",";
        }

        if (this.isRestElement(element)) {
            return "";
        }

        const trailingCommas = this.getCodeStyleConfig()?.trailingCommas ?? "all";
        const objectLiteral = candidate.node.getKind() === SyntaxKind.ObjectLiteralExpression;
        return trailingCommas === "all" || trailingCommas === "es5" && objectLiteral ? "," : "";
    }

    private renderConditional(
        candidate: Candidate,
        baseIndent: string,
        prefixLength: number,
        source: string,
        starts: number[],
        lineWidth: number,
        candidates: Candidate[],
    ): string {
        const conditional = candidate.node.asKindOrThrow(SyntaxKind.ConditionalExpression);
        const question = conditional.getQuestionToken().getStart();
        const colon = conditional.getColonToken().getStart();
        const condition = this.applyNested(
            candidate.start,
            question,
            source.slice(candidate.start, question).trim(),
            baseIndent,
            prefixLength,
            source,
            starts,
            lineWidth,
            candidates,
            false,
            candidate
        );

        const branchIndent = baseIndent + this.indentUnit();
        const whenTrue = this.applyNested(
            conditional.getWhenTrue().getStart(),
            colon,
            source.slice(conditional.getWhenTrue().getStart(), colon).trim(),
            branchIndent,
            branchIndent.length + 2,
            source,
            starts,
            lineWidth,
            candidates,
            true,
            candidate
        );

        const whenFalse = this.applyNested(
            conditional.getWhenFalse().getStart(),
            candidate.end,
            source.slice(conditional.getWhenFalse().getStart(), candidate.end).trim(),
            branchIndent,
            branchIndent.length + 2,
            source,
            starts,
            lineWidth,
            candidates,
            true,
            candidate
        );

        return condition
            + "\n"
            + branchIndent
            + "? "
            + whenTrue
            + "\n"
            + branchIndent
            + ": "
            + whenFalse;
    }

    private renderList(
        candidate: Candidate,
        baseIndent: string,
        prefixLength: number,
        source: string,
        starts: number[],
        lineWidth: number,
        candidates: Candidate[],
    ): string {
        const openEnd = candidate.openEnd!;
        const closeStart = candidate.closeStart!;
        const indentUnit = this.indentUnit();
        const memberIndent = baseIndent + indentUnit;
        const lines: string[] = [];

        for (let i = 0; i < candidate.elements.length; i++) {
            const element = candidate.elements[i];
            const boundary = i + 1 < candidate.elements.length ? candidate.elements[i + 1].getStart() : closeStart;
            let text = source.slice(element.getStart(), element.getEnd()).trim();
            const terminal = text.match(/[;,]$/)?.[0];
            if (terminal) {
                text = text.slice(0, -1).trimEnd();
            }

            text = this.applyNested(
                element.getStart(),
                element.getEnd(),
                text,
                memberIndent,
                memberIndent.length,
                source,
                starts,
                lineWidth,
                candidates
            );

            lines.push(memberIndent + text + (terminal ?? this.separator(source, element, boundary, this.fallbackSeparator(
                candidate,
                element,
                i === candidate.elements.length - 1
            ))));
        }

        return source.slice(candidate.start, openEnd)
            + "\n"
            + lines.join("\n")
            + "\n"
            + baseIndent
            + source.slice(closeStart, candidate.end);
    }
}