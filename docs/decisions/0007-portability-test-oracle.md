# 7. Byte-level portability test oracle

## Status

Accepted

## Context

The future Go port of tsfmt needs a stable behavioral reference. A source-only test that checks formatted text misses process diagnostics, exit codes, generated files, and deleted
files. It also misses empty directories and path-dependent output. The reference suite must observe the real CLI without decoding or normalizing its output.

## Decision

Keep data-only CLI cases under `testdata/oracle/cases/`. Each case copies its input tree into a temporary project, then runs the repository's absolute `src/cli.ts` with that
project as its working directory. It compares raw stdout, stderr, exit code, the complete directory/file manifest, and every regular-file byte.
The only process-output substitution is replacing the copied project root with the `<PROJECT_ROOT>` token.

The Bun test runner supports an explicit `TSFMT_UPDATE_ORACLE=1` mode for regenerating the selected case. Normal runs never write expected artifacts, and CI rejects
update mode.
Captured stream and file artifacts retain the exact CLI bytes, including final line feeds.

## Consequences

The oracle catches changes to observable CLI behavior at the process and filesystem boundaries. Temporary project copies keep the checked-in input fixtures read-only
during normal and update runs. Cases can be selected by their stable kebab-case ID with Bun's `--test-name-pattern` option.

## Implementation evidence

- Bun version: 1.4.4
- Branch: testing
- Pre-change coverage: 91.58% lines, 92.12% functions
- Pre-change coverage command: `bun test src --coverage --coverage-reporter=text --coverage-reporter=lcov --coverage-dir=coverage`

## Slice 2 evidence

- Source corpus: `source-formatting` covers `.ts`, `.js`, `.tsx`, and `.jsx`, including comments and JSDoc, templates, regular expressions, JSX text and expressions,
  decorators, quotes, semicolons, brackets, indentation, logical operators, statement and block spacing, destructured parameters, JSX self-closing spacing,
  dependency cycles, Unicode names and text, a UTF-8 BOM, and protected ranges.
- Byte contract: source fixtures use LF and preserve the exact copied bytes; generated `expected/files/**` and process streams remain byte-for-byte oracle artifacts.
- Intentionally excluded input bytes: raw CRLF, mixed line endings, trailing whitespace, and invalid UTF-8 are not corpus cases. Recoverable invalid TypeScript is
  observed by focused `FormatContext` coverage; ts-morph retains the source and reports syntactic diagnostics rather than throwing while reading the recovered tree.
- Pipeline coverage: skip-React and ignored files, empty and custom formatter orders, no-change and dry-run writes, fail-fast `FormatterError`, final whitespace
  normalization, refreshed protected/literal range caches, and JSX depth markers are asserted in colocated tests.

## Scope boundary

Coverage reports include source-owned behavior under `src/` and exclude `scripts/`. The initial oracle case covers default style, imports, class and file sorting, JSON sorting,
and source output without a final newline. Later slices add the corpus, coverage records, and rationale.

## Slice 3 compatibility decisions

- Configuration loading keeps the defaults fallback for malformed general configuration. Malformed `restrictions.imports` remains a hard gate failure before any formatter or
  side-effect write. Presets layer between defaults and user overrides. Relative config imports resolve from the config directory, and loader results stay cached until the
  config modification time changes.
- Restriction matching remains based on ts-morph import declarations. Type-only imports are checked, while import-equals and dynamic-import expressions remain ignored. File globs
  use config-relative POSIX paths, and every matching rule can report its own message for one import.
- F-02 is preserved as a compatibility contract: configuring an existing `.ts` file as an index-generation directory makes caught `readdirSync()` failures emit a warning. The CLI
  prints successful completion, exits with code 0, and leaves the complete resulting tree observable in the oracle case.

## Slice 4 evidence

- Coverage command: `bun run test:coverage` (`bun test src --coverage --coverage-reporter=text --coverage-reporter=lcov --coverage-dir=coverage`). Bun 1.4.4 reported
  96.82% lines and 97.86% functions across the `src/` test run; its native text and LCOV reporters emitted no branch counters for this run.
- The coverage inventory closed `src/format-pool.ts` at 100% lines and 100% functions.
  `src/cli.ts` and `src/format-worker.ts` execute in child and worker processes, so Bun's in-process coverage report does not instrument those files. Their argument,
  aggregation, worker-message, and cleanup paths are covered through the real CLI and worker boundaries.
- F-01 contract: a non-iterable `formatterOrder` reaches `FormatterPipeline.formatFile()` in both serial and real `--parallel` runs. Each file reports
  `number is not iterable`, the CLI still prints `Formatting completed successfully.`, and both runs exit with code 0. The paired cases require matching exit codes
  and filesystem trees while keeping each mode's captured process stream separate.

## Slice 5 evidence

- Configuration, restriction, and sorter tests cover loader fallback, export evaluation, cache, validation, allow/forbid, path normalization, ignored import forms, JSON
  indentation, dry-run, write-error, and nested-object paths. The relevant config, restriction, and sorter files report
  100% lines and functions in Bun's coverage report.
