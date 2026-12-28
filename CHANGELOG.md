# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## Unreleased

### Fixed

- The status bar showed a size just under a unit boundary, such as 1,048,575 bytes, as `1024 KB` instead of `1.0 MB`.

## 1.0.2 - 2026-12-21

### Fixed

- Copied JSONPath now uses bracket notation for keys that contain `$`, such as `$ref` and `$schema` in JSON Schema files: `$['$ref']` instead of `$.$ref`. RFC 9535 dot shorthand only allows letters, digits and `_`, so the old path was rejected by standard JSONPath tools. The JavaScript accessor still uses `data.$ref`, which is valid JavaScript.
- YAML input: a value such as `a: - 1`, `a: %d` or `a: ,b` is not valid YAML, but it was read as plain text (`"- 1"`). It is now refused with the line, column and a hint, as the page promises for anything outside the supported subset. `-b`, `--flag` and `-5` still work.
- JSON to CSV no longer loses a value when a key contains a dot and matches a nested column: `[{"a": {"b": 1}, "a.b": 2}]` gave a single `a.b` column with `2`. The second value now goes in its own column, `a.b (2)`.

## 1.0.1 - 2026-12-16

### Fixed

- Sort keys, the tree, YAML and CSV no longer round numbers that a JavaScript number cannot hold exactly (such as `12345678901234567890`, `0.10000000000000000001` or `1e400`). They are kept with their original text and written out exactly; the status line says how many were kept. YAML input keeps such numbers too, including `0x` and `0o` integers.
- README and the help text now describe exactly which views keep numbers exactly and how YAML writes them.

### Security

- JSON to CSV now guards against spreadsheet formula injection, on by default with a visible *Protect against spreadsheet formulas* option. Text cells (header names included) starting with `=`, `+`, `-`, `@`, a tab or a carriage return get a leading `'`. JSON numbers and strings that are just a plain number, such as `-5`, are left alone. The output line says how many cells were changed.

## 1.0.0 - 2026-12-16

### Added

- Live JSON validation with plain-language errors, exact line and column, a caret snippet and a "Go to error" button.
- Text-preserving format and minify with 2 spaces, 4 spaces or tabs; big numbers, key order and duplicate keys stay exactly as written.
- Deep key sorting.
- Collapsible tree view with full keyboard support, grouping for long arrays and objects, and JSONPath / JavaScript path copy.
- JSON to YAML writer with safe quoting, and a safe YAML subset reader for YAML to JSON.
- JSON to CSV for arrays of objects (RFC 4180) with flattening and comma, semicolon or tab delimiters.
- File open, drag and drop anywhere on the page, sample data, copy and download named after the opened file.
- Large input handling: paused live checks, plain output and previews for very large results, lazy tree rows.
- Keyboard shortcuts, dark and light themes, responsive layout down to 360px, screen reader announcements, high contrast and reduced motion support.
- Unit tests for every pure module with `node:test`.
