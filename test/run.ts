// Checks the traceback parser and built-in explanations against real Python crashes and real Pylance messages.
import * as fs from 'fs';
import * as path from 'path';
import { parseTraceback } from '../src/traceback';
import { explainOffline } from '../src/rules';
import { parseExplanation } from '../src/explainer';
import { buildContext } from '../src/prompts';
import { highlightPieces } from '../src/ui/format';
import { ErrorInfo } from '../src/types';

let fails = 0;
const check = (cond: boolean, msg: string) => { if (!cond) { fails++; console.log('FAIL', msg); } };

const dir = process.argv[2];
const expect: Record<string, string> = {
  a: 'str-concat', b: 'str-concat', c: 'index-range', d: 'key-error', e: 'equals-in-condition', f: 'missing-colon',
  g: 'unterminated-string', h: 'expected-indent', i: 'bad-number', j: 'eof-input', k: 'none-attribute', l: 'unclosed-bracket',
  m: 'module-not-found', n: 'missing-argument', o: 'unsupported-operand', p: 'recursion',
};
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.err')).sort()) {
  const id = f[0];
  const stderr = fs.readFileSync(path.join(dir, f), 'utf8');
  const py = path.join(dir, id + '.py');
  const tb = parseTraceback(stderr, py);
  check(!!tb && !!tb.line, `${f}: parsed`);
  if (!tb) continue;
  const lines = fs.readFileSync(py, 'utf8').split('\n');
  const e: ErrorInfo = { kind: 'runtime', errorType: tb.errorType, message: tb.message, original: tb.raw, line: tb.line!, codeLine: lines[tb.line! - 1] ?? '', context: buildContext(lines, tb.line!) };
  for (const lang of ['English', 'Spanish', 'Hindi']) {
    const ex = explainOffline(e, lang);
    check(!!ex, `${f} ${lang}: has explanation`);
    if (!ex) continue;
    if (lang === 'English') console.log(`${f.padEnd(6)} L${tb.line} ${tb.errorType.padEnd(20)} → ${ex.title}   [${ex.highlights.join(' | ')}]`);
    if (lang === 'Hindi') check(!!ex.note, `${f}: note for non-offline language`);
  }
}

// Pylance-style editor messages
const pylance: [string, string][] = [
  ['"totl" is not defined', 'Python doesn\'t know `totl`'],
  ['Expected ":"', 'Missing a colon'],
  ['"(" was not closed', 'An open `(` never gets closed'],
  ['Import "numpyy" could not be resolved', 'Python can\'t find `numpyy`'],
  ['Unindent not expected', 'The spacing at the start of a line is off'],
  ['Expected indented block', 'This block needs to be indented'],
  ['String literal is unterminated', 'Text that never ends'],
  ['Expected expression', "Python can't read this line"],
  ['Operator "+" not supported for types "Literal[\'a\']" and "Literal[1]"', 'Can\'t use `+` on these two types'],
  ['Cannot access attribute "apend" for class "list[int]"', ''],
  ['Argument missing for parameter "b"', 'A function needs more information'],
  ['"x" is possibly unbound', '`x` might not exist yet'],
  ['Object of type "None" is not subscriptable', ''],
];
for (const [msg, title] of pylance) {
  const e: ErrorInfo = { kind: 'diagnostic', errorType: '', message: msg, original: msg, line: 3, codeLine: 'code', context: '' };
  const ex = explainOffline(e, 'English');
  check(!!ex, `pylance "${msg}" matched`);
  if (ex && title) check(ex.title === title, `pylance "${msg}" → "${ex.title}" (expected "${title}")`);
  if (ex) console.log(`pylance  ${msg.slice(0, 45).padEnd(46)} → ${ex.title} [${ex.highlights.join(' | ')}]`);
}

// AI reply parsing
const e0: ErrorInfo = { kind: 'diagnostic', errorType: '', message: '"totl" is not defined', original: '"totl" is not defined', line: 4, codeLine: '', context: '' };
const ok = parseExplanation('Sure!\n{"title":"T","summary":"S","more":"","where":"W","hint":"H","highlights":["totl","made up"]}', e0);
check(!!ok && ok.highlights.length === 1 && ok.more === undefined, 'parseExplanation filters highlights');
check(parseExplanation('not json', e0) === null, 'parseExplanation rejects junk');
check(parseExplanation('{"title":"T"}', e0) === null, 'parseExplanation needs fields');

const pieces = highlightPieces('NameError: name \'x\' is not defined', ["'x'", 'not defined', 'is not']);
check(pieces.filter(p => p[1]).length === 2, 'highlight merge');


// ---- offline fixes ----
import { proposeOfflineFix, keepIndent } from '../src/fixer';
const fx = (msg: string, type: string, src: string, line: number) => {
  const lines = src.split('\n');
  return proposeOfflineFix({ kind: 'runtime', errorType: type, message: msg, original: msg, line, codeLine: lines[line - 1], context: '' }, lines)?.replacement ?? null;
};
const eq = (a: string | null, b: string | null, m: string) => check(a === b, `${m}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`);
eq(fx("expected ':'", 'SyntaxError', 'for round in range(3)\n    x=1', 1), 'for round in range(3):', 'colon');
eq(fx("expected ':'", 'SyntaxError', '    if x > 3   # check', 1), '    if x > 3:  # check', 'colon+comment');
eq(fx("invalid syntax. Maybe you meant '==' or ':=' instead of '='?", 'SyntaxError', 'if x = 5:', 1), 'if x == 5:', 'equals');
eq(fx('"scroe" is not defined', '', 'score = 0\nprint("Final score:", scroe)', 2), 'print("Final score:", score)', 'typo');
eq(fx("name 'totl' is not defined", 'NameError', 'total = 0\nprint(totl)', 2), 'print(total)', 'typo2');
eq(fx("name 'pritn' is not defined", 'NameError', 'pritn("hi")', 1), 'print("hi")', 'builtin typo');
eq(fx("name 'zzzz' is not defined", 'NameError', 'a = 1\nprint(zzzz)', 2), null, 'no guess');
eq(fx("No module named 'randum'", 'ModuleNotFoundError', 'import randum', 1), 'import random', 'module');
eq(fx("'(' was never closed", 'SyntaxError', 'print(len([1,2])', 1), 'print(len([1,2]))', 'paren');
eq(fx("unterminated string literal (detected at line 1)", 'SyntaxError', 'print("hello)', 1), 'print("hello")', 'quote');
eq(fx("'leo'", 'KeyError', 'g = {"Maya": 1, "Leo": 2}\nprint(g["leo"][0])', 2), 'print(g["Leo"][0])', 'key case');
eq(keepIndent('    x = 1', 'x = 2'), '    x = 2', 'indent');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
