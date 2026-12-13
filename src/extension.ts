// Decode: plain-language explanations of Python errors that show less as the student improves.

import * as vscode from 'vscode';
import * as path from 'path';
import { Explainer, Notice } from './explainer';
import { Levels, Level } from './levels';
import { buildContext } from './prompts';
import { runPython, PythonNotFoundError } from './runner';
import { proposeFix } from './fixer';
import { parseTraceback, samePath } from './traceback';
import { ErrorInfo, Explanation, Prefs } from './types';
import { DecodePanel, PanelMessage, PanelState } from './ui/panel';
import { escapeHtml, highlightPieces, LEVEL_DESCRIPTIONS, LEVEL_NAMES } from './ui/format';

const SECRET_KEY = 'decode.groqKey';
const LANGUAGES = ['English', 'Spanish', 'Hindi', 'Chinese (Simplified)', 'Vietnamese', 'Korean', 'Arabic', 'Portuguese', 'French', 'Gujarati'];
/** An error has to exist this long before its disappearance counts as a fix (ignores half-typed words). */
const MIN_AGE_FOR_FIX_MS = 3000;
/** Pylance reports these as warnings by default, but for beginners they're real bugs. */
const WARNINGS_WORTH_EXPLAINING = /reportMissingImports|reportPossiblyUnbound|reportAttributeAccessIssue|reportUndefinedVariable/;

function codeOf(d: vscode.Diagnostic): string {
  return d.code === undefined ? '' : String(typeof d.code === 'object' ? d.code.value : d.code);
}

interface Tracked {
  key: string;
  uri: string;
  info: ErrorInfo;
  range: vscode.Range;
  explanation: Explanation | null;
  extraHelp: boolean;
  /** The student clicked "Still confused?", so this error shows the detailed version until the Detail setting changes. */
  askedForMore: boolean;
  hintRevealed: boolean;
  firstSeen: number;
  requestId: number;
  /** Re-open the hover once the explanation arrives (used when the sidebar is off). */
  hoverWhenReady: boolean;
  /** Level 1: the student chose to see the original error in the hover. */
  showReal: boolean;
}

let context: vscode.ExtensionContext;
let explainer: Explainer;
let levels: Levels;
let panel: DecodePanel;
let statusItem: vscode.StatusBarItem;
let output: vscode.OutputChannel;
let runtimeDiagnostics: vscode.DiagnosticCollection;
let inlineDecoration: vscode.TextEditorDecorationType;
let crashLineDecoration: vscode.TextEditorDecorationType;
let fixOldDecoration: vscode.TextEditorDecorationType;
let fixNewDecoration: vscode.TextEditorDecorationType;
let fixHintDecoration: vscode.TextEditorDecorationType;

const tracked = new Map<string, Map<string, Tracked>>();
const timers = new Map<string, NodeJS.Timeout>();
/** Files whose last Run with Explain crashed, and whether the student needed extra help with it. */
const crashedFiles = new Map<string, { extraHelp: boolean }>();
const shownNotices = new Set<string>();
let current: { uri: string; key: string } | null = null;
let nextRequestId = 1;

// ---------- settings ----------

function cfg() {
  return vscode.workspace.getConfiguration('decode');
}

function prefs(): Prefs {
  const c = cfg();
  return {
    language: c.get('language', 'English'),
    detail: c.get('detail', 'short'),
    tone: c.get('tone', 'friendly'),
    hintStyle: c.get('hintStyle', 'hintAndWhere'),
  };
}

function explainOpts(forceDetailed = false) {
  return { useAI: cfg().get('useAI', true), model: cfg().get('model', 'openai/gpt-oss-20b'), forceDetailed };
}

function level(): Level {
  return levels.state().level;
}

// ---------- activation ----------

