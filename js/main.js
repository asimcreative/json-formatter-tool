import { parseJson, errorContext, lineColumnToOffset, stripBom } from './lib/parse.js';
import { tryParseYaml } from './lib/yaml-parse.js';
import { indentUnit, reformatJson, stringifyJson, sortKeysDeep } from './lib/format.js';
import { highlightJson } from './lib/highlight.js';
import { utf8Length, formatBytes, lineCount, liveDelay, previewText, LIMITS } from './lib/size.js';
import { countNodes } from './lib/tree-model.js';
import { toJsonPath, toJsPath, valueAt } from './lib/path.js';
import { toYaml } from './lib/yaml-emit.js';
import { toCsv, findTablePath, CsvError } from './lib/csv.js';
import { actionFor } from './lib/shortcuts.js';
import { initTheme } from './ui/theme.js';
import { el, icon, showToast, announce, copyWithToast, downloadText } from './ui/dom.js';
import { createEditor, setupFileInput } from './ui/editor.js';
import { initTabs } from './ui/tabs.js';
import { createTreeView } from './ui/tree-view.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// ----- Preferences (formatting choices only; the input is never stored) -----

const PREFS_KEY = 'jft-prefs';
const DEFAULT_PREFS = { indent: '2', sortKeys: false, csvDelimiter: ',', csvFlatten: true, csvFormulaGuard: true };

/** @returns {typeof DEFAULT_PREFS} */
function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    return {
      indent: ['2', '4', 'tab'].includes(saved.indent) ? saved.indent : DEFAULT_PREFS.indent,
      sortKeys: saved.sortKeys === true,
      csvDelimiter: [',', ';', 'tab'].includes(saved.csvDelimiter) ? saved.csvDelimiter : DEFAULT_PREFS.csvDelimiter,
      csvFlatten: saved.csvFlatten !== false,
      csvFormulaGuard: saved.csvFormulaGuard !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage may be disabled; the choices still apply to this visit.
  }
}

const prefs = loadPrefs();

// ----- State -----

/**
 * @typedef {{ ok: true, value: unknown, inexact?: number } | { ok: false, error: { message: string, line: number, column: number, offset: number } }} Result
 */

const state = {
  /** @type {'json' | 'yaml'} */
  format: 'json',
  /** @type {'pretty' | 'minified'} */
  mode: 'pretty',
  tab: 'text',
  source: '',
  /** @type {Result | null} */
  result: null,
  /** True while input is too large to check on every keystroke and has changed since the last check. */
  pending: false,
  /** @type {Map<string, { text: string, meta: string } | { problem: string }>} */
  cache: new Map(),
  /** @type {boolean | null} */
  lastValid: null,
  /** The value the tree shows (sorted when "Sort keys" is on), built on demand. */
  /** @type {{ value: unknown } | null} */
  view: null,
  /** Identifies what the tree currently shows, so it is rebuilt only when needed. */
  /** @type {unknown} */
  treeSource: undefined,
  /** @type {Array<string | number>} */
  selectedPath: [],
  /** Name used for downloads, from the opened file. */
  fileBase: 'data',
};

// ----- Elements -----

const textarea = /** @type {HTMLTextAreaElement} */ ($('input'));
const editor = createEditor(textarea, $('gutter'));
const statusBox = $('status');
const errorBox = $('error-box');
const errorSnippet = $('error-snippet');
const indentSelect = /** @type {HTMLSelectElement} */ ($('indent'));
const sortKeysBox = /** @type {HTMLInputElement} */ ($('sort-keys'));
const outputMeta = $('output-meta');

const csvDelimiterSelect = /** @type {HTMLSelectElement} */ ($('csv-delimiter'));
const csvFlattenBox = /** @type {HTMLInputElement} */ ($('csv-flatten'));
const csvFormulaGuardBox = /** @type {HTMLInputElement} */ ($('csv-formula-guard'));

