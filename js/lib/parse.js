/**
 * Strict JSON parsing with precise error locations.
 *
 * Valid input goes straight to the native JSON.parse, which is fast. Only
 * when that fails do we run our own scanner over the text to find the first
 * offending character and describe the problem in plain words, because the
 * native messages differ between browsers and rarely give a line number.
 *
 * Numbers that a JavaScript number cannot hold exactly (such as
 * 12345678901234567890) are kept as JsonNumber objects with their original
 * text; see json-number.js.
 */

import { parseKeepingNumbers } from './json-number.js';

/**
 * @typedef {{ message: string, offset: number, line: number, column: number }} JsonError
 * @typedef {{ ok: true, value: unknown, inexact?: number } | { ok: false, error: JsonError }} ParseResult
 */

const BOM = 0xfeff;

/**
 * Parses JSON text. A leading byte order mark is ignored.
 *
 * @param {string} text
 * @returns {ParseResult}
 */
export function parseJson(text) {
  const source = stripBom(text);

  try {
    const { value, inexact } = parseKeepingNumbers(source);
    return { ok: true, value, inexact };
  } catch (nativeError) {
    const found = findSyntaxError(source) ?? {
      // The scanner accepted the text, so the engine failed for another
      // reason (for example running out of memory). Pass its message on.
      message: nativeError instanceof Error ? nativeError.message : 'Could not parse the input',
      offset: 0,
    };
    const { line, column } = offsetToLineColumn(source, found.offset);
    return { ok: false, error: { message: found.message, offset: found.offset, line, column } };
  }
}

/**
 * @param {string} text
 * @returns {string}
 */
export function stripBom(text) {
  return text.charCodeAt(0) === BOM ? text.slice(1) : text;
}

/**
 * Converts a character offset to a 1-based line and column. "\r\n", "\n"
 * and a lone "\r" each count as one line break.
 *
 * @param {string} text
 * @param {number} offset
 * @returns {{ line: number, column: number }}
 */
export function offsetToLineColumn(text, offset) {
  const end = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lineStart = 0;

  for (let i = 0; i < end; i++) {
    const code = text.charCodeAt(i);
    if (code === 10) {
      line++;
      lineStart = i + 1;
    } else if (code === 13) {
      if (text.charCodeAt(i + 1) === 10 && i + 1 < end) continue;
      line++;
      lineStart = i + 1;
    }
  }

  return { line, column: end - lineStart + 1 };
}

/**
 * Character offset of a 1-based line and column. Accepts LF, CRLF and CR.
 *
 * @param {string} text
 * @param {number} line
 * @param {number} column
 */
export function lineColumnToOffset(text, line, column) {
  let offset = 0;
  for (let current = 1; current < line && offset < text.length; current++) {
    const lf = text.indexOf('\n', offset);
    const cr = text.indexOf('\r', offset);
    if (lf === -1 && cr === -1) return text.length;
    if (cr !== -1 && (lf === -1 || cr < lf)) offset = text[cr + 1] === '\n' ? cr + 2 : cr + 1;
    else offset = lf + 1;
  }
  return Math.min(text.length, offset + Math.max(0, column - 1));
}

/**
 * The line containing `offset`, cut to a window around it, plus a caret
 * line pointing at the character. Long minified lines are trimmed with an
 * ellipsis so the snippet stays readable.
 *
 * @param {string} text
 * @param {number} offset
 * @param {number} [width] characters to show on each side of the caret
 * @returns {{ snippet: string, caret: string }}
 */
export function errorContext(text, offset, width = 40) {
  const at = Math.max(0, Math.min(offset, text.length));
  let start = at;
  while (start > 0 && text[start - 1] !== '\n' && text[start - 1] !== '\r') start--;
  let end = at;
  while (end < text.length && text[end] !== '\n' && text[end] !== '\r') end++;

  const from = Math.max(start, at - width);
  const to = Math.min(end, at + width + 1);
  const head = from > start ? '…' : '';
  const tail = to < end ? '…' : '';

  const snippet = head + text.slice(from, to).replace(/\t/g, ' ') + tail;
  const caret = ' '.repeat(head.length + (at - from)) + '^';
  return { snippet, caret };
}

