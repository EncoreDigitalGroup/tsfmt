/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {ConfigDefaults, CoreConfig} from "../../../../config";
import {Container} from "../../../../di";
import {FormatContext} from "../../../FormatContext";
import {ClassMemberSortingRule} from "../ClassMemberSortingRule";

describe("ClassMemberSortingRule", () => {
    function run(source: string, filePath: string, config: CoreConfig): string {
        const container = new Container();
        container.singleton<CoreConfig>(config);

        const rule = new ClassMemberSortingRule(container);
        const context = new FormatContext(source, filePath);
        rule.applyToContext(context);

        return context.getText();
    }

    function defaultConfig(): CoreConfig {
        return {...ConfigDefaults.getDefaultConfig()};
    }

    function runWith(source: string, config: CoreConfig): string {
        return run(source, "class.ts", config);
    }

    describe("applyToContext", () => {
        it("reorders members and preserves the class body's indentation (never flattens to column 0)", () => {
            const input = `class Widget {
    render() {
        return 1;
    }

    constructor() {
        this.value = 0;
    }

    static defaultLabel = "widget";

    value: number;
}
`;

            const result = run(input, "widget.ts", defaultConfig());

            // Reordering did happen: the static property now comes first.
            expect(result.indexOf("static defaultLabel")).toBeLessThan(result.indexOf("value: number"));
            expect(result.indexOf("value: number")).toBeLessThan(result.indexOf("constructor()"));
            expect(result.indexOf("constructor()")).toBeLessThan(result.indexOf("render()"));

            // Every reordered member starts indented one level into the class body, not at column 0.
            expect(result).not.toMatch(/^static defaultLabel/m);
            expect(result).not.toMatch(/^value: number/m);
            expect(result).not.toMatch(/^constructor\(\)/m);
            expect(result).not.toMatch(/^render\(\)/m);
            expect(result).toContain("\n    static defaultLabel");
            expect(result).toContain("\n    value: number");
            expect(result).toContain("\n    constructor()");
            expect(result).toContain("\n    render()");
        });

        it("preserves a JSX render body verbatim (including its internal indentation) after reordering a .tsx class component's members", () => {
            const input = `class Widget extends React.Component {
    render() {
        return (
            <div className="widget">
                <span>{this.value}</span>
            </div>
        );
    }

    constructor(props: any) {
        super(props);
        this.value = 0;
    }

    static defaultLabel = "widget";

    value: number;
}
`;

            const result = run(input, "widget.tsx", defaultConfig());

            // Reordering happened (render is no longer the first member).
            expect(result.indexOf("static defaultLabel")).toBeLessThan(result.indexOf("render()"));

            // The render method itself is re-indented to the class body's indent, not column 0.
            expect(result).toContain("\n    render()");
            expect(result).not.toMatch(/^render\(\)/m);

            // The JSX inside the render body is byte-for-byte untouched, at its original indentation.
            const originalJsxBody = `        return (
            <div className="widget">
                <span>{this.value}</span>
            </div>
        );
    }`;

            expect(result).toContain(originalJsxBody);
        });

        it("leaves a plain .ts class untouched when no reordering is required — matching the pre-migration golden", () => {
            // Captured from the pre-migration `ClassMemberSortingRule.apply()` (ts.createSourceFile +
            // string-splice reconstruction) on this exact input, with the default sorting config,
            // before the rule was migrated to `applyToContext`. Members are already in the
            // configured order, so both the pre- and post-migration rule are a no-op here — the
            // migrated rule must still reproduce this byte-for-byte.
            const input = `class Widget {
    static defaultLabel = "widget";

    value: number;

    constructor() {
        this.value = 0;
    }

    render() {
        return 1;
    }
}
`;

            const golden = input;
            const result = run(input, "widget.ts", defaultConfig());
            expect(result).toBe(golden);
        });

        it("orders fields by visibility then readonly: public, public readonly, protected, protected readonly, private, private readonly", () => {
            const input = `class C {
    private readonly barrelCache = new Map();
    readonly name = "C";
    protected count = 0;
    public label = "x";
    protected readonly tag = "t";
    private id = 1;
}
`;

            const result = run(input, "c.ts", defaultConfig());
            const order = ["public label", "readonly name", "protected count", "protected readonly tag", "private id", "private readonly barrelCache"];
            const positions = order.map(m => result.indexOf(m));
            expect(positions.every(p => p >= 0)).toBe(true);

            for (let i = 1; i < positions.length; i++) {
                expect(positions[i - 1]).toBeLessThan(positions[i]);
            }
        });

        it("covers accessors, fallback class elements, visibility grouping, and disabled sorting", () => {
            const input = `class C {
    private zebra() {}
    private alpha() {}
    protected alpha() {}
    public middle() {}
    public zebraPublic() {}
    public alphaPublic() {}
    set value(next: number) {}
    get value() { return 1; }
    readonly [key: string]: unknown;
}
class Empty {}
`;

            const config = defaultConfig();
            config.sorting = {
                ...config.sorting,
                classMembers: {
                    ...config.sorting?.classMembers,
                    enabled: true,
                    groupByVisibility: true,
                },
            };

            const result = runWith(input, config);
            expect(result).toContain("get value");
            expect(result).toContain("set value");
            expect(result).toContain("[key: string]");

            const disabled = {...config, sorting: {...config.sorting, classMembers: {enabled: false}}};
            expect(runWith(input, disabled)).toBe(input);
        });

        it("orders same-type private members in both comparator directions", () => {
            const config = defaultConfig();
            config.sorting = {
                ...config.sorting,
                classMembers: {...config.sorting?.classMembers, enabled: true, groupByVisibility: true},
            };

            const container = new Container();
            container.singleton<CoreConfig>(config);

            const rule = new ClassMemberSortingRule(container) as ClassMemberSortingRule & {
                compareMembers: (a: any, b: any, aType: number, bType: number) => number;
            };

            const member = {type: "instance_method", isPublic: false, isProtected: false, isPrivate: true, name: "a"};
            const other = {...member, name: "b"};

            expect(rule.compareMembers(member, other, 0, 0)).toBe(-1);
            expect(rule.compareMembers(other, member, 0, 0)).toBe(1);

            const unqualified = {...member, isPrivate: false};
            expect(rule.compareMembers(member, unqualified, 0, 0)).toBe(-1);
            expect(rule.compareMembers(unqualified, member, 0, 0)).toBe(1);
        });
    });
});