indentSelect.value = prefs.indent;
sortKeysBox.checked = prefs.sortKeys;
csvDelimiterSelect.value = prefs.csvDelimiter;
csvFlattenBox.checked = prefs.csvFlatten;
csvFormulaGuardBox.checked = prefs.csvFormulaGuard;

initTheme(/** @type {HTMLButtonElement} */ ($('theme-toggle')));

/**
 * @param {number} count
 * @param {string} noun
 */
function plural(count, noun) {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
}

// ----- Analysis -----

const FORMAT_NAME = { json: 'JSON', yaml: 'YAML' };

/**
 * Parses the current input and refreshes the status and the visible output.
 *
 * @param {{ announceResult?: boolean }} [options]
 */
function analyze({ announceResult = false } = {}) {
  clearTimeout(liveTimer);
  state.source = editor.value;
  state.cache.clear();
  state.view = null;
  state.pending = false;

  if (state.source.trim() === '') {
    state.result = null;
  } else if (state.format === 'yaml') {
    const result = tryParseYaml(state.source);
    state.result = result.ok
      ? result
      : { ok: false, error: { ...result.error, offset: lineColumnToOffset(state.source, result.error.line, result.error.column) } };
  } else {
    state.result = parseJson(state.source);
  }

  renderStatus();
  renderOutput();

  const valid = state.result ? state.result.ok : null;
  if (announceResult || (valid !== null && valid !== state.lastValid)) {
    announceStatus(announceResult);
  }
  state.lastValid = valid;
}

let liveTimer = 0;

function onInput() {
  editor.updateGutter();
  clearTimeout(liveTimer);
  const delay = liveDelay(editor.value.length);
  if (delay === null) {
    state.pending = true;
    renderStatus();
    return;
  }
  // Check shortly after typing stops; large input waits a little longer.
  liveTimer = window.setTimeout(() => analyze(), delay);
}

// ----- Status -----

/**
 * @param {'spark' | 'check' | 'alert'} iconName
 * @param {Array<Node | string>} parts
 */
function statusLine(iconName, parts) {
  return el('p', { class: 'status-line' }, icon(iconName), el('span', {}, ...parts));
}

function renderStatus() {
  const name = FORMAT_NAME[state.format];
  statusBox.classList.remove('is-valid', 'is-invalid');
  errorBox.hidden = true;
  editor.setInvalid(false);

  if (state.pending) {
    statusBox.replaceChildren(
      statusLine('spark', [
        `Large input (${formatBytes(utf8Length(editor.value))}). Checking pauses while you type; press Format to check it.`,
      ]),
    );
    return;
  }

  const result = state.result;
  if (!result) {
    statusBox.replaceChildren(
      statusLine('spark', [`Waiting for input. Paste ${name}, open a file or load the sample.`]),
    );
    return;
  }

  if (result.ok) {
    statusBox.classList.add('is-valid');
    const { nodes, depth, complete } = countNodes(result.value, 2_000_000);
    const details = [
      (complete ? '' : 'over ') + plural(nodes, 'value'),
      `depth ${depth}`,
      formatBytes(utf8Length(state.source)),
      plural(lineCount(state.source), 'line'),
    ];
    // Numbers JavaScript would round are kept exactly in every view.
    if (result.inexact) details.push(`${plural(result.inexact, 'big or precise number')} kept exactly`);
    statusBox.replaceChildren(statusLine('check', [el('strong', { text: `Valid ${name}` }), ` · ${details.join(' · ')}`]));
    return;
  }

  const { message, line, column, offset } = result.error;
  statusBox.classList.add('is-invalid');
  editor.setInvalid(true);
  statusBox.replaceChildren(
    statusLine('alert', [el('strong', { text: `Invalid ${name}` }), ` at line ${line}, column ${column}: ${message}`]),
  );
  const { snippet, caret } = errorContext(state.source, offset);
  errorSnippet.replaceChildren(
    document.createTextNode(`${String(line).padStart(4)} | ${snippet}\n`),
    el('span', { class: 'caret', text: `${' '.repeat(4)} | ${caret}` }),
  );
  errorBox.hidden = false;
}