export function activate(ctx: vscode.ExtensionContext) {
  context = ctx;
  output = vscode.window.createOutputChannel('Decode: Program Output');
  runtimeDiagnostics = vscode.languages.createDiagnosticCollection('Decode');

  explainer = new Explainer(() => Promise.resolve(ctx.secrets.get(SECRET_KEY)), showNotice);
  levels = new Levels(
    { get: (k, f) => ctx.globalState.get(k, f), update: (k, v) => ctx.globalState.update(k, v) },
    () => ({ helpLevel: cfg().get('helpLevel', 'auto'), levelUpAfter: cfg().get('levelUpAfter', 5) }),
  );

  inlineDecoration = vscode.window.createTextEditorDecorationType({
    after: { margin: '0 0 0 2em', color: new vscode.ThemeColor('editorCodeLens.foreground'), fontStyle: 'italic' },
  });
  crashLineDecoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    textDecoration: 'underline wavy #f14c4c',
    backgroundColor: new vscode.ThemeColor('inputValidation.errorBackground'),
    overviewRulerColor: new vscode.ThemeColor('editorError.foreground'),
    overviewRulerLane: vscode.OverviewRulerLane.Full,
  });

  fixOldDecoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: 'rgba(248, 81, 73, 0.28)',
    overviewRulerColor: '#f85149',
  });
  fixNewDecoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: 'rgba(46, 160, 67, 0.30)',
    overviewRulerColor: '#3fb950',
  });
  fixHintDecoration = vscode.window.createTextEditorDecorationType({
    after: { margin: '0 0 0 2em', color: new vscode.ThemeColor('editorCodeLens.foreground'), fontStyle: 'italic' },
  });

  panel = new DecodePanel(onPanelMessage);
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusItem.command = 'decode.openPanel';

  ctx.subscriptions.push(
    output,
    runtimeDiagnostics,
    inlineDecoration,
    crashLineDecoration,
    fixOldDecoration,
    fixNewDecoration,
    fixHintDecoration,
    statusItem,
    vscode.window.registerWebviewViewProvider('decode.panel', panel, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.languages.registerHoverProvider({ language: 'python' }, { provideHover }),
    vscode.languages.registerCodeActionsProvider({ language: 'python' }, { provideCodeActions }, {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.Empty],
    }),

    vscode.languages.onDidChangeDiagnostics(e => e.uris.forEach(scheduleProcess)),
    vscode.workspace.onDidChangeTextDocument(e => {
      if (!e.contentChanges.length || applyingFixEdit) return;
      const u = e.document.uri.toString();
      // The student typed while a fix preview was showing: drop the preview and leave their text alone.
      if (pendingFix?.uri === u) endFixPreview(false);
      clearCrash(u, false);
    }),
    vscode.workspace.onDidCloseTextDocument(doc => {
      const u = doc.uri.toString();
      tracked.delete(u);
      if (current?.uri === u) current = null;
      refreshPanel();
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => renderAllEditors()),
    vscode.window.onDidChangeActiveTextEditor(() => {
      updateStatus();
      refreshPanel();
    }),
    vscode.window.onDidChangeTextEditorSelection(e => followCursor(e.textEditor)),
    vscode.workspace.onDidChangeConfiguration(onConfigChange),

    vscode.commands.registerCommand('decode.runWithExplain', runWithExplain),
    vscode.commands.registerCommand('decode.setApiKey', setApiKey),
    vscode.commands.registerCommand('decode.clearApiKey', async () => {
      await ctx.secrets.delete(SECRET_KEY);
      explainer.clearCache();
      reexplainAll();
      vscode.window.showInformationMessage('Decode: Groq key removed. Using built-in explanations.');
    }),
    vscode.commands.registerCommand('decode.openPanel', () => showSidebarAnyway()),
    vscode.commands.registerCommand('decode.showSidebar', () => showSidebarAnyway()),
    vscode.commands.registerCommand('decode.setup', () => runSetup()),
    vscode.commands.registerCommand('decode.resetProgress', async () => {
      await levels.reset();
      refreshEverything();
      vscode.window.showInformationMessage('Decode: progress reset. Back to Level 1.');
    }),
    // Used by links inside hovers.
    vscode.commands.registerCommand('decode.showInPanel', (uri: string, key: string) => focusError(uri, key)),
    vscode.commands.registerCommand('decode.hover.moreHelp', (uri: string, key: string) => stillConfused(uri, key, true)),
    vscode.commands.registerCommand('decode.hover.revealHint', (uri: string, key: string) => revealHint(uri, key, true)),
    vscode.commands.registerCommand('decode.hover.fix', (uri: string, key: string) => {
      const t = getTracked(uri, key);
      if (t) startFix(t);
    }),
    vscode.commands.registerCommand('decode.fixErrors', () => fixFirstError()),
    vscode.commands.registerCommand('decode.acceptFix', () => acceptFix()),
    vscode.commands.registerCommand('decode.rejectFix', () => rejectFix()),
    vscode.commands.registerCommand('decode.hover.toggleReal', (uri: string, key: string) => {
      const t = getTracked(uri, key);
      if (!t) return;
      t.showReal = !t.showReal;
      showHoverAt(t);
    }),
  );

  // Explain errors that already exist in open files.
  for (const doc of vscode.workspace.textDocuments) if (doc.languageId === 'python') scheduleProcess(doc.uri);
  updateSidebar();
  updateStatus();
  refreshPanel();

  if (!ctx.globalState.get('decode.onboarded', false)) {
    vscode.window
      .showInformationMessage('👋 Welcome to Decode! It explains Python errors in plain language. Want to pick your language and help level?', 'Set up', 'Later')
      .then(choice => {
        ctx.globalState.update('decode.onboarded', true);
        if (choice === 'Set up') runSetup();
      });
  }
}

export function deactivate() {
  timers.forEach(t => clearTimeout(t));
}

// ---------- watching editor errors ----------

function scheduleProcess(uri: vscode.Uri) {
  const u = uri.toString();
  const existing = timers.get(u);
  if (existing) clearTimeout(existing);
  timers.set(
    u,
    setTimeout(() => {
      timers.delete(u);
      processUri(uri);
    }, 800),
  );
}

function processUri(uri: vscode.Uri) {
  const u = uri.toString();
  const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === u);
  if (!doc || doc.languageId !== 'python') return;
  // While a fix preview is in the file, the duplicated line creates fake errors. Ignore them.
  if (pendingFix?.uri === u) return;

  const max = cfg().get('maxErrorsPerFile', 3);
  const diags = vscode.languages
    .getDiagnostics(uri)
    .filter(d => d.source !== 'Decode' && (d.severity === vscode.DiagnosticSeverity.Error || (d.severity === vscode.DiagnosticSeverity.Warning && WARNINGS_WORTH_EXPLAINING.test(codeOf(d)))))
    .sort((a, b) => a.range.start.line - b.range.start.line)
    .slice(0, max);

  const map = tracked.get(u) ?? new Map<string, Tracked>();
  tracked.set(u, map);
  const lines = doc.getText().split(/\r?\n/);
  const seen = new Set<string>();
  const counts = new Map<string, number>();

  for (const d of diags) {
    const n = (counts.get(d.message) ?? 0) + 1;
    counts.set(d.message, n);
    const key = `diag|${d.message}|${n}`;
    seen.add(key);
    const line = d.range.start.line + 1;
    const info: ErrorInfo = {
      kind: 'diagnostic',
      errorType: '',
      message: d.message,
      original: d.source ? `${d.message}  (${d.source}${d.code !== undefined ? ` ${typeof d.code === 'object' ? d.code.value : d.code}` : ''})` : d.message,
      line,
      codeLine: lines[line - 1] ?? '',
      context: buildContext(lines, line),
    };
    const t = map.get(key);
    if (t) {
      const moved = t.info.line !== line || t.info.codeLine !== info.codeLine;
      t.range = d.range;
      t.info = info;
      if (moved && t.explanation?.source === 'offline') requestExplanation(t);
    } else {
      const nt: Tracked = { key, uri: u, info, range: d.range, explanation: null, extraHelp: false, askedForMore: false, hintRevealed: false, firstSeen: Date.now(), requestId: 0, hoverWhenReady: false, showReal: false };
      map.set(key, nt);
      requestExplanation(nt);
    }
  }

  // Errors that disappeared were fixed.
  for (const [key, t] of map) {
    if (!key.startsWith('diag|') || seen.has(key)) continue;
    map.delete(key);
    if (current?.uri === u && current.key === key) current = null;
    if (Date.now() - t.firstSeen >= MIN_AGE_FOR_FIX_MS) recordFix(t.extraHelp);
  }

  renderEditorsFor(u);
  updateStatus();
  refreshPanel();
}

