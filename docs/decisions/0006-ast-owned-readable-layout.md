# 6. AST-owned readable TypeScript and JSX layout

## Status

Accepted

## Context

tsfmt needs readable layouts for long TypeScript expressions and structural JSX without changing what the program does. The formatter must preserve comments, JSX text,
string contents, template contents, and unrelated source text while adding line breaks and indentation where the syntax supports them.

The existing formatter already has a shared `ts-morph` model. `FormatContext` parses each file using its real extension, and `FormatterPipeline` passes that model through the
ordered rules. Readable layout can build on that model instead of introducing a source printer or another parser.

## Decision

Keep the one-parse `ts-morph` pipeline and implement readable layout with localized, AST-owned edits. `ReadableLayoutRule` and `JsxLayoutRule` select supported AST ranges,
collect non-overlapping edits, and apply each complete batch to the shared `SourceFile`. The rules validate a proposed batch with the same `ts-morph` project and restore the
original text when the batch produces syntactic diagnostics. A `replaceWithText` call used for that validation reparses the shared source file; it is not a second parser or
an independent formatting pipeline.

The readable-layout token contract permits only whitespace changes and configured, grammar-safe terminal separators. The layout rules must not add or remove imports, hooks,
calls, branches, braces, expressions, JSX nodes, or other executable syntax. They must not change comments, JSX text, template contents, or string contents. Control-flow
rewrites, including converting a conditional expression to an `if` statement, are outside this decision.

The one layout-only punctuation exception is a pair of grouping parentheses around an expanded returned JSX expression. Those parentheses group the existing expression so it
can span multiple lines; they do not add or remove executable operations.

The existing configuration controls remain in place. `lineWidth` triggers supported layout decisions but is not a hard source-width limit. Imports and candidates that overlap
comments remain unchanged. `trailingCommas`, `semicolons`, `indentStyle`, `indentWidth`, and `jsxSelfClosingSpace` keep their existing meanings, and no public configuration
keys are added.

## Alternatives rejected

### Whole-file printer

A whole-file printer would re-emit text outside the requested layout range. That broad rewrite would weaken trivia preservation and make it harder to prove that formatting has
not changed behavior.

### Second parser

A second parser would create a separate syntax model from the one used by the rest of the pipeline. Differences in TypeScript or TSX grammar handling could produce divergent
node ranges and unsafe edits, while adding another parser to maintain.

### Prettier dependency

Adding Prettier would introduce a second formatting policy and a dependency that prints the whole file. Its broader rewrite scope would conflict with tsfmt's localized edit
contract and existing configuration controls.

## Consequences

- TypeScript layout is limited to supported type literals, object literals, calls, `new` expressions, function and arrow parameter lists, and conditional expressions.
- JSX layout can expand structural tags, attributes, children, fragments, and safe returned JSX expressions while leaving literal JSX text and comment-protected regions alone.
- Short supported expressions and short leaf JSX components can remain inline; a line that exceeds `lineWidth` can still remain long when it is an import or protected code.
- The focused rule and pipeline tests can prove syntax validity, idempotence, and the no-behavior-change boundary without comparing whole-file printer output.
