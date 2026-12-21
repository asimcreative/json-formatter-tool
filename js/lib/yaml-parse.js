/**
 * A safe YAML reader for a clearly defined subset of YAML 1.2, enough for
 * typical config files and for everything yaml-emit.js writes.
 *
 * Supported:
 * - block mappings and sequences (indented with spaces), including the
 *   compact "- key: value" form
 * - plain, 'single-quoted' and "double-quoted" scalars on one line
 * - literal (|) and folded (>) block scalars with -, + and indentation
 *   indicators
 * - single-line flow collections: [a, b] and {a: 1, b: [x]}
 * - comments, a leading "---" and a closing "..."
 * - core schema types: null, ~, true, false, integers (also 0x and 0o),
 *   floats
 *
 * Rejected with a clear message (never guessed at): anchors, aliases,
 * tags, directives, complex "?" keys, multiple documents, multi-line plain
 * or quoted scalars, multi-line flow collections, duplicate keys, tabs used
 * for indentation, and .inf / .nan, which JSON cannot represent.
 *
 * Nothing is ever executed: tags such as !!python/object are refused.
 *
 * Numbers that a JavaScript number cannot hold exactly (such as
 * 12345678901234567890) are returned as JsonNumber objects.
 */

import { isExactNumber, JsonNumber, toJsonNumberText } from './json-number.js';

export class YamlError extends Error {
  /**
   * @param {string} message
   * @param {number} line 1-based
   * @param {number} column 1-based
   */
  constructor(message, line, column) {
    super(message);
    this.name = 'YamlError';
    this.line = line;
    this.column = column;
  }
}

/**
 * @typedef {{ ok: true, value: unknown } | { ok: false, error: { message: string, line: number, column: number } }} YamlResult
 */

/**
 * Like parseYaml but returns a result object instead of throwing.
 *
 * @param {string} text
 * @returns {YamlResult}
 */
export function tryParseYaml(text) {
  try {
    return { ok: true, value: parseYaml(text) };
  } catch (error) {
    if (error instanceof YamlError) {
      return { ok: false, error: { message: error.message, line: error.line, column: error.column } };
    }
    throw error;
  }
}

/**
 * @param {string} text
 * @returns {unknown}
 */
