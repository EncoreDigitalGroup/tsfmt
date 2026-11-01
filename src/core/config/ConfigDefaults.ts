/*
 * Copyright (c) 2025. Encore Digital Group.
 * All Rights Reserved.
 */
import {DEFAULT_CLASS_ORDER, DEFAULT_FILE_ORDER} from "../";
import {DefaultSortOptions} from "../../shared";
import {ConfigTypes, CoreConfig, DEFAULT_PARALLEL_WORKERS, FormatterOrder} from "./ConfigTypes";

/** Provides default configuration values for tsfmt */
export class ConfigDefaults {
    /** Default file patterns */
    static readonly DEFAULT_EXCLUDE_PATTERNS = ["node_modules/**", "dist/**", "vendor/**", "bin/**"] as const;
    static readonly DEFAULT_INDEX_DIRECTORIES = ["src/", "packages/"] as const;
    static readonly DEFAULT_JS_INCLUDE_PATTERNS = ["**/*.{js,ts,jsx,tsx}"] as const;
    static readonly DEFAULT_TS_INCLUDE_PATTERNS = ["**/*.{ts,tsx}"] as const;

    /** Get the always-on critical exclude patterns pruned from every scan, config include, and passed directory. */
    static getCriticalExcludePatterns(): string[] {
        return ["node_modules/**", "dist/**", "build/**", "vendor/**", "bin/**"];
    }

    /** Get default code style configuration */
    static getDefaultCodeStyleConfig() {
        return {
            enabled: true,
            quoteStyle: "double" as const,
            semicolons: "always" as const,
            bracketSpacing: false,
            typeBracketSpacing: true,
            indentStyle: "space" as const,
            indentWidth: 4,
            lineWidth: 120,
            trailingCommas: "all" as const,
            arrowParens: "avoid" as const,
            jsxSelfClosingSpace: false,
        };
    }

    /** Get default directories for index generation */
    static getDefaultIndexDirectories(): string[] {
        return [...this.DEFAULT_INDEX_DIRECTORIES];
    }

    /** Get default index generation configuration */
    static getDefaultIndexGenerationConfig() {
        return {
            enabled: false,
            directories: this.getDefaultIndexDirectories(),
            options: {
                fileExtension: ".ts",
                indexFileName: "index.ts",
                recursive: true,
            },
            updateMainIndex: true,
        };
    }

    /** Get default import configuration */
    static getDefaultImportConfig() {
        return {
            enabled: true,
            sortImports: true,
            mergeDuplicates: true,
            shortenPaths: true,
            removeUnused: true,
            removeSideEffects: false,
            groupImports: true,
            groupOrder: ConfigTypes.getImportGroupOptions(),
            separateGroups: false,
        };
    }

    /** Get default sorting configuration */
    static getDefaultSortingConfig() {
        return {
            enabled: true,
            classMembers: {
                enabled: true,
                order: DEFAULT_CLASS_ORDER,
                groupByVisibility: false,
                respectDependencies: true,
            },
            reactComponents: {
                enabled: true,
                order: DEFAULT_CLASS_ORDER,
                groupByVisibility: false,
                respectDependencies: true,
            },
            fileDeclarations: {
                enabled: true,
                order: DEFAULT_FILE_ORDER,
                respectDependencies: true,
            },
        };
    }

    /** Get default spacing configuration */
    static getDefaultSpacingConfig() {
        return {
            enabled: false,
            betweenDeclarations: true,
            beforeReturns: true,
            betweenStatementTypes: true,
        };
    }

    /** Get default package.json configuration */
    static getDefaultPackageJsonConfig() {
        return {
            enabled: true,
            customSortOrder: DefaultSortOptions.customSortOrder,
            indentation: 4,
        };
    }

    /** Get default tsconfig.json configuration */
    static getDefaultTsConfigConfig() {
        return {
            enabled: true,
            indentation: 4,
        };
    }

    /** Get default paths configuration (empty include/exclude => full-cwd scan, the `tsfmt .` behavior). */
    static getDefaultPathsConfig() {
        return {include: [] as string[], exclude: [] as string[]};
    }

    /** Get default parallel formatting configuration. */
    static getDefaultParallelConfig() {
        return {workers: DEFAULT_PARALLEL_WORKERS};
    }

    /** Get default formatter order */
    static getDefaultFormatterOrder(): FormatterOrder[] {
        return [
            FormatterOrder.CodeStyle,
            FormatterOrder.ImportOrganization,
            FormatterOrder.ASTTransformation,
            FormatterOrder.Spacing,
        ];
    }

    /** Get the complete default configuration */
    static getDefaultConfig(): CoreConfig {
        return {
            indexGeneration: this.getDefaultIndexGenerationConfig(),
            codeStyle: this.getDefaultCodeStyleConfig(),
            imports: this.getDefaultImportConfig(),
            sorting: this.getDefaultSortingConfig(),
            spacing: this.getDefaultSpacingConfig(),
            packageJson: this.getDefaultPackageJsonConfig(),
            tsConfig: this.getDefaultTsConfigConfig(),
            paths: this.getDefaultPathsConfig(),
            parallel: this.getDefaultParallelConfig(),
            formatterOrder: this.getDefaultFormatterOrder(),
        };
    }

    /** Get default exclude patterns for file processing */
    static getDefaultExcludePatterns(): string[] {
        return [...this.DEFAULT_EXCLUDE_PATTERNS];
    }

    /** Get default include patterns for TypeScript files */
    static getDefaultIncludePatterns(): string[] {
        return [...this.DEFAULT_TS_INCLUDE_PATTERNS];
    }

    /** Get default include patterns for JavaScript files */
    static getDefaultJavaScriptIncludePatterns(): string[] {
        return [...this.DEFAULT_JS_INCLUDE_PATTERNS];
    }

    /** Create a configuration with all features disabled */
    static getDisabledConfig(): CoreConfig {
        return {
            indexGeneration: {enabled: false},
            codeStyle: {enabled: false},
            imports: {enabled: false},
            sorting: {enabled: false},
            spacing: {enabled: false},
            packageJson: {enabled: false},
            tsConfig: {enabled: false},
        };
    }

    /** Create a minimal configuration with only enabled features */
    static getMinimalConfig(): CoreConfig {
        return {
            indexGeneration: {enabled: true},
            codeStyle: {enabled: true},
            imports: {enabled: true},
            sorting: {enabled: true},
            spacing: {enabled: false},
            packageJson: {enabled: true},
            tsConfig: {enabled: true},
        };
    }
}