/** @param {boolean} explicit */
function announceStatus(explicit) {
  const result = state.result;
  const name = FORMAT_NAME[state.format];
  if (!result) {
    if (explicit) announce('The input is empty.');
    return;
  }
  if (result.ok) {
    announce(explicit && state.mode === 'minified' ? `Valid ${name}. Minified output is ready.` : `Valid ${name}.`);
  } else {
    const { message, line, column } = result.error;
    announce(`Invalid ${name} at line ${line}, column ${column}: ${message}`);
  }
}

// ----- Output -----

/** @returns {string} */
function indentLabel() {
  return prefs.indent === 'tab' ? 'tabs' : `${prefs.indent} spaces`;
}

/**
 * Builds (and caches) the text for a tab.
 *
 * @param {string} tab
 * @returns {{ text: string, meta: string } | { problem: string } | null}
 */
function outputFor(tab) {
  const result = state.result;
  if (!result) return null;
  if (!result.ok) return { problem: `Fix the error in the input to see the ${tab === 'text' ? 'formatted output' : 'result'}.` };

  const cached = state.cache.get(tab);
  if (cached) return cached;

  /** @type {{ text: string, meta: string } | { problem: string }} */
  let output;
  if (tab === 'text') {
    const unit = state.mode === 'pretty' ? indentUnit(prefs.indent) : '';
    // Re-indenting the original text keeps big numbers and key order exact.
    const text =
      state.format === 'json' && !prefs.sortKeys
        ? reformatJson(state.source, unit)
        : stringifyJson(result.value, { indent: unit, sortKeys: prefs.sortKeys });
    const parts = [state.mode === 'pretty' ? `Formatted with ${indentLabel()}` : 'Minified'];
    if (prefs.sortKeys) parts.push('keys sorted');
    parts.push(plural(lineCount(text), 'line'), formatBytes(utf8Length(text)));
    output = { text, meta: parts.join(' · ') };
  } else if (tab === 'yaml') {
    // YAML has no tab indentation, so "Tabs" falls back to 2 spaces.
    const text = toYaml(viewValue(), { indent: prefs.indent === '4' ? 4 : 2 });
    output = { text, meta: `YAML · ${plural(lineCount(text) - 1, 'line')} · ${formatBytes(utf8Length(text))}` };
  } else {
    output = csvOutput();
  }

  state.cache.set(tab, output);
  return output;
}

/** @returns {{ text: string, meta: string } | { problem: string }} */
function csvOutput() {
  const value = viewValue();
  const path = findTablePath(value);
  const source = $('csv-source');
  if (path === null) {
    source.textContent = '';
    return {
      problem:
        'CSV needs an array, ideally of objects, for example [{"name": "Ada"}, {"name": "Alan"}]. No such array was found in this data.',
    };
  }
  source.textContent = path.length > 0 ? `Rows from ${toJsonPath(path)}` : 'Rows from the top-level array';
  try {
    const { csv, rows, columns, guarded } = toCsv(valueAt(value, path), {
      delimiter: prefs.csvDelimiter === 'tab' ? '\t' : prefs.csvDelimiter,
      flatten: prefs.csvFlatten,
      formulaGuard: prefs.csvFormulaGuard,
    });
    const parts = [`CSV · ${plural(rows, 'row')} × ${plural(columns.length, 'column')}`];
    if (guarded > 0) parts.push(`${plural(guarded, 'cell')} given a leading ' against formulas`);
    parts.push(formatBytes(utf8Length(csv)));
    return { text: csv, meta: parts.join(' · ') };
  } catch (error) {
    if (error instanceof CsvError) return { problem: error.message };
    throw error;
  }
}