function requestExplanation(t: Tracked, forceDetailed = false) {
  const id = ++nextRequestId;
  t.requestId = id;
  t.explanation = null;
  renderEditorsFor(t.uri);
  if (isCurrent(t)) refreshPanel();
  explainer
    .explain(t.info, prefs(), explainOpts(forceDetailed))
    .then(ex => {
      if (t.requestId !== id) return; // a newer request replaced this one
      t.explanation = ex;
      if (t.key === 'runtime') setCrashDiagnostic(t);
      renderEditorsFor(t.uri);
      if (isCurrent(t)) refreshPanel();
      if (t.hoverWhenReady) {
        t.hoverWhenReady = false;
        showHoverAt(t);
      }
    })
    .catch(err => output.appendLine(`[Decode] explanation failed: ${err}`));
}

function isCurrent(t: Tracked) {
  return current?.uri === t.uri && current.key === t.key;
}

function getTracked(uri: string, key: string): Tracked | undefined {
  // Links in hovers can hand back the file address in a slightly different form
  // (for example "c:" instead of "c%3A", or spaces instead of %20), so compare the normalised form.
  const direct = tracked.get(uri)?.get(key);
  if (direct) return direct;
  try {
    return tracked.get(vscode.Uri.parse(uri).toString())?.get(key);
  } catch {
    return undefined;
  }
}

async function recordFix(extraHelp: boolean) {
  const up = await levels.recordFix(extraHelp);
  updateStatus();
  refreshPanel();
  if (up) {
    refreshEverything();
    vscode.window.showInformationMessage(`🎉 Level up! You're now on Level ${up}: ${LEVEL_NAMES[up]}. ${LEVEL_DESCRIPTIONS[up]}`);
  }
}

// ---------- inline notes ----------

function renderAllEditors() {
  for (const ed of vscode.window.visibleTextEditors) renderEditor(ed);
}

function renderEditorsFor(uri: string) {
  for (const ed of vscode.window.visibleTextEditors) if (ed.document.uri.toString() === uri) renderEditor(ed);
}

