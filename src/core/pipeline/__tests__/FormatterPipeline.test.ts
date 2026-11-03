/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {afterEach, beforeEach, describe, expect, it} from "bun:test";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import {ConfigDefaults, CoreConfig, FormatterOrder} from "../../config";
import {Container, ServiceRegistration} from "../../di";
import {FormatterError, FormatterPipeline} from "../FormatterPipeline";

describe("FormatterPipeline", () => {
    let tempDir: string;
    let testFilePath: string;
    beforeEach(async () => {
        // Create temporary directory for test files
        tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "formatter-test-"));
        testFilePath = path.join(tempDir, "test.ts");
    });

    afterEach(async () => {
        // Clean up temporary directory
        await fs.rm(tempDir, {recursive: true, force: true});
    });

    describe("initialization", () => {
        it("should initialize with default formatter order", () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                codeStyle: {enabled: true, quoteStyle: "double"},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const order = pipeline.getFormatterOrder();
            expect(order).toEqual([
                FormatterOrder.CodeStyle,
                FormatterOrder.ImportOrganization,
                FormatterOrder.ASTTransformation,
                FormatterOrder.Spacing,
            ]);
        });

        it("should initialize with custom formatter order", () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                formatterOrder: [FormatterOrder.Spacing, FormatterOrder.CodeStyle],
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const order = pipeline.getFormatterOrder();
            expect(order).toEqual([FormatterOrder.Spacing, FormatterOrder.CodeStyle]);
        });

        it("uses the built-in formatter order when configuration omits it", () => {
            const config: CoreConfig = {
                codeStyle: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const pipeline = new FormatterPipeline(config, new Container());

            expect(pipeline.getFormatterOrder()).toEqual([
                FormatterOrder.CodeStyle,
                FormatterOrder.ImportOrganization,
                FormatterOrder.ASTTransformation,
                FormatterOrder.Spacing,
            ]);
        });

        it("should initialize CodeStyleFormatter when enabled", () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "single"},
                sorting: {enabled: false},
                imports: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const formatters = pipeline.getRulesAtOrder(FormatterOrder.CodeStyle);
            expect(formatters.length).toBeGreaterThan(0);
            expect(formatters[0].name).toBe("QuoteStyleRule");
            expect(formatters.map(formatter => formatter.name).indexOf("TrailingCommaRule"))
                .toBe(formatters.map(formatter => formatter.name).indexOf("BracketSpacingRule") + 1);
            expect(formatters.map(formatter => formatter.name).indexOf("JsxLayoutRule"))
                .toBe(formatters.map(formatter => formatter.name).indexOf("ReadableLayoutRule") + 1);
            expect(formatters.map(formatter => formatter.name).indexOf("StructuralIndentationRule"))
                .toBe(formatters.map(formatter => formatter.name).indexOf("JsxLayoutRule") + 1);
        });

        it("wires every registered style rule to its configured pipeline", async () => {
            await fs.writeFile(
                testFilePath.replace(/\.ts$/, ".tsx"),
                "const value = 'test'\nconst view = <Box label='value' />",
                "utf-8"
            );

            const filePath = testFilePath.replace(/\.ts$/, ".tsx");
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {
                    enabled: true,
                    quoteStyle: "double",
                    semicolons: "always",
                    bracketSpacing: true,
                    typeBracketSpacing: true,
                    indentStyle: "space",
                    indentWidth: 4,
                    lineWidth: 120,
                    trailingCommas: "all",
                    jsxSelfClosingSpace: false,
                },
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const context = await new FormatterPipeline(config, container).formatFile(filePath, true);
            const names = context.executions.map(execution => execution.formatterName);

            expect(names).toEqual([
                "QuoteStyleRule",
                "SemicolonRule",
                "BracketSpacingRule",
                "TrailingCommaRule",
                "ReadableLayoutRule",
                "JsxLayoutRule",
                "StructuralIndentationRule",
                "LogicalOperatorPlacementRule",
                "BlockSpacingRule",
                "DocBlockCommentRule",
                "StatementSpacingRule",
                "JsxSelfClosingRule",
                "DestructuredParamRule",
            ]);

            expect(context.currentSource).toContain('const value = "test";');
            expect(context.currentSource).toContain("<Box label='value'/>");
        });

        it("repairs malformed multiline generic calls in TSX files", async () => {
            const filePath = testFilePath.replace(/\.ts$/, ".tsx");
            await fs.writeFile(filePath, [
                "const bulkStatusMutation = useMutation<",
                "",
                "    Data.TicketBulkStatusResultData | undefined,",
                "    unknown,",
                "    { ticketIds: number[]; statusId: number; statusName?: string },",
                "    BulkStatusOptimisticContext",
                "    >({});",
            ].join("\n"), "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const context = await new FormatterPipeline(config, container).formatFile(filePath, true);

            expect(context.currentSource).toBe([
                "const bulkStatusMutation = useMutation<Data.TicketBulkStatusResultData | undefined, unknown, {",
                "        ticketIds: number[];",
                "        statusId: number;",
                "        statusName?: string",
                "    }, BulkStatusOptimisticContext>(",
                "    {});",
            ].join("\n"));
        });

        it("should initialize ImportOrganizer when enabled", () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                imports: {enabled: true, sortImports: true},
                sorting: {enabled: false},
                codeStyle: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const formatters = pipeline.getRulesAtOrder(FormatterOrder.ImportOrganization);
            expect(formatters.length).toBeGreaterThan(0);

            // Shortening runs before organization so shortened specifiers get sorted and merged.
            expect(formatters[0].name).toBe("ImportShorteningRule");
            expect(formatters.map(f => f.name)).toContain("ImportOrganizationRule");
        });

        it("should not initialize disabled formatters", () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            expect(pipeline.hasRules()).toBe(false);
        });

        it("should not register IndexGenerationRule as a per-file rule when enabled", () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: true},
                codeStyle: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            expect(pipeline.hasRules()).toBe(false);
        });
    });

    describe("formatFile", () => {
        async function formatCodeStyleSource(source: string): Promise<string> {
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {...ConfigDefaults.getDefaultCodeStyleConfig(), lineWidth: 200},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);
            expect(context.changed).toBe(false);

            return context.currentSource;
        }

        it("preserves a switch case body indentation", async () => {
            const source = [
                "function parseOption(arg: string): void {",
                "    switch (arg) {",
                "        case \"--enable\":",
                "            enable();",
                "            break;",
                "        default:",
                "            showUsage();",
                "    }",
                "}",
            ].join("\n");

            expect(await formatCodeStyleSource(source)).toBe(source);
        });

        it("combines terminal separators with readable TypeScript layout", async () => {
            const source = "type PageProps = {id?: number; auth: { id: number } | null; tenant: { id: number } | "
                + "null; organization: { id: number } | null};\n"
                + "const values: Values = {name: \"\", website: \"\", emailDomain: \"\", crmTypeId: null, "
                + "crmClassificationId: null, companyOwnerId: null, leadSourceId: null, lifecycleStageId: null, "
                + "keyCompany: false, keyReasonId: null};";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {...ConfigDefaults.getDefaultCodeStyleConfig(), lineWidth: 120},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const first = await pipeline.formatFile(testFilePath, true);
            const firstSource = first.currentSource;
            await fs.writeFile(testFilePath, firstSource, "utf-8");

            const second = await pipeline.formatFile(testFilePath, true);

            expect(firstSource).toContain("type PageProps = {\n    id?: number;");
            expect(firstSource).toContain("const values: Values = {\n    name: \"\",");
            expect(second.currentSource).toBe(firstSource);
        });

        it("combines readable TypeScript and JSX layout in the full pipeline", async () => {
            const tsxFilePath = path.join(tempDir, "readable.tsx");
            const source = [
                "const values = {first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10};",
                "function Component() {",
                "return <Stack><Field name=\"id\"/><Button onClick={() => save()}/></Stack>;",
                "}",
            ].join("\n");

            await fs.writeFile(tsxFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {...ConfigDefaults.getDefaultCodeStyleConfig(), lineWidth: 120},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const first = await pipeline.formatFile(tsxFilePath, true);
            const second = await pipeline.formatFile(tsxFilePath, true);

            expect(first.currentSource).toBe([
                "const values = {",
                "    first: 1,",
                "    second: 2,",
                "    third: 3,",
                "    fourth: 4,",
                "    fifth: 5,",
                "    sixth: 6,",
                "    seventh: 7,",
                "    eighth: 8,",
                "    ninth: 9,",
                "    tenth: 10,",
                "};",
                "",
                "function Component() {",
                "    return (",
                "        <Stack>",
                "            <Field name=\"id\"/>",
                "            <Button",
                "                onClick={() => save()}",
                "            />",
                "        </Stack>",
                "    );",
                "}",
            ].join("\n"));

            expect(second.currentSource).toBe(first.currentSource);
        });

        it("preserves a nested ternary branch indentation", async () => {
            const source = [
                "const synchronizationMessage = name === \"opencode\"",
                "    ? \"synchronizing configuration and skills…\"",
                "    : name === \"desktop_background\"",
                "        ? \"synchronizing desktop background…\"",
                "        : null;",
            ].join("\n");

            expect(await formatCodeStyleSource(source)).toBe(source);
        });

        it("aligns an outer ternary's question and colon around an inline child ternary", async () => {
            const source = [
                "const displayedCharge = uiPct === \"\"",
                "    ? `${pctColor(pct)}[${chargeBar(pct)}] ${pct}% gauge${cReset}`",
                "    : `${pctColor(pct)}[${chargeBar(pct)}] ${pct}% UI${cReset} (${rawPct}% gauge${calibrationDelta === \"\""
                    + " ? \"\" : `, ${calibrationDelta}% calibrated`})`;",
            ].join("\n");

            expect(await formatCodeStyleSource(source)).toBe(source);
        });

        it("preserves leading boolean operators in a multiline condition", async () => {
            const source = [
                "if (",
                "    modeArg !== \"--tools-only\"",
                "    && modeArg !== \"--scripts-only\"",
                "    && modeArg !== \"--configurators-only\"",
                "    && modeArg !== \"--migrate\"",
                ") {",
                "    showUsage();",
                "}",
            ].join("\n");

            expect(await formatCodeStyleSource(source)).toBe(source);
        });

        it("preserves column-zero section comments in an object literal", async () => {
            const source = [
                "const manifest = {",
                "// -------------------------------------------------------------------------",
                "// Tools",
                "// -------------------------------------------------------------------------",
                "    tools: [],",
                "};",
            ].join("\n");

            expect(await formatCodeStyleSource(source)).toBe(source);
        });

        it("should format a file with CodeStyleFormatter", async () => {
            const source = "const foo = 'single quotes';";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                imports: {enabled: false}, // Disable imports to test only code style
                sorting: {enabled: false}, // Disable sorting for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);
            expect(context.changed).toBe(true);
            expect(context.currentSource).toContain('"single quotes"');

            // Should have multiple CodeStyle rule executions
            expect(context.executions.length).toBeGreaterThan(0);
            expect(context.executions[0].formatterName).toBe("QuoteStyleRule");
            expect(context.executions[0].changed).toBe(true);

            // Verify file was written
            const fileContent = await fs.readFile(testFilePath, "utf-8");
            expect(fileContent).toContain('"single quotes"');
        });

        it("should not write to disk in dry-run mode", async () => {
            const source = "const foo = 'single quotes';";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false}, // Disable sorting for this test
                imports: {enabled: false}, // Disable imports for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, true);
            expect(context.changed).toBe(true);
            expect(context.dryRun).toBe(true);

            // Verify file was NOT written
            const fileContent = await fs.readFile(testFilePath, "utf-8");
            expect(fileContent).toBe(source);
        });

        it("should skip .tsx files when skipReactFiles is enabled", async () => {
            const source = "const value = 'unchanged';";
            const tsxFilePath = path.join(tempDir, "component.tsx");
            const jsxFilePath = path.join(tempDir, "component.jsx");

            await fs.writeFile(tsxFilePath, source, "utf-8");
            await fs.writeFile(jsxFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
                skipReactFiles: true,
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(tsxFilePath, false);
            const jsxContext = await pipeline.formatFile(jsxFilePath, false);

            expect(context.changed).toBe(false);
            expect(context.executions).toHaveLength(0);
            expect(jsxContext.changed).toBe(false);
            expect(jsxContext.executions).toHaveLength(0);
            expect(await fs.readFile(tsxFilePath, "utf-8")).toBe(source);
            expect(await fs.readFile(jsxFilePath, "utf-8")).toBe(source);
        });

        it("normalizes final whitespace through the single output boundary", async () => {
            const source = "const value = 1;\n\n   ";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const context = await new FormatterPipeline(config, container).formatFile(testFilePath, false);

            expect(context.changed).toBe(true);
            expect(context.currentSource).toBe("const value = 1;");
            expect(await fs.readFile(testFilePath, "utf-8")).toBe("const value = 1;");
        });

        it("wraps a rule failure in FormatterError and does not write partial output", async () => {
            const source = "const value = 'unchanged';";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            pipeline.getRulesAtOrder(FormatterOrder.CodeStyle).push({
                name: "FailingRule",
                applyToContext: () => {
                    throw new Error("intentional rule failure");
                },
            });
            try {
                await pipeline.formatFile(testFilePath, false);

                throw new Error("expected FormatterError");
            } catch (error) {
                expect(error).toBeInstanceOf(FormatterError);
                expect(error).toMatchObject({formatterName: "FailingRule", filePath: testFilePath});
                expect((error as FormatterError).originalError.message).toBe("intentional rule failure");
            }

            expect(await fs.readFile(testFilePath, "utf-8")).toBe(source);
        });

        it("should execute formatters in sequence", async () => {
            const source = `import {foo} from 'bar';\nconst x = 'test';`;
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double", bracketSpacing: true},
                imports: {enabled: true, sortImports: true},
                sorting: {enabled: false}, // Disable sorting for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);

            // Should have multiple rules from CodeStyle and ImportOrganization
            expect(context.executions.length).toBeGreaterThan(0);

            // Check that we have executions from both orders
            const codeStyleExecutions = context.executions.filter(e => e.order === FormatterOrder.CodeStyle);
            const importExecutions = context.executions.filter(e => e.order === FormatterOrder.ImportOrganization);

            expect(codeStyleExecutions.length).toBeGreaterThan(0);
            expect(importExecutions.length).toBeGreaterThan(0);
        });

        it("should preserve original source on formatter error (fail-fast)", async () => {
            const source = "const foo = 'test';";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false}, // Disable sorting for this test
                imports: {enabled: false}, // Disable imports for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);

            // Mock a formatter error by using an invalid file path
            const invalidPath = path.join(tempDir, "nonexistent.ts");
            await expect(pipeline.formatFile(invalidPath, false)).rejects.toThrow();

            // Original file should be unchanged
            const fileContent = await fs.readFile(testFilePath, "utf-8");
            expect(fileContent).toBe(source);
        });

        it("should track unchanged files", async () => {
            const source = 'const foo = "already double quotes";';
            await fs.writeFile(testFilePath, source, "utf-8");

            const before = await fs.readFile(testFilePath);
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false}, // Disable sorting for this test
                imports: {enabled: false}, // Disable imports for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);
            expect(context.changed).toBe(false);
            expect(context.executions[0].changed).toBe(false);
            expect((await fs.readFile(testFilePath)).equals(before)).toBe(true);
        });

        it("should skip formatting files with // tsfmt-ignore comment", async () => {
            const source = "// tsfmt-ignore\nconst foo = 'single quotes';";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false},
                imports: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);
            expect(context.changed).toBe(false);
            expect(context.executions).toHaveLength(0);
            expect(context.currentSource).toBe(source);

            const fileContent = await fs.readFile(testFilePath, "utf-8");
            expect(fileContent).toBe(source);
        });

        it("should skip formatting files with /* tsfmt-ignore */ comment", async () => {
            const source = "/* tsfmt-ignore */\nconst foo = 'single quotes';";
            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false},
                imports: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);
            expect(context.changed).toBe(false);
            expect(context.executions).toHaveLength(0);
        });

        it("should skip formatting files with tsfmt-ignore in header comment", async () => {
            const source = [
                "/*",
                "* Copyright notice",
                "* tsfmt-ignore",
                "*/",
                "const foo = 'single quotes';",
            ].join("\n");

            await fs.writeFile(testFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false},
                imports: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(testFilePath, false);
            expect(context.changed).toBe(false);
            expect(context.executions).toHaveLength(0);
        });

        it("should format a .tsx file through the full pipeline with valid, unbroken JSX", async () => {
            const tsxFilePath = path.join(tempDir, "component.tsx");
            const source = "function Component() {\n" +

                "    const label = 'hello';\n" +
                "    return <div className='wrapper' title=\"tooltip\">{'child text'}<span>literal jsx text</span></div>;\n" +
                "}";
            await fs.writeFile(tsxFilePath, source, "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const context = await pipeline.formatFile(tsxFilePath, false);
            expect(context.changed).toBe(true);

            // Quote conversion applied to the code-level string literal
            expect(context.currentSource).toContain('const label = "hello";');

            // JSX attribute quotes are preserved, not touched by quote conversion
            expect(context.currentSource).toContain("className='wrapper'");
            expect(context.currentSource).toContain('title="tooltip"');

            // JSX structure remains valid and unbroken
            expect(context.currentSource).toContain("<span>literal jsx text</span>");
            expect(context.currentSource).toContain("</div>;");

            const fileContent = await fs.readFile(tsxFilePath, "utf-8");
            expect(fileContent).toBe(context.currentSource);
        });
    });

    describe("formatFiles", () => {
        it("returns no contexts and performs no work for an empty file list", async () => {
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: true},
                codeStyle: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);
            expect(await new FormatterPipeline(config, container).formatFiles([])).toEqual([]);
        });

        it("honors a custom formatter order when executing rules", async () => {
            await fs.writeFile(testFilePath, "const value = 'test';\nconst other = 1;", "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                formatterOrder: [FormatterOrder.ImportOrganization, FormatterOrder.CodeStyle],
                codeStyle: {enabled: true, quoteStyle: "double"},
                imports: {enabled: true, sortImports: true},
                sorting: {enabled: false},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const context = (await new FormatterPipeline(config, container).formatFiles([testFilePath]))[0];

            expect(context.executions.length).toBeGreaterThan(0);
            expect(context.executions[0].order).toBe(FormatterOrder.ImportOrganization);
            expect(context.executions.some(execution => execution.order === FormatterOrder.CodeStyle)).toBe(true);
        });

        it("should format multiple files", async () => {
            const file1 = path.join(tempDir, "file1.ts");
            const file2 = path.join(tempDir, "file2.ts");

            await fs.writeFile(file1, "const a = 'test';", "utf-8");
            await fs.writeFile(file2, "const b = 'test';", "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false}, // Disable sorting for this test
                imports: {enabled: false}, // Disable imports for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const contexts = await pipeline.formatFiles([file1, file2], false);
            expect(contexts).toHaveLength(2);
            expect(contexts[0].changed).toBe(true);
            expect(contexts[1].changed).toBe(true);
        });
    });

    describe("formatDirectory", () => {
        it("should format all files in a directory", async () => {
            const subDir = path.join(tempDir, "src");
            await fs.mkdir(subDir);
            await fs.mkdir(path.join(subDir, "nested"));

            const file1 = path.join(subDir, "file1.ts");
            const file2 = path.join(subDir, "file2.tsx");

            await fs.writeFile(file1, "const a = 'test';", "utf-8");
            await fs.writeFile(file2, "const b = 'test';", "utf-8");
            await fs.writeFile(path.join(subDir, "nested", "file3.ts"), "const c = 'test';", "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false}, // Disable sorting for this test
                imports: {enabled: false}, // Disable imports for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const contexts = await pipeline.formatDirectory(subDir, false);
            expect(contexts.length).toBeGreaterThanOrEqual(2);
        });

        it("should skip node_modules directory", async () => {
            const nodeModules = path.join(tempDir, "node_modules");
            await fs.mkdir(nodeModules);
            await fs.writeFile(path.join(nodeModules, "test.ts"), "const a = 'test';", "utf-8");

            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                spacing: {enabled: false},
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            const contexts = await pipeline.formatDirectory(tempDir, false);
            expect(contexts).toHaveLength(0);
        });
    });

    describe("index generation", () => {
        function indexConfig(): CoreConfig {
            return {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {
                    enabled: true,
                    directories: ["src"],
                    updateMainIndex: false,
                    options: {
                        fileExtension: ".ts",
                        indexFileName: "index.ts",
                        recursive: true,
                    },
                },
                codeStyle: {enabled: false},
                imports: {enabled: false},
                sorting: {enabled: false},
                spacing: {enabled: false},
                packageJson: {enabled: false},
                tsConfig: {enabled: false},
            };
        }

        async function setupSrcFiles(): Promise<{ file1: string; file2: string; indexPath: string }> {
            await fs.writeFile(path.join(tempDir, "package.json"), "{}", "utf-8");

            const srcDir = path.join(tempDir, "src");
            await fs.mkdir(srcDir);

            const file1 = path.join(srcDir, "a.ts");
            const file2 = path.join(srcDir, "b.ts");

            await fs.writeFile(file1, "export const a = 1;\n", "utf-8");
            await fs.writeFile(file2, "export const b = 2;\n", "utf-8");

            return {file1, file2, indexPath: path.join(srcDir, "index.ts")};
        }

        async function exists(filePath: string): Promise<boolean> {
            try {
                await fs.access(filePath);

                return true;
            } catch {
                return false;
            }
        }

        it("does not generate indexes from formatFile", async () => {
            const {file1, indexPath} = await setupSrcFiles();
            const config = indexConfig();
            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);

            await pipeline.formatFile(file1, false);
            expect(await exists(indexPath)).toBe(false);
        });

        it("generates indexes once from formatFiles", async () => {
            const {file1, file2, indexPath} = await setupSrcFiles();
            const config = indexConfig();
            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);

            await pipeline.formatFiles([file1, file2], false);

            const content = await fs.readFile(indexPath, "utf-8");
            expect(content).toContain('export * from "./a";');
            expect(content).toContain('export * from "./b";');
        });

        it("generates indexes from a directory path", async () => {
            const {indexPath} = await setupSrcFiles();
            const config = indexConfig();
            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);

            pipeline.generateIndexFiles(tempDir, false);

            const content = await fs.readFile(indexPath, "utf-8");
            expect(content).toContain('export * from "./a";');
            expect(content).toContain('export * from "./b";');
        });

        it("does not write indexes under dry-run", async () => {
            const {file1, file2, indexPath} = await setupSrcFiles();
            const config = indexConfig();
            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);

            await pipeline.formatFiles([file1, file2], true);
            pipeline.generateIndexFiles(tempDir, true);
            expect(await exists(indexPath)).toBe(false);
        });
    });

    describe("error handling", () => {
        it("should throw error on file read failure", async () => {
            const invalidPath = path.join(tempDir, "nonexistent.ts");
            const config: CoreConfig = {
                ...ConfigDefaults.getDefaultConfig(),
                indexGeneration: {enabled: false},
                codeStyle: {enabled: true, quoteStyle: "double"},
                sorting: {enabled: false}, // Disable sorting for this test
                imports: {enabled: false}, // Disable imports for this test
                spacing: {enabled: false}, // Disable spacing for this test
            };

            const container = new Container();
            ServiceRegistration.registerServices(container, config);

            const pipeline = new FormatterPipeline(config, container);
            await expect(pipeline.formatFile(invalidPath, false)).rejects.toThrow();
        });
    });
});