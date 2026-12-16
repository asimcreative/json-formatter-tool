/**
 * Syntax highlighting for formatted JSON. Returns HTML in which every
 * piece of the input is escaped; only our own <span> tags are added, so
 * the result is safe to assign to innerHTML.
 */

const TOKEN = /("(?:[^"\\\n]|\\.)*")(\s*:)?|\b(true|false)\b|\b(null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}[\],:])/g;

/** @param {string} text */
export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
}

/**
 * @param {string} json
 * @returns {string}
 */
export function highlightJson(json) {
  let html = '';
  let last = 0;
  TOKEN.lastIndex = 0;

  for (let match = TOKEN.exec(json); match !== null; match = TOKEN.exec(json)) {
    html += escapeHtml(json.slice(last, match.index));
    const [whole, string, colon, boolean, nul, number, punct] = match;

    if (string !== undefined) {
      if (colon !== undefined) {
        html += `<span class="tok-key">${escapeHtml(string)}</span><span class="tok-punct">${escapeHtml(colon)}</span>`;
      } else {
        html += `<span class="tok-str">${escapeHtml(string)}</span>`;
      }
    } else if (boolean !== undefined) {
      html += `<span class="tok-bool">${boolean}</span>`;
    } else if (nul !== undefined) {
      html += `<span class="tok-null">${nul}</span>`;
    } else if (number !== undefined) {
      html += `<span class="tok-num">${number}</span>`;
    } else if (punct !== undefined) {
      html += `<span class="tok-punct">${escapeHtml(punct)}</span>`;
    } else {
      html += escapeHtml(whole);
    }

    last = match.index + whole.length;
  }

  return html + escapeHtml(json.slice(last));
}