/**
 * @param {HTMLElement} pre
 * @param {ReturnType<typeof outputFor>} output
 * @param {boolean} highlight
 */
function fillCode(pre, output, highlight) {
  const code = /** @type {HTMLElement} */ (pre.firstElementChild);
  if (!output) {
    code.replaceChildren(el('span', { class: 'placeholder', text: 'The result appears here.' }));
    return;
  }
  if ('problem' in output) {
    code.replaceChildren(el('span', { class: 'problem', text: output.problem }));
    return;
  }
  const preview = previewText(output.text);
  if (highlight && preview.text.length <= LIMITS.highlight) code.innerHTML = highlightJson(preview.text);
  else code.textContent = preview.text;
  if (preview.truncated) {
    const more = preview.hiddenLines > 0 ? plural(preview.hiddenLines, 'more line') : `${formatBytes(preview.hiddenChars)} more`;
    code.append(
      el('span', {
        class: 'placeholder truncated',
        text: `\n… ${more} not shown to keep the page fast. Copy or Download gives you the full output.`,
      }),
    );
  }
}

function renderOutput() {
  const output = outputFor(state.tab);
  outputMeta.textContent = output && 'meta' in output ? output.meta : '';

  if (state.tab === 'text') fillCode($('out-text'), output, true);
  if (state.tab === 'tree') renderTree();
  if (state.tab === 'yaml') fillCode($('out-yaml'), output, false);
  if (state.tab === 'csv') fillCode($('out-csv'), output, false);
  updateCopyLabel();
}

// ----- Tree -----

/** The parsed value, with keys sorted when that option is on. */
function viewValue() {
  const result = state.result;
  if (!result || !result.ok) return undefined;
  if (!state.view) state.view = { value: prefs.sortKeys ? sortKeysDeep(result.value) : result.value };
  return state.view.value;
}

const tree = createTreeView(/** @type {HTMLUListElement} */ ($('tree')), {
  onSelect(segments) {
    state.selectedPath = segments;
    $('path-text').textContent = toJsonPath(segments);
  },
  onCopyPath(segments) {
    const path = toJsonPath(segments);
    copyWithToast(path, path);
  },
});

function renderTree() {
  const result = state.result;
  if (result && result.ok) viewValue();
  const source = result && result.ok ? state.view : result;
  if (source === state.treeSource) return;
  state.treeSource = source;

  const usable = Boolean(result && result.ok);
  for (const id of ['expand-all', 'collapse-all', 'copy-path', 'copy-js-path']) {
    /** @type {HTMLButtonElement} */ ($(id)).disabled = !usable;
  }

  $('tree').hidden = !usable;
  $('tree-empty').hidden = usable;

  if (!usable) {
    tree.clear();
    $('tree-empty').textContent = result ? 'Fix the error in the input to browse the tree.' : 'The tree appears here.';
    state.selectedPath = [];
    $('path-text').textContent = toJsonPath([]);
    return;
  }

  tree.render(viewValue());
}

function updateCopyLabel() {
  const label = $('copy-btn').lastChild;
  if (label) label.textContent = state.tab === 'tree' ? 'Copy node' : 'Copy';
}

// ----- Actions -----

/** @param {'pretty' | 'minified'} mode */
function run(mode) {
  state.mode = mode;
  analyze({ announceResult: true });
  if (state.tab !== 'text' && state.tab !== 'tree') tabs.select('text');
}

function currentOutput() {
  const output = outputFor(state.tab === 'tree' ? 'text' : state.tab);
  return output && 'text' in output ? output : null;
}

async function copyOutput() {
  if (state.tab === 'tree' && state.result?.ok) {
    const value = valueAt(viewValue(), state.selectedPath);
    const unit = state.mode === 'pretty' ? indentUnit(prefs.indent) : '';
    await copyWithToast(stringifyJson(value, { indent: unit }), `the value at ${toJsonPath(state.selectedPath)}`);
    return;
  }
  const output = currentOutput();
  if (!output) {
    showToast('Nothing to copy yet', 'alert');
    return;
  }
  await copyWithToast(output.text, 'the output');
}

