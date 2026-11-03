/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {DependencyNode, DependencyResolver} from "../DependencyResolver";

type Item = { name: string; dependencies?: Set<string>; };

describe("DependencyResolver", () => {
    it("builds a graph, filters unknown dependencies, and skips unnamed items", () => {
        const graph = DependencyResolver.buildGraph(
            [
                {name: "consumer", dependencies: new Set(["dependency", "external"])},
                {name: "dependency", dependencies: new Set()},
                {name: "", dependencies: new Set(["consumer"])},
            ],
            item => item.name,
            item => item.dependencies ?? new Set()
        );

        expect([...graph.nodes.keys()]).toEqual(["consumer", "dependency"]);
        expect(graph.nodes.get("consumer")?.dependencies).toEqual(new Set(["dependency"]));
        expect(graph.circularGroups).toEqual([]);
    });

    it("finds multi-node and self-referential cycles", () => {
        const graph = DependencyResolver.buildGraph(
            [
                {name: "a", dependencies: new Set(["b"])},
                {name: "b", dependencies: new Set(["a"])},
                {name: "self", dependencies: new Set(["self"])},
            ],
            item => item.name,
            item => item.dependencies ?? new Set()
        );

        expect(graph.circularGroups).toHaveLength(2);
        expect(graph.circularGroups).toContainEqual(new Set(["a", "b"]));
        expect(graph.circularGroups).toContainEqual(new Set(["self"]));
    });

    it("sorts dependencies first and preserves circular groups without recursion failure", () => {
        const graph = DependencyResolver.buildGraph(
            [
                {name: "consumer", dependencies: new Set(["dependency"])},
                {name: "dependency", dependencies: new Set()},
                {name: "a", dependencies: new Set(["b"])},
                {name: "b", dependencies: new Set(["a"])},
            ],
            item => item.name,
            item => item.dependencies ?? new Set()
        );

        expect(DependencyResolver.topologicalSort(graph, ["consumer", "dependency", "a", "b"])).toEqual([
            "dependency", "consumer", "a", "b",
        ]);
    });

    it("returns safely when topological input contains an unmarked cycle or missing node", () => {
        const nodes = new Map<string, DependencyNode>([
            ["a", {name: "a", dependencies: new Set(["b"]), originalIndex: 0, sortedIndex: 0}],
            ["b", {name: "b", dependencies: new Set(["a"]), originalIndex: 1, sortedIndex: 1}],
        ]);

        expect(DependencyResolver.topologicalSort({nodes, circularGroups: []}, ["missing", "a"])).toEqual([]);
    });

    it("reorders items with dependencies and appends items that have no graph name", () => {
        const items: Item[] = [
            {name: "consumer", dependencies: new Set(["dependency"])},
            {name: "dependency", dependencies: new Set()},
            {name: "", dependencies: new Set()},
        ];

        expect(DependencyResolver.reorderWithDependencies(items, item => item.name)).toEqual([
            items[1], items[0], items[2],
        ]);
    });

    it("uses an empty dependency set when an item has no dependency property", () => {
        const items = [{name: "first"}, {name: "second"}];
        expect(DependencyResolver.reorderWithDependencies(items, item => item.name)).toEqual(items);
    });
});