function renderEditor(ed: vscode.TextEditor) {
  const map = tracked.get(ed.document.uri.toString());
  const opts: vscode.DecorationOptions[] = [];
  const crash: vscode.DecorationOptions[] = [];
  const usedLines = new Set<number>();
  const lvl = level();
  if (map) {
    for (const t of map.values()) {
      const lineIdx = t.range.start.line;
      if (lineIdx >= ed.document.lineCount) continue;
      if (t.key === 'runtime') crash.push({ range: ed.document.lineAt(lineIdx).range });
      if (usedLines.has(lineIdx)) continue;
      usedLines.add(lineIdx);
      if (pendingFix?.uri === t.uri) continue;
      const text = !t.explanation
        ? '💡 Decoding…'
        : lvl === 3 && !t.hintRevealed
          ? '💡 Hover for a hint'
          : `💡 ${t.explanation.title.replace(/`/g, '')}`;
      const end = ed.document.lineAt(lineIdx).range.end;
      opts.push({ range: new vscode.Range(end, end), renderOptions: { after: { contentText: text } } });
    }
  }
  ed.setDecorations(inlineDecoration, opts);
  ed.setDecorations(crashLineDecoration, crash);

  const pf = pendingFix?.uri === ed.document.uri.toString() ? pendingFix : null;
  if (pf && pf.oldLine + pf.newCount < ed.document.lineCount) {
    const newRanges = Array.from({ length: pf.newCount }, (_, i) => ed.document.lineAt(pf.oldLine + 1 + i).range);
    ed.setDecorations(fixOldDecoration, [ed.document.lineAt(pf.oldLine).range]);
    ed.setDecorations(fixNewDecoration, newRanges);
    const last = newRanges[newRanges.length - 1].end;
    ed.setDecorations(fixHintDecoration, [{ range: new vscode.Range(last, last), renderOptions: { after: { contentText: 'Enter to accept · Esc to cancel' } } }]);
  } else {
    ed.setDecorations(fixOldDecoration, []);
    ed.setDecorations(fixNewDecoration, []);
    ed.setDecorations(fixHintDecoration, []);
  }
}

// ---------- hover ----------

function provideHover(doc: vscode.TextDocument, pos: vscode.Position): vscode.Hover | undefined {
  const map = tracked.get(doc.uri.toString());
  if (!map) return;
  const onLine = [...map.values()].filter(t => t.range.start.line === pos.line || t.range.contains(pos));
  if (!onLine.length) return;
  const t = onLine.find(x => x.range.contains(pos)) ?? onLine[0];

  // Plain trusted markdown (no HTML, no theme icons): the most reliable setup for clickable command links.
  const md = new vscode.MarkdownString();
  md.isTrusted = true;
  const args = encodeURIComponent(JSON.stringify([t.uri, t.key]));
  const link = (label: string, cmd: string) => `[${label}](command:${cmd}?${args})`;
  const lvl = level();
  const ex = t.explanation;

  const appendRealError = () => {
    md.appendMarkdown('\n\n---\n\n**The real error:**\n');
    md.appendCodeblock(t.info.kind === 'runtime' ? lastLine(t.info.original) : t.info.original, 'text');
    const keys = ex?.highlights ?? [];
    if (lvl === 2 && keys.length) md.appendMarkdown(`\nThe parts worth reading: ${keys.map(k => '`' + k.replace(/`/g, "'") + '`').join(', ')}`);
  };

  const sidebarLink = (cfg().get('allowFixes', true) ? ` · ${link('🔧 Fix it', 'decode.hover.fix')}` : '') + ` · ${link('Open in sidebar', 'decode.showInPanel')}`;

  if (lvl === 3) {
    md.appendMarkdown(`**Decode** · Level 3\n\n`);
    if (t.hintRevealed && ex) {
      appendExplanation(md, ex);
      md.appendMarkdown(`\n\n---\n\n${link('🤔 Still confused?', 'decode.hover.moreHelp')}${sidebarLink}`);
    } else if (t.hintRevealed) {
      md.appendMarkdown('💡 *Decoding this error…*');
    } else {
      md.appendMarkdown(`${link('💡 Need a hint?', 'decode.hover.revealHint')}`);
    }
    return new vscode.Hover(md);
  }

  if (!ex) {
    md.appendMarkdown('💡 *Decoding this error…*');
    return new vscode.Hover(md);
  }
  appendExplanation(md, ex);
  if (lvl === 2 || t.showReal) appendRealError();
  const realLink = lvl === 1 ? ` · ${link(t.showReal ? 'Hide the real error' : 'Show the real error', 'decode.hover.toggleReal')}` : '';
  md.appendMarkdown(`\n\n---\n\n${link('🤔 Still confused?', 'decode.hover.moreHelp')}${realLink}${sidebarLink}`);
  md.appendMarkdown('\n\n*Tip: press Ctrl+. on this line for the same options.*');
  return new vscode.Hover(md);
}

/** The same options as the hover links, in VS Code's Ctrl+. menu (works even if hover links can't be clicked). */
function provideCodeActions(doc: vscode.TextDocument, range: vscode.Range | vscode.Selection): vscode.CodeAction[] {
  const map = tracked.get(doc.uri.toString());
  if (!map || pendingFix) return [];
  const t = [...map.values()].find(x => x.range.start.line === range.start.line);
  if (!t) return [];
  const action = (title: string, command: string, kind = vscode.CodeActionKind.Empty, preferred = false) => {
    const a = new vscode.CodeAction(title, kind);
    a.command = { title, command, arguments: [t.uri, t.key] };
    a.isPreferred = preferred;
    return a;
  };
  const out: vscode.CodeAction[] = [];
  if (cfg().get('allowFixes', true)) out.push(action('Decode: Fix it (preview first)', 'decode.hover.fix', vscode.CodeActionKind.QuickFix, true));
  if (level() === 3 && !t.hintRevealed) out.push(action('Decode: Give me a hint', 'decode.hover.revealHint'));
  out.push(action('Decode: Explain in more detail', 'decode.hover.moreHelp'));
  if (level() === 1) out.push(action(t.showReal ? 'Decode: Hide the real error' : 'Decode: Show the real error', 'decode.hover.toggleReal'));
  out.push(action('Decode: Open in sidebar', 'decode.showInPanel'));
  return out;
}

function appendExplanation(md: vscode.MarkdownString, ex: Explanation) {
  md.appendMarkdown(`### 💡 ${ex.title}\n\n${ex.summary}\n\n`);
  if (ex.more) md.appendMarkdown(`**Think of it like this:** ${ex.more}\n\n`);
  if (ex.example) {
    md.appendMarkdown(`**Example of the same mistake:**\n`);
    md.appendCodeblock(ex.example, 'python');
    md.appendMarkdown('\n');
  }
  md.appendMarkdown(`**Where to look:** ${ex.where}\n\n**Hint:** ${ex.hint}`);
  if (ex.note) md.appendMarkdown(`\n\n*${ex.note}*`);
}

function lastLine(s: string) {
  const lines = s.trim().split('\n');
  return lines[lines.length - 1];
}

// ---------- panel ----------

function followCursor(ed: vscode.TextEditor) {
  if (ed.document.languageId !== 'python') return;
  const map = tracked.get(ed.document.uri.toString());
  if (!map) return;
  const line = ed.selection.active.line;
  const t = [...map.values()].find(x => x.range.start.line === line);
  if (t && !isCurrent(t)) {
    current = { uri: t.uri, key: t.key };
    refreshPanel();
  }
}

function focusError(uri: string, key: string) {
  const t = getTracked(uri, key);
  if (!t) return;
  current = { uri: t.uri, key: t.key };
  refreshPanel();
  showSidebarAnyway();
}

/** "Still confused?": fetch the detailed version. From a hover it reopens the hover; from the sidebar it updates the sidebar. */
function stillConfused(uri: string, key: string, fromHover = false) {
  const t = getTracked(uri, key);
  if (!t) return;
  t.extraHelp = true;
  t.askedForMore = true;
  t.hintRevealed = true;
  current = { uri: t.uri, key: t.key };
  if (fromHover) t.hoverWhenReady = true;
  requestExplanation(t, true);
}

function revealHint(uri: string, key: string, fromHover = false) {
  const t = getTracked(uri, key);
  if (!t) return;
  t.hintRevealed = true;
  t.extraHelp = true;
  current = { uri: t.uri, key: t.key };
  renderEditorsFor(uri);
  refreshPanel();
  if (fromHover) {
    if (t.explanation) showHoverAt(t);
    else t.hoverWhenReady = true;
  }
}

/** Moves the cursor to the error and opens the hover there. */
async function showHoverAt(t: Tracked) {
  const ed = vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === t.uri);
  if (!ed) return;
  const shown = await vscode.window.showTextDocument(ed.document, ed.viewColumn);
  const pos = t.range.start;
  shown.selection = new vscode.Selection(pos, pos);
  shown.revealRange(t.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  await vscode.commands.executeCommand('editor.action.showHover');
}

// ---------- sidebar visibility ----------

/** In "whenNeeded" mode the sidebar appears on a crash or when the student asks for more, and hides again once the file runs cleanly. */
let sidebarWanted = false;

function sidebarMode(): 'whenNeeded' | 'always' | 'never' {
  return cfg().get('sidebar', 'whenNeeded');
}

function updateSidebar() {
  const mode = sidebarMode();
  const visible = mode === 'always' || (mode === 'whenNeeded' && sidebarWanted);
  vscode.commands.executeCommand('setContext', 'decode.sidebarVisible', visible);
}

/** The student explicitly asked for the sidebar. If it was set to "never", switch back to "only when I need it". */
async function showSidebarAnyway() {
  if (sidebarMode() === 'never') {
    await cfg().update('sidebar', 'whenNeeded', vscode.ConfigurationTarget.Global);
    vscode.window.setStatusBarMessage('Decode: sidebar turned back on', 4000);
  }
  await openSidebar();
}

/** Shows and focuses the sidebar. Returns false if the student turned the sidebar off. */
async function openSidebar(): Promise<boolean> {
  if (sidebarMode() === 'never') return false;
  sidebarWanted = true;
  updateSidebar();
  await vscode.commands.executeCommand('decode.panel.focus');
  return true;
}

function currentTracked(): Tracked | undefined {
  return current ? getTracked(current.uri, current.key) : undefined;
}

async function refreshPanel() {
  const t = currentTracked();
  if (current && !t) current = null;
  noteCurrentForLevelInfo();
  const c = cfg();
  const active = vscode.window.activeTextEditor?.document;
  const openErrors = active ? tracked.get(active.uri.toString())?.size ?? 0 : 0;
  const state: PanelState = {
    level: levels.state(),
    prefs: { language: c.get('language', 'English'), detail: c.get('detail', 'short'), tone: c.get('tone', 'friendly'), helpLevel: c.get('helpLevel', 'auto'), sidebar: c.get('sidebar', 'whenNeeded') },
    languages: LANGUAGES,
    hasKey: !!(await context.secrets.get(SECRET_KEY)),
    useAI: c.get('useAI', true),
    openErrors,
    showLevelInfo: !levelInfoSeen().includes(levels.state().level),
    allowFixes: c.get('allowFixes', true),
    current: t
      ? {
          original: t.info.original,
          line: t.info.line,
          file: path.basename(vscode.Uri.parse(t.uri).fsPath),
          kind: t.info.kind,
          explanation: t.explanation,
          hintRevealed: t.hintRevealed,
          extraHelp: t.extraHelp,
        }
      : null,
  };
  panel.render(state);
}

async function onPanelMessage(m: PanelMessage) {
  const t = currentTracked();
  switch (m.type) {
    case 'setPref':
      await cfg().update(m.key, m.value, vscode.ConfigurationTarget.Global);
      break;
    case 'stillConfused':
      if (t) stillConfused(t.uri, t.key);
      break;
    case 'revealHint':
      if (t) revealHint(t.uri, t.key);
      break;
    case 'dismissLevelInfo':
      await markLevelInfoSeen();
      break;
    case 'jump':
      if (t) {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.parse(t.uri));
        const ed = await vscode.window.showTextDocument(doc);
        const pos = new vscode.Position(t.range.start.line, t.range.start.character);
        ed.selection = new vscode.Selection(pos, pos);
        ed.revealRange(t.range, vscode.TextEditorRevealType.InCenter);
      }
      break;
    case 'setKey':
      setApiKey();
      break;
    case 'fix':
      if (t) startFix(t);
      break;
    case 'run':
      runWithExplain();
      break;
  }
}

// ---------- level description: shown once per level ----------

function levelInfoSeen(): number[] {
  return context.globalState.get<number[]>('decode.levelInfoSeen', []);
}

async function markLevelInfoSeen() {
  const lvl = levels.state().level;
  const seen = levelInfoSeen();
  if (!seen.includes(lvl)) await context.globalState.update('decode.levelInfoSeen', [...seen, lvl]);
  refreshPanel();
}

/** The description counts as seen once the student has had it on screen alongside one error. */
let levelInfoShownFor: string | null = null;
function noteCurrentForLevelInfo() {
  const key = current ? `${current.uri}|${current.key}` : null;
  if (!key) return;
  if (levelInfoShownFor && levelInfoShownFor !== key) {
    levelInfoShownFor = null;
    markLevelInfoSeen();
    return;
  }
  if (!levelInfoSeen().includes(levels.state().level)) levelInfoShownFor = key;
}

// ---------- status bar ----------

function updateStatus() {
  const st = levels.state();
  statusItem.text = `$(lightbulb) Decode L${st.level}${st.auto && st.level < 3 ? ` ${st.progress}/${st.needed}` : ''}`;
  statusItem.tooltip = `Decode, Level ${st.level}: ${LEVEL_NAMES[st.level]}. Click to open the Decode panel.`;
  if (vscode.window.activeTextEditor?.document.languageId === 'python') statusItem.show();
  else statusItem.hide();
}

// ---------- settings changes ----------

function onConfigChange(e: vscode.ConfigurationChangeEvent) {
  if (!e.affectsConfiguration('decode')) return;
  if (e.affectsConfiguration('decode.sidebar')) updateSidebar();
  // Changing Detail is a clear choice, so it overrides any earlier "Still confused?".
  if (e.affectsConfiguration('decode.detail')) {
    for (const map of tracked.values()) for (const t of map.values()) t.askedForMore = false;
  }
  if (['language', 'detail', 'tone', 'hintStyle', 'useAI', 'model'].some(k => e.affectsConfiguration(`decode.${k}`))) {
    reexplainAll();
  }
  refreshEverything();
}

function reexplainAll() {
  for (const map of tracked.values()) for (const t of map.values()) requestExplanation(t, t.askedForMore);
}

function refreshEverything() {
  renderAllEditors();
  updateStatus();
  refreshPanel();
  for (const map of tracked.values()) {
    const rt = map.get('runtime');
    if (rt) setCrashDiagnostic(rt);
  }
}

// ---------- Run with Explain ----------

async function pythonCandidates(fileUri: vscode.Uri): Promise<string[]> {
  const out: string[] = [];
  const own = cfg().get<string>('pythonPath', '').trim();
  if (own) out.push(own);
  try {
    const ext = vscode.extensions.getExtension('ms-python.python');
    if (ext) {
      const api: any = ext.isActive ? ext.exports : await ext.activate();
      const p = api?.environments?.getActiveEnvironmentPath?.(fileUri)?.path;
      if (p) out.push(p);
    }
  } catch {
    /* the Python extension isn't required */
  }
  const def = vscode.workspace.getConfiguration('python').get<string>('defaultInterpreterPath', '');
  if (def && def !== 'python') out.push(def);
  out.push(...(process.platform === 'win32' ? ['python', 'py -3', 'python3'] : ['python3', 'python']));
  return [...new Set(out)];
}

async function runWithExplain() {
  const ed = vscode.window.activeTextEditor;
  if (!ed || ed.document.languageId !== 'python') {
    vscode.window.showWarningMessage('Decode: open a Python (.py) file first.');
    return;
  }
  const doc = ed.document;
  if (doc.isUntitled) {
    vscode.window.showWarningMessage('Decode: save this file first so Python can run it.');
    return;
  }
  await doc.save();
  const file = doc.uri.fsPath;
  const u = doc.uri.toString();

  output.clear();
  output.appendLine(`▶ Running ${path.basename(file)}…\n`);
  output.show(true);

  let result;
  try {
    result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: 'Decode: running your program' },
      async () => runPython(file, await pythonCandidates(doc.uri)),
    );
  } catch (e) {
    const msg = e instanceof PythonNotFoundError
      ? 'Decode couldn\'t find Python on this computer. Install it from python.org, or set "decode.pythonPath" in Settings.'
      : `Decode couldn't run the file: ${e}`;
    vscode.window.showErrorMessage(msg, 'Open Settings').then(c => {
      if (c) vscode.commands.executeCommand('workbench.action.openSettings', 'decode.pythonPath');
    });
    return;
  }

  if (result.stdout) output.append(result.stdout);
  if (result.stderr) output.append(result.stderr);
  output.appendLine(`\n— finished (${result.python}) —`);

  if (result.timedOut) {
    vscode.window.showWarningMessage('Decode: your program ran for 20 seconds and was stopped. Is there a loop that never ends?');
    return;
  }

  if (result.ok) {
    const prev = crashedFiles.get(u);
    clearCrash(u, true);
    if (sidebarMode() === 'whenNeeded' && !tracked.get(u)?.size) {
      sidebarWanted = false;
      updateSidebar();
    }
    if (fixSession) {
      fixSession = false;
      if (prev) { crashedFiles.delete(u); recordFix(true); }
      vscode.window.showInformationMessage('✅ All fixed. Your program runs with no errors.');
    } else if (prev) {
      crashedFiles.delete(u);
      recordFix(prev.extraHelp);
      vscode.window.showInformationMessage('✅ Fixed it! Your program ran with no errors.');
    } else {
      vscode.window.setStatusBarMessage('✅ Decode: ran with no errors', 4000);
    }
    return;
  }

  const tb = parseTraceback(result.stderr, file);
  if (!tb) {
    vscode.window.showWarningMessage(`Decode: your program stopped with exit code ${result.exitCode}, but there was no Python error to explain.`);
    return;
  }

  const inThisFile = tb.file ? samePath(tb.file, file) : false;
  const line = inThisFile && tb.line ? Math.min(tb.line, doc.lineCount) : 1;
  const lines = doc.getText().split(/\r?\n/);
  const info: ErrorInfo = {
    kind: 'runtime',
    errorType: tb.errorType,
    message: tb.message,
    original: tb.raw,
    line,
    codeLine: inThisFile ? lines[line - 1] ?? '' : tb.codeLine ?? '',
    context: inThisFile ? buildContext(lines, line) : tb.raw,
  };

  const map = tracked.get(u) ?? new Map<string, Tracked>();
  tracked.set(u, map);
  const lineText = doc.lineAt(line - 1);
  const t: Tracked = {
    key: 'runtime',
    uri: u,
    info,
    range: new vscode.Range(line - 1, lineText.firstNonWhitespaceCharacterIndex, line - 1, lineText.range.end.character),
    explanation: null,
    extraHelp: false,
    askedForMore: false,
    hintRevealed: false,
    firstSeen: Date.now(),
    requestId: 0,
    hoverWhenReady: false,
    showReal: false,
  };
  map.set('runtime', t);
  crashedFiles.set(u, { extraHelp: false });
  current = { uri: u, key: 'runtime' };

  ed.revealRange(t.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  setCrashDiagnostic(t);
  if (fixSession) {
    // Fixing one by one: go straight to the next fix preview.
    requestExplanation(t);
    if (inThisFile) startFix(t);
    else {
      fixSession = false;
      vscode.window.showWarningMessage(`Decode: the next error is inside ${path.basename(tb.file ?? 'another file')}, so it can't be fixed from here.`);
    }
    return;
  }
  if (!(await openSidebar())) t.hoverWhenReady = true;
  requestExplanation(t);
}