function downloadOutput() {
  const output = currentOutput();
  if (!output) {
    showToast('Nothing to download yet', 'alert');
    return;
  }
  const base = state.fileBase;
  if (state.tab === 'yaml') {
    downloadText(output.text, `${base}.yaml`, 'application/yaml');
    showToast(`Saved ${base}.yaml`);
  } else if (state.tab === 'csv') {
    // A byte order mark helps Excel detect UTF-8.
    downloadText('\ufeff' + output.text, `${base}.csv`, 'text/csv');
    showToast(`Saved ${base}.csv`);
  } else {
    const name = state.mode === 'minified' ? `${base}.min.json` : `${base}.json`;
    downloadText(output.text.endsWith('\n') ? output.text : output.text + '\n', name, 'application/json');
    showToast(`Saved ${name}`);
  }
}

// ----- Wiring -----

const tabs = initTabs($('output-pane').querySelector('[role="tablist"]'), (name) => {
  state.tab = name;
  renderOutput();
});

textarea.addEventListener('input', onInput);

$('format-btn').addEventListener('click', () => run('pretty'));
$('minify-btn').addEventListener('click', () => run('minified'));
$('copy-btn').addEventListener('click', copyOutput);
$('download-btn').addEventListener('click', downloadOutput);

$('goto-error').addEventListener('click', () => {
  if (state.result && !state.result.ok) editor.goTo(state.result.error.line, state.result.error.column);
});

// ----- Files and sample -----

const MAX_FILE_BYTES = 200 * 1024 * 1024;

