// Finds a fix for one error: a line number and the corrected text for that line.
// Simple, certain fixes are done locally. Everything else asks Groq for the smallest possible change.

import { groqChat } from './groq';
import { ErrorInfo } from './types';

export interface FixProposal {
  /** 1-based line to replace. */
  line: number;
  /** Corrected text for that line. May contain \n if the fix truly needs more than one line. */
  replacement: string;
  source: 'offline' | 'ai';
}

const BUILTINS = ['print', 'len', 'range', 'input', 'int', 'str', 'float', 'list', 'dict', 'set', 'tuple', 'sum', 'max', 'min', 'sorted', 'abs', 'round', 'True', 'False', 'None', 'enumerate', 'zip', 'open', 'type', 'bool', 'isinstance', 'append', 'return'];
const STDLIB = ['math', 'random', 'time', 'datetime', 'os', 'sys', 'json', 'csv', 'string', 'statistics', 'collections', 'itertools', 'turtle', 're', 'pathlib', 'tkinter', 'copy', 'functools'];

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** The closest candidate, if it's clearly a typo of `word` and there's no tie. */
function closest(word: string, candidates: string[]): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  let tie = false;
  for (const c of new Set(candidates)) {
    if (c === word) continue;
    const d = c.toLowerCase() === word.toLowerCase() ? 0.5 : levenshtein(word, c);
    if (d < bestD) { best = c; bestD = d; tie = false; }
    else if (d === bestD && c !== best) tie = true;
  }
  const limit = word.length <= 4 ? 1 : 2;
  return best && !tie && bestD <= limit ? best : null;
}

/** Splits a line into code and a trailing # comment (ignoring # inside quotes). */
function splitComment(line: string): [string, string] {
  let q: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === q && line[i - 1] !== '\\') q = null; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '#') return [line.slice(0, i), line.slice(i)];
  }
  return [line, ''];
}

