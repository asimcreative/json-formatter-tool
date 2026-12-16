/**
 * Keeps numbers that a JavaScript number cannot hold exactly.
 *
 * JSON.parse turns 12345678901234567890 into 12345678901234567000,
 * 0.10000000000000000001 into 0.1 and 1e400 into Infinity. parseJson keeps
 * every such number as a JsonNumber holding the original text instead, so
 * Sort keys, the tree, YAML and CSV can write it out exactly as it was
 * typed. Numbers that a JavaScript number does hold exactly stay ordinary
 * numbers.
 *
 * A JsonNumber has no own enumerable keys, but it is still an object, so
 * code that walks parsed data must check isJsonNumber before treating an
 * object as a container.
 */

export class JsonNumber {
  /** @type {string} */
  #text;

  /** @param {string} text a JSON number literal, such as "12345678901234567890" */
  constructor(text) {
    this.#text = text;
    Object.freeze(this);
  }

  /** The number exactly as written in the input. */
  get text() {
    return this.#text;
  }

  toString() {
    return this.#text;
  }

  /** The nearest JavaScript number, for arithmetic and comparisons. */
  valueOf() {
    return Number(this.#text);
  }
}

/**
 * @param {unknown} value
 * @returns {value is JsonNumber}
 */
export function isJsonNumber(value) {
  return value instanceof JsonNumber;
}

const DECIMAL = /^([-+]?)(\d*)(?:\.(\d*))?(?:[eE]([-+]?\d+))?$/;

/**
 * Splits a decimal number into sign, significant digits and exponent, so two
 * spellings of the same value compare equal: "1.50", "15e-1" and "1.5".
 * Returns null for text that is not a decimal number (such as "Infinity").
 *
 * @param {string} text
 * @returns {{ negative: boolean, digits: string, exponent: number } | null}
 */
export function decimalParts(text) {
  const match = DECIMAL.exec(text);
  if (!match || (match[2] === '' && (match[3] ?? '') === '')) return null;
  const whole = match[2];
  const fraction = match[3] ?? '';
  let digits = whole + fraction;
  let exponent = Number(match[4] ?? 0) - fraction.length;

  const leading = digits.match(/^0*/)?.[0].length ?? 0;
  digits = digits.slice(leading);
  if (digits === '') return { negative: false, digits: '', exponent: 0 };
  const trailing = digits.match(/0*$/)?.[0].length ?? 0;
  digits = digits.slice(0, digits.length - trailing);
  exponent += trailing;

  return { negative: match[1] === '-', digits, exponent };
}

/**
 * True when converting the number text to a JavaScript number keeps its
 * exact value. False for 12345678901234567890 (rounded),
 * 0.10000000000000000001 (rounded), 1e400 (Infinity) and 1e-400 (0).
 *
 * @param {string} text
 */
export function isExactNumber(text) {
  // Up to 15 significant digits always survive the round trip, as long as
  // there is no exponent that could push the value out of range.
  if (text.length <= 15 && !/[eE]/.test(text)) return true;
  const number = Number(text);
  if (!Number.isFinite(number)) return false;
  const a = decimalParts(text);
  const b = decimalParts(String(number));
  if (!a || !b) return false;
  if (a.digits === '' || b.digits === '') return a.digits === b.digits;
  return a.negative === b.negative && a.digits === b.digits && a.exponent === b.exponent;
}

/**
 * A number that is not exact has 16 or more significant digits or an
 * exponent, so text without either is passed straight to JSON.parse. Two
 * simple searches are faster than one with an alternation.
 *
 * @param {string} text
 */
function mayHaveInexact(text) {
  return /\d[eE]/.test(text) || /[\d.]{16}/.test(text);
}

/**
 * Calls `onNumber` with the start and end offsets of every number literal
 * in JSON text, skipping strings. A plain loop rather than a regular
 * expression, so very long strings cannot exhaust the regex stack.
 *
 * @param {string} text
 * @param {(start: number, end: number) => void} onNumber
 */
function eachNumber(text, onNumber) {
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 34) {
      i++;
      while (i < n) {
        const d = text.charCodeAt(i);
        if (d === 92) i += 2;
        else if (d === 34) break;
        else i++;
      }
      i++;
    } else if (c === 45 || (c >= 48 && c <= 57)) {
      const start = i;
      i++;
      while (i < n) {
        const d = text.charCodeAt(i);
        // digits, ".", "e", "E", "+" and "-"
        if ((d >= 48 && d <= 57) || d === 46 || d === 101 || d === 69 || d === 43 || d === 45) i++;
        else break;
      }
      onNumber(start, i);
    } else {
      i++;
    }
  }
}