- The `config-fallback` oracle records malformed general configuration falling back to defaults while the CLI formats the requested source file and exits 0. The
  `restrictions-hard-failure` oracle records an invalid restriction diagnostic, exit code 1, and unchanged source and JSON files before any side-effect write.
- Final verification used the focused Slice 5 suite, `bun run test:coverage` (98.06% functions and 97.04% lines across `src/`), and `bun test src`; 431 tests passed.

## Slice 6 evidence

- AST, dependency resolver, DI container, formatter, pipeline, and oracle-helper tests close the remaining source-owned contracts.
  Direct regression coverage includes sorting, imports, aliases, namespaces, duplicates, dependency cycles, formatter errors, protected edits, JSX layout, trailing commas, and
  pipeline outcomes.
- `bun run test:coverage` with Bun 1.4.4 reports 100.00% lines and 100.00% functions across `src/`. The run passed 501 tests with 1,330 expectations. Bun emitted no
  branch counters, so there is no branch metric to record and no instrumentation exception was approved.
- Final verification used `bun test src`; all 501 tests passed.

## Durable corpus contract

Each case lives under `testdata/oracle/cases/<case-id>/` and contains `input/`, `argv.json`, `env.json`, and `expected/`.
The input tree is copied as bytes into a temporary project. The runner starts the absolute repository `src/cli.ts` path with that copy as its working directory. It merges only the
case environment over the inherited environment and captures the process result at the CLI boundary.

The expected directory contains `exit-code.txt`, raw `stdout.bin` and `stderr.bin`, a sorted `tree.json` manifest, and `files/` with every resulting regular file at its project-
relative path. The manifest includes directories, including empty directories, and regular files, but not the project root. It uses POSIX-relative paths and sorts by path, then
entry type.
Unsupported entries, such as symbolic links, sockets, devices, and FIFOs, fail the test.

The only process-byte substitution is replacing every byte-for-byte occurrence of the temporary project root with the ASCII token `<PROJECT_ROOT>`. No other path,
encoding, line ending, diagnostic, or file byte is normalized. Captured artifacts retain the TypeScript CLI's exact bytes, including final line feeds.

## Updating a case

Normal oracle runs compare artifacts and assert that the complete expected-artifact snapshot is unchanged. A reviewed behavior change may update one selected case with this
command:

```bash
TSFMT_UPDATE_ORACLE=1 bun test src/__tests__/oracle --test-name-pattern "default-typescript-formatting"
```

Update mode rewrites only the selected case's expected directory, then runs the same comparison. It still uses a temporary copy of the input project. CI rejects
`TSFMT_UPDATE_ORACLE=1`, and the variable has no production effect.

## Corpus boundary

The corpus covers `.ts`, `.js`, `.tsx`, and `.jsx` input; comments and protected ranges; templates, regular expressions, JSX, decorators, and imports.
It also covers dependency-aware sorting, configuration, restrictions, JSON sorting, index generation, dry runs, ignored files, and formatter failure outcomes.
It includes serial and parallel CLI cases, including the preserved F-01 false-success formatter failure and F-02 index-generation warning behavior.

Handwritten inputs and case metadata follow `.editorconfig`: UTF-8, LF, trimmed trailing whitespace, no final newline, and a 170-character limit.
The corpus intentionally excludes raw CRLF, mixed line endings, trailing-whitespace, and invalid-UTF-8 input fixtures. Parser-recoverable invalid TypeScript is covered by focused
tests instead.
Expected captured files are the narrow byte-fixture exception and are not hand-edited to express formatting assumptions.

For paired serial and parallel cases, each mode keeps its own expected process streams because worker scheduling can change progress-line order.
The modes must still match in exit code and complete filesystem tree and file bytes.

## Coverage record

Coverage targets source-owned behavior under `src/` at 100% lines, branches, and functions. This is a maintained target, not a numeric test-runner gate.
Build, packaging, and release code under `scripts/` is outside the metric. Bun 1.4.4 emitted no branch counters in text or LCOV, so branch coverage is unavailable rather than zero.
Direct behavior tests remain the proof for those paths. No runtime instrumentation exception was approved.

The recorded progression is:

| Point | Lines | Functions | Notes |
|---|---:|---:|---|
| Pre-change baseline | 91.58% | 92.12% | First `src/` coverage run before the oracle work; Bun emitted no branch counters. |
| Slice 4 | 96.82% | 97.86% | Native text and LCOV reports after CLI and worker coverage; no branch counters. |
| Slice 5 | 97.04% | 98.06% | Native `src/` report after configuration, restrictions, and sorter coverage. |
| Slice 6 and current target | 100.00% | 100.00% | 501 tests and 1,330 expectations; no branch counters and no approved exception. |

Slices 2 and 3 added the source, discovery, configuration, restriction, sorter, and side-effect behavior recorded above, but no separate aggregate percentage report was retained.
Their coverage is included in the later Slice 4 and Slice 5 reports.

## Verification

Run `bun test src` for the source suite, `bun test src/__tests__/oracle` for the normal byte oracle, and `bun run test:coverage` for disposable source-only reports.
Before the final run, remove generated `coverage/` output and inspect `git status --short`.
Normal and randomized oracle runs must leave checked-in expected artifacts unchanged and clean up every temporary project.