/** Shows the crash in the Problems panel. Below Level 3, the student sees the plain explanation instead of the traceback. */
function setCrashDiagnostic(t: Tracked) {
  const uri = vscode.Uri.parse(t.uri);
  if (!cfg().get('showInProblemsPanel', false)) {
    runtimeDiagnostics.delete(uri);
    return;
  }
  const ex = t.explanation;
  const lvl = level();
  const message = lvl === 3 || !ex
    ? lastLine(t.info.original)
    : `💡 ${ex.title.replace(/`/g, '')}: ${ex.summary.replace(/`/g, "'")}`;
  const d = new vscode.Diagnostic(t.range, message, vscode.DiagnosticSeverity.Error);
  d.source = 'Decode';
  runtimeDiagnostics.set(uri, [d]);
}

/** Removes the crash marker. If the file was edited, the old line numbers are no longer reliable. */
function clearCrash(u: string, ranOk: boolean) {
  const map = tracked.get(u);
  const t = map?.get('runtime');
  if (!t) return;
  // Remember whether they needed extra help, so a successful run later is scored correctly.
  if (!ranOk && crashedFiles.has(u)) crashedFiles.set(u, { extraHelp: t.extraHelp });
  map!.delete('runtime');
  runtimeDiagnostics.delete(vscode.Uri.parse(u));
  if (current?.uri === u && current.key === 'runtime') current = null;
  renderEditorsFor(u);
  refreshPanel();
}

// ---------- API key & setup ----------

async function setApiKey() {
  const key = await vscode.window.showInputBox({
    title: 'Decode: Groq API key',
    prompt: 'Paste your free key from console.groq.com/keys. It is stored securely by VS Code on this computer only.',
    placeHolder: 'gsk_…',
    password: true,
    ignoreFocusOut: true,
    validateInput: v => (v.trim().length < 20 ? 'That looks too short to be a Groq key.' : undefined),
  });
  if (!key) return;
  await context.secrets.store(SECRET_KEY, key.trim());
  shownNotices.clear();
  explainer.clearCache();
  reexplainAll();
  refreshPanel();
  vscode.window.showInformationMessage('Decode: key saved. ⚡ AI explanations are on.');
}

async function runSetup() {
  const lang = await vscode.window.showQuickPick(LANGUAGES, { title: 'Decode (1/4): Which language should explanations be in?', ignoreFocusOut: true });
  if (!lang) return;
  const lvl = await vscode.window.showQuickPick(
    [
      { label: 'Auto', description: 'Start with lots of help and level up as you fix errors yourself', value: 'auto' },
      { label: `Level 1: ${LEVEL_NAMES[1]}`, description: LEVEL_DESCRIPTIONS[1], value: '1' },
      { label: `Level 2: ${LEVEL_NAMES[2]}`, description: LEVEL_DESCRIPTIONS[2], value: '2' },
      { label: `Level 3: ${LEVEL_NAMES[3]}`, description: LEVEL_DESCRIPTIONS[3], value: '3' },
    ],
    { title: 'Decode (2/4): How much help do you want?', ignoreFocusOut: true },
  );
  if (!lvl) return;
  const detail = await vscode.window.showQuickPick(
    [
      { label: 'Short', description: 'One sentence and a hint', value: 'short' },
      { label: 'Detailed', description: 'A fuller explanation, an everyday comparison, and an example of the same mistake', value: 'detailed' },
    ],
    { title: 'Decode (3/4): How long should explanations be?', ignoreFocusOut: true },
  );
  if (!detail) return;
  const side = await vscode.window.showQuickPick(
    [
      { label: 'Only when I need it', description: 'Opens when your program crashes or you ask for more help', value: 'whenNeeded' },
      { label: 'Always', description: 'Keep the Decode sidebar in the left-hand bar', value: 'always' },
      { label: 'Never', description: 'Explanations appear when you hover over the error', value: 'never' },
    ],
    { title: 'Decode (4/4): When should the Decode sidebar show up?', ignoreFocusOut: true },
  );
  if (!side) return;
  const c = cfg();
  await c.update('sidebar', side.value, vscode.ConfigurationTarget.Global);
  await c.update('language', lang, vscode.ConfigurationTarget.Global);
  await c.update('helpLevel', lvl.value, vscode.ConfigurationTarget.Global);
  await c.update('detail', detail.value, vscode.ConfigurationTarget.Global);

  if (!(await context.secrets.get(SECRET_KEY))) {
    const builtIn = lang === 'English' || lang === 'Spanish';
    const choice = await vscode.window.showInformationMessage(
      builtIn
        ? 'All set! Decode works right away with built-in explanations. Add a free Groq API key for AI explanations of any error?'
        : `All set! Explanations in ${lang} need a free Groq API key. Add one now?`,
      'Add key',
      'Not now',
    );
    if (choice === 'Add key') await setApiKey();
  } else {
    vscode.window.showInformationMessage('Decode: preferences saved.');
  }
}

function showNotice(n: Notice) {
  if (shownNotices.has(n.kind)) return;
  shownNotices.add(n.kind);
  if (n.kind === 'badKey') {
    vscode.window.showWarningMessage(`Decode: ${n.message}`, 'Set key').then(c => c && setApiKey());
  } else if (n.kind === 'badModel') {
    vscode.window.showWarningMessage(`Decode: ${n.message}`, 'Open Settings').then(c => c && vscode.commands.executeCommand('workbench.action.openSettings', 'decode.model'));
  } else {
    vscode.window.setStatusBarMessage(`Decode: ${n.message}`, 6000);
    output.appendLine(`[Decode] ${n.message}`);
  }
}

// ---------- Fix it: red/green preview, Enter to accept, then on to the next error ----------

interface PendingFix {
  uri: string;
  /** 0-based line of the original (red) text. The fix (green) sits right below it. */
  oldLine: number;
  newCount: number;
  wasRuntime: boolean;
  /** The message of the error being fixed, so a stale copy of it isn't picked as the next error. */
  message: string;
}

let pendingFix: PendingFix | null = null;
/** True while stepping through errors: each accepted fix moves on to the next error. */
let fixSession = false;
let applyingFixEdit = false;
let fixBusy = false;

function setFixContext() {
  vscode.commands.executeCommand('setContext', 'decode.fixPending', !!pendingFix);
}

async function editorFor(uri: string): Promise<vscode.TextEditor | undefined> {
  const visible = vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === uri);
  const doc = visible?.document ?? (await vscode.workspace.openTextDocument(vscode.Uri.parse(uri)));
  return vscode.window.showTextDocument(doc, visible?.viewColumn);
}

