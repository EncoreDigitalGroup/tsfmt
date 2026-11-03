/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {ConfigDefaults, CoreConfig} from "../../config";
import {Container} from "../../di";
import {BaseFormattingRule} from "../BaseFormattingRule";
import {FormatContext} from "../FormatContext";

class ProbeRule extends BaseFormattingRule {
    readonly name = "ProbeRule";

    applyToContext(_context: FormatContext): void {}

    readConfig(): CoreConfig {
        return this.getConfig();
    }

    readSections(): unknown[] {
        return [
            this.getCodeStyleConfig(),
            this.getImportsConfig(),
            this.getIndexGenerationConfig(),
            this.getSortingConfig(),
            this.getSpacingConfig(),
        ];
    }
}

describe("BaseFormattingRule", () => {
    it("resolves configuration from the container and exposes every config section", () => {
        const config = ConfigDefaults.getDefaultConfig();
        const container = new Container();
        container.register("CoreConfig", config);

        const rule = new ProbeRule(container);

        expect(rule.readConfig()).toBe(config);
        expect(rule.readSections()).toEqual([
            config.codeStyle,
            config.imports,
            config.indexGeneration,
            config.sorting,
            config.spacing,
        ]);
    });

    it("uses an explicitly provided configuration instead of resolving one", () => {
        const provided = {codeStyle: {quoteStyle: "single"}} as CoreConfig;
        const container = new Container();
        const rule = new ProbeRule(container, provided);

        expect(rule.readConfig()).toBe(provided);
        expect(rule.readSections()[0]).toBe(provided.codeStyle);
    });
});