export function parseYaml(text) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = source.split(/\r\n|\r|\n/);
  // A final line break does not start another (empty) line.
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

  let pos = 0;

  const fail = (message, line = pos, column = 1) => {
    throw new YamlError(message, line + 1, column);
  };

  /** Leading spaces of a line; tabs in the indentation are refused. */
  const indentOf = (index) => {
    const line = lines[index];
    let i = 0;
    while (line[i] === ' ') i++;
    if (line[i] === '\t' && line.slice(i).trim() !== '') {
      fail('Tabs are not allowed for indentation in YAML; use spaces', index, i + 1);
    }
    return i;
  };

  /** True for lines with nothing but whitespace or a comment. */
  const isBlank = (index) => {
    const trimmed = lines[index].trim();
    return trimmed === '' || trimmed.startsWith('#');
  };

  const skipBlank = () => {
    while (pos < lines.length && isBlank(pos)) pos++;
  };

  // ----- Document start -----

  skipBlank();
  /** @type {unknown} */
  let root = null;
  let rootParsed = false;

  if (pos < lines.length && lines[pos].startsWith('%')) {
    fail('YAML directives (%YAML, %TAG) are not supported');
  }

  if (pos < lines.length && /^---(\s|$)/.test(lines[pos])) {
    const rest = lines[pos].slice(3);
    if (stripComment(rest) !== '') {
      root = parseValue(rest, -1, false, pos, 4);
      rootParsed = true;
    } else {
      pos++;
    }
  }

  if (!rootParsed) root = parseNode(-1);

  skipBlank();
  if (pos < lines.length) {
    const line = lines[pos];
    if (/^\.\.\.(\s|$)/.test(line)) {
      pos++;
      skipBlank();
      if (pos < lines.length) fail('Only one YAML document is supported');
    } else if (/^---(\s|$)/.test(line)) {
      fail('Only one YAML document is supported');
    } else {
      fail('Unexpected content: check the indentation of this line', pos, indentOf(pos) + 1);
    }
  }

  return root;

  // ----- Nodes -----

  /**
   * Parses the node starting at the next meaningful line, if that line is
   * indented more than `parentIndent`. Returns null for an empty node.
   *
   * @param {number} parentIndent
   * @returns {unknown}
   */
  function parseNode(parentIndent) {
    skipBlank();
    if (pos >= lines.length) return null;
    const indent = indentOf(pos);
    if (indent <= parentIndent) return null;
    const content = lines[pos].slice(indent);
    if (/^---(\s|$)/.test(content) || /^\.\.\.(\s|$)/.test(content)) return null;
    if (isDash(content)) return parseSequence(indent);
    if (content === '?' || content.startsWith('? ')) fail("Complex mapping keys ('? ') are not supported", pos, indent + 1);
    if (findMappingColon(content) >= 0) return parseMapping(indent);
    return parseValue(content, parentIndent, false, pos, indent + 1);
  }

  /** @param {number} indent */
  function parseSequence(indent) {
    /** @type {unknown[]} */
    const items = [];

    for (;;) {
      skipBlank();
      if (pos >= lines.length) break;
      const lineIndent = indentOf(pos);
      if (lineIndent < indent) break;
      if (lineIndent > indent) fail('Unexpected indentation inside a list', pos, lineIndent + 1);
      const content = lines[pos].slice(indent);
      if (!isDash(content)) break;

      const rest = content.slice(1);
      const afterDash = rest.length - rest.trimStart().length;
      const itemText = stripComment(rest);

      if (itemText === '') {
        pos++;
        items.push(parseNode(indent));
        continue;
      }

      const itemColumn = indent + 1 + afterDash;
      const itemContent = rest.trimStart();
      if (isDash(itemContent) || findMappingColon(itemContent) >= 0) {
        // Compact nested node: pretend the dash was a space, so the item's
        // content sits on its own indentation level.
        lines[pos] = ' '.repeat(itemColumn) + itemContent;
        items.push(parseNode(indent));
        continue;
      }

      items.push(parseValue(itemContent, indent, false, pos, itemColumn + 1));
    }

    return items;
  }

  /** @param {number} indent */
  function parseMapping(indent) {
    /** @type {Record<string, unknown>} */
    const map = {};
    const seen = new Set();

    for (;;) {
      skipBlank();
      if (pos >= lines.length) break;
      const lineIndent = indentOf(pos);
      if (lineIndent < indent) break;
      if (lineIndent > indent) fail('Unexpected indentation inside a mapping', pos, lineIndent + 1);
      const content = lines[pos].slice(indent);
      if (/^---(\s|$)/.test(content) || /^\.\.\.(\s|$)/.test(content)) break;
      if (isDash(content)) fail("A list item cannot appear here; expected 'key: value'", pos, indent + 1);
      if (content.startsWith('? ') || content === '?') fail("Complex mapping keys ('? ') are not supported", pos, indent + 1);

      const colon = findMappingColon(content);
      if (colon < 0) fail("Expected 'key: value'", pos, indent + 1);

      const key = parseKey(content.slice(0, colon).trimEnd(), pos, indent + 1);
      if (seen.has(key)) fail(`Duplicate key '${key}'`, pos, indent + 1);
      seen.add(key);

      const rest = content.slice(colon + 1);
      const valueColumn = indent + colon + 2 + (rest.length - rest.trimStart().length);
      const value = parseValue(rest, indent, true, pos, valueColumn);
      Object.defineProperty(map, key, { value, enumerable: true, writable: true, configurable: true });
    }

    return map;
  }

  /**
   * Parses the value written after "key:" or "- " (or a whole line for a
   * root scalar), consuming that line and any nested lines.
   *
   * @param {string} rest text after the indicator
   * @param {number} parentIndent indentation of the owning key or dash
   * @param {boolean} inMapping a sequence may then start at the same indent
   * @param {number} lineIndex
   * @param {number} column 1-based column where `rest` starts (approximate)
   * @returns {unknown}
   */
  function parseValue(rest, parentIndent, inMapping, lineIndex, column) {
    const text = stripComment(rest);
    const at = (message) => fail(message, lineIndex, column);

    if (text === '') {
      pos = lineIndex + 1;
      skipBlank();
      if (pos >= lines.length) return null;
      const indent = indentOf(pos);
      if (indent > parentIndent) return parseNode(parentIndent);
      if (inMapping && indent === parentIndent && isDash(lines[pos].slice(indent))) return parseSequence(indent);
      return null;
    }

    const first = text[0];
    if (first === '&') at('Anchors (&name) are not supported');
    if (first === '*') at('Aliases (*name) are not supported');
    if (first === '!') at('Tags (!tag) are not supported');
    if (first === '@' || first === '`') at(`'${first}' is reserved in YAML and cannot start a value`);

    if (first === '|' || first === '>') {
      pos = lineIndex + 1;
      return readBlockScalar(text, parentIndent, lineIndex, column);
    }

    /** @type {unknown} */
    let value;
    if (first === '[' || first === '{') {
      value = parseFlow(text, lineIndex, column);
    } else if (first === '"' || first === "'") {
      const { value: str, end } = readQuoted(text, 0, lineIndex, column);
      if (text.slice(end).trim() !== '') {
        fail('Unexpected text after the closing quote', lineIndex, column + end);
      }
      value = str;
    } else {
      if (text.includes(': ')) at("A plain value cannot contain ': '; wrap it in quotes");
      value = resolvePlain(text, lineIndex, column);
    }

    pos = lineIndex + 1;
    skipBlank();
    if (pos < lines.length && indentOf(pos) > parentIndent && parentIndent >= 0) {
      const next = lines[pos].trim();
      if (!/^(---|\.\.\.)(\s|$)/.test(next)) {
        fail(
          'Multi-line values are only supported as block scalars; use | or >, or keep the value on one line',
          pos,
          indentOf(pos) + 1,
        );
      }
    }
    return value;
  }

  /**
   * @param {string} header e.g. "|", ">-", "|2+"
   * @param {number} parentIndent
   * @param {number} lineIndex
   * @param {number} column
   */
  function readBlockScalar(header, parentIndent, lineIndex, column) {
    const style = header[0];
    let chomp = 'clip';
    /** @type {number | null} */
    let explicit = null;
    for (const ch of header.slice(1)) {
      if (ch === '-' && chomp === 'clip') chomp = 'strip';
      else if (ch === '+' && chomp === 'clip') chomp = 'keep';
      else if (ch >= '1' && ch <= '9' && explicit === null) explicit = Number(ch);
      else fail(`Invalid block scalar header '${header}'`, lineIndex, column);
    }

    const base = Math.max(parentIndent, 0);
    /** @type {number | null} */
    let contentIndent = explicit !== null ? (parentIndent < 0 ? explicit : base + explicit) : null;
    /** @type {string[]} */
    const body = [];

    while (pos < lines.length) {
      const line = lines[pos];
      if (line.trim() === '') {
        body.push(contentIndent !== null && line.length > contentIndent ? line.slice(contentIndent) : '');
        pos++;
        continue;
      }
      let indent = 0;
      while (line[indent] === ' ') indent++;
      if (contentIndent === null) {
        if (indent <= parentIndent) break;
        contentIndent = indent;
      }
      if (indent < contentIndent) break;
      body.push(line.slice(contentIndent));
      pos++;
    }

    let trailing = 0;
    while (body.length > 0 && body[body.length - 1] === '') {
      body.pop();
      trailing++;
    }
    if (body.length === 0) return chomp === 'keep' ? '\n'.repeat(trailing) : '';

    const content = style === '|' ? body.join('\n') : fold(body);
    if (chomp === 'strip') return content;
    if (chomp === 'keep') return content + '\n' + '\n'.repeat(trailing);
    return content + '\n';
  }

  /**
   * Single-line flow collection.
   *
   * @param {string} text
   * @param {number} lineIndex
   * @param {number} column
   */
  function parseFlow(text, lineIndex, column) {
    let i = 0;
    const err = (message) => fail(message, lineIndex, column + i);
    const spaces = () => {
      while (text[i] === ' ' || text[i] === '\t') i++;
    };

    /** @param {string} stops */
    const plain = (stops) => {
      const start = i;
      while (i < text.length && !stops.includes(text[i])) {
        if (text[i] === ':' && (text[i + 1] === ' ' || text[i + 1] === undefined || ',]}'.includes(text[i + 1]))) break;
        i++;
      }
      return text.slice(start, i).trim();
    };

    /** @returns {unknown} */
    const value = () => {
      spaces();
      const ch = text[i];
      if (ch === undefined) err('Unexpected end of line: a flow collection must close on the same line');
      if (ch === '[') {
        i++;
        const out = [];
        for (;;) {
          spaces();
          if (text[i] === ']') {
            i++;
            return out;
          }
          out.push(value());
          spaces();
          if (text[i] === ',') i++;
          else if (text[i] !== ']') err(text[i] === undefined ? "Missing ']': flow collections must close on the same line" : "Expected ',' or ']'");
        }
      }
      if (ch === '{') {
        i++;
        /** @type {Record<string, unknown>} */
        const out = {};
        for (;;) {
          spaces();
          if (text[i] === '}') {
            i++;
            return out;
          }
          let key;
          if (text[i] === '"' || text[i] === "'") {
            const read = readQuoted(text, i, lineIndex, column);
            key = read.value;
            i = read.end;
          } else {
            key = plain(',:{}[]');
            if (key === '') err('Expected a key');
          }
          if (Object.prototype.hasOwnProperty.call(out, key)) err(`Duplicate key '${key}'`);
          spaces();
          let v = null;
          if (text[i] === ':') {
            i++;
            spaces();
            v = text[i] === ',' || text[i] === '}' ? null : value();
          }
          Object.defineProperty(out, key, { value: v, enumerable: true, writable: true, configurable: true });
          spaces();
          if (text[i] === ',') i++;
          else if (text[i] !== '}') err(text[i] === undefined ? "Missing '}': flow collections must close on the same line" : "Expected ',' or '}'");
        }
      }
      if (ch === '"' || ch === "'") {
        const read = readQuoted(text, i, lineIndex, column);
        i = read.end;
        return read.value;
      }
      if (ch === '&' || ch === '*' || ch === '!') err('Anchors, aliases and tags are not supported');
      const raw = plain(',[]{}');
      if (raw === '') err('Expected a value');
      return resolvePlain(raw, lineIndex, column + i);
    };

    const result = value();
    spaces();
    if (i < text.length) err('Unexpected text after the flow collection');
    return result;
  }
}