async function startFix(t: Tracked) {
  if (!cfg().get('allowFixes', true)) return;
  if (fixBusy) return;
  if (pendingFix) await endFixPreview(true);
  fixBusy = true;
  try {
    const ed = await editorFor(t.uri);
    if (!ed) return;
    const doc = ed.document;
    fixSession = true;
    const lines = doc.getText().split(/\r?\n/);
    const key = cfg().get('useAI', true) ? await context.secrets.get(SECRET_KEY) : undefined;
    const proposal = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: 'Decode: finding a fix' },
      () => proposeFix(t.info, lines, key, cfg().get('model', 'openai/gpt-oss-20b')),
    );
    if (!proposal || proposal.line > doc.lineCount || doc.isClosed) {
      fixSession = false;
      vscode.window.showInformationMessage(
        key
          ? "Decode couldn't find a safe fix for this one. Try the hint instead."
          : "Decode can only fix simple errors without a Groq key. Add one (Decode: Set Groq API Key) to fix more, or try the hint.",
      );
      return;
    }

    // Fixing it for them doesn't count toward levelling up.
    t.extraHelp = true;
    if (t.key === 'runtime') crashedFiles.set(t.uri, { extraHelp: true });

    const oldLine = proposal.line - 1;
    const eol = doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    const newLines = proposal.replacement.split('\n');
    applyingFixEdit = true;
    try {
      await ed.edit(b => b.insert(doc.lineAt(oldLine).range.end, eol + newLines.join(eol)), { undoStopBefore: true, undoStopAfter: false });
    } finally {
      applyingFixEdit = false;
    }
    pendingFix = { uri: t.uri, oldLine, newCount: newLines.length, wasRuntime: t.key === 'runtime', message: t.info.message };
    setFixContext();
    const target = new vscode.Position(oldLine + 1, 0);
    ed.selection = new vscode.Selection(target, target);
    ed.revealRange(new vscode.Range(oldLine, 0, oldLine + newLines.length, 0), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    renderEditor(ed);
  } finally {
    fixBusy = false;
  }
}

