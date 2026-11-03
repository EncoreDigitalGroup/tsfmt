/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {FormatContext} from "../FormatContext";
import {findRangeContaining, getProtectedLineIndices, overlapsProtectedRange, rangesOverlap} from "../LineProtection";
import {getCommentRanges, getProtectedRanges, overlapsProtectedEdit} from "../ProtectedRanges";

describe("LineProtection", () => {
    it("treats protected ranges as half-open at both boundaries", () => {
        const ranges = [{start: 3, end: 7}];

        expect(findRangeContaining(ranges, 2)).toBeUndefined();
        expect(findRangeContaining(ranges, 3)).toEqual(ranges[0]);
        expect(findRangeContaining(ranges, 6)).toEqual(ranges[0]);
        expect(findRangeContaining(ranges, 7)).toBeUndefined();
        expect(rangesOverlap(0, 3, 3, 7)).toBe(false);
        expect(rangesOverlap(3, 4, 3, 7)).toBe(true);
        expect(overlapsProtectedRange(7, 9, ranges)).toBe(false);
        expect(overlapsProtectedRange(6, 8, ranges)).toBe(true);
    });

    it("marks only lines whose character spans overlap protected content", () => {
        const text = "first\nsecond\nthird";
        expect(getProtectedLineIndices(text, [{start: 6, end: 10}])).toEqual(new Set([1]));
        expect(getProtectedLineIndices(text, [])).toEqual(new Set());
    });

    it("protects zero-width edits inside a comment and allows edits at its end", () => {
        const ranges = [{start: 4, end: 10}];

        expect(overlapsProtectedEdit(6, 6, ranges)).toBe(true);
        expect(overlapsProtectedEdit(10, 10, ranges)).toBe(false);
        expect(overlapsProtectedEdit(6, 8, ranges)).toBe(true);
        expect(overlapsProtectedEdit(10, 11, ranges)).toBe(false);
    });

    it("combines AST protected ranges with comment ranges", () => {
        const context = new FormatContext("const value = `template`; // comment", "test.ts");
        const comments = getCommentRanges(context);
        const protectedRanges = getProtectedRanges(context);

        expect(comments.length).toBeGreaterThan(0);
        expect(protectedRanges).toEqual(expect.arrayContaining([{start: 14, end: 24}, comments[0]]));
    });
});