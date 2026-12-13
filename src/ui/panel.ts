// The Decode side panel: current explanation, level progress and quick preference controls.

import * as vscode from 'vscode';
import { LevelState } from '../levels';
import { Explanation } from '../types';
import { highlightPieces, inlineHtml, escapeHtml, LEVEL_NAMES, LEVEL_DESCRIPTIONS } from './format';

export interface PanelCurrent {
  original: string;
  line: number;
  file: string;
  kind: 'diagnostic' | 'runtime';
  explanation: Explanation | null;
  hintRevealed: boolean;
  extraHelp: boolean;
}

export interface PanelState {
  level: LevelState;
  prefs: { language: string; detail: string; tone: string; helpLevel: string; sidebar: string };
  languages: string[];
  hasKey: boolean;
  useAI: boolean;
  current: PanelCurrent | null;
  openErrors: number;
  showLevelInfo: boolean;
  allowFixes: boolean;
}

export type PanelMessage =
  | { type: 'setPref'; key: string; value: string }
  | { type: 'stillConfused' }
  | { type: 'dismissLevelInfo' }
  | { type: 'fix' }
  | { type: 'revealHint' }
  | { type: 'jump' }
  | { type: 'setKey' }
  | { type: 'run' }
  | { type: 'ready' };

export class DecodePanel implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private last?: PanelState;

  constructor(private onMessage: (m: PanelMessage) => void) {}

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = this.html();
    view.webview.onDidReceiveMessage((m: PanelMessage) => {
      if (m.type === 'ready' && this.last) this.render(this.last);
      else this.onMessage(m);
    });
    view.onDidChangeVisibility(() => {
      if (view.visible && this.last) this.render(this.last);
    });
  }

  render(state: PanelState) {
    this.last = state;
    if (!this.view) return;
    this.view.webview.postMessage({ type: 'state', html: this.body(state) });
  }

  private body(s: PanelState): string {
    const lv = s.level;
    const parts: string[] = [];

    // Level: one line, plus a progress bar in auto mode. The description only shows until the student has seen it.
    const pct = lv.level === 3 ? 100 : Math.round((lv.progress / lv.needed) * 100);
    const progress = lv.auto && lv.level < 3
      ? `<span class="muted small" title="Fix errors without clicking 'Still confused?' to move up">${lv.progress}/${lv.needed} to Level ${lv.level + 1}</span>`
      : '';
    parts.push(`<section class="level">
      <div class="level-row"><span class="badge l${lv.level}">Level ${lv.level}</span><span class="level-name">${LEVEL_NAMES[lv.level]}</span>${progress}</div>
      ${lv.auto && lv.level < 3 ? `<div class="bar"><div style="width:${pct}%"></div></div>` : ''}
      ${s.showLevelInfo ? `<div class="info muted small">${LEVEL_DESCRIPTIONS[lv.level]} <a href="#" data-msg="dismissLevelInfo">Got it</a></div>` : ''}
    </section>`);

    const cur = s.current;
    if (!cur) {
      parts.push(`<section class="empty">
        <div>${s.openErrors
          ? `${s.openErrors === 1 ? '1 error' : `${s.openErrors} errors`} in this file. Click a line with a red squiggle to see it here.`
          : 'No errors right now.'}</div>
        <button data-msg="run" class="secondary">▶ Run with Explain</button>
      </section>`);
    } else {
      const ex = cur.explanation;
      const realError = this.realError(cur, lv.level);
      parts.push(`<section class="card">`);
      if (lv.level === 3) parts.push(realError);
      if (!ex) {
        parts.push(`<div class="loading"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>`);
      } else if (lv.level === 3 && !cur.hintRevealed) {
        parts.push(`<button data-msg="revealHint">Need a hint?</button>`);
      } else {
        parts.push(`<h2>${inlineHtml(ex.title)}</h2>`);
        parts.push(`<p>${inlineHtml(ex.summary)}</p>`);
        if (ex.more) parts.push(`<div class="label">Think of it like this</div><p>${inlineHtml(ex.more)}</p>`);
        if (ex.example) parts.push(`<div class="label">Example of the same mistake</div><pre class="example">${escapeHtml(ex.example)}</pre>`);
        parts.push(`<div class="label">Where to look</div><p class="where" data-msg="jump" title="Go to line ${cur.line}">${inlineHtml(ex.where)}</p>`);
        parts.push(`<div class="label">Hint</div><p class="hint">${inlineHtml(ex.hint)}</p>`);
        if (ex.note) parts.push(`<p class="muted small">${inlineHtml(ex.note)}</p>`);
      }
      if (lv.level !== 3) parts.push(realError);
      if (ex && (lv.level !== 3 || cur.hintRevealed)) {
        parts.push(`<div class="actions">${s.allowFixes ? '<button data-msg="fix">Fix it</button>' : ''}<a href="#" data-msg="stillConfused" class="confused">Still confused?</a></div>`);
      }
      parts.push(`</section>`);
    }

    // Settings, folded away until needed
    const opt = (vals: [string, string][], cur: string) =>
      vals.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === cur ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('');
    parts.push(`<details class="prefs" id="prefs"><summary>Settings</summary>
      <label>Language<select data-pref="language">${opt(s.languages.map(l => [l, l]), s.prefs.language)}</select></label>
      <label>Help level<select data-pref="helpLevel">${opt([['auto', 'Auto (moves up as I improve)'], ['1', `Level 1: ${LEVEL_NAMES[1]}`], ['2', `Level 2: ${LEVEL_NAMES[2]}`], ['3', `Level 3: ${LEVEL_NAMES[3]}`]], s.prefs.helpLevel)}</select></label>
      <label>Detail<select data-pref="detail">${opt([['short', 'Short'], ['detailed', 'Detailed']], s.prefs.detail)}</select></label>
      <label>Tone<select data-pref="tone">${opt([['friendly', 'Friendly'], ['direct', 'Direct']], s.prefs.tone)}</select></label>
      <label>Show this sidebar<select data-pref="sidebar">${opt([['whenNeeded', 'Only when I need it'], ['always', 'Always'], ['never', 'Never (use hovers)']], s.prefs.sidebar)}</select></label>
      <div class="key-row">${s.hasKey ? '<a href="#" data-msg="setKey">Change Groq key</a>' : '<a href="#" data-msg="setKey">Add a free Groq key</a> <span class="muted">for more languages and any error</span>'}</div>
    </details>`);

    return parts.join('\n');
  }

  private realError(cur: PanelCurrent, level: number): string {
    const pieces = highlightPieces(cur.original, cur.explanation?.highlights ?? []);
    const pre = `<pre class="real">${pieces.map(([t, h]) => (h && level === 2 ? `<mark>${escapeHtml(t)}</mark>` : escapeHtml(t))).join('')}</pre>`;
    if (level === 1) return `<details><summary>Show the real error</summary>${pre}</details>`;
    if (level === 2) return `<div class="label">The real error</div>${pre}`;
    return `<div class="label">The real error</div>${pre}`;
  }

  private html(): string {
    const nonce = Math.random().toString(36).slice(2);
    return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); padding: 4px 10px 16px; line-height: 1.5; }
  section { margin: 0 0 14px; }
  h2 { font-size: 1.15em; margin: 6px 0 4px; }
  p { margin: 4px 0 8px; }
  code { font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); padding: 0 3px; border-radius: 3px; }
  .muted { color: var(--vscode-descriptionForeground); }
  .small { font-size: 0.9em; }
  .label { font-size: 0.8em; text-transform: uppercase; letter-spacing: .06em; color: var(--vscode-descriptionForeground); margin-top: 10px; }
  .hint { border-left: 3px solid var(--vscode-textLink-foreground); padding-left: 8px; }
  pre.example { white-space: pre-wrap; font-family: var(--vscode-editor-font-family); font-size: 0.9em; background: var(--vscode-textCodeBlock-background); padding: 6px 8px; border-radius: 4px; margin: 4px 0; border-left: 3px solid var(--vscode-editorWarning-foreground); }
  .card { border: 1px solid var(--vscode-panel-border); border-radius: 6px; padding: 8px 10px; background: var(--vscode-editorWidget-background); }
  .level-row { display: flex; align-items: center; gap: 8px; }
  .level-row .small { margin-left: auto; }
  .info { margin-top: 6px; }
  .where { cursor: pointer; }
  .where:hover { color: var(--vscode-textLink-foreground); }
  .confused { display: inline-block; margin: 10px 0 0 6px; }
  .actions { display: flex; align-items: baseline; gap: 4px; }
  .prefs summary { cursor: pointer; color: var(--vscode-descriptionForeground); font-size: 0.9em; }
  .prefs[open] summary { margin-bottom: 4px; }
  .badge { font-weight: 600; font-size: 0.85em; padding: 1px 8px; border-radius: 10px; color: #fff; }
  .badge.l1 { background: #2e9e5b; } .badge.l2 { background: #c98a12; } .badge.l3 { background: #6750d8; }
  .level-name { font-weight: 600; }
  .bar { height: 6px; background: var(--vscode-input-background); border-radius: 3px; margin: 6px 0 2px; overflow: hidden; }
  .bar > div { height: 100%; background: var(--vscode-progressBar-background); transition: width .4s; }
  pre.real { white-space: pre-wrap; word-break: break-word; font-family: var(--vscode-editor-font-family); font-size: 0.9em; background: var(--vscode-textCodeBlock-background); padding: 6px 8px; border-radius: 4px; margin: 4px 0; }
  mark { background: rgba(255, 196, 0, .35); color: inherit; border-radius: 2px; padding: 0 1px; font-weight: 600; }
  details summary { cursor: pointer; color: var(--vscode-textLink-foreground); margin-top: 8px; }
  button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 5px 10px; border-radius: 3px; cursor: pointer; margin: 4px 4px 0 0; font-family: inherit; }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button:hover { opacity: .9; }
  .actions { margin-top: 8px; }
  .empty { padding: 4px 0; color: var(--vscode-descriptionForeground); }
  label { display: block; margin: 6px 0; font-size: 0.95em; }
  select { display: block; width: 100%; margin-top: 2px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border); padding: 3px; }
  .key-row { margin-top: 8px; font-size: 0.9em; }
  .ok { color: var(--vscode-testing-iconPassed); }
  a { color: var(--vscode-textLink-foreground); }
  .loading { padding: 8px 0; color: var(--vscode-descriptionForeground); }
  .dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; animation: b 1s infinite; margin-right: 2px; }
  .dot:nth-child(2) { animation-delay: .15s } .dot:nth-child(3) { animation-delay: .3s }
  @keyframes b { 0%, 80%, 100% { opacity: .2 } 40% { opacity: 1 } }
</style></head>
<body><div id="root"><div class="muted">Loading…</div></div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const root = document.getElementById('root');
  window.addEventListener('message', e => {
    if (e.data.type !== 'state') return;
    const open = [...root.querySelectorAll('details')].map(d => d.open);
    root.innerHTML = e.data.html;
    root.querySelectorAll('details').forEach((d, i) => { if (open[i]) d.open = true; });
  });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-msg]');
    if (!t) return;
    e.preventDefault();
    vscode.postMessage({ type: t.dataset.msg });
  });
  root.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset && t.dataset.pref) vscode.postMessage({ type: 'setPref', key: t.dataset.pref, value: t.value });
  });
  vscode.postMessage({ type: 'ready' });
</script></body></html>`;
  }
}