async function acceptFix() {
  const pf = pendingFix;
  if (!pf) return;
  const ed = await editorFor(pf.uri);
  if (!ed) return;
  applyingFixEdit = true;
  try {
    // Remove the red line. The green line moves up into its place.
    await ed.edit(b => b.delete(new vscode.Range(pf.oldLine, 0, pf.oldLine + 1, 0)), { undoStopBefore: false, undoStopAfter: true });
  } finally {
    applyingFixEdit = false;
  }
  pendingFix = null;
  setFixContext();
  const pos = new vscode.Position(pf.oldLine, ed.document.lineAt(pf.oldLine).firstNonWhitespaceCharacterIndex);
  ed.selection = new vscode.Selection(pos, pos);
  if (pf.wasRuntime) clearCrash(pf.uri, false);
  renderEditor(ed);
  await ed.document.save();
  // Give VS Code a moment to re-check the file, then move on to the next error.
  await waitForDiagnostics(pf.uri, 2000);
  nextError(pf.uri, pf.oldLine, pf.message);
}

/** Resolves when VS Code reports new errors for the file (or after the timeout), plus a short settle. */
function waitForDiagnostics(uri: string, timeoutMs: number): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      sub.dispose();
      setTimeout(resolve, 300);
    };
    const sub = vscode.languages.onDidChangeDiagnostics(e => {
      if (e.uris.some(x => x.toString() === uri)) finish();
    });
    setTimeout(finish, timeoutMs);
  });
}

