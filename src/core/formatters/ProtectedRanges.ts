/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {FormatContext} from "./FormatContext";

export interface ProtectedRange {
    start: number;
    end: number;
}

/** Returns comment ranges that terminal-separator and layout rules must not edit. */
export function getCommentRanges(context: FormatContext): ProtectedRange[] {
    const ranges: ProtectedRange[] = [];
    const nodes = [context.sourceFile, ...context.sourceFile.getDescendants()];
    for (const node of nodes) {
        for (const comment of [...node.getLeadingCommentRanges(), ...node.getTrailingCommentRanges()]) {
            ranges.push({start: comment.getPos(), end: comment.getEnd()});
        }
    }

    return ranges;
}

/** Returns JSX, template, and comment ranges that terminal-separator rules must not edit. */
export function getProtectedRanges(context: FormatContext): ProtectedRange[] {
    return [...context.getProtectedRanges(), ...getCommentRanges(context)];
}

/** Returns whether an edit overlaps a protected range, including zero-width insertions. */
export function overlapsProtectedEdit(start: number, end: number, ranges: ProtectedRange[]): boolean {
    return ranges.some(range => start < range.end && end > range.start
        || start === end && start >= range.start && start < range.end);
}