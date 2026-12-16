# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## 1.0.0 - 2026-12-16

### Added

- Live JSON validation with plain-language errors, exact line and column, a
  caret snippet and a "Go to error" button.
- Text-preserving format and minify with 2 spaces, 4 spaces or tabs; big
  numbers, key order and duplicate keys stay exactly as written.
- Deep key sorting.
- Collapsible tree view with full keyboard support, grouping for long arrays
  and objects, and JSONPath / JavaScript path copy.
- JSON to YAML writer with safe quoting, and a safe YAML subset reader for
  YAML to JSON.
- JSON to CSV for arrays of objects (RFC 4180) with flattening and comma,
  semicolon or tab delimiters.
- File open, drag and drop anywhere on the page, sample data, copy and
  download named after the opened file.
- Large input handling: paused live checks, plain output and previews for
  very large results, lazy tree rows.
- Keyboard shortcuts, dark and light themes, responsive layout down to 360px,
  screen reader announcements, high contrast and reduced motion support.
- Unit tests for every pure module with `node:test`.
