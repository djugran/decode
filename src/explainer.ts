// Decides where an explanation comes from: cache → Groq AI → built-in rules → generic fallback.

import { groqChat, GroqError } from './groq';
import { buildMessages } from './prompts';
import { explainGeneric, explainOffline } from './rules';
import { ErrorInfo, Explanation, Prefs } from './types';

export interface ExplainOptions {
  useAI: boolean;
  model: string;
  /** Ask for the fuller version regardless of the user's detail setting ("Still confused?"). */
  forceDetailed?: boolean;
}

export type Notice = { kind: 'badKey' | 'badModel' | 'rateLimited' | 'offline' | 'other'; message: string };

export class Explainer {
  private cache = new Map<string, Explanation>();
  private inflight = new Map<string, Promise<Explanation>>();
  private cooldownUntil = 0;

  constructor(
    private getApiKey: () => Promise<string | undefined>,
    private onNotice: (n: Notice) => void = () => {},
  ) {}

  clearCache() {
    this.cache.clear();
  }

  async explain(e: ErrorInfo, prefs: Prefs, opts: ExplainOptions): Promise<Explanation> {
    const p: Prefs = opts.forceDetailed ? { ...prefs, detail: 'detailed' } : prefs;
    const key = JSON.stringify([e.errorType, e.message, e.codeLine.trim(), e.line, p, opts.model]);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const job = this.compute(e, p, opts).then(x => {
      // Only cache AI answers. Offline answers are instant anyway, and this lets AI take over once a key is added.
      if (x.source === 'ai') this.cache.set(key, x);
      this.inflight.delete(key);
      return x;
    });
    this.inflight.set(key, job);
    return job;
  }

  private async compute(e: ErrorInfo, p: Prefs, opts: ExplainOptions): Promise<Explanation> {
    const apiKey = opts.useAI ? await this.getApiKey() : undefined;
    if (apiKey && Date.now() >= this.cooldownUntil) {
      try {
        const raw = await groqChat(apiKey, opts.model, buildMessages(e, p));
        const parsed = parseExplanation(raw, e);
        if (parsed) {
          // If the AI skipped the comparison or example in Detailed mode, borrow the built-in ones.
          if (p.detail === 'detailed') {
            const rule = explainOffline(e, 'English');
            if (!parsed.more && rule?.more && p.language === 'English') parsed.more = rule.more;
            if (!parsed.example && rule?.example) parsed.example = rule.example;
          }
          return shapeForDetail(parsed, p);
        }
      } catch (err) {
        this.handleError(err);
      }
    }
    const offline = explainOffline(e, p.language) ?? explainGeneric(e, p.language);
    if (p.hintStyle === 'hintOnly') offline.where = offline.where.replace(/:.*$/, '');
    return shapeForDetail(offline, p);
  }

  private handleError(err: unknown) {
    if (err instanceof GroqError) {
      if (err.status === 401) {
        this.onNotice({ kind: 'badKey', message: 'Groq rejected the API key. Run "Decode: Set Groq API Key" to fix it. Using built-in explanations for now.' });
        this.cooldownUntil = Date.now() + 5 * 60_000;
      } else if (err.status === 404 || err.code === 'model_not_found' || /model/i.test(err.message) && err.status === 400) {
        this.onNotice({ kind: 'badModel', message: `Groq doesn't recognise the model in "decode.model" (${err.message}). Pick a current one from console.groq.com/docs/models.` });
        this.cooldownUntil = Date.now() + 5 * 60_000;
      } else if (err.status === 429) {
        this.onNotice({ kind: 'rateLimited', message: 'Hit the Groq free-tier limit. Using built-in explanations for a minute.' });
        this.cooldownUntil = Date.now() + 60_000;
      } else {
        this.onNotice({ kind: 'other', message: `Groq error: ${err.message}` });
      }
    } else {
      // Network failure or timeout.
      this.onNotice({ kind: 'offline', message: "Couldn't reach Groq. Using built-in explanations." });
      this.cooldownUntil = Date.now() + 30_000;
    }
  }
}

/** Short: one sentence and the hint. Detailed: everything, including the comparison and example. */
export function shapeForDetail(x: Explanation, p: Prefs): Explanation {
  if (p.detail === 'detailed') return x;
  const first = x.summary.match(/^.*?[.!?。！？।](?=\s|$)/s);
  return { ...x, summary: first ? first[0] : x.summary, more: undefined, example: undefined };
}

/** Pulls the JSON object out of the model's reply and checks it has what we need. */
export function parseExplanation(raw: string, e: ErrorInfo): Explanation | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  let obj: any;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const title = s(obj.title);
  const summary = s(obj.summary);
  const hint = s(obj.hint);
  if (!title || !summary || !hint) return null;
  const highlights = Array.isArray(obj.highlights)
    ? obj.highlights.filter((h: unknown): h is string => typeof h === 'string' && h.length > 0 && e.original.includes(h)).slice(0, 4)
    : [];
  return {
    title,
    summary,
    more: s(obj.more) || undefined,
    example: s(obj.example) || undefined,
    where: s(obj.where) || `Line ${e.line}`,
    hint,
    highlights,
    source: 'ai',
  };
}