/**
 * Parses valid JSON text like JSON.parse, but keeps numbers that a
 * JavaScript number cannot hold exactly as JsonNumber objects.
 *
 * When there are no such numbers (the usual case), the result of a single
 * JSON.parse is returned. Otherwise each inexact number is swapped for a
 * tagged string before JSON.parse, so object key order, duplicate keys and
 * "__proto__" keys behave exactly as JSON.parse handles them, and the
 * tagged strings are then replaced with JsonNumber objects.
 *
 * @param {string} text valid JSON, without a byte order mark
 * @returns {{ value: unknown, inexact: number }} inexact counts the kept numbers
 */
export function parseKeepingNumbers(text) {
  /** @type {string[]} */
  const parts = [];
  let last = 0;
  let inexact = 0;
  if (!mayHaveInexact(text)) return { value: JSON.parse(text), inexact };
  const tag = `\u0000json-number-${Math.random().toString(36).slice(2)}:`;

  eachNumber(text, (start, end) => {
    // Short numbers without an exponent are always exact; skip the slice.
    if (end - start <= 15 && !/[eE]/.test(text.slice(start, end))) return;
    const token = text.slice(start, end);
    if (isExactNumber(token)) return;
    parts.push(text.slice(last, start), JSON.stringify(tag + token));
    last = end;
    inexact++;
  });

  if (inexact === 0) return { value: JSON.parse(text), inexact };
  parts.push(text.slice(last));

  /** @param {unknown} value */
  const revive = (value) =>
    typeof value === 'string' && value.startsWith(tag) ? new JsonNumber(value.slice(tag.length)) : value;

  const root = revive(JSON.parse(parts.join('')));
  // Walk with an explicit stack so deeply nested input cannot overflow.
  /** @type {unknown[]} */
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object' || isJsonNumber(node)) continue;
    const record = /** @type {Record<string, unknown>} */ (node);
    for (const key of Object.keys(record)) {
      const child = record[key];
      if (typeof child === 'string') record[key] = revive(child);
      else if (child !== null && typeof child === 'object') stack.push(child);
    }
  }

  return { value: root, inexact };
}

/**
 * The exact value of a big or very precise number written in another
 * notation (as YAML allows: "+12345678901234567890", ".5", "0x1F"), as a
 * JSON number literal. Returns null when the text is not a number.
 *
 * @param {string} text
 * @returns {string | null}
 */
export function toJsonNumberText(text) {
  if (/^0x[0-9a-fA-F]+$/.test(text)) return BigInt(text).toString();
  if (/^0o[0-7]+$/.test(text)) return BigInt(`0o${text.slice(2)}`).toString();
  const match = DECIMAL.exec(text);
  if (!match || (match[2] === '' && (match[3] ?? '') === '')) return null;
  const sign = match[1] === '-' ? '-' : '';
  const whole = match[2].replace(/^0+(?=\d)/, '') || '0';
  const fraction = match[3] ? `.${match[3]}` : '';
  const exponent = match[4] !== undefined ? `e${match[4]}` : '';
  return sign + whole + fraction + exponent;
}

/**
 * A number for YAML output. YAML 1.1 readers only see a float in exponent
 * form when it has a decimal point and a signed exponent, so 1E400 is
 * written as 1.0e+400.
 *
 * @param {string} text a JSON number literal
 */
export function yamlNumberText(text) {
  const match = /^(-?\d+)(\.\d+)?(?:[eE]([-+]?)(\d+))?$/.exec(text);
  if (!match || match[4] === undefined) return text;
  return `${match[1]}${match[2] ?? '.0'}e${match[3] || '+'}${match[4]}`;
}
