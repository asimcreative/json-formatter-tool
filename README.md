# JSON Formatter & Validator: free online JSON formatter, beautifier and validator

JSON Formatter & Validator is a free, open-source online JSON formatter for developers that beautifies, minifies and validates JSON with the exact line and column of every error, shows it as a collapsible tree and converts JSON to YAML or CSV. It is a single static page built by [Muhammad Asim Saleem](https://www.asimsaleem.dev) that runs entirely in your browser, so your JSON is never uploaded.

**Live tool:** https://asimcreative.github.io/json-formatter-tool/ · **Run locally:** `git clone https://github.com/asimcreative/json-formatter-tool.git && cd json-formatter-tool && npx serve .`

[![CI](https://github.com/asimcreative/json-formatter-tool/actions/workflows/ci.yml/badge.svg)](https://github.com/asimcreative/json-formatter-tool/actions/workflows/ci.yml) ![License: MIT](https://img.shields.io/badge/license-MIT-00a67d) ![No build step](https://img.shields.io/badge/build-none-00a67d) ![Dependencies: 0](https://img.shields.io/badge/dependencies-0-00a67d)

![JSON Formatter & Validator: minified JSON in the input editor and the formatted, syntax-highlighted result next to it](docs/screenshot.png)

## Features

- **Validate as you type:** the status line says whether the input is valid. Errors name the problem in plain words (missing comma, trailing comma, single quotes, unquoted key, comment, leading zero, bad escape, and more) with the **line and column**, show the line with a caret, and **Go to error** puts the cursor on it.
- **Format and minify** with 2 spaces, 4 spaces or tabs. Formatting works on the text itself, so **big numbers, key order and duplicate keys are kept exactly** as written.
- **Sort keys** A to Z at every level (arrays keep their order).
- **Big numbers stay exact everywhere:** numbers that a JavaScript number would round, such as `12345678901234567890`, `0.10000000000000000001` or `1e400`, keep their original digits in sorted output, the tree, YAML and CSV too (see [Accuracy notes](#accuracy-notes)).
- **Tree view:** expand and collapse objects and arrays, move with the arrow keys, and copy the path of any node as **JSONPath** (`$.items[0].name`, `$['first name']`) or as a **JavaScript accessor** (`data.items[0]["first name"]`). Copy the JSON of the selected node.
- **JSON to YAML:** a small, tested YAML writer for JSON data. Strings that YAML could read as something else (`yes`, `no`, `on`, `1e3`, `2024-01-01`, `~`, ...) are quoted, so YAML 1.1 and 1.2 readers both get the same data back. Multi-line strings become `|` blocks.
- **YAML to JSON:** a safe reader for a common subset of YAML (see below).
- **JSON to CSV** for arrays of objects, following RFC 4180. Nested objects become dotted columns (`address.city`), arrays stay in one cell as JSON, columns are collected from every row. Comma, semicolon or tab delimiters. When the top level is not an array, the first array of objects inside it is used (for example `$.data.users`).
- **Protection against spreadsheet formulas** in CSV (on by default): text cells, header names included, that start with `=`, `+`, `-`, `@`, a tab or a carriage return get a single quote (`'`) in front, so Excel, LibreOffice and Google Sheets read them as text instead of running them as formulas (CSV injection). Only text is guarded: a JSON number such as `-5` is written as `-5`, and so is a string that is just a plain number (`"-5"`, `"+923001234567"`), because a plain number cannot run anything. A string such as `"-5+5"` or `"=SUM(A1:A3)"` is guarded. The quote becomes part of the cell, so untick *Protect against spreadsheet formulas* when the CSV is for a program rather than a spreadsheet. The output line says how many cells were changed.
- **Files:** open a file or drop it anywhere on the page, then download the result (`.json`, `.min.json`, `.yaml` or `.csv`, named after your file). CSV downloads start with a byte order mark so Excel reads UTF-8 correctly.
- **Large-file friendly:** tested with a 5 MB, 600,000-line document. Checking pauses while you type above about 3 MB, colours are skipped for large output, very long output is shown as a preview (copy and download still give you everything), and the tree only builds the rows you open, in groups of 100.
- **Private and offline:** no server, no tracking, no external requests. Your JSON never leaves the page. Only the theme and formatting options are kept, in `localStorage` on your device.
- Dark and light themes (follows your system until you choose), responsive down to 360px, keyboard accessible, screen reader announcements, high contrast and reduced motion support.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Enter</kbd> | Format |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd> | Minify |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>O</kbd> | Open a file |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>S</kbd> | Download the output |
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> | Copy the output (the selected node in the tree) |
| <kbd>Alt</kbd> + <kbd>1</kbd> to <kbd>4</kbd> | Formatted, Tree, YAML, CSV |
| <kbd>↑</kbd> <kbd>↓</kbd> | Move through the tree |
| <kbd>→</kbd> / <kbd>←</kbd> | Expand / collapse, or move to the child / parent |
| <kbd>Home</kbd> / <kbd>End</kbd> | First / last visible node |
| <kbd>Enter</kbd> or <kbd>Space</kbd> | Toggle the selected node |
| <kbd>C</kbd> | Copy the JSONPath of the selected node |

<kbd>Tab</kbd> inside the editor moves focus to the next control, so the editor never traps the keyboard.

## Supported YAML

YAML to JSON reads a safe subset of YAML 1.2, enough for typical config files and for everything the YAML writer produces:

- block mappings and lists indented with spaces, including the compact `- key: value` form
- plain, `'single-quoted'` and `"double-quoted"` values on one line, with the usual escapes
- literal `|` and folded `>` block text with `-`, `+` and indentation indicators
- one-line flow collections such as `[a, b]` and `{a: 1, b: [x]}`
- comments, a leading `---` and a closing `...`
- `null`, `~`, `true`, `false`, integers (also `0x` and `0o`) and floats

Anchors, aliases, tags (including `!!python/object` and friends), directives, `?` keys, several documents in one file, multi-line plain or quoted values, duplicate keys and tabs used for indentation are refused with a clear message and line number. Nothing in the input is ever executed.

## Accuracy notes

- **Format** and **Minify** re-indent the original text, so nothing about your values changes.
- **Sort keys**, the **tree**, **YAML** and **CSV** work on parsed data. JavaScript numbers hold about 15 to 17 significant digits, so before parsing, every number that would not survive exactly (too many digits, like `12345678901234567890` or `0.10000000000000000001`, or out of range, like `1e400`) is found and kept with its original text. Those views write it exactly as it was typed; the status line says how many such numbers were kept. Numbers that JavaScript holds exactly are written the usual way, so `1.50` becomes `1.5` and `1E3` becomes `1000` in those views.
- YAML output writes a kept number in exponent form with a decimal point and a signed exponent (`1E400` becomes `1.0e+400`) so YAML 1.1 readers also see a number. YAML input keeps big numbers the same way, including `0x` and `0o` integers.
- Those views read duplicate keys the way `JSON.parse` does: the last value wins.
- In the tree, JavaScript lists integer-like keys (`"1"`, `"20"`) before other keys. The formatted text keeps the original order, and sorted output orders every key as text.

## FAQ

### Is this JSON formatter free?

Yes. It is free and open source under the MIT License, with no account and no ads.

### Is my JSON uploaded to a server?

No. Parsing, formatting and conversion all happen in the page with plain JavaScript. There is no server, no analytics and no third-party script, and the page keeps working offline once loaded.

### How do I find the error in invalid JSON?

Paste the JSON and read the status line. It names the problem (missing comma, trailing comma, single quotes, unquoted key and more) with the line and column, shows the line with a caret, and **Go to error** puts the cursor on it.

### Can it convert JSON to CSV or YAML?

Yes. The CSV tab turns an array of objects into RFC 4180 CSV with nested objects as dotted columns, and the YAML tab writes YAML. It also reads a safe subset of YAML back into JSON (see [Supported YAML](#supported-yaml)).

### Does formatting change big numbers or key order?

No. Format and minify re-indent the original text, so big numbers, key order and duplicate keys stay exactly as written. The other views keep numbers that JavaScript would round with their original digits (see [Accuracy notes](#accuracy-notes)).

### How large a file can it handle?

It was tested with a 5 MB, 600,000-line document. Above about 3 MB, checking waits for **Format** instead of running while you type.

## Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```bash
git clone https://github.com/asimcreative/json-formatter-tool.git
cd json-formatter-tool
npm start            # runs: npx serve .
```

Any static server works, for example `python -m http.server`. There is nothing to install or build.

Run the tests (Node.js 20 or newer, no dependencies):

```bash
npm test
```

## Project structure

```
index.html            page markup, SEO tags and help text
css/style.css         all styles, dark and light themes
assets/favicon.svg
docs/screenshot.png   screenshot for this README and link previews
js/main.js            app state and event wiring
js/lib/               pure modules, no DOM, covered by tests
  parse.js            strict JSON validation with line and column errors
  format.js           text-preserving formatter, minifier and sorted output
  json-number.js      keeps numbers that JavaScript would round
  path.js             JSONPath and JavaScript accessor paths
  tree-model.js       tree helpers: summaries, grouping, node counts
  yaml-emit.js        JSON to YAML writer
  yaml-parse.js       safe YAML subset reader
  csv.js              JSON to CSV (RFC 4180)
  highlight.js        escaped syntax highlighting
  size.js             sizes, line counts, large input limits, previews
  shortcuts.js        keyboard shortcut mapping
js/ui/                DOM pieces: editor, tree view, tabs, theme, helpers
tests/                node:test unit tests for every module in js/lib
```

## Contributing

Issues and pull requests are welcome.

1. Fork the repo and create a branch.
2. Keep it dependency free: plain HTML, CSS and ES modules, no build step and no external requests.
3. Put logic in `js/lib/` as pure functions and add tests in `tests/`.
4. Run `npm test` and check the page in a browser in both themes and at 360px wide.
5. Open a pull request describing the change.

## License

[MIT](LICENSE) © 2026 Muhammad Asim Saleem

Built by [Muhammad Asim Saleem](https://www.asimsaleem.dev).
