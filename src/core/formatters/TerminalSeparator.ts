/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {Node} from "ts-morph";

export interface TerminalSeparatorChange {
    pos: number;
    end: number;
    type: "add" | "remove";
}

export type SemicolonMode = "always" | "never";

/** Selects a grammar-safe semicolon edit from the owning node's terminal token. */
export function selectTerminalSemicolonChange(node: Node, source: string, mode: SemicolonMode): TerminalSeparatorChange | undefined {
    const nodeEnd = node.getEnd();
    const owningText = source.slice(node.getStart(), nodeEnd);
    const terminal = owningText[owningText.length - 1];
    if (mode === "always" && terminal !== ";" && terminal !== ",") {
        return {pos: nodeEnd, type: "add", end: nodeEnd};
    }

    if (mode === "never" && terminal === ";") {
        return {pos: nodeEnd - 1, type: "remove", end: nodeEnd};
    }

    return undefined;
}