// ----- Helpers shared by the parser -----

/** @param {string} content */
function isDash(content) {
  return content === '-' || content.startsWith('- ') || content.startsWith('-\t');
}

/**
 * Index of the ":" that separates a mapping key from its value, or -1.
 *
 * @param {string} content line content without indentation
 */
export function findMappingColon(content) {
  let i = 0;
  if (content[0] === '"' || content[0] === "'") {
    const quoteChar = content[0];
    i = 1;
    while (i < content.length) {
      if (quoteChar === '"' && content[i] === '\\') i += 2;
      else if (content[i] === quoteChar) {
        if (quoteChar === "'" && content[i + 1] === "'") i += 2;
        else break;
      } else i++;
    }
    if (i >= content.length) return -1;
    i++;
    while (content[i] === ' ') i++;
    return content[i] === ':' && (content[i + 1] === undefined || content[i + 1] === ' ' || content[i + 1] === '\t') ? i : -1;
  }

  if ('[{#&*!|>%@`'.includes(content[0])) return -1;

  for (; i < content.length; i++) {
    const ch = content[i];
    if (ch === '#' && i > 0 && (content[i - 1] === ' ' || content[i - 1] === '\t')) return -1;
    if (ch === ':' && (i + 1 === content.length || content[i + 1] === ' ' || content[i + 1] === '\t')) return i;
  }
  return -1;
}