async function rejectFix() {
  await endFixPreview(true);
  fixSession = false;
}

/** Removes the preview. If removeNewLines is false, the student already edited the text, so only the colours are cleared. */
async function endFixPreview(removeNewLines: boolean) {
  const pf = pendingFix;
  if (!pf) return;
  pendingFix = null;
  setFixContext();
  if (removeNewLines) {
    const ed = await editorFor(pf.uri);
    if (ed && pf.oldLine + pf.newCount < ed.document.lineCount) {
      applyingFixEdit = true;
      try {
        const start = ed.document.lineAt(pf.oldLine).range.end;
        const end = ed.document.lineAt(pf.oldLine + pf.newCount).range.end;
        await ed.edit(b => b.delete(new vscode.Range(start, end)), { undoStopBefore: false, undoStopAfter: true });
      } finally {
        applyingFixEdit = false;
      }
    }
  } else {
    fixSession = false;
  }
  renderEditorsFor(pf.uri);
  scheduleProcess(vscode.Uri.parse(pf.uri));
}

/** After a fix: jump to the next error in the file, or run the file to find the next crash. */
async function nextError(uri: string, fixedLine: number, fixedMessage: string) {
  if (!fixSession) return;
  processUri(vscode.Uri.parse(uri));
  const map = tracked.get(uri);
  const next = map && [...map.values()]
    .filter(x => x.key.startsWith('diag|'))
    // Skip an error that's still listed on the line we just fixed (VS Code may not have re-checked yet).
    .filter(x => !(x.range.start.line === fixedLine && x.info.message === fixedMessage))
    .sort((a, b) => a.range.start.line - b.range.start.line)[0];
  if (next) {
    current = { uri, key: next.key };
    refreshPanel();
    startFix(next);
    return;
  }
  await runWithExplain();
}

/** Command: start fixing from the first error in the current file. */
async function fixFirstError() {
  const ed = vscode.window.activeTextEditor;
  if (!ed || ed.document.languageId !== 'python') return;
  const u = ed.document.uri.toString();
  processUri(ed.document.uri);
  const map = tracked.get(u);
  const first = map && [...map.values()].sort((a, b) => a.range.start.line - b.range.start.line)[0];
  if (first) startFix(first);
  else {
    fixSession = true;
    await runWithExplain();
  }
}