function withComment(code: string, comment: string) {
  return comment ? `${code.replace(/\s+$/, '')}  ${comment}` : code.replace(/\s+$/, '');
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function proposeOfflineFix(e: ErrorInfo, lines: string[]): FixProposal | null {
  const full = e.errorType ? `${e.errorType}: ${e.message}` : e.message;
  const L = e.line;
  const line = lines[L - 1];
  if (line === undefined) return null;
  const [code, comment] = splitComment(line);
  const fix = (replacement: string): FixProposal | null =>
    replacement !== line ? { line: L, replacement, source: 'offline' } : null;

  // Missing colon after if/for/while/def/...
  if (/expected ':'|^Expected ":"/.test(full) && /^\s*(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(code) && !code.trim().endsWith(':')) {
    return fix(withComment(code.replace(/\s+$/, '') + ':', comment));
  }

  // = where == was meant
  if (/Maybe you meant '=='/.test(full)) {
    const m = code.match(/^(\s*(?:if|elif|while)\b.*?[^=!<>])=([^=].*)$/);
    if (m) return fix(withComment(`${m[1].replace(/\s+$/, '')} == ${m[2].replace(/^\s+/, '')}`, comment));
  }

  // A misspelled name: swap it for the closest name used elsewhere in the file
  const nameMatch = full.match(/name '(.+?)' is not defined/) ?? full.match(/^"(.+?)" is not defined/);
  if (nameMatch) {
    const word = nameMatch[1];
    const others = lines.filter((_, i) => i !== L - 1).join('\n');
    const idents: string[] = [...(others.match(/\b[A-Za-z_]\w*\b/g) ?? []), ...BUILTINS];
    const best = closest(word, idents);
    if (best && new RegExp(`\\b${esc(word)}\\b`).test(code)) {
      return fix(withComment(code.replace(new RegExp(`\\b${esc(word)}\\b`, 'g'), best), comment));
    }
  }

  // A misspelled module
  const mod = full.match(/No module named '(.+?)'/) ?? full.match(/^Import "(.+?)" could not be resolved/);
  if (mod) {
    const best = closest(mod[1], STDLIB);
    if (best && new RegExp(`\\b${esc(mod[1])}\\b`).test(code)) return fix(withComment(code.replace(new RegExp(`\\b${esc(mod[1])}\\b`), best), comment));
  }

  // A bracket that's opened but never closed on this line
  const br = full.match(/'(.)' was never closed/) ?? full.match(/^"(.)" was not closed/);
  if (br && '([{'.includes(br[1])) {
    const close = { '(': ')', '[': ']', '{': '}' }[br[1]]!;
    const missing = code.split(br[1]).length - code.split(close).length;
    if (missing > 0) {
      const trimmed = code.replace(/\s+$/, '');
      const endsColon = trimmed.endsWith(':');
      const body = endsColon ? trimmed.slice(0, -1) : trimmed;
      return fix(withComment(body + close.repeat(missing) + (endsColon ? ':' : ''), comment));
    }
  }

  // A string that never ends: close it before a trailing ) if there is one, otherwise at the end
  if (/unterminated string literal|^String literal is unterminated/.test(full)) {
    const trimmed = line.replace(/\s+$/, '');
    for (const q of ['"', "'"]) {
      const first = trimmed.indexOf(q);
      if (first === -1 || (trimmed.split(q).length - 1) % 2 === 0) continue;
      const tail = trimmed.slice(first + 1).match(/(\)+)$/);
      return fix(tail ? trimmed.slice(0, trimmed.length - tail[1].length) + q + tail[1] : trimmed + q);
    }
  }

  // Dictionary key with the wrong capitals, when the right one appears in the file
  const key = full.match(/^KeyError: '(.+)'$/);
  if (key) {
    const quoted = lines.join('\n').match(/["']([^"'\n]+)["']\s*:/g) ?? [];
    const keys = quoted.map(k => k.replace(/^["']|["']\s*:$/g, ''));
    const best = keys.find(k => k !== key[1] && k.toLowerCase() === key[1].toLowerCase());
    if (best) {
      const re = new RegExp(`(["'])${esc(key[1])}\\1`);
      if (re.test(code)) return fix(withComment(code.replace(re, `$1${best}$1`), comment));
    }
  }

  return null;
}

/** Numbered lines for the AI. Whole file if short, otherwise a window around the error. */
function numbered(lines: string[], center: number): string {
  const start = lines.length <= 150 ? 1 : Math.max(1, center - 30);
  const end = lines.length <= 150 ? lines.length : Math.min(lines.length, center + 30);
  const out: string[] = [];
  for (let n = start; n <= end; n++) out.push(`${String(n).padStart(4)}| ${lines[n - 1]}`);
  return out.join('\n');
}

export async function proposeAiFix(e: ErrorInfo, lines: string[], apiKey: string, model: string): Promise<FixProposal | null> {
  const system = [
    'You fix exactly one Python error with the smallest possible change.',
    'Reply with ONLY JSON: {"fixable": true|false, "line": <line number to replace>, "replacement": "<the complete corrected text of that one line>"}',
    'Rules:',
    '- Keep the original indentation exactly.',
    '- Change only what is needed to fix THIS error. Keep the student\'s style, names and wording.',
    '- Only use "\\n" inside replacement if the fix truly needs more than one line.',
    '- If the fix needs information you do not have (a missing file, a package to install, what the student meant), or needs changes in more than one place, reply {"fixable": false}.',
  ].join('\n');
  const user = [
    'Error:',
    '```',
    e.original,
    '```',
    `The error is reported on line ${e.line}.`,
    'File (line numbers on the left):',
    '```python',
    numbered(lines, e.line),
    '```',
  ].join('\n');

  const raw = await groqChat(apiKey, model, [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]);
  const s = raw.indexOf('{');
  const t = raw.lastIndexOf('}');
  if (s === -1 || t <= s) return null;
  let obj: any;
  try { obj = JSON.parse(raw.slice(s, t + 1)); } catch { return null; }
  if (!obj?.fixable || typeof obj.replacement !== 'string') return null;
  const line = Number(obj.line) || e.line;
  if (line < 1 || line > lines.length) return null;
  const replacement = keepIndent(lines[line - 1], obj.replacement.replace(/\r/g, '').replace(/\s+$/, ''));
  if (replacement === lines[line - 1] || !replacement.trim()) return null;
  return { line, replacement, source: 'ai' };
}

/** If the AI dropped the indentation, put the original line's indentation back. */
export function keepIndent(original: string, replacement: string): string {
  const indent = original.match(/^\s*/)![0];
  const repLines = replacement.split('\n');
  if (indent && !/^\s/.test(repLines[0])) return repLines.map(l => (l.trim() ? indent + l : l)).join('\n');
  return replacement;
}

export async function proposeFix(
  e: ErrorInfo,
  lines: string[],
  apiKey: string | undefined,
  model: string,
): Promise<FixProposal | null> {
  const offline = proposeOfflineFix(e, lines);
  if (offline) return offline;
  if (!apiKey) return null;
  try {
    return await proposeAiFix(e, lines, apiKey, model);
  } catch {
    return null;
  }
}