/** @param {File} file */
async function loadFile(file) {
  if (file.size > MAX_FILE_BYTES) {
    showToast(`${file.name} is ${formatBytes(file.size)}, which is too large to open in a browser tab.`, 'alert');
    return;
  }

  const extension = (file.name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();
  if (extension === 'yaml' || extension === 'yml') setFormat('yaml');
  else if (extension === 'json' || extension === 'geojson') setFormat('json');

  let text;
  try {
    text = stripBom(await file.text());
  } catch {
    showToast(`Could not read ${file.name}`, 'alert');
    return;
  }

  state.fileBase = file.name.replace(/\.[^.]+$/, '') || 'data';
  editor.value = text;
  $('file-info').textContent = `${file.name} · ${formatBytes(file.size)}.`;
  analyze({ announceResult: true });
  announce(`Opened ${file.name}, ${formatBytes(file.size)}. ${statusSummary()}`);
}

function statusSummary() {
  const result = state.result;
  const name = FORMAT_NAME[state.format];
  if (state.pending) return 'Press Format to check it.';
  if (!result) return 'The file is empty.';
  if (result.ok) return `Valid ${name}.`;
  return `Invalid ${name} at line ${result.error.line}, column ${result.error.column}: ${result.error.message}`;
}

const SAMPLE = {
  team: 'Platform',
  updated: '2026-12-16T09:30:00Z',
  active: true,
  budget: 125000.5,
  lead: { name: 'Ada Lovelace', email: 'ada@example.com', 'start date': '2024-03-01' },
  members: [
    { id: 1, name: 'Alan Turing', role: 'Engineer', skills: ['go', 'sql'], location: { city: 'London', remote: false } },
    { id: 2, name: 'Grace Hopper', role: 'Architect', skills: ['cobol', 'compilers'], location: { city: 'Arlington', remote: true } },
    { id: 3, name: 'Katherine Johnson', role: 'Analyst', skills: [], location: { city: 'Hampton', remote: true }, notes: null },
  ],
  settings: { theme: 'dark', retries: 3, timeout_ms: 1500, flags: { beta: false, 'new-ui': true } },
};

function loadSample() {
  state.fileBase = 'sample';
  editor.value = state.format === 'yaml' ? toYaml(SAMPLE) : JSON.stringify(SAMPLE);
  $('file-info').textContent = '';
  state.mode = 'pretty';
  analyze({ announceResult: true });
}

const fileInput = /** @type {HTMLInputElement} */ ($('file-input'));
setupFileInput({ dropTarget: $('editor'), fileInput, onFile: loadFile });
$('open-btn').addEventListener('click', () => fileInput.click());
$('sample-btn').addEventListener('click', loadSample);

$('clear-btn').addEventListener('click', () => {
  state.fileBase = 'data';
  $('file-info').textContent = '';
  editor.value = '';
  analyze();
  textarea.focus();
});

const PLACEHOLDER = {
  json: 'Paste JSON here, or drop a .json file. For example: {"name": "Ada", "skills": ["math", "code"]}',
  yaml: 'Paste YAML here, or drop a .yaml file. For example:\nname: Ada\nskills:\n  - math\n  - code',
};

/** @param {'json' | 'yaml'} format */
function setFormat(format) {
  state.format = format;
  const radio = /** @type {HTMLInputElement | null} */ (document.querySelector(`input[name="input-format"][value="${format}"]`));
  if (radio) radio.checked = true;
  textarea.placeholder = PLACEHOLDER[format];
  textarea.setAttribute('aria-label', `${FORMAT_NAME[format]} input`);
}

for (const radio of document.querySelectorAll('input[name="input-format"]')) {
  radio.addEventListener('change', (event) => {
    const value = /** @type {HTMLInputElement} */ (event.target).value;
    setFormat(value === 'yaml' ? 'yaml' : 'json');
    analyze({ announceResult: true });
  });
}

indentSelect.addEventListener('change', () => {
  prefs.indent = indentSelect.value;
  savePrefs();
  state.cache.clear();
  renderOutput();
});

sortKeysBox.addEventListener('change', () => {
  prefs.sortKeys = sortKeysBox.checked;
  savePrefs();
  state.cache.clear();
  state.view = null;
  renderOutput();
  announce(prefs.sortKeys ? 'Keys sorted A to Z.' : 'Original key order.');
});

csvDelimiterSelect.addEventListener('change', () => {
  prefs.csvDelimiter = csvDelimiterSelect.value;
  savePrefs();
  state.cache.delete('csv');
  renderOutput();
});

csvFlattenBox.addEventListener('change', () => {
  prefs.csvFlatten = csvFlattenBox.checked;
  savePrefs();
  state.cache.delete('csv');
  renderOutput();
});

csvFormulaGuardBox.addEventListener('change', () => {
  prefs.csvFormulaGuard = csvFormulaGuardBox.checked;
  savePrefs();
  state.cache.delete('csv');
  renderOutput();
});

$('expand-all').addEventListener('click', () => {
  const complete = tree.expandAll();
  if (!complete) showToast('Expanded the first few thousand rows. Open groups one by one to see more.');
  else announce('Expanded all nodes.');
});

$('collapse-all').addEventListener('click', () => {
  tree.collapseAll();
  announce('Collapsed all nodes.');
});

$('copy-path').addEventListener('click', () => {
  const path = toJsonPath(state.selectedPath);
  copyWithToast(path, path);
});

$('copy-js-path').addEventListener('click', () => {
  const path = toJsPath(state.selectedPath);
  copyWithToast(path, path);
});

document.addEventListener('keydown', (event) => {
  const action = actionFor(event);
  if (!action) return;
  event.preventDefault();
  if (action === 'format') run('pretty');
  else if (action === 'minify') run('minified');
  else if (action === 'copy') copyOutput();
  else if (action === 'open') fileInput.click();
  else if (action === 'download') downloadOutput();
  else if (action.startsWith('tab-')) tabs.select(action.slice(4), { focus: true });
});

editor.updateGutter();
renderStatus();
renderOutput();