const CLOSER = { '{': '}', '[': ']' };

/**
 * Walks JSON text and returns the first syntax error, or null when the text
 * is valid. Written as a loop with an explicit stack, so deeply nested input
 * cannot overflow the call stack.
 *
 * @param {string} text
 * @returns {{ message: string, offset: number } | null}
 */
export function findSyntaxError(text) {
  const n = text.length;
  /** @type {Array<'{' | '['>} */
  const stack = [];
  let i = 0;
  let commaAt = -1;
  /** @type {'value' | 'value-or-end' | 'after' | 'key-or-end' | 'key' | 'colon'} */
  let state = 'value';

  const fail = (message, offset = i) => ({ message, offset });

  for (;;) {
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++;
      else break;
    }

    if (i >= n) {
      if (state === 'after' && stack.length === 0) return null;
      if (stack.length === 0 && state === 'value') {
        return fail(text.trim() === '' ? 'The input is empty' : 'Unexpected end of input: expected a value');
      }
      const top = stack[stack.length - 1];
      if (state === 'colon') return fail("Unexpected end of input: expected ':' after the property name");
      if (state === 'key') return fail('Unexpected end of input: expected a property name');
      if (state === 'value') return fail('Unexpected end of input: expected a value');
      return fail(`Unexpected end of input: missing '${CLOSER[top]}'`);
    }

    const ch = text[i];

    if (ch === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      return fail('Comments are not allowed in JSON');
    }

    switch (state) {
      case 'value':
      case 'value-or-end': {
        if (ch === ']' && state === 'value-or-end') {
          stack.pop();
          i++;
          state = 'after';
          break;
        }
        if (ch === '{') {
          stack.push('{');
          i++;
          state = 'key-or-end';
          break;
        }
        if (ch === '[') {
          stack.push('[');
          i++;
          state = 'value-or-end';
          break;
        }
        if (ch === '"') {
          const error = scanString();
          if (error) return error;
          state = 'after';
          break;
        }
        if (ch === '-' || (ch >= '0' && ch <= '9')) {
          const error = scanNumber();
          if (error) return error;
          state = 'after';
          break;
        }
        if (isWordStart(ch)) {
          const word = readWord(i);
          if (word === 'true' || word === 'false' || word === 'null') {
            i += word.length;
            state = 'after';
            break;
          }
          return fail(describeWord(word));
        }
        if ((ch === ']' || ch === '}') && commaAt >= 0 && lastNonSpaceBefore(i) === commaAt) {
          return fail(`Trailing comma before '${ch}' is not allowed`, commaAt);
        }
        if (ch === "'") return fail('Strings must use double quotes, not single quotes');
        if (ch === '+') return fail("Numbers cannot start with '+'");
        if (ch === '.') return fail("Numbers need a digit before the decimal point, like 0.5");
        return fail(`Unexpected ${quoteChar(ch)}: expected a value`);
      }

      case 'key-or-end':
      case 'key': {
        if (ch === '}' && state === 'key-or-end') {
          stack.pop();
          i++;
          state = 'after';
          break;
        }
        if (ch === '"') {
          const error = scanString();
          if (error) return error;
          state = 'colon';
          break;
        }
        if (ch === '}' && commaAt >= 0) return fail("Trailing comma before '}' is not allowed", commaAt);
        if (ch === "'") return fail('Property names must use double quotes, not single quotes');
        if (isWordStart(ch) || (ch >= '0' && ch <= '9')) {
          return fail('Property names must be wrapped in double quotes');
        }
        return fail(`Unexpected ${quoteChar(ch)}: expected a property name in double quotes`);
      }

      case 'colon': {
        if (ch === ':') {
          i++;
          state = 'value';
          break;
        }
        return fail(`Expected ':' after the property name, found ${quoteChar(ch)}`);
      }

      case 'after': {
        const top = stack[stack.length - 1];
        if (top === undefined) {
          return fail('Unexpected data after the end of the JSON value');
        }
        if (ch === ',') {
          commaAt = i;
          i++;
          state = top === '{' ? 'key' : 'value';
          break;
        }
        if (ch === CLOSER[top]) {
          stack.pop();
          i++;
          break;
        }
        if (top === '{') {
          return fail(
            ch === '"'
              ? "Missing ',' between properties"
              : `Expected ',' or '}' after the property value, found ${quoteChar(ch)}`,
          );
        }
        return fail(
          ch === '"' || ch === '{' || ch === '[' || isWordStart(ch) || (ch >= '0' && ch <= '9')
            ? "Missing ',' between array items"
            : `Expected ',' or ']' after the array item, found ${quoteChar(ch)}`,
        );
      }
    }
  }

  function scanString() {
    const start = i;
    i++;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 34) {
        i++;
        return null;
      }
      if (c === 92) {
        const next = text[i + 1];
        if (next === undefined) break;
        if ('"\\/bfnrt'.includes(next)) {
          i += 2;
          continue;
        }
        if (next === 'u') {
          if (/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
            i += 6;
            continue;
          }
          return fail('Invalid \\u escape: expected four hex digits, like \\u00e9');
        }
        return fail(`Invalid escape sequence '\\${next}' in string`);
      }
      if (c === 10 || c === 13) {
        return fail('Line breaks are not allowed inside strings; use \\n');
      }
      if (c < 0x20) {
        return fail(`Control character U+${c.toString(16).padStart(4, '0').toUpperCase()} must be escaped inside strings`);
      }
      i++;
    }
    return fail('Unterminated string: missing the closing double quote', start);
  }

  function scanNumber() {
    if (text[i] === '-') {
      i++;
      if (!(text[i] >= '0' && text[i] <= '9')) return fail("Invalid number: expected a digit after '-'");
    }
    if (text[i] === '0') {
      i++;
      if (text[i] >= '0' && text[i] <= '9') return fail('Numbers cannot have leading zeros');
    } else {
      while (text[i] >= '0' && text[i] <= '9') i++;
    }
    if (text[i] === '.') {
      i++;
      if (!(text[i] >= '0' && text[i] <= '9')) return fail("Invalid number: expected a digit after '.'");
      while (text[i] >= '0' && text[i] <= '9') i++;
    }
    if (text[i] === 'e' || text[i] === 'E') {
      i++;
      if (text[i] === '+' || text[i] === '-') i++;
      if (!(text[i] >= '0' && text[i] <= '9')) return fail('Invalid number: expected a digit in the exponent');
      while (text[i] >= '0' && text[i] <= '9') i++;
    }
    return null;
  }

  /** @param {number} from */
  function readWord(from) {
    let end = from;
    while (end < n && /[\w$]/.test(text[end])) end++;
    return text.slice(from, end);
  }

  /** @param {number} at */
  function lastNonSpaceBefore(at) {
    let k = at - 1;
    while (k >= 0 && ' \t\r\n'.includes(text[k])) k--;
    return k;
  }
}

/** @param {string} ch */
function isWordStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

/** @param {string} ch */
function quoteChar(ch) {
  const code = ch.codePointAt(0) ?? 0;
  if (code < 0x20) return `control character U+${code.toString(16).padStart(4, '0').toUpperCase()}`;
  return `'${ch}'`;
}

/** @param {string} word */
function describeWord(word) {
  const lower = word.toLowerCase();
  if (lower === 'true' || lower === 'false' || lower === 'null') {
    return `JSON keywords are lowercase: use '${lower}' instead of '${word}'`;
  }
  if (word === 'None') return "Use 'null' instead of 'None'";
  if (word === 'undefined') return "'undefined' is not valid JSON; use null";
  if (word === 'NaN' || word === 'Infinity') return `'${word}' is not valid JSON; numbers must be finite`;
  return `Unexpected word '${word}': strings must be wrapped in double quotes`;
}