/**
 * Removes a trailing comment (a "#" after whitespace, outside quotes) and
 * surrounding whitespace.
 *
 * @param {string} text
 */
export function stripComment(text) {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inDouble) {
      if (ch === '\\') i++;
      else if (ch === '"') inDouble = false;
    } else if (inSingle) {
      if (ch === "'") {
        if (text[i + 1] === "'") i++;
        else inSingle = false;
      }
    } else if (ch === '"' && (i === 0 || /[\s[{,:]/.test(text[i - 1]))) {
      inDouble = true;
    } else if (ch === "'" && (i === 0 || /[\s[{,:]/.test(text[i - 1]))) {
      inSingle = true;
    } else if (ch === '#' && (i === 0 || text[i - 1] === ' ' || text[i - 1] === '\t')) {
      return text.slice(0, i).trim();
    }
  }
  return text.trim();
}

/**
 * @param {string} raw
 * @param {number} lineIndex
 * @param {number} column
 */
function parseKey(raw, lineIndex, column) {
  if (raw === '') throw new YamlError('A mapping key cannot be empty', lineIndex + 1, column);
  if (raw[0] === '"' || raw[0] === "'") return readQuoted(raw, 0, lineIndex, column).value;
  if ('&*!'.includes(raw[0])) throw new YamlError('Anchors, aliases and tags are not supported', lineIndex + 1, column);
  return raw;
}

const ESCAPES = {
  0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b',
  ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029',
};
const HEX_LENGTH = { x: 2, u: 4, U: 8 };

/**
 * Reads a quoted scalar starting at `start`.
 *
 * @param {string} text
 * @param {number} start index of the opening quote
 * @param {number} lineIndex
 * @param {number} column
 * @returns {{ value: string, end: number }} end is the index after the closing quote
 */
export function readQuoted(text, start, lineIndex = 0, column = 1) {
  const quoteChar = text[start];
  let out = '';
  let i = start + 1;
  const err = (message, at = i) => {
    throw new YamlError(message, lineIndex + 1, column + at);
  };

  while (i < text.length) {
    const ch = text[i];
    if (quoteChar === "'") {
      if (ch === "'") {
        if (text[i + 1] === "'") {
          out += "'";
          i += 2;
          continue;
        }
        return { value: out, end: i + 1 };
      }
      out += ch;
      i++;
      continue;
    }

    if (ch === '"') return { value: out, end: i + 1 };
    if (ch === '\\') {
      const next = text[i + 1];
      if (next !== undefined && Object.prototype.hasOwnProperty.call(ESCAPES, next)) {
        out += ESCAPES[/** @type {keyof typeof ESCAPES} */ (next)];
        i += 2;
        continue;
      }
      if (next !== undefined && Object.prototype.hasOwnProperty.call(HEX_LENGTH, next)) {
        const length = HEX_LENGTH[/** @type {'x' | 'u' | 'U'} */ (next)];
        const hex = text.slice(i + 2, i + 2 + length);
        if (!new RegExp(`^[0-9a-fA-F]{${length}}$`).test(hex)) err(`Invalid \\${next} escape: expected ${length} hex digits`);
        const code = Number.parseInt(hex, 16);
        if (code > 0x10ffff) err('Escape is outside the Unicode range');
        out += next === 'U' ? String.fromCodePoint(code) : String.fromCharCode(code);
        i += 2 + length;
        continue;
      }
      err(next === undefined ? 'Unterminated string: missing the closing quote' : `Unknown escape '\\${next}' in a double-quoted string`);
    }
    out += ch;
    i++;
  }

  err('Unterminated string: quoted values must close on the same line', start);
  return { value: out, end: i };
}

/**
 * Resolves a plain scalar to a JSON value using the YAML 1.2 core schema.
 *
 * @param {string} text trimmed, without comment
 * @param {number} [lineIndex]
 * @param {number} [column]
 * @returns {unknown}
 */
export function resolvePlain(text, lineIndex = 0, column = 1) {
  if (text === '' || text === '~' || text === 'null' || text === 'Null' || text === 'NULL') return null;
  if (text === 'true' || text === 'True' || text === 'TRUE') return true;
  if (text === 'false' || text === 'False' || text === 'FALSE') return false;
  if (
    /^[-+]?[0-9]+$/.test(text) ||
    /^0o[0-7]+$/.test(text) ||
    /^0x[0-9a-fA-F]+$/.test(text) ||
    /^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(text)
  ) {
    // Numbers a JavaScript number cannot hold exactly keep their exact value.
    const json = /** @type {string} */ (toJsonNumberText(text));
    return isExactNumber(json) ? Number(json) : new JsonNumber(json);
  }
  // YAML gives these a meaning of their own at the start of a value, so
  // "a: - 1" is an error and not the text "- 1".
  if (/^(?:[-?:](?:\s|$)|[%,\]}])/.test(text)) {
    const hint = text[0] === '-' ? 'start the list on its own line, or wrap the value in quotes' : 'wrap it in quotes';
    throw new YamlError(`A plain value cannot start with '${text[0]}'; ${hint}`, lineIndex + 1, column);
  }
  if (/^[-+]?\.(inf|Inf|INF)$/.test(text) || /^\.(nan|NaN|NAN)$/.test(text)) {
    throw new YamlError(`'${text}' cannot be represented in JSON`, lineIndex + 1, column);
  }
  return text;
}

/**
 * Line folding for ">" block scalars: single line breaks between normal
 * lines become spaces, empty lines become line breaks, and more-indented
 * lines keep their line breaks.
 *
 * @param {string[]} lines body lines without trailing empty lines
 */
export function fold(lines) {
  let out = '';
  let empty = 0;
  let previous = null;

  for (const line of lines) {
    if (line === '') {
      empty++;
      continue;
    }
    if (previous === null) {
      out += '\n'.repeat(empty) + line;
    } else {
      const indented = /^[ \t]/.test(line) || /^[ \t]/.test(previous);
      if (indented) out += '\n'.repeat(empty + 1);
      else out += empty === 0 ? ' ' : '\n'.repeat(empty);
      out += line;
    }
    previous = line;
    empty = 0;
  }

  return out;
}
